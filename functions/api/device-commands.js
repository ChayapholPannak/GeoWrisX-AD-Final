import { authenticateDevice } from './_lib/device-auth.js';
import { query, queryOne } from './_lib/db.js';
import { HttpError, cleanText, json, readJson, requireUuid, route } from './_lib/http.js';

/**
 * Firmware command channel (per-device credentials, no Clerk session).
 *
 * GET  /api/device-commands  — claim queued commands for this device.
 *   • expires stale commands first so the queue never grows forever
 *   • only commands with device_id = this device, or legacy rows with
 *     device_id null (claimed by the first polling device of the patient)
 *   • UNLOCK_COMPARTMENT is delivered to the pillbox only
 *   • each claimed row flips to status = 'sent'
 *
 * POST /api/device-commands  — acknowledge one command
 *   body: { command_id, status: 'executed' | 'failed' | 'expired', detail? }
 */

const POLL_LIMIT = 20;
const ACK_STATUSES = new Set(['executed', 'failed', 'expired']);

export const onRequestGet = route(async ({ request, env }) => {
  const device = await authenticateDevice(request, env);

  await query(
    env,
    `update public.device_commands
        set status = 'expired', acknowledged_at = coalesce(acknowledged_at, now())
      where patient_id = $1
        and status in ('queued', 'sent')
        and expires_at <= now()`,
    [device.patient_id],
  );

  const commands = await query(
    env,
    `update public.device_commands c
        set status = 'sent', device_id = $2
      where c.id in (
        select id
          from public.device_commands
         where patient_id = $1
           and status = 'queued'
           and expires_at > now()
           and (device_id = $2 or device_id is null)
           and ($3 = 'pillbox' or command_type <> 'UNLOCK_COMPARTMENT')
         order by created_at asc
         limit ${POLL_LIMIT}
      )
      returning id, command_type, compartment_no, payload, status, created_at, expires_at`,
    [device.patient_id, device.id, device.device_type],
  );

  return json(200, { commands, server_time: new Date().toISOString() });
});

export const onRequestPost = route(async ({ request, env }) => {
  const device = await authenticateDevice(request, env);
  const body = await readJson(request);

  const commandId = requireUuid(body.command_id, 'รหัสคำสั่งไม่ถูกต้อง');
  const status = String(body.status || '');
  if (!ACK_STATUSES.has(status)) {
    throw new HttpError(400, 'status ต้องเป็น executed, failed หรือ expired');
  }
  const detail = cleanText(body.detail, 280) || null;

  const command = await queryOne(
    env,
    `update public.device_commands
        set status = $3, result = $4, acknowledged_at = now()
      where id = $1
        and patient_id = $2
        and (device_id = $5 or device_id is null)
        and ($6 = 'pillbox' or command_type <> 'UNLOCK_COMPARTMENT')
        and status in ('queued', 'sent')
      returning id, command_type, compartment_no, status, acknowledged_at, result`,
    [commandId, device.patient_id, status, detail, device.id, device.device_type],
  );
  if (!command) {
    throw new HttpError(404, 'ไม่พบคำสั่งนี้หรือคำสั่งถูกดำเนินการไปแล้ว');
  }

  return json(200, { ok: true, command });
});
