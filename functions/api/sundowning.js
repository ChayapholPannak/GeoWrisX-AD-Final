import { authenticate } from './_lib/auth.js';
import { query, queryOne } from './_lib/db.js';
import { assertMember } from './_lib/access.js';
import { HttpError, json, readJson, requireUuid, route } from './_lib/http.js';

/**
 * Sundowning screening (คัดกรองอาการกระสับกระส่ายช่วงเย็น–ค่ำ).
 *
 * This is NOT a diagnosis and NOT a fixed cut-off: every patient is compared
 * with their own previous fortnight. Each component scores
 *   points = weight × clamp(value / reference, 0, 1)
 * where reference = max(floor, 1.5 × the patient's baseline). A patient who
 * never leaves the safe zone is therefore not "low risk" by accident — the
 * baseline is what makes the number meaningful.
 *
 * Signals today come from event tables that already exist. Wrist motion
 * (BMI270) reaches the server as GEOFENCE_EXIT / TAMPER / pillbox requests
 * until the firmware sends an explicit activity summary.
 */

const TZ = 'Asia/Bangkok';

const COMPONENTS = [
  { key: 'exits', label: 'ออกนอกพื้นที่ช่วงเย็น', weight: 25, floor: 2 },
  { key: 'tamper', label: 'ถอดสายรัด', weight: 15, floor: 1 },
  { key: 'requests', label: 'เปิดช่องยาซ้ำ', weight: 15, floor: 3 },
  { key: 'missed', label: 'ยาที่พลาด', weight: 15, floor: 2 },
  { key: 'sleep', label: 'การนอนผิดปกติ', weight: 20, floor: 1 },
  { key: 'diary', label: 'ผู้ดูแลรายงาน', weight: 10, floor: 4 },
];

const DISCLAIMER = 'คะแนนนี้เป็นการคัดกรองเชิงพฤติกรรม ไม่ใช่การวินิจฉัยทางการแพทย์';

function clamp01(n) {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

function mean(values) {
  if (!values.length) return 0;
  return values.reduce((sum, n) => sum + n, 0) / values.length;
}

/** Build the per-day signal table (28 days: 14 to score + 14 of baseline). */
async function loadSignals(env, patientId) {
  return query(
    env,
    `with days as (
       select ((now() at time zone '${TZ}')::date - n) as day
         from generate_series(0, 27) n
     )
     select to_char(d.day, 'YYYY-MM-DD') as day,
       (select count(*)::int from public.alerts a
         where a.patient_id = $1 and a.alert_type = 'GEOFENCE_EXIT'
           and (a.occurred_at at time zone '${TZ}')::date = d.day
           and extract(hour from (a.occurred_at at time zone '${TZ}')) between 15 and 22) as exits,
       (select count(*)::int from public.alerts a
         where a.patient_id = $1 and a.alert_type = 'TAMPER'
           and (a.occurred_at at time zone '${TZ}')::date = d.day) as tamper,
       (select count(*)::int from public.pillbox_approvals p
         where p.patient_id = $1
           and (p.requested_at at time zone '${TZ}')::date = d.day
           and extract(hour from (p.requested_at at time zone '${TZ}')) between 15 and 22) as requests,
       (select count(*)::int from public.med_intakes m
         where m.patient_id = $1 and m.action = 'missed'
           and (m.taken_at at time zone '${TZ}')::date = d.day) as missed,
       (select coalesce(
                 greatest(0, extract(hour from (s.asleep_at at time zone '${TZ}'))::int - 21)
                 + (s.awake_min / 60.0), 0)
          from public.sleep_nights s
         where s.patient_id = $1 and s.night_date = d.day
         limit 1) as sleep,
       (select coalesce(dd.score, 0)
          from public.sundowning_diary dd
         where dd.patient_id = $1 and dd.day = d.day
         limit 1) as diary
       from days d
      order by d.day desc`,
    [patientId],
  );
}

function scoreDay(row, baseline) {
  const breakdown = {};
  let total = 0;

  for (const component of COMPONENTS) {
    const value = Number(row[component.key] || 0);
    const reference = Math.max(component.floor, baseline[component.key] * 1.5);
    const points = Math.round(component.weight * clamp01(value / reference));
    total += points;
    breakdown[component.key] = {
      label: component.label,
      value,
      points,
      max: component.weight,
    };
  }

  return { score: Math.max(0, Math.min(100, total)), breakdown };
}

/** GET /api/sundowning?patient_id=... — score for tonight + 14-day history. */
export const onRequestGet = route(async ({ request, env }) => {
  const { userId } = await authenticate(request, env);
  const url = new URL(request.url);
  const patientId = requireUuid(url.searchParams.get('patient_id'), 'ต้องระบุ patient_id ให้ถูกต้อง');
  await assertMember(env, patientId, userId);

  const signals = await loadSignals(env, patientId);

  // Rows 14..27 are the baseline fortnight; rows 0..13 are the two weeks shown.
  const baselineRows = signals.slice(14);
  const baseline = {};
  for (const component of COMPONENTS) {
    baseline[component.key] = mean(baselineRows.map((row) => Number(row[component.key] || 0)));
  }

  const days = signals.slice(0, 14).map((row) => {
    const scored = scoreDay(row, baseline);
    return { day: row.day, ...scored };
  });

  const recent = days.slice(0, 3).filter((day) => day.score >= 60).length;
  const flagged = recent >= 2; // 2 of the last 3 nights
  const today = days[0] || null;

  if (today) {
    await query(
      env,
      `insert into public.sundowning_daily (patient_id, day, index_score, flagged, breakdown)
       values ($1, $2::date, $3, $4, $5::jsonb)
       on conflict (patient_id, day) do update
         set index_score = excluded.index_score,
             flagged = excluded.flagged,
             breakdown = excluded.breakdown,
             computed_at = now()`,
      [patientId, today.day, today.score, flagged, JSON.stringify(today.breakdown)],
    );
  }

  const diaryRows = await query(
    env,
    `select to_char(day, 'YYYY-MM-DD') as day, score, note
       from public.sundowning_diary
      where patient_id = $1
      order by day desc
      limit 14`,
    [patientId],
  );

  return json(200, {
    today: today ? { ...today, flagged } : null,
    days: days.slice().reverse(), // oldest → newest for the chart
    flagged,
    baseline,
    diary: diaryRows,
    disclaimer: DISCLAIMER,
  });
});

/** POST /api/sundowning — caregiver diary score 0–10 (upsert per day). */
export const onRequestPost = route(async ({ request, env }) => {
  const { userId } = await authenticate(request, env);
  const body = await readJson(request);

  const patientId = requireUuid(body.patient_id, 'ต้องระบุ patient_id ให้ถูกต้อง');
  await assertMember(env, patientId, userId);

  const score = Number(body.score);
  if (!Number.isInteger(score) || score < 0 || score > 10) {
    throw new HttpError(400, 'คะแนนต้องเป็นจำนวนเต็ม 0–10');
  }

  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 200) : null;

  const dayRow = await queryOne(
    env,
    `select to_char((now() at time zone '${TZ}')::date, 'YYYY-MM-DD') as day`,
  );

  const saved = await queryOne(
    env,
    `insert into public.sundowning_diary (patient_id, day, score, note, created_by)
     values ($1, $2::date, $3, $4, $5)
     on conflict (patient_id, day) do update
       set score = excluded.score,
           note = excluded.note,
           created_by = excluded.created_by,
           created_at = now()
     returning to_char(day, 'YYYY-MM-DD') as day, score, note`,
    [patientId, dayRow.day, score, note, userId],
  );

  return json(200, { diary: saved, day: dayRow.day });
});
