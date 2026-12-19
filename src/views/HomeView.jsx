import { useEffect, useState } from 'react';
import {
  AlertTriangle, Battery, BellRing, CalendarCheck, CheckCircle2, ChevronRight,
  ClipboardList, Clock3, KeyRound, LockKeyhole, MapPinned, Moon, Pill, Plus, RefreshCw,
  ShieldCheck, Sun, UserPlus, Users, Watch, X,
} from 'lucide-react';
import { Badge, Button, Card, EmptyState, SkeletonBlock, StatusIndicator } from '../components/ui.jsx';
import { InstallAppCard } from '../components/InstallApp.jsx';
import { deviceTypeLabel, formatDate, formatShortDate, greetingLabel } from '../lib/format.js';

function ambienceWindowLength(profile) {
  return profile.start_min < profile.end_min
    ? profile.end_min - profile.start_min
    : 1440 - profile.start_min + profile.end_min;
}

function ambienceContainsNow(profile, nowMin, dow) {
  if (!(profile.days || []).includes(dow)) return false;
  if (profile.start_min < profile.end_min) {
    return nowMin >= profile.start_min && nowMin < profile.end_min;
  }
  return nowMin >= profile.start_min || nowMin < profile.end_min;
}

function AmbienceNowCard({ patientId, authedRequest, onOpen }) {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    if (!patientId) { setProfile(null); setLoading(false); return undefined; }
    setLoading(true);
    authedRequest('ambience', { query: { patient_id: patientId }, retries: 1 })
      .then((result) => {
        if (!active) return;
        const match = (result.profiles || [])
          .filter((item) => item.is_active && ambienceContainsNow(item, result.now_min ?? 0, result.now_dow ?? 0))
          .sort((a, b) => ambienceWindowLength(a) - ambienceWindowLength(b))[0] || null;
        setProfile(match);
      })
      .catch(() => { if (active) setProfile(null); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [authedRequest, patientId]);

  return (
    <Card className="flex flex-col justify-between gap-3">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--muted)]">
          <Moon size={16} className="text-[var(--accent)]" aria-hidden="true" />
          แสงและเสียงตอนนี้
        </span>
        {profile && <Badge tone="teal">กำลังใช้</Badge>}
      </div>
      <div>
        {loading ? (
          <SkeletonBlock className="h-10 rounded-lg" />
        ) : profile ? (
          <>
            <div className="truncate text-base font-bold text-[var(--text)]">{profile.name}</div>
            <div className="mt-1 text-[13px] text-[var(--muted)]">
              ไฟ {profile.led_brightness}% · เสียง {profile.volume}% · จอสายรัด {profile.wrist_brightness}%
            </div>
          </>
        ) : (
          <div className="text-sm text-[var(--muted)]">ยังไม่มีช่วงเวลาที่ทำงานตอนนี้</div>
        )}
      </div>
      <button
        type="button"
        onClick={onOpen}
        className="inline-flex min-h-10 w-fit items-center gap-1 text-sm font-semibold text-[var(--accent)] hover:underline"
      >
        ตั้งค่าแสงและเสียง <ChevronRight size={15} aria-hidden="true" />
      </button>
    </Card>
  );
}

function SundownMiniCard({ patientId, authedRequest, onOpen }) {
  const [today, setToday] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    if (!patientId) { setToday(null); setLoading(false); return undefined; }
    setLoading(true);
    authedRequest('sundowning', { query: { patient_id: patientId }, retries: 1 })
      .then((result) => { if (active) setToday(result.today || null); })
      .catch(() => { if (active) setToday(null); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [authedRequest, patientId]);

  const score = today?.score ?? 0;
  const tone = score >= 60 ? 'var(--negative)' : score >= 35 ? 'var(--warning)' : 'var(--positive)';
  const statusText = score >= 60 ? 'ควรเตรียมดูแล' : score >= 35 ? 'เริ่มผิดปกติ' : 'ปกติ';

  return (
    <Card className="flex flex-col justify-between gap-3">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--muted)]">
          <Sun size={16} className="text-[var(--accent)]" aria-hidden="true" />
          อาการช่วงเย็น–ค่ำวันนี้
        </span>
        {!loading && (
          <Badge tone={score >= 60 ? 'red' : score >= 35 ? 'amber' : 'green'}>
            {statusText}
          </Badge>
        )}
      </div>
      <div>
        {loading ? (
          <SkeletonBlock className="h-10 rounded-lg" />
        ) : (
          <>
            <div className="flex items-baseline gap-1.5">
              <span className="text-3xl font-bold tabular-nums" style={{ color: tone }}>{score}</span>
              <span className="text-sm text-[var(--muted)]">/ 100 คะแนน</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
              <div
                className="h-full rounded-full transition-[width] duration-300"
                style={{ width: `${Math.max(4, score)}%`, backgroundColor: tone }}
              />
            </div>
          </>
        )}
      </div>
      <button
        type="button"
        onClick={onOpen}
        className="inline-flex min-h-10 w-fit items-center gap-1 text-sm font-semibold text-[var(--accent)] hover:underline"
      >
        ดูรายละเอียดและบันทึกอาการ <ChevronRight size={15} aria-hidden="true" />
      </button>
    </Card>
  );
}

export default function HomeView({
  displayName,
  loading,
  refreshing,
  error,
  activePatients,
  focusPatient,
  selectedPatientId,
  onSelectPatient,
  devices,
  alerts,
  approvals,
  upcomingAppointments,
  pendingInvites,
  dismissedInvites,
  urlInviteToken,
  acceptingInviteId,
  approvingId,
  ackingId,
  isDesktop,
  authedRequest,
  onRefresh,
  onGoto,
  onAckAlert,
  onApprovePillbox,
  onAcceptInvite,
  onDismissUrlInvite,
  onDismissPendingInvite,
}) {
  const patientNames = new Map(activePatients.map((p) => [p.id, p.display_name]));
  const pendingApprovalList = approvals.filter((item) => item.status === 'pending');
  const unackedAlerts = alerts.filter((alert) => !alert.acknowledged_at);
  const criticalAlerts = unackedAlerts.filter((a) => a.severity === 'critical');
  const nextAppointment = upcomingAppointments[0] || null;
  const attentionCount = pendingApprovalList.length + unackedAlerts.length;

  const activeDevices = devices.filter((d) => !d.is_archived);
  const focusDevices = focusPatient
    ? activeDevices.filter((d) => d.patient_id === focusPatient.id)
    : activeDevices;
  const onlineFocusDevices = focusDevices.filter((d) => d.status === 'online').length;
  const totalOnlineDevices = activeDevices.filter((d) => d.status === 'online').length;

  const bannerState = criticalAlerts.length > 0
    ? 'is-critical'
    : attentionCount > 0
      ? 'is-attn'
      : 'is-ok';

  return (
    <div className="space-y-5">
      {/* 1. Calm Top Status Summary (Answers: "Is everything okay right now?") */}
      <section className={`gx-status-banner ${bannerState} p-5 sm:p-6`} aria-label="สรุปสถานะวันนี้">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="min-w-0">
            <p className="text-sm font-medium text-[var(--muted)]">
              {greetingLabel()} · คุณ{displayName}
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text)] sm:text-[1.75rem]">
              {loading
                ? 'กำลังตรวจสอบข้อมูลล่าสุด…'
                : attentionCount > 0
                  ? `มีเรื่องต้องดูแล ${attentionCount} เรื่อง`
                  : activePatients.length === 0
                    ? 'ยินดีต้อนรับสู่ GeoWrisX AD'
                    : 'วันนี้ทุกอย่างเรียบร้อย'}
            </h1>
            <p className="mt-1.5 text-[15px] leading-6 text-[var(--muted)]">
              {activePatients.length === 0
                ? 'เริ่มต้นด้วยการเพิ่มข้อมูลผู้ป่วยคนแรก เพื่อเปิดใช้งานแผนที่และกล่องยา'
                : `${focusPatient ? `กำลังดูข้อมูลของ ${focusPatient.display_name}` : ''} · อุปกรณ์เชื่อมต่ออยู่ ${totalOnlineDevices} จาก ${activeDevices.length} เครื่อง`}
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            {activePatients.length === 0 && !loading && (
              <Button variant="primary" onClick={() => onGoto('patients')}>
                <UserPlus size={17} aria-hidden="true" /> เพิ่มผู้ป่วยคนแรก
              </Button>
            )}
            <Button variant="secondary" onClick={onRefresh} loading={refreshing}>
              {!refreshing && <RefreshCw size={16} aria-hidden="true" />}
              อัปเดตข้อมูล
            </Button>
          </div>
        </div>

        {/* K PLUS style 4 Primary Quick Actions */}
        <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
          <button
            type="button"
            onClick={() => onGoto('track')}
            className="gx-card-interactive flex min-h-[72px] flex-col items-start justify-between rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-3.5 text-left"
          >
            <MapPinned size={22} className="text-[var(--accent)]" aria-hidden="true" />
            <span className="mt-2.5 text-[15px] font-bold text-[var(--text)]">ดูตำแหน่ง</span>
          </button>

          <button
            type="button"
            onClick={() => onGoto('meds')}
            className="gx-card-interactive relative flex min-h-[72px] flex-col items-start justify-between rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-3.5 text-left"
          >
            <div className="flex w-full items-center justify-between gap-1.5">
              <Pill size={22} className="shrink-0 text-[var(--accent)]" aria-hidden="true" />
              {pendingApprovalList.length > 0 && (
                <Badge tone="amber">{pendingApprovalList.length} รออนุมัติ</Badge>
              )}
            </div>
            <span className="mt-2.5 text-[15px] font-bold text-[var(--text)]">กล่องยา</span>
          </button>

          <button
            type="button"
            onClick={() => onGoto('appoint')}
            className="gx-card-interactive flex min-h-[72px] flex-col items-start justify-between rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-3.5 text-left"
          >
            <div className="flex w-full items-center justify-between gap-1.5">
              <CalendarCheck size={22} className="shrink-0 text-[var(--accent)]" aria-hidden="true" />
              {upcomingAppointments.length > 0 && (
                <Badge tone="teal">{upcomingAppointments.length} นัด</Badge>
              )}
            </div>
            <span className="mt-2.5 text-[15px] font-bold text-[var(--text)]">ตารางนัด</span>
          </button>

          <button
            type="button"
            onClick={() => onGoto('carelog')}
            className="gx-card-interactive flex min-h-[72px] flex-col items-start justify-between rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-3.5 text-left"
          >
            <ClipboardList size={22} className="text-[var(--accent)]" aria-hidden="true" />
            <span className="mt-2.5 text-[15px] font-bold text-[var(--text)]">บันทึกสุขภาพ</span>
          </button>
        </div>
      </section>

      {/* Error State */}
      {error && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-2xl border border-[var(--negative-border)] bg-[var(--negative-bg)] p-4 text-[var(--negative)] sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle size={20} className="mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <div className="font-bold">โหลดข้อมูลไม่สำเร็จ</div>
              <div className="mt-0.5 text-sm leading-6">{error}</div>
            </div>
          </div>
          <Button variant="primary" size="sm" onClick={onRefresh} loading={refreshing} className="shrink-0">
            ลองใหม่
          </Button>
        </div>
      )}

      {/* Pending Caregiver Invites */}
      {!loading && urlInviteToken && (
        <Card className="border-[var(--accent-soft)] bg-[var(--info-bg)]">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--bg-surface)] text-[var(--accent)]">
                <Users size={20} aria-hidden="true" />
              </span>
              <div>
                <div className="font-bold text-[var(--text)]">คุณได้รับคำเชิญให้ร่วมดูแลผู้ป่วย</div>
                <div className="mt-0.5 text-sm text-[var(--muted)]">
                  กดยอมรับเพื่อเข้าถึงข้อมูลและช่วยดูแลร่วมกับครอบครัว
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="primary"
                size="sm"
                loading={acceptingInviteId === urlInviteToken}
                onClick={() => onAcceptInvite(urlInviteToken)}
              >
                <CheckCircle2 size={16} aria-hidden="true" /> ยอมรับคำเชิญ
              </Button>
              <button
                type="button"
                onClick={onDismissUrlInvite}
                aria-label="ซ่อนคำเชิญนี้"
                className="grid h-10 w-10 place-items-center rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--muted)] hover:text-[var(--text)]"
              >
                <X size={17} />
              </button>
            </div>
          </div>
        </Card>
      )}

      {!loading && pendingInvites.filter((item) => !dismissedInvites.includes(item.invite_id)).map((item) => (
        <Card key={item.invite_id} className="border-[var(--accent-soft)] bg-[var(--info-bg)]">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="font-bold text-[var(--text)]">คำเชิญร่วมดูแล “{item.display_name}”</div>
              <div className="mt-0.5 text-sm text-[var(--muted)]">
                อีเมล {item.email} · หมดอายุ {formatShortDate(item.expires_at)}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="primary"
                size="sm"
                loading={acceptingInviteId === item.token}
                onClick={() => onAcceptInvite(item.token)}
              >
                <CheckCircle2 size={16} aria-hidden="true" /> ยอมรับ
              </Button>
              <button
                type="button"
                onClick={() => onDismissPendingInvite(item.invite_id)}
                aria-label={`ซ่อนคำเชิญดูแล ${item.display_name}`}
                className="grid h-10 w-10 place-items-center rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--muted)]"
              >
                <X size={17} />
              </button>
            </div>
          </div>
        </Card>
      ))}

      {/* Patient Selection (only when multiple patients exist) */}
      {activePatients.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar" role="group" aria-label="เลือกผู้ป่วยที่ต้องการดู">
          {activePatients.map((patient) => {
            const active = focusPatient?.id === patient.id;
            return (
              <button
                key={patient.id}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectPatient(patient.id)}
                className={`inline-flex min-h-12 shrink-0 items-center gap-2.5 rounded-full border px-4 py-1.5 text-[15px] font-semibold transition ${
                  active
                    ? 'border-[var(--accent)] bg-[var(--bg-active)] text-[var(--accent-strong)] dark:text-[var(--accent)]'
                    : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--muted)] hover:border-[var(--control)] hover:text-[var(--text)]'
                }`}
              >
                <span className="grid h-7 w-7 place-items-center rounded-full bg-[var(--accent)] text-xs font-bold text-[var(--on-accent)]" aria-hidden="true">
                  {patient.display_name.slice(0, 1)}
                </span>
                <span>{patient.display_name}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Desktop 2-column workspace / Mobile single-column feed */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="min-w-0 space-y-5">
          {/* Attention Queue */}
          <Card aria-label="เรื่องที่ต้องดูแลตอนนี้">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <h2 className="text-lg font-bold text-[var(--text)]">ต้องดูแลตอนนี้</h2>
                {attentionCount > 0 && <Badge tone="red">{attentionCount}</Badge>}
              </div>
              <button
                type="button"
                onClick={() => onGoto('alerts')}
                className="inline-flex min-h-10 items-center gap-1 rounded-xl px-2.5 text-sm font-semibold text-[var(--accent)] hover:bg-[var(--bg-active)]"
              >
                ดูทั้งหมด <ChevronRight size={15} aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 space-y-2.5">
              {loading ? (
                <>
                  <SkeletonBlock className="h-16 rounded-xl" />
                  <SkeletonBlock className="h-16 rounded-xl" />
                </>
              ) : attentionCount === 0 && !nextAppointment ? (
                <div className="flex items-center gap-3.5 rounded-xl border border-[var(--positive-border)] bg-[var(--positive-bg)] p-4">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--bg-surface)] text-[var(--positive)]">
                    <CheckCircle2 size={20} aria-hidden="true" />
                  </span>
                  <div>
                    <div className="text-[15px] font-bold text-[var(--text)]">ไม่มีเรื่องเร่งด่วนค้างอยู่</div>
                    <div className="text-sm text-[var(--muted)]">หากมีการแจ้งเตือนหรือคำขอเปิดกล่องยา จะแสดงให้เห็นทันทีที่นี่</div>
                  </div>
                </div>
              ) : (
                <>
                  {pendingApprovalList.slice(0, 3).map((request) => {
                    const canApprove = request.ble_verified && new Date(request.expires_at).getTime() > Date.now();
                    return (
                      <div
                        key={request.id}
                        className="flex flex-col gap-3 rounded-xl border border-[var(--warning-border)] bg-[var(--warning-bg)] p-3.5 sm:flex-row sm:items-center"
                      >
                        <div className="flex min-w-0 flex-1 items-start gap-3">
                          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--bg-surface)] text-[var(--warning)]">
                            <LockKeyhole size={19} aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-[15px] font-bold text-[var(--text)]">
                              ขอเปิดกล่องยา ช่อง {request.compartment_no}
                            </div>
                            <div className="mt-0.5 text-sm text-[var(--muted)]">
                              {patientNames.get(request.patient_id) || 'ผู้ป่วย'} · {canApprove ? 'ยืนยันว่าอยู่ใกล้กล่องยาแล้ว' : 'ยังไม่พบสัญญาณใกล้กล่องยา'}
                            </div>
                          </div>
                        </div>
                        <Button
                          variant="primary"
                          size="sm"
                          disabled={!canApprove}
                          loading={approvingId === request.id}
                          onClick={() => onApprovePillbox(request.id)}
                          className="w-full sm:w-auto"
                        >
                          <CheckCircle2 size={16} aria-hidden="true" /> อนุมัติเปิดช่อง
                        </Button>
                      </div>
                    );
                  })}

                  {unackedAlerts.slice(0, 3).map((alert) => {
                    const isCritical = alert.severity === 'critical';
                    return (
                      <div
                        key={alert.id}
                        className={`flex flex-col gap-3 rounded-xl border p-3.5 sm:flex-row sm:items-center ${
                          isCritical
                            ? 'border-[var(--negative-border)] bg-[var(--negative-bg)]'
                            : 'border-[var(--warning-border)] bg-[var(--warning-bg)]'
                        }`}
                      >
                        <div className="flex min-w-0 flex-1 items-start gap-3">
                          <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--bg-surface)] ${isCritical ? 'text-[var(--negative)]' : 'text-[var(--warning)]'}`}>
                            <AlertTriangle size={19} aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-[15px] font-bold text-[var(--text)]">{alert.message}</div>
                            <div className="mt-0.5 text-sm text-[var(--muted)]">
                              {patientNames.get(alert.patient_id) || 'ผู้ป่วย'} · {formatDate(alert.occurred_at)}
                            </div>
                          </div>
                        </div>
                        <Button
                          variant="secondary"
                          size="sm"
                          loading={ackingId === alert.id}
                          onClick={() => onAckAlert(alert.id)}
                          className="w-full shrink-0 sm:w-auto"
                        >
                          <CheckCircle2 size={16} aria-hidden="true" /> รับทราบ
                        </Button>
                      </div>
                    );
                  })}

                  {nextAppointment && (
                    <div className="flex flex-col gap-3 rounded-xl border border-[var(--info-border)] bg-[var(--info-bg)] p-3.5 sm:flex-row sm:items-center">
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--bg-surface)] text-[var(--accent)]">
                          <CalendarCheck size={19} aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-[15px] font-bold text-[var(--text)]">
                            นัดหมายถัดไป · {nextAppointment.title}
                          </div>
                          <div className="mt-0.5 truncate text-sm text-[var(--muted)]">
                            {nextAppointment.place} · {formatDate(nextAppointment.occurs_at)}
                          </div>
                        </div>
                      </div>
                      <Button variant="secondary" size="sm" onClick={() => onGoto('appoint')} className="w-full shrink-0 sm:w-auto">
                        ดูรายละเอียด
                      </Button>
                    </div>
                  )}
                </>
              )}
            </div>
          </Card>

          {/* Focused Patient & Device Overview (Concise, no cluttered inline forms) */}
          <Card aria-label="ผู้ป่วยที่กำลังดูแล">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <h2 className="text-lg font-bold text-[var(--text)]">
                  ผู้ป่วยและอุปกรณ์
                </h2>
                {activePatients.length > 0 && <Badge tone="slate">{activePatients.length} คน</Badge>}
              </div>
              <button
                type="button"
                onClick={() => onGoto('patients')}
                className="inline-flex min-h-10 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-2.5 text-sm font-semibold text-[var(--accent)] hover:bg-[var(--bg-active)]"
              >
                จัดการ <ChevronRight size={15} aria-hidden="true" />
              </button>
            </div>

            {loading ? (
              <SkeletonBlock className="mt-4 h-28 rounded-xl" />
            ) : !focusPatient ? (
              <div className="mt-4">
                <EmptyState
                  icon={Users}
                  title="ยังไม่มีรายชื่อผู้ป่วย"
                  text="เพิ่มผู้ป่วยเพื่อเริ่มเชื่อมต่อกำไลข้อมือ กล่องยา และพื้นที่ปลอดภัย"
                  action={
                    <Button variant="primary" onClick={() => onGoto('patients')}>
                      <Plus size={16} aria-hidden="true" /> เพิ่มผู้ป่วยใหม่
                    </Button>
                  }
                />
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--rule)] bg-[var(--bg-subtle)]/50 p-3.5">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[var(--accent)] text-lg font-bold text-[var(--on-accent)]" aria-hidden="true">
                      {focusPatient.display_name.slice(0, 1)}
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-base font-bold text-[var(--text)]">{focusPatient.display_name}</div>
                      <div className="text-sm text-[var(--muted)]">
                        {focusPatient.relationship ? `${focusPatient.relationship} · ` : ''}
                        อุปกรณ์เชื่อมต่อ {onlineFocusDevices}/{focusDevices.length} เครื่อง
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        onSelectPatient(focusPatient.id);
                        onGoto('settings');
                      }}
                    >
                      <KeyRound size={15} aria-hidden="true" /> อุปกรณ์
                    </Button>
                    <Button variant="tonal" size="sm" onClick={() => onGoto('patients')}>
                      ดูโปรไฟล์
                    </Button>
                  </div>
                </div>

                {focusDevices.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[var(--border)] p-4 text-sm text-[var(--muted)]">
                    ยังไม่มีกำไลหรือกล่องยาผูกกับผู้ป่วยรายนี้
                  </div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {focusDevices.map((device) => (
                      <div
                        key={device.id}
                        className="rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-3.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="truncate text-[15px] font-bold text-[var(--text)]">{device.device_name}</div>
                            <div className="text-xs text-[var(--muted)]">{deviceTypeLabel(device.device_type)}</div>
                          </div>
                          <StatusIndicator status={device.status} />
                        </div>
                        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--muted)]">
                          <span className="inline-flex items-center gap-1">
                            <Battery size={14} aria-hidden="true" />
                            {device.battery_percent == null ? 'ไม่มีข้อมูลแบต' : `แบต ${device.battery_percent}%`}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock3 size={13} aria-hidden="true" />
                            {device.last_seen_at ? formatShortDate(device.last_seen_at) : 'ยังไม่เคยเชื่อมต่อ'}
                          </span>
                        </div>
                        {!device.device_key && (
                          <div className="mt-2 rounded-lg border border-[var(--warning-border)] bg-[var(--warning-bg)] px-2.5 py-1.5 text-xs font-medium text-[var(--warning)]">
                            ยังไม่มีรหัสเชื่อมต่อ — สร้างได้ที่หน้าตั้งค่า › อุปกรณ์และรหัสเชื่อมต่อ
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </Card>

          {!isDesktop && focusPatient && (
            <div className="grid gap-4 sm:grid-cols-2">
              <AmbienceNowCard
                patientId={selectedPatientId}
                authedRequest={authedRequest}
                onOpen={() => onGoto('ambience')}
              />
              <SundownMiniCard
                patientId={selectedPatientId}
                authedRequest={authedRequest}
                onOpen={() => onGoto('sundown')}
              />
            </div>
          )}

          <InstallAppCard />
        </div>

        {/* Desktop Contextual Rail */}
        {isDesktop && (
          <aside className="space-y-4 lg:sticky lg:top-20" aria-label="ข้อมูลเสริมและทางลัด">
            <AmbienceNowCard
              patientId={selectedPatientId}
              authedRequest={authedRequest}
              onOpen={() => onGoto('ambience')}
            />
            <SundownMiniCard
              patientId={selectedPatientId}
              authedRequest={authedRequest}
              onOpen={() => onGoto('sundown')}
            />
            <Card>
              <h2 className="text-sm font-bold text-[var(--text)]">เครื่องมือดูแลเพิ่มเติม</h2>
              <div className="mt-2.5 flex flex-col gap-1">
                {[
                  ['routines', Clock3, 'กิจวัตรประจำวัน'],
                  ['ambience', Moon, 'แสงและเสียงตามเวลา'],
                  ['sundown', Sun, 'ประเมินอาการช่วงเย็น–ค่ำ'],
                  ['patients', Users, 'จัดการผู้ป่วยและทีมผู้ดูแล'],
                ].map(([target, Icon, label]) => (
                  <button
                    key={target}
                    type="button"
                    onClick={() => onGoto(target)}
                    className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold text-[var(--text)] transition hover:bg-[var(--bg-subtle)]"
                  >
                    <Icon size={17} className="shrink-0 text-[var(--accent)]" aria-hidden="true" />
                    <span className="flex-1">{label}</span>
                    <ChevronRight size={15} className="text-[var(--muted)]" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </Card>
          </aside>
        )}
      </div>

      <footer className="flex flex-col gap-1 border-t border-[var(--rule)] pt-5 text-[13px] text-[var(--muted)] sm:flex-row sm:items-center sm:justify-between">
        <span>GeoWrisX AD · ระบบต้นแบบเพื่อการวิจัย R&amp;D / OCOP</span>
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck size={14} aria-hidden="true" /> ยังไม่ใช่อุปกรณ์การแพทย์ที่ผ่านการรับรอง
        </span>
      </footer>
    </div>
  );
}
