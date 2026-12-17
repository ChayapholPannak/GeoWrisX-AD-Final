import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban, BellRing, CalendarCheck, CheckCircle2, Clock, ListTodo, MapPin, Pencil, Plus, RefreshCw, Trash2, XCircle,
} from 'lucide-react';
import {
  Badge, Button, Card, ConfirmDialog, EmptyState, Field, PatientPicker, Sheet, SkeletonBlock, ViewHeader, inputClass,
} from './components/ui.jsx';
import { formatDate } from './lib/format.js';

const STATUS_BADGE = {
  scheduled: null,
  done: { text: 'ไปนัดแล้ว', tone: 'green' },
  canceled: { text: 'เลื่อน / ยกเลิก', tone: 'amber' },
};

function toInputValue(iso) {
  const d = new Date(iso || Date.now());
  d.setMinutes(0, 0, 0);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function longDate(iso) {
  return new Intl.DateTimeFormat('th-TH', {
    timeZone: 'Asia/Bangkok',
    weekday: 'long', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: false,
  }).format(new Date(iso));
}

function clockText(iso) {
  return new Intl.DateTimeFormat('th-TH', {
    timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(iso));
}

function dayBadge(iso) {
  const d = new Date(iso);
  return {
    day: d.getDate(),
    month: new Intl.DateTimeFormat('th-TH', { month: 'short' }).format(d),
  };
}

function daysAhead(iso) {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms < 0) return null;
  const days = Math.floor(ms / 86400000);
  if (days <= 0) return 'วันนี้';
  if (days === 1) return 'พรุ่งนี้';
  return `อีก ${days} วัน`;
}

export default function AppointmentsView({
  patients,
  patientId: propPatientId,
  onPatientChange,
  viewerUserId,
  authedRequest,
  onNotice,
  onBack,
  onChanged,
}) {
  const activePatients = useMemo(() => patients.filter((p) => !p.is_archived), [patients]);
  const [localPatientId, setLocalPatientId] = useState(activePatients[0]?.id || '');
  const patientId = propPatientId || localPatientId;
  const setPatientId = onPatientChange || setLocalPatientId;

  const [items, setItems] = useState(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);

  const current = activePatients.find((p) => p.id === patientId);
  const canManage = Boolean(current) && current.owner_id === viewerUserId;

  useEffect(() => {
    if (!activePatients.length) return;
    if (patientId && activePatients.some((p) => p.id === patientId)) return;
    setPatientId(activePatients[0].id);
  }, [activePatients, patientId, setPatientId]);

  const loadAppointments = useCallback(async () => {
    if (!patientId) return;
    setLoading(true);
    try {
      const result = await authedRequest('appointments', { query: { patient_id: patientId } });
      setItems(result.appointments || []);
    } catch (e) {
      onNotice({ kind: 'error', text: e.message || 'โหลดตารางนัดไม่สำเร็จ' });
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [authedRequest, patientId, onNotice]);

  useEffect(() => {
    setItems(null);
    loadAppointments();
  }, [loadAppointments]);

  async function setStatus(apt, status, noticeText) {
    setBusy(apt.id);
    try {
      await authedRequest('appointments', { method: 'PATCH', query: { id: apt.id }, body: { status } });
      onNotice({ kind: 'success', text: noticeText });
      loadAppointments();
      onChanged?.();
    } catch (e) {
      onNotice({ kind: 'error', text: e.message || 'แก้ไขสถานะไม่สำเร็จ' });
    } finally {
      setBusy('');
    }
  }

  async function confirmDeleteApt() {
    if (!deleteTarget) return;
    setBusy(deleteTarget.id);
    try {
      await authedRequest('appointments', { method: 'DELETE', query: { id: deleteTarget.id } });
      setDeleteTarget(null);
      onNotice({ kind: 'success', text: 'ลบนัดหมายแล้ว' });
      loadAppointments();
      onChanged?.();
    } catch (e) {
      onNotice({ kind: 'error', text: e.message || 'ลบนัดหมายไม่สำเร็จ' });
    } finally {
      setBusy('');
    }
  }

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({ title: '', place: '', detail: '', occurs_at: toInputValue() });
  const [saving, setSaving] = useState(false);

  function openCreate() {
    setEditingId(null);
    setForm({ occurs_at: toInputValue(), title: '', place: '', detail: '' });
    setFormOpen(true);
  }

  function openEdit(apt) {
    setEditingId(apt.id);
    setForm({ title: apt.title, place: apt.place, detail: apt.detail || '', occurs_at: toInputValue(apt.occurs_at) });
    setFormOpen(true);
  }

  async function saveAppointment(e) {
    e.preventDefault();
    const payload = { ...form, occurs_at: new Date(form.occurs_at).toISOString() };
    setSaving(true);
    try {
      if (editingId) {
        await authedRequest('appointments', { method: 'PATCH', query: { id: editingId }, body: payload });
        onNotice({ kind: 'success', text: 'แก้ไขนัดหมายเรียบร้อยแล้ว' });
      } else {
        await authedRequest('appointments', { method: 'POST', body: { patient_id: patientId, ...payload } });
        onNotice({ kind: 'success', text: 'เพิ่มนัดหมายแล้ว ระบบจะเตือนล่วงหน้า 1 วัน และ 3 ชม.' });
      }
      setFormOpen(false);
      loadAppointments();
      onChanged?.();
    } catch (err) {
      onNotice({ kind: 'error', text: err.message || 'บันทึกนัดหมายไม่สำเร็จ' });
    } finally {
      setSaving(false);
    }
  }

  if (activePatients.length === 0) {
    return (
      <div className="space-y-5">
        <ViewHeader title="ตารางนัดหมาย" subtitle="บันทึกวันนัดโรงพยาบาลและเตือนล่วงหน้าอัตโนมัติ" onBack={onBack} />
        <EmptyState
          icon={CalendarCheck}
          title="ยังไม่มีรายชื่อผู้ป่วย"
          text="เพิ่มผู้ป่วยในหน้า “ผู้ป่วยและทีม” ก่อน เพื่อบันทึกนัดหมายโรงพยาบาล"
        />
      </div>
    );
  }

  const list = items || [];
  const scheduled = list.filter((a) => a.status === 'scheduled');
  const next = scheduled
    .filter((a) => new Date(a.occurs_at).getTime() > Date.now())
    .sort((a, b) => new Date(a.occurs_at) - new Date(b.occurs_at))[0] || null;
  const upcoming = scheduled
    .filter((a) => a.id !== next?.id && new Date(a.occurs_at).getTime() > Date.now())
    .sort((a, b) => new Date(a.occurs_at) - new Date(b.occurs_at));
  const past = list
    .filter((a) => a.status !== 'scheduled' || new Date(a.occurs_at).getTime() <= Date.now())
    .sort((a, b) => new Date(b.occurs_at) - new Date(a.occurs_at))
    .slice(0, 8);

  const bkkMonth = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: 'numeric' }).format(new Date());
  const monthCount = list.filter((a) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: 'numeric' }).format(new Date(a.occurs_at)) === bkkMonth).length;

  return (
    <div className="space-y-5">
      <ViewHeader
        title="ตารางนัดหมาย"
        subtitle="นัดพบแพทย์และตรวจสุขภาพ ระบบเตือนผู้ดูแลล่วงหน้า 1 วัน และ 3 ชม."
        onBack={onBack}
      >
        <PatientPicker patients={patients} value={patientId} onChange={setPatientId} />
        {canManage && (
          <Button variant="primary" onClick={openCreate}>
            <Plus size={16} aria-hidden="true" /> เพิ่มนัดหมาย
          </Button>
        )}
        <Button variant="secondary" onClick={loadAppointments} loading={loading}>
          {!loading && <RefreshCw size={15} aria-hidden="true" />} รีเฟรช
        </Button>
      </ViewHeader>

      {next && (
        <Card className="border-[var(--accent-soft)] bg-[var(--info-bg)] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-bold text-[var(--accent)]">
              นัดหมายครั้งถัดไป {next.patient_name ? `· ${next.patient_name}` : ''}
            </span>
            <Badge tone="teal">{daysAhead(next.occurs_at)}</Badge>
          </div>
          <h2 className="mt-1.5 text-xl font-bold text-[var(--text)]">
            {next.place} — {next.title}
          </h2>
          <div className="mt-3 space-y-1.5 text-sm text-[var(--muted)]">
            <div className="flex items-center gap-2"><CalendarCheck size={16} className="text-[var(--accent)]" aria-hidden="true" /> {longDate(next.occurs_at)}</div>
            <div className="flex items-center gap-2"><Clock size={16} className="text-[var(--accent)]" aria-hidden="true" /> เวลา {clockText(next.occurs_at)} น.</div>
            {next.detail && <div className="flex items-center gap-2"><MapPin size={16} className="text-[var(--accent)]" aria-hidden="true" /> {next.detail}</div>}
          </div>
          <div className="mt-4 flex items-center gap-1.5 text-xs text-[var(--muted)]">
            <BellRing size={14} className="text-[var(--accent)]" aria-hidden="true" />
            ระบบเตือนผู้ดูแลอัตโนมัติล่วงหน้า 1 วัน และ 3 ชั่วโมงก่อนเวลานัด
          </div>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card>
          <div className="text-xs font-medium text-[var(--muted)]">นัดเดือนนี้</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-[var(--text)]">{monthCount} ครั้ง</div>
        </Card>
        <Card>
          <div className="text-xs font-medium text-[var(--muted)]">กำลังจะถึง</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-[var(--accent)]">
            {scheduled.filter((a) => new Date(a.occurs_at).getTime() > Date.now()).length} ครั้ง
          </div>
        </Card>
        <Card>
          <div className="text-xs font-medium text-[var(--muted)]">เลื่อน / ยกเลิก</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-[var(--warning)]">
            {list.filter((a) => a.status === 'canceled').length} ครั้ง
          </div>
        </Card>
        <Card>
          <div className="text-xs font-medium text-[var(--muted)]">ไปนัดแล้ว</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-[var(--positive)]">
            {list.filter((a) => a.status === 'done').length} ครั้ง
          </div>
        </Card>
      </div>

      <Card>
        <h2 className="flex items-center gap-2 text-lg font-bold text-[var(--text)]">
          <ListTodo size={19} className="text-[var(--accent)]" aria-hidden="true" /> นัดที่กำลังจะมาถึง
        </h2>
        <div className="mt-4 space-y-3">
          {loading && !items ? (
            <SkeletonBlock className="h-20 rounded-xl" />
          ) : [next, ...upcoming].filter(Boolean).length === 0 ? (
            <EmptyState
              icon={ListTodo}
              title="ยังไม่มีนัดหมายล่วงหน้า"
              text={canManage ? 'กด “เพิ่มนัดหมาย” เพื่อบันทึกนัดพบแพทย์ครั้งถัดไป' : 'ผู้ดูแลหลักจะเป็นผู้เพิ่มนัดหมายสำหรับผู้ป่วยรายนี้'}
            />
          ) : (
            [next, ...upcoming].filter(Boolean).map((apt) => (
              <div
                key={apt.id}
                className="flex flex-col gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-3.5 sm:flex-row sm:items-center"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3.5">
                  <div className="w-14 shrink-0 rounded-xl bg-[var(--bg-active)] py-2 text-center">
                    <div className="text-lg font-bold leading-tight text-[var(--accent)]">{dayBadge(apt.occurs_at).day}</div>
                    <div className="text-xs font-medium text-[var(--muted)]">{dayBadge(apt.occurs_at).month}</div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-[var(--text)]">{apt.place}</span>
                      <span className="text-sm text-[var(--muted)]">— {apt.title}</span>
                      <Badge tone="teal">{daysAhead(apt.occurs_at)}</Badge>
                    </div>
                    <div className="mt-1 text-xs text-[var(--muted)]">
                      {longDate(apt.occurs_at)}{apt.detail ? ` · ${apt.detail}` : ''}
                    </div>
                  </div>
                </div>

                {canManage && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEdit(apt)}
                      disabled={busy === apt.id}
                      aria-label="แก้ไขนัดหมาย"
                      title="แก้ไขนัดหมาย"
                      className="grid h-10 w-10 place-items-center rounded-xl border border-[var(--border)] text-[var(--muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text)]"
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setStatus(apt, 'done', 'บันทึกว่าไปตามนัดเรียบร้อยแล้ว')}
                      disabled={busy === apt.id}
                      aria-label="ทำเครื่องหมายว่าไปแล้ว"
                      title="ไปนัดแล้ว"
                      className="grid h-10 w-10 place-items-center rounded-xl border border-[var(--positive-border)] text-[var(--positive)] hover:bg-[var(--positive-bg)]"
                    >
                      <CheckCircle2 size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setStatus(apt, 'canceled', 'เปลี่ยนสถานะเป็นเลื่อน/ยกเลิกแล้ว')}
                      disabled={busy === apt.id}
                      aria-label="เลื่อนหรือยกเลิกนัด"
                      title="เลื่อน / ยกเลิก"
                      className="grid h-10 w-10 place-items-center rounded-xl border border-[var(--warning-border)] text-[var(--warning)] hover:bg-[var(--warning-bg)]"
                    >
                      <Ban size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(apt)}
                      disabled={busy === apt.id}
                      aria-label="ลบนัดหมาย"
                      title="ลบนัดหมาย"
                      className="grid h-10 w-10 place-items-center rounded-xl border border-[var(--negative-border)] text-[var(--negative)] hover:bg-[var(--negative-bg)]"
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

      <Card>
        <h2 className="flex items-center gap-2 text-lg font-bold text-[var(--text)]">
          <XCircle size={19} className="text-[var(--muted)]" aria-hidden="true" /> ประวัตินัดหมายที่ผ่านมา
        </h2>
        <div className="mt-4 space-y-2.5">
          {past.length === 0 ? (
            <EmptyState
              icon={CalendarCheck}
              title="ยังไม่มีประวัตินัดหมาย"
              text="นัดที่เสร็จสิ้นหรือเลยกำหนดแล้วจะถูกบันทึกไว้ที่นี่"
            />
          ) : (
            past.map((apt) => {
              const badge = STATUS_BADGE[apt.status] || STATUS_BADGE.done;
              return (
                <div key={apt.id} className="flex items-center gap-3.5 rounded-xl border border-[var(--rule)] bg-[var(--bg-subtle)]/40 p-3">
                  <div className="w-14 shrink-0 rounded-xl bg-[var(--bg-subtle)] py-2 text-center">
                    <div className="text-lg font-bold leading-tight text-[var(--text)]">{dayBadge(apt.occurs_at).day}</div>
                    <div className="text-xs text-[var(--muted)]">{dayBadge(apt.occurs_at).month}</div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold text-[var(--text)]">{apt.place} — {apt.title}</div>
                    <div className="text-xs text-[var(--muted)]">
                      {formatDate(apt.occurs_at)}{apt.status === 'canceled' && apt.detail ? ` · ${apt.detail}` : ''}
                    </div>
                  </div>
                  <Badge tone={badge.tone}>{badge.text}</Badge>
                </div>
              );
            })
          )}
        </div>
      </Card>

      <Sheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingId ? 'แก้ไขนัดหมาย' : 'เพิ่มนัดหมายใหม่'}
        subtitle="ระบบจะแจ้งเตือนผู้ดูแลล่วงหน้า 1 วัน และ 3 ชม."
      >
        <form onSubmit={saveAppointment} className="space-y-4">
          <Field label="หัวข้อนัดหมาย">
            <input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className={inputClass}
              maxLength={160}
              placeholder="เช่น ตรวจติดตามอาการความจำ"
            />
          </Field>
          <Field label="โรงพยาบาล / คลินิก">
            <input
              required
              value={form.place}
              onChange={(e) => setForm({ ...form, place: e.target.value })}
              className={inputClass}
              maxLength={160}
              placeholder="เช่น โรงพยาบาลรามาธิบดี"
            />
          </Field>
          <Field label="วันและเวลานัด">
            <input
              type="datetime-local"
              required
              value={form.occurs_at}
              onChange={(e) => setForm({ ...form, occurs_at: e.target.value })}
              className={inputClass}
            />
          </Field>
          <Field label="หมายเหตุเพิ่มเติม (ไม่บังคับ)">
            <input
              value={form.detail}
              onChange={(e) => setForm({ ...form, detail: e.target.value })}
              className={inputClass}
              maxLength={400}
              placeholder="เช่น อาคารผู้ป่วยนอก ชั้น 3 · งดน้ำและอาหาร"
            />
          </Field>
          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setFormOpen(false)}>ยกเลิก</Button>
            <Button
              type="submit"
              variant="primary"
              loading={saving}
              disabled={!form.title.trim() || !form.place.trim()}
            >
              <CheckCircle2 size={16} aria-hidden="true" /> บันทึกนัดหมาย
            </Button>
          </div>
        </form>
      </Sheet>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="ลบนัดหมายนี้?"
        message={`ต้องการลบนัด “${deleteTarget?.title || ''}” ที่ ${deleteTarget?.place || ''} ออกจากระบบหรือไม่`}
        confirmLabel="ลบนัดหมาย"
        tone="danger"
        loading={Boolean(deleteTarget && busy === deleteTarget.id)}
        onConfirm={confirmDeleteApt}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
