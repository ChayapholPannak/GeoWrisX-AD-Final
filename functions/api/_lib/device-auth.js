import { queryOne } from './db.js';
import { HttpError } from './http.js';
import { enforceRateLimit } from './ratelimit.js';

/**
 * Per-device credentials for the firmware.
 *
 * Each device row owns a short public key (`GW-XXXX-XXXX`) and a 256-bit
 * secret whose SHA-256 hash is stored in public.devices.secret_hash. Firmware
 * sends both headers on every request:
 *   x-device-key:    GW-1A2B-3C4D
 *   x-device-secret: gxs_...
 *
 * The plaintext secret exists only in the API response at create/rotate time.
 */

const encoder = new TextEncoder();
const KEY_RE = /^GW-[0-9A-F]{4}-[0-9A-F]{4}$/;

function toHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function sha256Hex(value) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(String(value)));
  return toHex(new Uint8Array(digest));
}

/** Constant-time comparison for equal-length hex digests. */
export function hashesEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function generateDeviceKey() {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  const hex = toHex(bytes).toUpperCase();
  return `GW-${hex.slice(0, 4)}-${hex.slice(4, 8)}`;
}

export function generateDeviceSecret() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  const encoded = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `gxs_${encoded}`;
}

/** Resolve the caller device from x-device-key / x-device-secret headers. */
export async function authenticateDevice(request, env) {
  const key = String(request.headers.get('x-device-key') || '').trim().toUpperCase();
  const secret = String(request.headers.get('x-device-secret') || '').trim();
  if (!KEY_RE.test(key) || secret.length < 16 || secret.length > 200) {
    throw new HttpError(401, 'ต้องระบุรหัสอุปกรณ์และรหัสลับของอุปกรณ์ให้ถูกต้อง');
  }

  const device = await queryOne(
    env,
    `select d.id, d.patient_id, d.device_key, d.secret_hash, d.device_type,
            d.device_name, d.firmware_version, d.is_archived,
            p.display_name as patient_name
       from public.devices d
       join public.patients p on p.id = d.patient_id
      where d.device_key = $1
      limit 1`,
    [key],
  );

  const valid = Boolean(
    device
    && !device.is_archived
    && device.secret_hash
    && hashesEqual(await sha256Hex(secret), device.secret_hash),
  );

  if (!valid) {
    const ip = request.headers.get('Cf-Connecting-Ip') || 'unknown';
    await enforceRateLimit(env, {
      key: `dev-auth-fail:${ip}`,
      limit: 30,
      windowSeconds: 15 * 60,
      message: 'ลองรหัสอุปกรณ์ผิดหลายครั้งเกินไป ถูกชะลอชั่วคราว',
    });
    throw new HttpError(401, 'รหัสอุปกรณ์ไม่ถูกต้องหรือถูกเพิกถอนแล้ว');
  }

  const { secret_hash: _omit, ...safe } = device;
  return safe;
}
