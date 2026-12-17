import { authenticate } from './_lib/auth.js';
import { query, queryOne } from './_lib/db.js';
import { assertMember, assertPrimary } from './_lib/access.js';
import { HttpError, cleanText, json, readJson, requireUuid, route } from './_lib/http.js';

/**
 * Daily routines ("กิจวัตร Loop").
 *
 * The device keeps its own copy in NVS so a 15-minute cron and a dropped Wi-Fi
 * link cannot make the pillbox miss 08:00. This endpoint is the source of truth
 * the firmware syncs from.
 */

const COLUMNS = `id, patient_id, code, label, at_time::text as at_time, days,
                 sound, is_active, created_at, updated_at`;

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const CODES = new Set(['wake', 'breakfast', 'lunch', 'dinner', 'bath', 'sleep', 'custom']);
const SOUNDS = new Set(['chime_soft', 'bell', 'beep', 'pulse', 'none']);

/** Six activities every plan starts with; the console shows them as a template. */
export const DEFAULT_ROUTINES = [
  { code: 'wake', label: 'ตื่นนอน', at_time: '06:30', sound: 'chime_soft' },
  { code: 'breakfast', label: 'กินข้าวเช้า', at_time: '07:30', sound: 'chime_soft' },
  { code: 'lunch', label: 'กินข้าวกลางวัน', at_time: '12:00', sound: 'bell' },
  { code: 'dinner', label: 'กินข้าวเย็น', at_time: '18:00', sound: 'bell' },
  { code: 'bath', label: 'อาบน้ำ', at_time: '20:00', sound: 'chime_soft' },
  { code: 'sleep', label: 'เข้านอน', at_time: '21:30', sound: 'chime_soft' },
].map((item) => ({ ...item, days: [0, 1, 2, 3, 4, 5, 6], is_active: true }));

function normalizeRoutine(raw) {
  const code = String(raw.code || 'custom');
  if (!CODES.has(code)) throw new HttpError(400, 'รหัสกิจกรรมไม่ถูกต้อง');

  const label = cleanText(raw.label, 60);
  if (!label) throw new HttpError(400, 'กรุณาตั้งชื่อกิจกรรม');

  const at = String(raw.at_time || '').trim();
  if (!TIME_RE.test(at)) throw new HttpError(400, 'เวลาต้องอยู่ในรูปแบบ HH:MM');

  let days = DEFAULT_ROUTINES[0].days;
  if (Array.isArray(raw.days)) {
    days = [...new Set(raw.days.map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
    if (days.length === 0) throw new HttpError(400, 'เลือกอย่างน้อย 1 วัน');
  }

  const sound = String(raw.sound || 'chime_soft');
  if (!SOUNDS.has(sound)) throw new HttpError(400, 'เสียงที่เลือกไม่ถูกต้อง');

  return { code, label, at_time: at, days, sound, is_active: raw.is_active !== false };
}

/** GET /api/routines?patient_id=... — saved rows, or the template when empty. */
export const onRequestGet = route(async ({ request, env }) => {
  const { userId } = await authenticate(request, env);
  const url = new URL(request.url);
  const patientId = requireUuid(url.searchParams.get('patient_id'), 'ต้องระบุ patient_id ให้ถูกต้อง');
  await assertMember(env, patientId, userId);

  const routines = await query(
    env,
    `select ${COLUMNS}
       from public.routines
      where patient_id = $1
      order by at_time asc, created_at asc`,
    [patientId],
  );

  return json(200, {
    routines,
    template: routines.length === 0 ? DEFAULT_ROUTINES : [],
  });
});

/** PUT /api/routines — replace the whole list for one patient (primary only). */
export const onRequestPut = route(async ({ request, env }) => {
  const { userId } = await authenticate(request, env);
  const body = await readJson(request);

  const patientId = requireUuid(body.patient_id, 'ต้องระบุ patient_id ให้ถูกต้อง');
  await assertPrimary(env, patientId, userId);

  if (!Array.isArray(body.routines)) throw new HttpError(400, 'ต้องส่ง routines เป็นรายการ');
  if (body.routines.length > 12) throw new HttpError(400, 'ตั้งได้ไม่เกิน 12 กิจกรรม');

  const rows = body.routines.map(normalizeRoutine);

  await query(env, `delete from public.routines where patient_id = $1`, [patientId]);

  if (rows.length > 0) {
    const payload = JSON.stringify(rows.map((r) => ({
      code: r.code,
      label: r.label,
      at_time: r.at_time,
      days: r.days,
      sound: r.sound,
      is_active: r.is_active,
    })));

    await query(
      env,
      `insert into public.routines (patient_id, code, label, at_time, days, sound, is_active)
       select $1, r.code, r.label, r.at_time::time, r.days, r.sound, r.is_active
         from jsonb_to_recordset($2::jsonb)
              as r(code text, label text, at_time text, days smallint[],
                   sound text, is_active boolean)`,
      [patientId, payload],
    );
  }

  const saved = await query(
    env,
    `select ${COLUMNS}
       from public.routines
      where patient_id = $1
      order by at_time asc`,
    [patientId],
  );

  return json(200, { routines: saved });
});
