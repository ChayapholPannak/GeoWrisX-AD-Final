-- =====================================================================
-- GeoWrisX AD V2 — Neon Postgres schema
-- Identity: Clerk user ids (`user_...`) stored as text.
-- Access:   every query runs inside Cloudflare Pages Functions with the
--           authenticated Clerk user id. There is no browser -> database
--           connection, so authorization lives in the API queries and in
--           approve_pillbox_request(). No Supabase RLS policies are used.
--
-- Run:      psql "$NEON_DATABASE_URL" -f db/schema.sql
-- Safe to re-run (idempotent).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- patients
create table if not exists public.patients (
  id            uuid primary key default gen_random_uuid(),
  owner_id      text not null,
  display_name  text not null,
  relationship  text,
  date_of_birth date,
  is_archived   boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

alter table public.patients
  add column if not exists relationship  text,
  add column if not exists date_of_birth date,
  add column if not exists is_archived   boolean not null default false,
  add column if not exists updated_at    timestamptz not null default now();

alter table public.patients drop constraint if exists patients_owner_id_check;
alter table public.patients
  add constraint patients_owner_id_check
  check (char_length(owner_id) between 1 and 64);

alter table public.patients drop constraint if exists patients_display_name_length_check;
alter table public.patients
  add constraint patients_display_name_length_check
  check (char_length(btrim(display_name)) between 2 and 100);

alter table public.patients drop constraint if exists patients_relationship_length_check;
alter table public.patients
  add constraint patients_relationship_length_check
  check (relationship is null or char_length(btrim(relationship)) <= 80);

alter table public.patients drop constraint if exists patients_date_of_birth_check;
alter table public.patients
  add constraint patients_date_of_birth_check
  check (date_of_birth is null or date_of_birth <= current_date);

-- ---------------------------------------------------------------- devices
create table if not exists public.devices (
  id              uuid primary key default gen_random_uuid(),
  patient_id      uuid not null references public.patients(id) on delete cascade,
  device_type     text not null check (device_type in ('wristband', 'pillbox', 'gateway')),
  device_name     text not null check (char_length(btrim(device_name)) between 1 and 120),
  status          text not null default 'unknown' check (status in ('online', 'offline', 'unknown')),
  battery_percent integer check (battery_percent between 0 and 100),
  last_seen_at    timestamptz,
  created_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------- alerts
create table if not exists public.alerts (
  id              uuid primary key default gen_random_uuid(),
  patient_id      uuid not null references public.patients(id) on delete cascade,
  device_id       uuid references public.devices(id) on delete set null,
  alert_type      text not null check (alert_type in ('GEOFENCE_EXIT', 'TAMPER', 'LOW_BATTERY', 'BLE_DISCONNECTED', 'PILL_NOT_TAKEN', 'OTHER')),
  severity        text not null default 'warning' check (severity in ('info', 'warning', 'critical')),
  message         text not null check (char_length(btrim(message)) between 1 and 300),
  occurred_at     timestamptz not null default now(),
  acknowledged_at timestamptz,
  -- Clerk user id (previously auth.users uuid in the Supabase build)
  acknowledged_by text
);

-- -------------------------------------------------------------- alerts
alter table public.alerts drop constraint if exists alerts_alert_type_check;
alter table public.alerts
  add constraint alerts_alert_type_check
  check (alert_type in (
    'GEOFENCE_EXIT', 'TAMPER', 'LOW_BATTERY', 'BLE_DISCONNECTED',
    'PILL_NOT_TAKEN', 'OTHER'
  ));

-- -------------------------------------------------------- pillbox approvals
create table if not exists public.pillbox_approvals (
  id             uuid primary key default gen_random_uuid(),
  patient_id     uuid not null references public.patients(id) on delete cascade,
  compartment_no integer not null check (compartment_no between 1 and 6),
  status         text not null default 'pending' check (status in ('pending', 'approved', 'expired', 'rejected')),
  -- Written only by the trusted device ingestion function after local BLE verification.
  ble_verified   boolean not null default false,
  requested_at   timestamptz not null default now(),
  expires_at     timestamptz not null default (now() + interval '60 seconds'),
  approved_at    timestamptz,
  approved_by    text
);

-- --------------------------------------------------------- device commands
create table if not exists public.device_commands (
  id             uuid primary key default gen_random_uuid(),
  patient_id     uuid not null references public.patients(id) on delete cascade,
  approval_id    uuid unique references public.pillbox_approvals(id) on delete cascade,
  command_type   text not null check (command_type in ('UNLOCK_COMPARTMENT')),
  compartment_no integer not null check (compartment_no between 1 and 6),
  status         text not null default 'queued' check (status in ('queued', 'sent', 'executed', 'failed', 'expired')),
  created_at     timestamptz not null default now(),
  expires_at     timestamptz not null
);

-- ------------------------------------------------------ caregiver profiles
create table if not exists public.caregiver_profiles (
  user_id                 text primary key,
  full_name               text not null check (char_length(btrim(full_name)) between 2 and 100),
  phone                   text,
  relationship_to_patient text,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  constraint caregiver_profiles_phone_length_check
    check (phone is null or char_length(btrim(phone)) <= 30),
  constraint caregiver_profiles_relationship_length_check
    check (relationship_to_patient is null or char_length(btrim(relationship_to_patient)) <= 80)
);

-- ----------------------------------------------------------- patient files
-- Metadata for objects stored in the Cloudflare R2 bucket bound as FILES.
create table if not exists public.patient_files (
  id           uuid primary key default gen_random_uuid(),
  patient_id   uuid not null references public.patients(id) on delete cascade,
  object_key   text not null unique,
  file_name    text not null check (char_length(file_name) between 1 and 200),
  content_type text not null default 'application/octet-stream',
  size_bytes   bigint not null check (size_bytes > 0),
  created_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------- indexes
create index if not exists patients_owner_created_idx
  on public.patients (owner_id, created_at desc);
create index if not exists patients_owner_archived_created_idx
  on public.patients (owner_id, is_archived, created_at desc);
create index if not exists devices_patient_id_idx
  on public.devices (patient_id);
create index if not exists alerts_patient_time_idx
  on public.alerts (patient_id, occurred_at desc);
create index if not exists approvals_patient_time_idx
  on public.pillbox_approvals (patient_id, requested_at desc);
create index if not exists commands_patient_time_idx
  on public.device_commands (patient_id, created_at desc);
create index if not exists patient_files_patient_time_idx
  on public.patient_files (patient_id, created_at desc);

-- ----------------------------------------------------------- updated_at
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists patients_set_updated_at on public.patients;
create trigger patients_set_updated_at
  before update on public.patients
  for each row execute function public.set_updated_at();

drop trigger if exists caregiver_profiles_set_updated_at on public.caregiver_profiles;
create trigger caregiver_profiles_set_updated_at
  before update on public.caregiver_profiles
  for each row execute function public.set_updated_at();

-- ================================================================
-- Caregiver sharing (multiple caregivers per patient)
-- patients.owner_id stays the *primary* caregiver; extra members live here.
-- ================================================================
create table if not exists public.caregiver_links (
  patient_id uuid not null references public.patients(id) on delete cascade,
  user_id    text not null,
  role       text not null default 'companion' check (role in ('primary', 'companion')),
  added_by   text,
  created_at timestamptz not null default now(),
  constraint caregiver_links_pk primary key (patient_id, user_id),
  constraint caregiver_links_user_check check (char_length(user_id) between 1 and 64)
);

-- Backfill: every existing owner becomes the primary member.
insert into public.caregiver_links (patient_id, user_id, role)
select p.id, p.owner_id, 'primary'
  from public.patients p
 where not exists (
   select 1 from public.caregiver_links cl
    where cl.patient_id = p.id and cl.user_id = p.owner_id
 );

create index if not exists caregiver_links_user_idx
  on public.caregiver_links (user_id);

-- Link-based invites: the primary caregiver shares a one-off URL; the invitee
-- must sign in with a Clerk account whose email matches exactly.
create table if not exists public.caregiver_invites (
  id         uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete cascade,
  email      text not null check (char_length(email) between 3 and 200),
  status     text not null default 'pending'
             check (status in ('pending', 'accepted', 'revoked', 'expired')),
  token      text not null unique default encode(gen_random_bytes(32), 'hex'),
  created_by text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_by text
);

create index if not exists caregiver_invites_email_idx
  on public.caregiver_invites (lower(email), status);

-- one live invite per patient + email (pending rows only)
create unique index if not exists caregiver_invites_pending_uniq
  on public.caregiver_invites (patient_id, lower(email))
  where status = 'pending';

-- =====================================================================
-- Atomic pillbox approval
-- Validates membership + pending state + non-expired request + BLE proof,
-- then queues a short-lived command. It does NOT actuate a physical lock.
-- Error codes are mapped to HTTP responses in functions/api/approve-pillbox.js.
-- =====================================================================
create or replace function public.approve_pillbox_request(
  p_request_id uuid,
  p_user_id    text
)
returns jsonb
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_request    public.pillbox_approvals%rowtype;
  v_command_id uuid;
begin
  if p_user_id is null or btrim(p_user_id) = '' then
    raise exception using message = 'REQUEST_NOT_FOUND', errcode = 'P0002';
  end if;

  select a.* into v_request
  from public.pillbox_approvals a
  join public.caregiver_links cl on cl.patient_id = a.patient_id
  where a.id = p_request_id
    and cl.user_id = p_user_id
  for update of a;

  if not found then
    raise exception using message = 'REQUEST_NOT_FOUND', errcode = 'P0002';
  end if;

  if v_request.status <> 'pending' then
    raise exception using message = 'REQUEST_NOT_PENDING', errcode = 'P0001';
  end if;

  if v_request.ble_verified is not true then
    raise exception using message = 'BLE_NOT_VERIFIED', errcode = 'P0001';
  end if;

  if v_request.expires_at <= now() then
    raise exception using message = 'REQUEST_EXPIRED', errcode = 'P0001';
  end if;

  update public.pillbox_approvals
     set status = 'approved',
         approved_at = now(),
         approved_by = p_user_id
   where id = v_request.id;

  insert into public.device_commands
    (patient_id, approval_id, command_type, compartment_no, status, expires_at)
  values
    (v_request.patient_id, v_request.id, 'UNLOCK_COMPARTMENT', v_request.compartment_no,
     'queued', least(v_request.expires_at, now() + interval '30 seconds'))
  returning id into v_command_id;

  return jsonb_build_object(
    'ok', true,
    'status', 'queued',
    'command_id', v_command_id
  );
end;
$$;

-- =====================================================================
-- Optional: register a device for a patient (replace the placeholders and
-- run once per prototype device, or use the SQL editor).
--
-- insert into public.devices (patient_id, device_type, device_name)
-- values ('<patient uuid>', 'wristband', 'Wristband A-01');
-- =====================================================================

-- =====================================================================
-- Phase P0 — tracking foundation (idempotent, additive only)
-- gps_points / geofences / sleep_nights / hr_samples / med_schedules /
-- med_intakes / user_prefs
-- =====================================================================

-- --------------------------------------------------- user prefs (P1 settings)
create table if not exists public.user_prefs (
  user_id    text primary key,
  prefs      jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint user_prefs_user_check check (char_length(user_id) between 1 and 64)
);
create index if not exists user_prefs_updated_idx
  on public.user_prefs (updated_at desc);

-- ---------------------------------------------------------------- gps points
create table if not exists public.gps_points (
  id          uuid primary key default gen_random_uuid(),
  patient_id  uuid not null references public.patients(id) on delete cascade,
  device_id   uuid references public.devices(id) on delete set null,
  lat         double precision not null check (lat between -90 and 90),
  lng         double precision not null check (lng between -180 and 180),
  acc_m       numeric(7,1),
  speed_kmh   numeric(6,1),
  recorded_at timestamptz not null,
  ingested_at timestamptz not null default now(),
  client_ref  text unique,
  constraint gps_point_recorded_recent_check
    check (recorded_at between (now() - interval '180 days') and (now() + interval '1 day'))
);
create index if not exists gps_points_patient_time_idx
  on public.gps_points (patient_id, recorded_at desc);

-- Retention job (functions/api/cron/gps-retention.js) deletes by time alone,
-- so it needs its own index instead of scanning the whole table.
create index if not exists gps_points_recorded_idx
  on public.gps_points (recorded_at);

-- ------------------------------------------------------------------ geofences
create table if not exists public.geofences (
  id          uuid primary key default gen_random_uuid(),
  patient_id  uuid not null references public.patients(id) on delete cascade,
  label       text not null check (char_length(btrim(label)) between 1 and 80),
  kind        text not null default 'circle' check (kind in ('circle','polygon')),
  center_lat  double precision check (center_lat between -90 and 90),
  center_lng  double precision check (center_lng between -180 and 180),
  radius_m    integer check (radius_m between 20 and 50000),
  polygon     jsonb,
  address     text,
  is_active   boolean not null default true,
  notify_all  boolean not null default true,
  created_by  text not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint geofences_created_by_check check (char_length(created_by) between 1 and 64),
  constraint geofence_shape_check check (
    (kind = 'circle'
      and center_lat is not null and center_lng is not null and radius_m is not null)
    or (kind = 'polygon'
      and polygon is not null and jsonb_array_length(polygon) between 3 and 64)
  )
);
create index if not exists geofences_patient_active_idx
  on public.geofences (patient_id, is_active);

drop trigger if exists geofences_set_updated_at on public.geofences;
create trigger geofences_set_updated_at
  before update on public.geofences
  for each row execute function public.set_updated_at();

-- --------------------------------------------------------------- sleep nights
create table if not exists public.sleep_nights (
  id            uuid primary key default gen_random_uuid(),
  patient_id    uuid not null references public.patients(id) on delete cascade,
  device_id     uuid references public.devices(id) on delete set null,
  night_date    date not null,
  asleep_at     timestamptz not null,
  woke_at       timestamptz not null,
  duration_min  integer not null check (duration_min between 0 and 1440),
  restless_min  integer not null default 0 check (restless_min between 0 and 1440),
  awake_min     integer not null default 0 check (awake_min between 0 and 1440),
  quality       text not null default 'unknown'
                check (quality in ('good','fair','poor','unknown')),
  client_ref    text unique,
  created_at    timestamptz not null default now(),
  constraint sleep_nights_window_check check (woke_at > asleep_at)
);
create index if not exists sleep_nights_patient_idx
  on public.sleep_nights (patient_id, night_date desc);
-- Retention job deletes by date alone.
create index if not exists sleep_nights_date_idx
  on public.sleep_nights (night_date);

-- ----------------------------------------------------------------- hr samples
create table if not exists public.hr_samples (
  id          uuid primary key default gen_random_uuid(),
  patient_id  uuid not null references public.patients(id) on delete cascade,
  device_id   uuid references public.devices(id) on delete set null,
  bpm         integer not null check (bpm between 30 and 200),
  spo2        integer check (spo2 between 50 and 100),
  recorded_at timestamptz not null,
  client_ref  text unique,
  constraint hr_sample_recorded_recent_check
    check (recorded_at between (now() - interval '90 days') and (now() + interval '1 day'))
);
create index if not exists hr_samples_patient_idx
  on public.hr_samples (patient_id, recorded_at desc);
-- Retention job deletes by time alone.
create index if not exists hr_samples_recorded_idx
  on public.hr_samples (recorded_at);

-- -------------------------------------------------------------- med schedules
create table if not exists public.med_schedules (
  id          uuid primary key default gen_random_uuid(),
  patient_id  uuid not null references public.patients(id) on delete cascade,
  label       text not null check (char_length(btrim(label)) between 1 and 120),
  time_of_day time not null,
  compart_no  smallint not null check (compart_no between 1 and 6),
  days        integer[] not null default '{0,1,2,3,4,5,6}',
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);
create index if not exists med_schedules_patient_idx
  on public.med_schedules (patient_id, is_active, time_of_day);

-- ----------------------------------------------------------------- med intakes
create table if not exists public.med_intakes (
  id          uuid primary key default gen_random_uuid(),
  patient_id  uuid not null references public.patients(id) on delete cascade,
  pillbox_id  uuid references public.devices(id) on delete set null,
  schedule_id uuid references public.med_schedules(id) on delete set null,
  compart_no  smallint not null check (compart_no between 1 and 6),
  action      text not null check (action in ('taken','missed','unscheduled')),
  weight_g    numeric(6,1),
  taken_at    timestamptz not null,
  client_ref  text unique,
  created_at  timestamptz not null default now(),
  constraint med_intake_taken_recent_check
    check (taken_at between (now() - interval '90 days') and (now() + interval '1 day'))
);
create index if not exists med_intakes_patient_idx
  on public.med_intakes (patient_id, taken_at desc);
-- Retention job deletes by time alone.
create index if not exists med_intakes_taken_idx
  on public.med_intakes (taken_at);

-- =====================================================================
-- Phase P4b — patient appointments (hospital visits, therapy, checkups).
-- Reminds caregivers upcoming visits ("ตารางนัดหมาย"). Additive only.
-- =====================================================================
create table if not exists public.patient_appointments (
  id          uuid primary key default gen_random_uuid(),
  patient_id  uuid not null references public.patients(id) on delete cascade,
  title       text not null check (char_length(btrim(title)) between 1 and 160),
  place       text not null check (char_length(btrim(place)) between 1 and 160),
  detail      text check (detail is null or char_length(detail) <= 400),
  occurs_at   timestamptz not null,
  status      text not null default 'scheduled'
              check (status in ('scheduled', 'done', 'canceled')),
  created_by  text not null,
  created_at  timestamptz not null default now(),
  constraint appointments_window_check
    check (occurs_at between (now() - interval '180 days') and (now() + interval '365 days')),
  constraint appointments_created_by_check check (char_length(created_by) between 1 and 64)
);
create index if not exists patient_appointments_patient_idx
  on public.patient_appointments (patient_id, occurs_at desc);

-- =====================================================================
-- Phase P5 — pillbox with six compartments, per-compartment alert style,
-- time-based light/sound profiles, routines, and Sundowning screening.
-- Additive and re-runnable.
-- =====================================================================

-- Widen the 1..3 checks. `create table if not exists` skips existing tables,
-- so the constraints have to be replaced explicitly.
alter table public.pillbox_approvals drop constraint if exists pillbox_approvals_compartment_no_check;
alter table public.pillbox_approvals add  constraint pillbox_approvals_compartment_no_check
  check (compartment_no between 1 and 6);

alter table public.device_commands drop constraint if exists device_commands_compartment_no_check;
alter table public.device_commands add  constraint device_commands_compartment_no_check
  check (compartment_no between 1 and 6);

alter table public.med_schedules drop constraint if exists med_schedules_compart_no_check;
alter table public.med_schedules add  constraint med_schedules_compart_no_check
  check (compart_no between 1 and 6);

alter table public.med_intakes drop constraint if exists med_intakes_compart_no_check;
alter table public.med_intakes add  constraint med_intakes_compart_no_check
  check (compart_no between 1 and 6);

-- ------------------------------------------------ per-compartment alert style
alter table public.med_schedules
  add column if not exists alert_style         jsonb    not null default '{}'::jsonb,
  add column if not exists quiet_ok            boolean  not null default false,
  add column if not exists escalate_after_min  smallint,
  add column if not exists oled_text           text,
  add column if not exists led_color           text     not null default '#FFB46B',
  add column if not exists led_brightness      smallint not null default 80;

alter table public.med_schedules drop constraint if exists med_schedules_alert_style_size;
alter table public.med_schedules add  constraint med_schedules_alert_style_size
  check (octet_length(alert_style::text) <= 1024);

alter table public.med_schedules drop constraint if exists med_schedules_escalate_check;
alter table public.med_schedules add  constraint med_schedules_escalate_check
  check (escalate_after_min is null or escalate_after_min between 0 and 120);

alter table public.med_schedules drop constraint if exists med_schedules_oled_text_check;
alter table public.med_schedules add  constraint med_schedules_oled_text_check
  check (oled_text is null or char_length(oled_text) <= 20);

alter table public.med_schedules drop constraint if exists med_schedules_led_color_check;
alter table public.med_schedules add  constraint med_schedules_led_color_check
  check (led_color ~ '^#[0-9A-Fa-f]{6}$');

alter table public.med_schedules drop constraint if exists med_schedules_led_brightness_check;
alter table public.med_schedules add  constraint med_schedules_led_brightness_check
  check (led_brightness between 0 and 100);

-- The device syncs on a version hash, so edits must bump a timestamp.
alter table public.med_schedules add column if not exists updated_at timestamptz not null default now();
drop trigger if exists med_schedules_set_updated_at on public.med_schedules;
create trigger med_schedules_set_updated_at
  before update on public.med_schedules
  for each row execute function public.set_updated_at();

-- --------------------------------------------------- new command types + payload
alter table public.device_commands add column if not exists payload jsonb not null default '{}'::jsonb;
alter table public.device_commands alter column compartment_no drop not null;

alter table public.device_commands drop constraint if exists device_commands_command_type_check;
alter table public.device_commands add  constraint device_commands_command_type_check
  check (command_type in ('UNLOCK_COMPARTMENT', 'PLAY_CALM_AUDIO', 'SET_AMBIENCE', 'TEST_ALERT'));

alter table public.device_commands drop constraint if exists device_commands_compartment_matches_type;
alter table public.device_commands add  constraint device_commands_compartment_matches_type
  -- Unlocking must name a compartment; a test alert may name one, other
  -- commands (ambience, calm audio) must not.
  check (
    (command_type <> 'UNLOCK_COMPARTMENT' or compartment_no is not null)
    and (compartment_no is null or command_type in ('UNLOCK_COMPARTMENT', 'TEST_ALERT'))
  );

alter table public.device_commands drop constraint if exists device_commands_payload_size;
alter table public.device_commands add  constraint device_commands_payload_size
  check (octet_length(payload::text) <= 2048);

-- ------------------------------------------------------- time-based ambience
create table if not exists public.ambience_profiles (
  id               uuid primary key default gen_random_uuid(),
  patient_id       uuid not null references public.patients(id) on delete cascade,
  name             text not null,
  start_min        smallint not null check (start_min between 0 and 1439),
  end_min          smallint not null check (end_min between 0 and 1439),
  days             smallint[] not null default '{0,1,2,3,4,5,6}',
  led_brightness   smallint not null default 25 check (led_brightness between 0 and 100),
  led_color        text not null default '#FFB46B',
  volume           smallint not null default 30 check (volume between 20 and 100),
  wrist_brightness smallint not null default 20 check (wrist_brightness between 0 and 100),
  mute_amp         boolean not null default false,
  is_active        boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint ambience_name_check check (char_length(btrim(name)) between 1 and 60),
  -- start = end would mean a zero-length window; overnight windows use
  -- start > end and are expanded by the API.
  constraint ambience_window_check check (start_min <> end_min),
  constraint ambience_days_check
    check (cardinality(days) > 0 and days <@ '{0,1,2,3,4,5,6}'::smallint[]),
  constraint ambience_color_check check (led_color ~ '^#[0-9A-Fa-f]{6}$')
);
create index if not exists ambience_profiles_patient_idx
  on public.ambience_profiles (patient_id, is_active);

drop trigger if exists ambience_profiles_set_updated_at on public.ambience_profiles;
create trigger ambience_profiles_set_updated_at
  before update on public.ambience_profiles
  for each row execute function public.set_updated_at();

-- ------------------------------------------------------------------- routines
create table if not exists public.routines (
  id          uuid primary key default gen_random_uuid(),
  patient_id  uuid not null references public.patients(id) on delete cascade,
  code        text not null check (code in ('wake','breakfast','lunch','dinner','bath','sleep','custom')),
  label       text not null,
  at_time     time not null,
  days        smallint[] not null default '{0,1,2,3,4,5,6}',
  sound       text not null default 'chime_soft'
              check (sound in ('chime_soft','bell','beep','pulse','none')),
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint routines_label_check check (char_length(btrim(label)) between 1 and 60),
  constraint routines_days_check
    check (cardinality(days) > 0 and days <@ '{0,1,2,3,4,5,6}'::smallint[]),
  unique (patient_id, code, at_time)
);
create index if not exists routines_patient_idx
  on public.routines (patient_id, at_time);

drop trigger if exists routines_set_updated_at on public.routines;
create trigger routines_set_updated_at
  before update on public.routines
  for each row execute function public.set_updated_at();

-- ------------------------------------------------ sundowning (behavioural screen)
create table if not exists public.sundowning_daily (
  patient_id  uuid not null references public.patients(id) on delete cascade,
  day         date not null,
  index_score smallint not null check (index_score between 0 and 100),
  flagged     boolean not null default false,
  breakdown   jsonb not null default '{}'::jsonb,
  computed_at timestamptz not null default now(),
  primary key (patient_id, day)
);

create table if not exists public.sundowning_diary (
  id          uuid primary key default gen_random_uuid(),
  patient_id  uuid not null references public.patients(id) on delete cascade,
  day         date not null,
  score       smallint not null check (score between 0 and 10),
  note        text,
  created_by  text not null,
  created_at  timestamptz not null default now(),
  unique (patient_id, day),
  constraint sundowning_diary_note_check
    check (note is null or char_length(note) <= 200),
  constraint sundowning_diary_created_by_check
    check (char_length(created_by) between 1 and 64)
);

-- Widened alert types used by the routine engine.
alter table public.alerts drop constraint if exists alerts_alert_type_check;
alter table public.alerts add  constraint alerts_alert_type_check
  check (alert_type in (
    'GEOFENCE_EXIT', 'TAMPER', 'LOW_BATTERY', 'BLE_DISCONNECTED',
    'PILL_NOT_TAKEN', 'ROUTINE_MISSED', 'SUNDOWNING_FLAG', 'OTHER'
  ));


-- =================================================== device registry (2026-12-18)
-- Per-device credentials so firmware can authenticate without a Clerk session.
-- Only the SHA-256 hash of the device secret is stored; the plaintext secret is
-- shown to the caregiver once at creation / rotation.
alter table public.devices
  add column if not exists device_key       text,
  add column if not exists secret_hash      text,
  add column if not exists firmware_version text,
  add column if not exists is_archived      boolean not null default false,
  add column if not exists paired_at        timestamptz,
  add column if not exists notes            text,
  add column if not exists updated_at       timestamptz not null default now();

alter table public.devices drop constraint if exists devices_device_key_check;
alter table public.devices add  constraint devices_device_key_check
  check (device_key is null or device_key ~ '^GW-[0-9A-F]{4}-[0-9A-F]{4}$');

alter table public.devices drop constraint if exists devices_secret_hash_check;
alter table public.devices add  constraint devices_secret_hash_check
  check (secret_hash is null or secret_hash ~ '^[0-9a-f]{64}$');

alter table public.devices drop constraint if exists devices_firmware_version_check;
alter table public.devices add  constraint devices_firmware_version_check
  check (firmware_version is null or char_length(firmware_version) <= 40);

alter table public.devices drop constraint if exists devices_notes_check;
alter table public.devices add  constraint devices_notes_check
  check (notes is null or char_length(notes) <= 300);

create unique index if not exists devices_device_key_uidx
  on public.devices (device_key) where device_key is not null;

-- Commands can target one specific device; legacy rows stay null and are
-- delivered to the first matching device of the patient that polls.
alter table public.device_commands
  add column if not exists device_id uuid references public.devices(id) on delete set null;
alter table public.device_commands add column if not exists acknowledged_at timestamptz;
alter table public.device_commands add column if not exists result text;

alter table public.device_commands drop constraint if exists device_commands_result_check;
alter table public.device_commands add  constraint device_commands_result_check
  check (result is null or char_length(result) <= 300);

create index if not exists device_commands_device_idx
  on public.device_commands (device_id, status, expires_at);
