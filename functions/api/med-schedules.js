import { authenticate } from './_lib/auth.js';
import { query, queryOne } from './_lib/db.js';
import { assertMember, assertPrimary } from './_lib/access.js';
import { HttpError, cleanText, json, readJson, requireUuid, route } from './_lib/http.js';

/**
 * Medication schedules — one row per (compartment, time).
 *
 * The pillbox has six compartments. Alert behaviour is stored on the schedule
 * so the device can play exactly what the caregiver configured, offline:
 * sound, volume, repeats, LED colour/brightness, OLED text, escalation delay
 * and whether the alert may override a quiet (dimmed) window.
 */

const COLUMNS = `id, patient_id, label, to_char(time_of_day, 'HH24:MI') as time_of_day,
                 compart_no, days, is_active, alert_style, quiet_ok,
                 escalate_after_min, oled_text, led_color, led_brightness,
                 created_at, updated_at`;

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

export const COMPARTMENT_MAX = 6;
const MAX_ALERT_STYLE_BYTES = 1024;

function readCompartment(value) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > COMPARTMENT_MAX) {
    throw new HttpError(400, `compart_no ต้องอยู่ระหว่าง 1–${COMPARTMENT_MAX}`);
  }
  return n;
}

function readDays(value) {
  if (!Array.isArray(value) || value.length === 0) {
    return [0, 1, 2, 3, 4, 5, 6]; // 0 = Sunday (JS getDay)
  }
  const days = [...new Set(value.map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
  if (days.length === 0) throw new HttpError(400, 'days ต้องเป็นวัน 0–6');
  return days.sort((a, b) => a - b);
}

function readAlertStyle(value) {
  if (value === undefined) return null;
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new HttpError(400, 'alert_style ต้องเป็น object');
  }
  const text = JSON.stringify(value);
  const bytes = new TextEncoder().encode(text).length;
  if (bytes > MAX_ALERT_STYLE_BYTES) {
    throw new HttpError(413, 'การตั้งค่าเสียง/ไฟของช่องนี้ใหญ่เกินไป');
  }
  return text;
}

function readLedColor(value) {
  const color = String(value || '').trim();
  if (!COLOR_RE.test(color)) throw new HttpError(400, 'สีไฟต้องอยู่ในรูปแบบ #RRGGBB');
  return color;
}

function readLedBrightness(value) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > 100) {
    throw new HttpError(400, 'ความสว่างไฟต้องอยู่ระหว่าง 0–100');
  }
  return n;
}

function readEscalate(value) {
  if (value === null || value === '') return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > 120) {
    throw new HttpError(400, 'เวลาแจ้งผู้ดูแลต้องอยู่ระหว่าง 0–120 นาที');
  }
  return n;
}

function readOledText(value) {
  if (value === null) return null;
  const text = cleanText(value, 20);
  return text || null;
}

function validateBody(body) {
  const label = cleanText(body.label, 120);
  if (!label) throw new HttpError(400, 'กรุณาตั้งชื่อยา');

  const time = typeof body.time_of_day === 'string' ? body.time_of_day.trim() : '';
  if (!TIME_RE.test(time)) throw new HttpError(400, 'เวลาต้องอยู่ในรูปแบบ HH:MM');

  return {
    label,
    time,
    compartNo: readCompartment(body.compart_no),
    days: readDays(body.days),
    alertStyle: readAlertStyle(body.alert_style),
    quietOk: body.quiet_ok === undefined ? false : Boolean(body.quiet_ok),
    escalate: readEscalate(body.escalate_after_min ?? null),
    oledText: readOledText(body.oled_text ?? null),
    ledColor: body.led_color === undefined ? '#FFB46B' : readLedColor(body.led_color),
    ledBrightness: body.led_brightness === undefined ? 80 : readLedBrightness(body.led_brightness),
  };
}

/** GET /api/med-schedules?patient_id=...&compart_no=... — member view. */
export const onRequestGet = route(async ({ request, env }) => {
  const { userId } = await authenticate(request, env);
  const url = new URL(request.url);
  const patientId = requireUuid(url.searchParams.get('patient_id'), 'ต้องระบุ patient_id ให้ถูกต้อง');
  await assertMember(env, patientId, userId);

  const compartParam = url.searchParams.get('compart_no');
  const params = [patientId];
  let filter = '';
  if (compartParam) {
    params.push(readCompartment(compartParam));
    filter = ` and compart_no = $${params.length}`;
  }

  const schedules = await query(
    env,
    `select ${COLUMNS}
       from public.med_schedules
      where patient_id = $1${filter}
      order by is_active desc, compart_no asc, time_of_day asc, created_at desc`,
    params,
  );

  return json(200, { schedules });
});

/** POST /api/med-schedules — create one (compartment, time) row. */
export const onRequestPost = route(async ({ request, env }) => {
  const { userId } = await authenticate(request, env);
  const body = await readJson(request);

  const patientId = requireUuid(body.patient_id, 'ต้องระบุ patient_id ให้ถูกต้อง');
  await assertPrimary(env, patientId, userId);

  const v = validateBody(body);

  const created = await queryOne(
    env,
    `insert into public.med_schedules
       (patient_id, label, time_of_day, compart_no, days, alert_style, quiet_ok,
        escalate_after_min, oled_text, led_color, led_brightness)
     values ($1, $2, $3, $4, $5, coalesce($6::jsonb, '{}'::jsonb), $7, $8, $9, $10, $11)
     returning ${COLUMNS}`,
    [patientId, v.label, v.time, v.compartNo, v.days, v.alertStyle, v.quietOk,
      v.escalate, v.oledText, v.ledColor, v.ledBrightness],
  );

  return json(201, { schedule: created });
});

/** PATCH /api/med-schedules?id=... — rename / retime / restyle / toggle. */
export const onRequestPatch = route(async ({ request, env }) => {
  const { userId } = await authenticate(request, env);
  const url = new URL(request.url);
  const id = requireUuid(url.searchParams.get('id'), 'ต้องระบุ id ของเวลายา');

  const existing = await queryOne(
    env,
    `select id, patient_id from public.med_schedules where id = $1 limit 1`,
    [id],
  );
  if (!existing) throw new HttpError(404, 'ไม่พบเวลายา');
  await assertPrimary(env, existing.patient_id, userId);

  const body = await readJson(request);
  const sets = [];
  const params = [id];

  if (typeof body.label === 'string') {
    const label = cleanText(body.label, 120);
    if (!label) throw new HttpError(400, 'ชื่อยาห้ามว่าง');
    sets.push(`label = $${params.push(label)}`);
  }
  if (typeof body.time_of_day === 'string') {
    const time = body.time_of_day.trim();
    if (!TIME_RE.test(time)) throw new HttpError(400, 'เวลาต้องอยู่ในรูปแบบ HH:MM');
    sets.push(`time_of_day = $${params.push(time)}`);
  }
  if (body.compart_no !== undefined) {
    sets.push(`compart_no = $${params.push(readCompartment(body.compart_no))}`);
  }
  if (Array.isArray(body.days) && body.days.length > 0) {
    sets.push(`days = $${params.push(readDays(body.days))}`);
  }
  if (body.alert_style !== undefined) {
    sets.push(`alert_style = $${params.push(readAlertStyle(body.alert_style))}::jsonb`);
  }
  if (body.quiet_ok !== undefined) {
    sets.push(`quiet_ok = $${params.push(Boolean(body.quiet_ok))}`);
  }
  if (body.escalate_after_min !== undefined) {
    sets.push(`escalate_after_min = $${params.push(readEscalate(body.escalate_after_min))}`);
  }
  if (body.oled_text !== undefined) {
    sets.push(`oled_text = $${params.push(readOledText(body.oled_text))}`);
  }
  if (body.led_color !== undefined) {
    sets.push(`led_color = $${params.push(readLedColor(body.led_color))}`);
  }
  if (body.led_brightness !== undefined) {
    sets.push(`led_brightness = $${params.push(readLedBrightness(body.led_brightness))}`);
  }
  if (typeof body.is_active === 'boolean') {
    sets.push(`is_active = $${params.push(body.is_active)}`);
  }

  if (sets.length === 0) throw new HttpError(400, 'ไม่มีค่าที่ต้องอัปเดต');

  const updated = await queryOne(
    env,
    `update public.med_schedules set ${sets.join(', ')} where id = $1 returning ${COLUMNS}`,
    params,
  );

  return json(200, { schedule: updated });
});

/** DELETE /api/med-schedules?id=... — primary only; history keeps schedule_id = null. */
export const onRequestDelete = route(async ({ request, env }) => {
  const { userId } = await authenticate(request, env);
  const url = new URL(request.url);
  const id = requireUuid(url.searchParams.get('id'), 'ต้องระบุ id ของเวลายา');

  const existing = await queryOne(
    env,
    `select id, patient_id from public.med_schedules where id = $1 limit 1`,
    [id],
  );
  if (!existing) throw new HttpError(404, 'ไม่พบเวลายา');
  await assertPrimary(env, existing.patient_id, userId);

  await queryOne(env, `delete from public.med_schedules where id = $1 returning id`, [id]);

  return json(200, { ok: true, id, status: 'deleted' });
});
