import { authenticate } from './_lib/auth.js';
import { query, queryOne } from './_lib/db.js';
import { assertMember, assertPrimary } from './_lib/access.js';
import { HttpError, cleanText, json, readJson, requireUuid, route } from './_lib/http.js';

/**
 * Time-based light/sound profiles ("หรี่ไฟ/ลดเสียงตามเวลา").
 *
 * Times are stored as minutes of the day (0–1439) instead of `time` so an
 * overnight window (21:30–06:30) is a simple start > end comparison, both in
 * SQL and in the ESP32 firmware that consumes the same numbers.
 */

const TZ = 'Asia/Bangkok';
const COLUMNS = `id, patient_id, name, start_min, end_min, days,
                 led_brightness, led_color, volume, wrist_brightness,
                 mute_amp, is_active, created_at, updated_at`;

const COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

/** The three windows the console offers as a starting point. */
export const DEFAULT_PROFILES = [
  {
    name: 'งีบกลางวัน',
    start_min: 13 * 60,
    end_min: 15 * 60,
    days: [0, 1, 2, 3, 4, 5, 6],
    led_brightness: 40,
    led_color: '#FFD59E',
    volume: 40,
    wrist_brightness: 40,
    mute_amp: false,
  },
  {
    name: 'ผ่อนคลายก่อนนอน',
    start_min: 17 * 60 + 30,
    end_min: 19 * 60,
    days: [0, 1, 2, 3, 4, 5, 6],
    led_brightness: 45,
    led_color: '#FFB46B',
    volume: 35,
    wrist_brightness: 30,
    mute_amp: false,
  },
  {
    name: 'กลางคืน',
    start_min: 21 * 60 + 30,
    end_min: 6 * 60 + 30,
    days: [0, 1, 2, 3, 4, 5, 6],
    led_brightness: 10,
    led_color: '#FF9C4A',
    volume: 25,
    wrist_brightness: 12,
    mute_amp: false,
  },
];

function toMinutes(value, field) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > 1439) {
    throw new HttpError(400, `${field} ต้องอยู่ระหว่าง 0–1439 นาที`);
  }
  return n;
}

function toDays(value, fallback) {
  if (value === undefined) return fallback;
  if (!Array.isArray(value)) throw new HttpError(400, 'days ต้องเป็นรายการวัน 0–6');
  const days = [...new Set(value.map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
  if (days.length === 0) throw new HttpError(400, 'เลือกอย่างน้อย 1 วัน');
  return days.sort((a, b) => a - b);
}

function toPercent(value, field, min) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > 100) {
    throw new HttpError(400, `${field} ต้องอยู่ระหว่าง ${min}–100`);
  }
  return n;
}

/** Merge a request body onto the current row (or defaults) and validate. */
function normalize(body, base) {
  const name = body.name === undefined ? base.name : cleanText(body.name, 60);
  if (!name) throw new HttpError(400, 'กรุณาตั้งชื่อช่วงเวลา');

  const start = body.start_min === undefined ? base.start_min : toMinutes(body.start_min, 'เวลาเริ่ม');
  const end = body.end_min === undefined ? base.end_min : toMinutes(body.end_min, 'เวลาสิ้นสุด');
  if (start === end) throw new HttpError(400, 'เวลาเริ่มและสิ้นสุดต้องไม่เท่ากัน');

  const color = body.led_color === undefined ? base.led_color : String(body.led_color || '').trim();
  if (!COLOR_RE.test(color)) throw new HttpError(400, 'สีไฟต้องอยู่ในรูปแบบ #RRGGBB');

  return {
    name,
    start_min: start,
    end_min: end,
    days: toDays(body.days, base.days),
    led_brightness: body.led_brightness === undefined
      ? base.led_brightness : toPercent(body.led_brightness, 'ความสว่างไฟ', 0),
    led_color: color,
    // 20% is the floor: below it a 3 W 8 Ω speaker driven by MAX98357 is
    // inaudible, so the UI must never offer 0.
    volume: body.volume === undefined ? base.volume : toPercent(body.volume, 'ความดัง', 20),
    wrist_brightness: body.wrist_brightness === undefined
      ? base.wrist_brightness : toPercent(body.wrist_brightness, 'ความสว่างจอสายรัด', 0),
    mute_amp: body.mute_amp === undefined ? base.mute_amp : Boolean(body.mute_amp),
    is_active: body.is_active === undefined ? base.is_active : Boolean(body.is_active),
  };
}

/** Split a window into non-wrapping [start, end) segments. */
function segments(start, end) {
  return start < end ? [[start, end]] : [[start, 1440], [0, end]];
}

function overlaps(a, b) {
  return a.some(([s1, e1]) => b.some(([s2, e2]) => s1 < e2 && s2 < e1));
}

function hhmm(min) {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}

/**
 * Windows may not overlap on the same day: two active profiles fighting over
 * the same minute is the number one cause of "ทำไมไฟไม่หรี่ตามที่ตั้ง".
 */
async function assertNoOverlap(env, patientId, row, skipId) {
  const rows = await query(
    env,
    `select id, name, start_min, end_min, days
       from public.ambience_profiles
      where patient_id = $1 and is_active = true`,
    [patientId],
  );

  const mine = segments(row.start_min, row.end_min);

  for (const other of rows) {
    if (other.id === skipId) continue;
    if (!row.days.some((d) => (other.days || []).includes(d))) continue;
    if (!overlaps(mine, segments(other.start_min, other.end_min))) continue;
    throw new HttpError(
      409,
      `ช่วงเวลานี้ทับกับ «${other.name}» (${hhmm(other.start_min)}–${hhmm(other.end_min)})`,
    );
  }
}

/** GET /api/ambience?patient_id=... — every window, oldest first. */
export const onRequestGet = route(async ({ request, env }) => {
  const { userId } = await authenticate(request, env);
  const url = new URL(request.url);
  const patientId = requireUuid(url.searchParams.get('patient_id'), 'ต้องระบุ patient_id ให้ถูกต้อง');
  await assertMember(env, patientId, userId);

  const profiles = await query(
    env,
    `select ${COLUMNS}
       from public.ambience_profiles
      where patient_id = $1
      order by start_min asc, created_at asc`,
    [patientId],
  );

  const nowRow = await queryOne(
    env,
    `select extract(hour from (now() at time zone '${TZ}'))::int * 60
          + extract(minute from (now() at time zone '${TZ}'))::int as now_min,
            extract(dow from (now() at time zone '${TZ}'))::int as now_dow`,
  );

  return json(200, {
    profiles,
    now_min: nowRow?.now_min ?? 0,
    now_dow: nowRow?.now_dow ?? 0,
    defaults: DEFAULT_PROFILES,
  });
});

/** POST /api/ambience — create one window, or seed the three defaults. */
export const onRequestPost = route(async ({ request, env }) => {
  const { userId } = await authenticate(request, env);
  const body = await readJson(request);

  const patientId = requireUuid(body.patient_id, 'ต้องระบุ patient_id ให้ถูกต้อง');
  await assertPrimary(env, patientId, userId);

  if (body.defaults === true) {
    const existing = await queryOne(
      env,
      `select count(*)::int as n from public.ambience_profiles where patient_id = $1`,
      [patientId],
    );
    if ((existing?.n ?? 0) > 0) {
      throw new HttpError(409, 'มีช่วงเวลาอยู่แล้ว — ลบของเดิมก่อนใช้ค่าแนะนำ');
    }

    const created = [];
    for (const preset of DEFAULT_PROFILES) {
      created.push(await queryOne(
        env,
        `insert into public.ambience_profiles
           (patient_id, name, start_min, end_min, days, led_brightness, led_color,
            volume, wrist_brightness, mute_amp)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         returning ${COLUMNS}`,
        [patientId, preset.name, preset.start_min, preset.end_min, preset.days,
          preset.led_brightness, preset.led_color, preset.volume,
          preset.wrist_brightness, preset.mute_amp],
      ));
    }

    return json(201, { profiles: created });
  }

  const row = normalize(body, {
    name: '',
    start_min: 0,
    end_min: 0,
    days: [0, 1, 2, 3, 4, 5, 6],
    led_brightness: 25,
    led_color: '#FFB46B',
    volume: 30,
    wrist_brightness: 20,
    mute_amp: false,
    is_active: true,
  });

  await assertNoOverlap(env, patientId, row, null);

  const created = await queryOne(
    env,
    `insert into public.ambience_profiles
       (patient_id, name, start_min, end_min, days, led_brightness, led_color,
        volume, wrist_brightness, mute_amp, is_active)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     returning ${COLUMNS}`,
    [patientId, row.name, row.start_min, row.end_min, row.days, row.led_brightness,
      row.led_color, row.volume, row.wrist_brightness, row.mute_amp, row.is_active],
  );

  return json(201, { profile: created });
});

/** PATCH /api/ambience?id=... — partial update. */
export const onRequestPatch = route(async ({ request, env }) => {
  const { userId } = await authenticate(request, env);
  const url = new URL(request.url);
  const id = requireUuid(url.searchParams.get('id'), 'ต้องระบุ id ของช่วงเวลา');

  const existing = await queryOne(
    env,
    `select ${COLUMNS} from public.ambience_profiles where id = $1 limit 1`,
    [id],
  );
  if (!existing) throw new HttpError(404, 'ไม่พบช่วงเวลานี้');
  await assertPrimary(env, existing.patient_id, userId);

  const body = await readJson(request);
  const row = normalize(body, existing);

  if (row.is_active) await assertNoOverlap(env, existing.patient_id, row, id);

  const updated = await queryOne(
    env,
    `update public.ambience_profiles
        set name = $2, start_min = $3, end_min = $4, days = $5,
            led_brightness = $6, led_color = $7, volume = $8,
            wrist_brightness = $9, mute_amp = $10, is_active = $11
      where id = $1
      returning ${COLUMNS}`,
    [id, row.name, row.start_min, row.end_min, row.days, row.led_brightness,
      row.led_color, row.volume, row.wrist_brightness, row.mute_amp, row.is_active],
  );

  return json(200, { profile: updated });
});

/** DELETE /api/ambience?id=... */
export const onRequestDelete = route(async ({ request, env }) => {
  const { userId } = await authenticate(request, env);
  const url = new URL(request.url);
  const id = requireUuid(url.searchParams.get('id'), 'ต้องระบุ id ของช่วงเวลา');

  const existing = await queryOne(
    env,
    `select id, patient_id from public.ambience_profiles where id = $1 limit 1`,
    [id],
  );
  if (!existing) throw new HttpError(404, 'ไม่พบช่วงเวลานี้');
  await assertPrimary(env, existing.patient_id, userId);

  await queryOne(env, `delete from public.ambience_profiles where id = $1 returning id`, [id]);

  return json(200, { ok: true, id });
});
