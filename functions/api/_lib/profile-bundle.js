import { query, queryOne } from './db.js';

const TZ = 'Asia/Bangkok';

/**
 * One atomic configuration bundle for a patient, shared by the caregiver-facing
 * /api/device-profile (Clerk) and the firmware-facing /api/device-config
 * (per-device credentials).
 *
 * version is a hash of the content: firmware stores the bundle in NVS together
 * with version, and if it is unchanged on the next sync it skips the flash write.
 */
export async function buildProfileBundle(env, patientId) {
  const [schedules, ambience, routines, versionRow, nowRow] = await Promise.all([
    query(
      env,
      `select id, compart_no, label, to_char(time_of_day, 'HH24:MI') as at_time,
              days, is_active, alert_style, quiet_ok, escalate_after_min,
              oled_text, led_color, led_brightness, updated_at
         from public.med_schedules
        where patient_id = $1
        order by compart_no asc, time_of_day asc`,
      [patientId],
    ),
    query(
      env,
      `select id, name, start_min, end_min, days, led_brightness, led_color,
              volume, wrist_brightness, mute_amp, is_active, updated_at
         from public.ambience_profiles
        where patient_id = $1 and is_active = true
        order by start_min asc`,
      [patientId],
    ),
    query(
      env,
      `select code, label, to_char(at_time, 'HH24:MI') as at_time, days, sound, is_active
         from public.routines
        where patient_id = $1 and is_active = true
        order by at_time asc`,
      [patientId],
    ),
    queryOne(
      env,
      `select coalesce(md5(string_agg(x, '|' order by x)), 'empty') as version
         from (
           select 's' || id::text || extract(epoch from updated_at)::bigint::text as x
             from public.med_schedules where patient_id = $1
           union all
           select 'a' || id::text || extract(epoch from updated_at)::bigint::text
             from public.ambience_profiles where patient_id = $1
           union all
           select 'r' || id::text || extract(epoch from updated_at)::bigint::text
             from public.routines where patient_id = $1
         ) t`,
      [patientId],
    ),
    queryOne(
      env,
      `select to_char(now() at time zone '${TZ}', 'YYYY-MM-DD"T"HH24:MI:SS') as local_time,
              extract(dow from (now() at time zone '${TZ}'))::int as dow,
              extract(hour from (now() at time zone '${TZ}'))::int * 60
                + extract(minute from (now() at time zone '${TZ}'))::int as now_min`,
    ),
  ]);

  return {
    version: versionRow?.version || 'empty',
    patient_id: patientId,
    compartment_count: 6,
    timezone: TZ,
    local_time: nowRow?.local_time || null,
    dow: nowRow?.dow ?? 0,
    now_min: nowRow?.now_min ?? 0,
    schedules,
    ambience,
    routines,
  };
}
