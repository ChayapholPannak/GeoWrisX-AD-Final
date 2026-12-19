import { authenticate } from './_lib/auth.js';
import { queryOne } from './_lib/db.js';
import { assertMember } from './_lib/access.js';
import { HttpError, json, readJson, requireUuid, route } from './_lib/http.js';

/**
 * POST /api/device-command — queue a non-unlocking command for the pillbox.
 *
 * Unlocking always goes through approve-pillbox / pillbox_approvals so that the
 * two-factor rule is never bypassed. Everything in this file is cosmetic:
 * play the calm playlist, preview a light/sound profile, or fire a test alert.
 */

const ALLOWED = new Set(['PLAY_CALM_AUDIO', 'SET_AMBIENCE', 'TEST_ALERT']);

/** POST body: { patient_id, command_type, payload?, compartment_no?, ttl_sec? } */
export const onRequestPost = route(async ({ request, env }) => {
  const { userId } = await authenticate(request, env);
  const body = await readJson(request);

  const patientId = requireUuid(body.patient_id, 'ต้องระบุ patient_id ให้ถูกต้อง');
  await assertMember(env, patientId, userId);

  const commandType = String(body.command_type || '');
  if (!ALLOWED.has(commandType)) {
    throw new HttpError(400, 'คำสั่งนี้ไม่อยู่ในรายการที่อนุญาต');
  }

  const payload = body.payload === undefined ? {} : body.payload;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new HttpError(400, 'payload ต้องเป็น object');
  }
  // Optional target device. When omitted the command is delivered to the first
  // device of this patient that polls (legacy behaviour).
  let deviceId = null;
  if (body.device_id !== undefined && body.device_id !== null && body.device_id !== '') {
    deviceId = requireUuid(body.device_id, 'device_id ไม่ถูกต้อง');
    const device = await queryOne(
      env,
      `select id, device_type from public.devices
        where id = $1 and patient_id = $2 and is_archived = false
        limit 1`,
      [deviceId, patientId],
    );
    if (!device) throw new HttpError(404, 'ไม่พบอุปกรณ์นี้ในผู้ป่วยรายนี้');
    if (commandType === 'UNLOCK_COMPARTMENT' && device.device_type !== 'pillbox') {
      throw new HttpError(400, 'คำสั่งปลดล็อกช่องยาต้องส่งไปที่กล่องยาเท่านั้น');
    }
  }

  const payloadJson = JSON.stringify(payload);
  if (new TextEncoder().encode(payloadJson).length > 2048) {
    throw new HttpError(413, 'payload ใหญ่เกินไป');
  }

  let compartmentNo = null;
  if (body.compartment_no !== undefined && body.compartment_no !== null) {
    const n = Number(body.compartment_no);
    if (!Number.isInteger(n) || n < 1 || n > 6) {
      throw new HttpError(400, 'compartment_no ต้องอยู่ระหว่าง 1–6');
    }
    compartmentNo = n;
  }

  const ttl = Number(body.ttl_sec ?? 60);
  if (!Number.isInteger(ttl) || ttl < 10 || ttl > 600) {
    throw new HttpError(400, 'ttl_sec ต้องอยู่ระหว่าง 10–600 วินาที');
  }

  const command = await queryOne(
    env,
    `insert into public.device_commands
       (patient_id, device_id, command_type, compartment_no, payload, status, expires_at)
     values ($1, $6, $2, $3, $4::jsonb, 'queued', now() + ($5 || ' seconds')::interval)
     returning id, patient_id, device_id, command_type, compartment_no, payload,
               status, created_at, expires_at`,
    [patientId, commandType, compartmentNo, payloadJson, String(ttl), deviceId],
  );

  return json(201, { command });
});
