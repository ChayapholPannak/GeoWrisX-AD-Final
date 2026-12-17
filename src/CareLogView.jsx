import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2, Clock, Download, HeartPulse, Moon, Plus, RefreshCw, Trash2, XCircle,
} from 'lucide-react';
import {
  Badge, Button, Card, ConfirmDialog, EmptyState, Field, PatientPicker, SkeletonBlock, ViewHeader, inputClass,
} from './components/ui.jsx';
import { formatDate } from './lib/format.js';

const ACTION_BADGE = {
  taken: { text: 'รับประทานแล้ว', tone: 'green' },
  missed: { text: 'ไม่ได้ทาน', tone: 'red' },
  unscheduled: { text: 'เปิดนอกเวลา', tone: 'amber' },
};

const QUALITY_TEXT = { good: 'หลับสบาย', fair: 'ปานกลาง', poor: 'หลับไม่ค่อยดี', unknown: 'ไม่ระบุ' };
const DAY_LABELS = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];

function hhmm(mins) {
  if (mins == null) return '—';
  return `${Math.floor(mins / 60)} ชม. ${mins % 60} นาที`;
}

function timeText(value) {
  if (!value) return '';
  return String(value).slice(0, 5);
}

export default function CareLogView({
  patients,
  patientId: propPatientId,
  onPatientChange,
  viewerUserId,
  showHr = true,
  showSleep = true,
  authedRequest,
  authedDownload,
  onNotice,
  onBack,
}) {
  const activePatients = useMemo(() => patients.filter((p) => !p.is_archived), [patients]);
  const [localPatientId, setLocalPatientId] = useState(activePatients[0]?.id || '');
  const patientId = propPatientId || localPatientId;
  const setPatientId = onPatientChange || setLocalPatientId;

  const [log, setLog] = useState(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);

  const current = activePatients.find((p) => p.id === patientId);
  const canManage = Boolean(current) && current.owner_id === viewerUserId;

  useEffect(() => {
    if (!activePatients.length) return;
    if (patientId && activePatients.some((p) => p.id === patientId)) return;
    setPatientId(activePatients[0].id);
  }, [patientId, activePatients, setPatientId]);

  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState({ label: '', time_of_day: '08:00', compart_no: 1, days: [0, 1, 2, 3, 4, 5, 6] });
  const [savingSch, setSavingSch] = useState(false);

  const [reportDays, setReportDays] = useState(7);
  const [downloading, setDownloading] = useState('');

  async function downloadReport(kind) {
    if (!patientId) return;
    setDownloading(kind);
    try {
      const { blob, filename } = await authedDownload('report', {
        query: { patient_id: patientId, days: reportDays, kind },
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      onNotice({ kind: 'success', text: `ดาวน์โหลดรายงาน ${reportDays} วันเรียบร้อยแล้ว` });
    } catch (e) {
      onNotice({ kind: 'error', text: e.message || 'ดาวน์โหลดรายงานไม่สำเร็จ' });
    } finally {
      setDownloading('');
    }
  }

  const loadLog = useCallback(async () => {
    if (!patientId) return;
    setLoading(true);
    try {
      const result = await authedRequest('care-log', { query: { patient_id: patientId } });
      setLog(result);
    } catch (e) {
      onNotice({ kind: 'error', text: e.message || 'โหลดบันทึกสุขภาพไม่สำเร็จ' });
    } finally {
      setLoading(false);
    }
  }, [authedRequest, patientId, onNotice]);

  useEffect(() => {
    setLog(null);
    loadLog();
  }, [loadLog]);

  useEffect(() => {
    if (!patientId) return undefined;
    const timer = setInterval(() => { loadLog(); }, 60000);
    return () => clearInterval(timer);
  }, [loadLog, patientId]);

  async function createSchedule(e) {
    e.preventDefault();
    setSavingSch(true);
    try {
      await authedRequest('med-schedules', { method: 'POST', body: { patient_id: patientId, ...form } });
      setFormOpen(false);
      setForm({ label: '', time_of_day: '08:00', compart_no: 1, days: [0, 1, 2, 3, 4, 5, 6] });
      onNotice({ kind: 'success', text: 'เพิ่มเวลายาแล้ว ระบบจะเตือนเมื่อเลยเวลา 60 นาทีแล้วยังไม่ได้ทาน' });
      loadLog();
    } catch (err) {
      onNotice({ kind: 'error', text: err.message || 'บันทึกเวลายาไม่สำเร็จ' });
    } finally {
      setSavingSch(false);
    }
  }

  async function patchSchedule(id, patch) {
    setBusy(id);
    try {
      await authedRequest('med-schedules', { method: 'PATCH', query: { id }, body: patch });
      loadLog();
    } catch (e) {
      onNotice({ kind: 'error', text: e.message || 'แก้ไขไม่สำเร็จ' });
    } finally {
      setBusy('');
    }
  }

  async function confirmDeleteSchedule() {
    if (!deleteTarget) return;
    setBusy(deleteTarget.id);
    try {
      await authedRequest('med-schedules', { method: 'DELETE', query: { id: deleteTarget.id } });
      setDeleteTarget(null);
      onNotice({ kind: 'success', text: 'ลบเวลายาแล้ว' });
      loadLog();
    } catch (e) {
      onNotice({ kind: 'error', text: e.message || 'ลบไม่สำเร็จ' });
    } finally {
      setBusy('');
    }
  }

  if (activePatients.length === 0) {
    return (
      <div className="space-y-5">
        <ViewHeader title="บันทึกสุขภาพ" subtitle="ติดตามการนอน ชีพจร และประวัติการรับประทานยา" onBack={onBack} />
        <EmptyState
          icon={Clock}
          title="ยังไม่มีรายชื่อผู้ป่วย"
          text="เพิ่มผู้ป่วยในหน้า “ผู้ป่วยและทีม” ก่อน แล้วหน้านี้จะพร้อมแสดงข้อมูลสุขภาพ"
        />
      </div>
    );
  }

  const summary = log?.summary || {};
  const schedules = log?.schedules || [];
  const intakes = log?.intakes || [];

  return (
    <div className="space-y-5">
      <ViewHeader
        title="บันทึกสุขภาพและประวัติการทานยา"
        subtitle={`สรุปข้อมูลใน ${log?.window_days || 7} วันล่าสุด พร้อมส่งออกรายงานสำหรับพบแพทย์`}
        onBack={onBack}
      >
        <PatientPicker patients={patients} value={patientId} onChange={setPatientId} />
        <Button variant="secondary" onClick={loadLog} loading={loading}>
          {!loading && <RefreshCw size={15} aria-hidden="true" />} รีเฟรช
        </Button>
      </ViewHeader>

      {/* Export Controls */}
      <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="text-sm font-bold text-[var(--text)]">ส่งออกรายงานสุขภาพ (CSV)</div>
          <div className="text-xs text-[var(--muted)]">นำไปเปิดใน Excel หรือส่งให้แพทย์ดูประกอบการรักษาได้</div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={reportDays}
            onChange={(e) => setReportDays(Number(e.target.value))}
            aria-label="จำนวนวันของรายงาน"
            className="min-h-10 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-sm font-semibold text-[var(--text)]"
          >
            {[7, 14, 30].map((d) => <option key={d} value={d}>{d} วันล่าสุด</option>)}
          </select>
          <Button variant="secondary" size="sm" loading={downloading === 'summary'} onClick={() => downloadReport('summary')}>
            <Download size={14} aria-hidden="true" /> สรุปรายวัน
          </Button>
          <Button variant="secondary" size="sm" loading={downloading === 'events'} onClick={() => downloadReport('events')}>
            <Download size={14} aria-hidden="true" /> รายเหตุการณ์
          </Button>
        </div>
      </Card>

      {/* Summary Strip */}
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {showSleep && (
          <Card>
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--muted)]">
              <Moon size={14} className="text-[var(--accent)]" aria-hidden="true" /> นอนหลับเฉลี่ย ({summary.sleep_nights || 0} คืน)
            </div>
            <div className="mt-2 text-2xl font-bold tabular-nums text-[var(--text)]">{hhmm(summary.sleep_avg_min)}</div>
          </Card>
        )}
        {showHr && (
          <Card>
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--muted)]">
              <HeartPulse size={14} className="text-[var(--accent)]" aria-hidden="true" /> อัตราการเต้นหัวใจเฉลี่ย
            </div>
            <div className="mt-2 text-2xl font-bold tabular-nums text-[var(--text)]">
              {summary.hr_avg ? `${summary.hr_avg} bpm` : '—'}
              {summary.hr_min != null && (
                <span className="ml-2 text-xs font-normal text-[var(--muted)]">({summary.hr_min}–{summary.hr_max})</span>
              )}
            </div>
          </Card>
        )}
        <Card>
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--muted)]">
            <CheckCircle2 size={14} className="text-[var(--positive)]" aria-hidden="true" /> รับประทานยาตามเวลา
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-[var(--positive)]">{summary.pillbox_events || 0} ครั้ง</div>
        </Card>
        <Card>
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--muted)]">
            <XCircle size={14} className="text-[var(--negative)]" aria-hidden="true" /> ไม่ได้ทาน / นอกเวลา
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-[var(--negative)]">{summary.missed_events || 0} ครั้ง</div>
        </Card>
      </section>

      <div className="grid gap-5 xl:grid-cols-2">
        {showSleep && (
          <Card>
            <h2 className="flex items-center gap-2 text-lg font-bold text-[var(--text)]">
              <Moon size={19} className="text-[var(--accent)]" aria-hidden="true" /> ประวัติการนอนหลับ
            </h2>
            {loading ? (
              <SkeletonBlock className="mt-4 h-36 rounded-xl" />
            ) : !log || log.sleep.length === 0 ? (
              <div className="mt-4">
                <EmptyState icon={Moon} title="ยังไม่มีข้อมูลการนอน" text="ข้อมูลจะแสดงเมื่อสายรัดส่งบันทึกการนอนเข้าระบบ" />
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {log.sleep.slice(0, 7).map((n) => {
                  const frac = Math.min(n.duration_min / 720, 1);
                  return (
                    <div key={n.id} className="flex items-center gap-3 text-xs">
                      <span className="w-20 shrink-0 font-medium text-[var(--muted)]">{formatDate(n.night_date).split(' ')[0]}</span>
                      <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                        <div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${Math.round(frac * 100)}%` }} />
                      </div>
                      <span className="w-24 shrink-0 text-right font-semibold tabular-nums text-[var(--text)]">{hhmm(n.duration_min)}</span>
                      <span className="hidden w-20 shrink-0 text-right text-[var(--muted)] sm:inline">{QUALITY_TEXT[n.quality] || n.quality}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        )}

        {showHr && (
          <Card>
            <h2 className="flex items-center gap-2 text-lg font-bold text-[var(--text)]">
              <HeartPulse size={19} className="text-[var(--accent)]" aria-hidden="true" /> อัตราการเต้นหัวใจ (ชีพจร)
            </h2>
            {loading ? (
              <SkeletonBlock className="mt-4 h-36 rounded-xl" />
            ) : !log || log.hr.length === 0 ? (
              <div className="mt-4">
                <EmptyState icon={HeartPulse} title="ยังไม่มีข้อมูลชีพจร" text="ข้อมูลจะแสดงเมื่อสายรัดข้อมือส่งค่าชีพจรเข้าระบบ" />
              </div>
            ) : (
              <>
                <div className="mt-4 flex items-baseline gap-2.5">
                  <span className="text-3xl font-bold tabular-nums text-[var(--text)]">{log.hr[log.hr.length - 1].bpm}</span>
                  <span className="text-sm text-[var(--muted)]">
                    bpm ล่าสุด · {formatDate(log.hr[log.hr.length - 1].recorded_at)}
                  </span>
                </div>
                <div className="mt-4 flex h-20 items-end gap-1">
                  {log.hr.slice(-48).map((h, i) => (
                    <div
                      key={i}
                      title={`${h.bpm} bpm · ${formatDate(h.recorded_at)}`}
                      className="min-w-[4px] flex-1 rounded-t bg-[var(--accent)]/75"
                      style={{ height: `${Math.max(12, Math.min(100, ((h.bpm - 45) / 100) * 100))}%` }}
                    />
                  ))}
                </div>
                {log.hr.some((h) => h.spo2) && (
                  <p className="mt-3 text-sm text-[var(--muted)]">
                    ออกซิเจนในเลือด (SpO₂) ล่าสุด: <strong className="text-[var(--text)]">{log.hr.filter((h) => h.spo2).slice(-1)[0].spo2}%</strong>
                  </p>
                )}
              </>
            )}
          </Card>
        )}

        {/* Med Schedules */}
        <Card>
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-lg font-bold text-[var(--text)]">
              <Clock size={19} className="text-[var(--accent)]" aria-hidden="true" /> ตารางเวลารับประทานยา
            </h2>
            <Badge tone="teal">{schedules.filter((s) => s.is_active).length} รายการ</Badge>
          </div>

          {canManage && !formOpen && (
            <Button variant="secondary" size="sm" onClick={() => setFormOpen(true)} className="mt-3.5">
              <Plus size={15} aria-hidden="true" /> เพิ่มเวลายาด่วน
            </Button>
          )}

          {formOpen && (
            <form onSubmit={createSchedule} className="mt-4 space-y-3 rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)]/50 p-4">
              <Field label="ชื่อยา">
                <input
                  required
                  placeholder="เช่น ยาความดัน"
                  value={form.label}
                  onChange={(e) => setForm({ ...form, label: e.target.value })}
                  className={inputClass}
                />
              </Field>
              <Field label="เวลา">
                <input
                  type="time"
                  required
                  value={form.time_of_day}
                  onChange={(e) => setForm({ ...form, time_of_day: e.target.value })}
                  className={inputClass}
                />
              </Field>
              <div>
                <span className="mb-1.5 block text-sm font-semibold text-[var(--text)]">ช่องกล่องยา (1–6)</span>
                <div className="flex flex-wrap gap-1.5">
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setForm({ ...form, compart_no: n })}
                      className={`min-h-10 rounded-xl border px-3 text-sm font-semibold ${
                        form.compart_no === n
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]'
                          : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--muted)]'
                      }`}
                    >
                      ช่อง {n}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <span className="mb-1.5 block text-sm font-semibold text-[var(--text)]">วัน</span>
                <div className="flex flex-wrap gap-1.5">
                  {DAY_LABELS.map((d, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setForm({
                        ...form,
                        days: form.days.includes(i) ? form.days.filter((x) => x !== i) : [...form.days, i],
                      })}
                      className={`h-10 w-10 rounded-xl border text-sm font-semibold ${
                        form.days.includes(i)
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]'
                          : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--muted)]'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex gap-2 pt-1">
                <Button type="submit" variant="primary" size="sm" loading={savingSch} disabled={!form.label || !form.time_of_day}>
                  บันทึกเวลายา
                </Button>
                <Button type="button" variant="secondary" size="sm" onClick={() => setFormOpen(false)}>
                  ยกเลิก
                </Button>
              </div>
            </form>
          )}

          <div className="mt-4 space-y-2.5">
            {schedules.length === 0 && !formOpen ? (
              <p className="rounded-xl border border-dashed border-[var(--border)] p-4 text-sm text-[var(--muted)]">
                ยังไม่มีเวลายาที่บันทึกไว้
              </p>
            ) : (
              schedules.map((s) => (
                <div
                  key={s.id}
                  className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 ${
                    s.is_active ? 'border-[var(--border)] bg-[var(--bg-surface)]' : 'border-dashed border-[var(--border)] opacity-60'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-[15px] font-bold text-[var(--text)]">
                      {timeText(s.time_of_day)} น. · {s.label}
                    </div>
                    <div className="mt-0.5 text-xs text-[var(--muted)]">
                      ช่อง {s.compart_no} · {s.days.length === 7 ? 'ทุกวัน' : s.days.map((d) => DAY_LABELS[d]).join(' ')}
                    </div>
                  </div>
                  {canManage && (
                    <div className="flex shrink-0 items-center gap-2">
                      <label className="flex min-h-10 cursor-pointer items-center gap-1.5 text-xs font-semibold text-[var(--muted)]">
                        <input
                          type="checkbox"
                          checked={s.is_active}
                          disabled={busy === s.id}
                          onChange={(e) => patchSchedule(s.id, { is_active: e.target.checked })}
                          className="h-4 w-4 accent-[var(--accent)]"
                        />
                        เปิด
                      </label>
                      <button
                        type="button"
                        aria-label={`ลบเวลายา ${s.label}`}
                        onClick={() => setDeleteTarget(s)}
                        className="grid h-10 w-10 place-items-center rounded-xl border border-[var(--border)] text-[var(--muted)] hover:border-[var(--negative-border)] hover:bg-[var(--negative-bg)] hover:text-[var(--negative)]"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </Card>

        {/* Recent Intakes */}
        <Card>
          <h2 className="flex items-center gap-2 text-lg font-bold text-[var(--text)]">
            <CheckCircle2 size={19} className="text-[var(--accent)]" aria-hidden="true" /> ประวัติการเปิดกล่องยาล่าสุด
          </h2>
          {loading ? (
            <SkeletonBlock className="mt-4 h-36 rounded-xl" />
          ) : intakes.length === 0 ? (
            <div className="mt-4">
              <EmptyState
                icon={Clock}
                title="ยังไม่มีประวัติการทานยา"
                text="เมื่อผู้ป่วยเปิดกล่องยาหรือระบบตรวจพบการลืมทานยา จะแสดงที่นี่"
              />
            </div>
          ) : (
            <div className="mt-4 space-y-2">
              {intakes.slice(0, 12).map((i) => {
                const badge = ACTION_BADGE[i.action] || ACTION_BADGE.unscheduled;
                return (
                  <div key={i.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--rule)] px-3 py-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Badge tone={badge.tone}>{badge.text}</Badge>
                      <span className="truncate text-sm font-semibold text-[var(--text)]">
                        {i.schedule_label || `ช่องที่ ${i.compart_no}`}
                        {i.weight_g ? ` · ${Number(i.weight_g)} กรัม` : ''}
                      </span>
                    </div>
                    <span className="text-xs text-[var(--muted)]">{formatDate(i.taken_at)}</span>
                  </div>
                );
              })}
            </div>
          )}
          <p className="mt-4 rounded-xl bg-[var(--bg-subtle)] p-3 text-xs leading-5 text-[var(--muted)]">
            ระบบตรวจสอบอัตโนมัติทุก 15 นาที: หากเลยเวลารับประทานยาเกิน 60 นาทีโดยไม่มีบันทึก ระบบจะแจ้งเตือนผู้ดูแลทันที
          </p>
        </Card>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="ลบเวลายานี้?"
        message={`ต้องการลบเวลายา “${deleteTarget?.label || ''}” (${timeText(deleteTarget?.time_of_day)} น.) ออกจากตารางหรือไม่`}
        confirmLabel="ลบเวลายา"
        tone="danger"
        loading={Boolean(deleteTarget && busy === deleteTarget.id)}
        onConfirm={confirmDeleteSchedule}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
