import { authenticate } from './_lib/auth.js';
import { assertMember, assertPrimary } from './_lib/access.js';
import { query, queryOne } from './_lib/db.js';
import { generateDeviceKey, generateDeviceSecret, sha256Hex } from './_lib/device-auth.js';
import { HttpError, cleanText, json, readJson, requireUuid, route } from './_lib/http.js';

/**
 * Device registry (caregiver console, Clerk session required).
 *
 * GET   /api/devices?patient_id=…  — list devices of a patient (or every patient
 *                                    the caregiver is a member of)
 * POST  /api/devices               — register a device; returns device_key +
 *                                    device_secret ONCE (only the hash is stored)
 * PATCH /api/devices               — rename, archive/restore, rotate secret
 *
 * device_secret is never selectable again; rotating is the recovery path.
 */

const DEVICE_TYPES = new Set(['wristband', 'pillbox', 'gateway']);
const MAX_DEVICES_PER_PATIENT = 12;

const DEVICE_COLUMNS = `d.id, d.patient_id, d.device_key, d.device_type, d.device_name,
  d.status, d.battery_percent, d.last_seen_at, d.firmware_version, d.is_archived,
  d.paired_at, d.notes, d.created_at`;

function parseDeviceType(value) {
  const type = String(value || '');
  if (!DEVICE_TYPES.has(type)) {
    throw new HttpError(400, 'device_type ต้องเป็น wristband, pillbox หรือ gateway');
  }
  return type;
}

function parseDeviceName(value) {
  const name = cleanText(value, 120);
  if (name.length < 1) throw new HttpError(400, 'ต้องระบุชื่ออุปกรณ์');
  return name;
}

/** Insert with a fresh key, retrying if the random short key collided. */
async function insertDevice(env, { patientId, deviceType, deviceName, notes, key, secretHash }) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const candidate = attempt === 0 ? key : generateDeviceKey();
    try {
      return await queryOne(
        env,
        `insert into public.devices
           (patient_id, device_type, device_name, status, device_key, secret_hash,
            paired_at, notes)
         values ($1, $2, $3, 'unknown', $4, $5, now(), $6)
         returning id, patient_id, device_key, device_type, device_name, status,
                   battery_percent, last_seen_at, firmware_version, is_archived,
                   paired_at, notes, created_at`,
        [patientId, deviceType, deviceName, candidate, secretHash, notes],
      );
    } catch (error) {
      const message = String(error?.message || '');
      if (attempt < 3 && (error?.code === '23505' || message.includes('devices_device_key_uidx'))) {
        continue;
      }
      throw error;
    }
  }
  throw new HttpError(500, 'สร้างรหัสอุปกรณ์ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
}

export const onRequestGet = route(async ({ request, env }) => {
  const { userId } = await authenticate(request, env);
  const url = new URL(request.url);
  const patientParam = url.searchParams.get('patient_id');

  if (patientParam) {
    const patientId = requireUuid(patientParam, 'ต้องระบุ patient_id ให้ถูกต้อง');
    await assertMember(env, patientId, userId);
    const devices = await query(
      env,
      `select ${DEVICE_COLUMNS}
         from public.devices d
        where d.patient_id = $1
        order by d.is_archived asc, d.created_at desc
        limit 100`,
      [patientId],
    );
    return json(200, { devices });
  }

  const devices = await query(
    env,
    `select ${DEVICE_COLUMNS}
       from public.devices d
       join public.caregiver_links cl
         on cl.patient_id = d.patient_id and cl.user_id = $1
      order by d.is_archived asc, d.created_at desc
      limit 200`,
    [userId],
  );
  return json(200, { devices });
});

export const onRequestPost = route(async ({ request, env }) => {
  const { userId } = await authenticate(request, env);
  const body = await readJson(request);

  const patientId = requireUuid(body.patient_id, 'ต้องระบุ patient_id ให้ถูกต้อง');
  await assertPrimary(env, patientId, userId);

  const deviceType = parseDeviceType(body.device_type);
  const deviceName = parseDeviceName(body.device_name);
  const notes = cleanText(body.notes, 300) || null;

  const countRow = await queryOne(
    env,
    `select count(*)::int as n from public.devices
      where patient_id = $1 and is_archived = false`,
    [patientId],
  );
  if ((countRow?.n || 0) >= MAX_DEVICES_PER_PATIENT) {
    throw new HttpError(409, `ผู้ป่วยรายนี้มีอุปกรณ์ใช้งานครบ ${MAX_DEVICES_PER_PATIENT} เครื่องแล้ว`);
  }

  const deviceKey = generateDeviceKey();
  const deviceSecret = generateDeviceSecret();
  const secretHash = await sha256Hex(deviceSecret);

  const device = await insertDevice(env, {
    patientId,
    deviceType,
    deviceName,
    notes,
    key: deviceKey,
    secretHash,
  });

  return json(201, {
    device,
    credentials: { device_key: deviceKey, device_secret: deviceSecret },
    notice: 'เก็บรหัสอุปกรณ์และรหัสลับไว้ในเฟิร์มแวร์ทันที ระบบจะแสดงรหัสลับเพียงครั้งนี้',
  });
});

export const onRequestPatch = route(async ({ request, env }) => {
  const { userId } = await authenticate(request, env);
  const body = await readJson(request);

  const deviceId = requireUuid(body.device_id, 'ต้องระบุ device_id ให้ถูกต้อง');
  const existing = await queryOne(
    env,
    `select id, patient_id, device_name, notes, is_archived, device_key
       from public.devices
      where id = $1
      limit 1`,
    [deviceId],
  );
  if (!existing) throw new HttpError(404, 'ไม่พบอุปกรณ์');
  await assertPrimary(env, existing.patient_id, userId);

  const updates = [];
  const params = [deviceId];

  if (body.device_name !== undefined) {
    params.push(parseDeviceName(body.device_name));
    updates.push(`device_name = $${params.length}`);
  }
  if (body.notes !== undefined) {
    params.push(cleanText(body.notes, 300) || null);
    updates.push(`notes = $${params.length}`);
  }
  if (body.is_archived !== undefined) {
    params.push(body.is_archived === true);
    updates.push(`is_archived = $${params.length}`);
  }

  const rotate = body.rotate_secret === true;
  const deviceKey = existing.device_key || generateDeviceKey();
  let newSecret = null;
  if (rotate) {
    newSecret = generateDeviceSecret();
    params.push(deviceKey);
    updates.push(`device_key = $${params.length}`);
    params.push(await sha256Hex(newSecret));
    updates.push(`secret_hash = $${params.length}`);
    if (!existing.device_key) {
      params.push(new Date().toISOString());
      updates.push(`paired_at = $${params.length}::timestamptz`);
    }
  }

  if (updates.length === 0) {
    throw new HttpError(400, 'ไม่มีข้อมูลที่จะแก้ไข');
  }
  updates.push('updated_at = now()');

  const device = await queryOne(
    env,
    `update public.devices d
        set ${updates.join(', ')}
      where d.id = $1
      returning d.id, d.patient_id, d.device_key, d.device_type, d.device_name,
                d.status, d.battery_percent, d.last_seen_at, d.firmware_version,
                d.is_archived, d.paired_at, d.notes, d.created_at`,
    params,
  );

  const payload = { device };
  if (newSecret) {
    payload.credentials = { device_key: device.device_key, device_secret: newSecret };
    payload.notice = 'สร้างรหัสลับใหม่แล้ว รหัสเดิมใช้ไม่ได้ทันที ระบบแสดงรหัสใหม่เพียงครั้งนี้';
  }
  return json(200, payload);
});
