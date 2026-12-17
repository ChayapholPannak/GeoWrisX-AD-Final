import { useCallback, useEffect, useState } from 'react';
import {
  AlarmClock, Plus, RefreshCw, RotateCcw, Save, Sparkles, Sun, Sunrise, Sunset, Utensils, Bath, Moon, XCircle,
} from 'lucide-react';
import {
  Badge, Button, Card, DayPicker, PatientPicker, SkeletonBlock, ViewHeader, toMinutes,
} from '../components/ui.jsx';
import { SOUND_OPTIONS, playSound } from '../lib/sound.js';

const CODE_ICON = {
  wake: Sunrise,
  breakfast: Utensils,
  lunch: Utensils,
  dinner: Utensils,
  bath: Bath,
  sleep: Moon,
  custom: AlarmClock,
};

const TEMPLATE = [
  { code: 'wake', label: 'ตื่นนอน', at_time: '06:30', sound: 'chime_soft' },
  { code: 'breakfast', label: 'รับประทานอาหารเช้า', at_time: '07:30', sound: 'chime_soft' },
  { code: 'lunch', label: 'รับประทานอาหารกลางวัน', at_time: '12:00', sound: 'bell' },
  { code: 'dinner', label: 'รับประทานอาหารเย็น', at_time: '18:00', sound: 'bell' },
  { code: 'bath', label: 'อาบน้ำพักผ่อน', at_time: '20:00', sound: 'chime_soft' },
  { code: 'sleep', label: 'เข้านอน', at_time: '21:30', sound: 'chime_soft' },
].map((item) => ({ ...item, days: [0, 1, 2, 3, 4, 5, 6], is_active: true }));

export default function RoutineView({ patients, patientId, onPatientChange, authedRequest, onNotice, onBack }) {
  const [rows, setRows] = useState([]);
  const [saved, setSaved] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!patientId) { setRows([]); setLoading(false); return; }
    setLoading(true);
    setError('');
    try {
      const result = await authedRequest('routines', { query: { patient_id: patientId }, retries: 1 });
      if (result.routines?.length) {
        setRows(result.routines.map((row) => ({ ...row, at_time: row.at_time.slice(0, 5) })));
        setSaved(true);
      } else {
        setRows(TEMPLATE.map((row) => ({ ...row })));
        setSaved(false);
      }
    } catch (e) {
      setError(e.message || 'โหลดกิจวัตรประจำวันไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, [authedRequest, patientId]);

  useEffect(() => { load(); }, [load]);

  function patch(index, changes) {
    setRows((current) => current.map((row, i) => (i === index ? { ...row, ...changes } : row)));
    setSaved(false);
  }

  function addRow() {
    setRows((current) => [...current, {
      code: 'custom', label: 'กิจกรรมใหม่', at_time: '15:00', sound: 'chime_soft', days: [0, 1, 2, 3, 4, 5, 6], is_active: true,
    }]);
    setSaved(false);
  }

  async function handleSave() {
    if (!patientId) return;
    setSaving(true);
    setError('');
    try {
      const sorted = rows
        .slice()
        .sort((a, b) => toMinutes(a.at_time) - toMinutes(b.at_time))
        .map((row) => ({
          code: row.code,
          label: row.label,
          at_time: row.at_time,
          days: row.days,
          sound: row.sound,
          is_active: row.is_active,
        }));

      const result = await authedRequest('routines', { method: 'PUT', body: { patient_id: patientId, routines: sorted } });
      setRows((result.routines || []).map((row) => ({ ...row, at_time: row.at_time.slice(0, 5) })));
      setSaved(true);
      onNotice?.({ kind: 'success', text: 'บันทึกกิจวัตรประจำวันเรียบร้อยแล้ว' });
    } catch (e) {
      setError(e.message || 'บันทึกไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <ViewHeader
        title="กิจวัตรประจำวัน"
        subtitle="ตั้งเสียงเตือนเบาๆ เพื่อช่วยให้ผู้ป่วยจำเวลาทานอาหาร อาบน้ำ และเข้านอนได้สม่ำเสมอ"
        onBack={onBack}
      >
        <PatientPicker patients={patients} value={patientId} onChange={onPatientChange} />
        <Button variant="secondary" onClick={load} loading={loading}>
          {!loading && <RefreshCw size={15} aria-hidden="true" />} รีเฟรช
        </Button>
      </ViewHeader>

      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-[var(--negative-border)] bg-[var(--negative-bg)] p-4 text-sm text-[var(--negative)]">
          <XCircle size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span className="flex-1">{error}</span>
        </div>
      )}

      {!loading && !saved && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[var(--warning-border)] bg-[var(--warning-bg)] p-3.5 text-sm text-[var(--warning)]">
          <Sparkles size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>มีการเปลี่ยนแปลงที่ยังไม่บันทึก — กดปุ่ม “บันทึกกิจวัตร” ด้านล่างเพื่อยืนยัน</span>
        </div>
      )}

      <div className="space-y-3">
        {loading && <SkeletonBlock className="h-32 rounded-2xl" />}

        {!loading && rows.map((row, index) => {
          const Icon = CODE_ICON[row.code] || AlarmClock;
          return (
            <Card key={`${row.code}-${index}`} className={row.is_active ? '' : 'opacity-70 bg-[var(--bg-subtle)]/50'}>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[var(--bg-active)] text-[var(--accent)]">
                    <Icon size={20} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1 space-y-2">
                    <input
                      value={row.label}
                      onChange={(e) => patch(index, { label: e.target.value.slice(0, 60) })}
                      maxLength={60}
                      aria-label="ชื่อกิจกรรม"
                      className="w-full rounded-lg border border-transparent bg-transparent px-1 py-0.5 text-base font-bold text-[var(--text)] hover:border-[var(--border)] focus:border-[var(--accent)] focus:bg-[var(--bg-surface)] focus:px-2.5 focus:outline-none"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="time"
                        value={row.at_time}
                        onChange={(e) => patch(index, { at_time: e.target.value })}
                        aria-label={`เวลา ${row.label}`}
                        className="min-h-10 rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] px-3 text-sm font-semibold tabular-nums text-[var(--text)]"
                      />
                      <select
                        value={row.sound}
                        onChange={(e) => {
                          patch(index, { sound: e.target.value });
                          playSound(e.target.value, 60, 1);
                        }}
                        aria-label={`เสียงเตือน ${row.label}`}
                        className="min-h-10 rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] px-3 text-sm font-semibold text-[var(--text)]"
                      >
                        {SOUND_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>{option.label}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                <label className="flex min-h-11 cursor-pointer items-center gap-2 self-start rounded-xl border border-[var(--border)] px-3 py-2 text-sm font-semibold text-[var(--text)]">
                  <input
                    type="checkbox"
                    checked={row.is_active}
                    onChange={(e) => patch(index, { is_active: e.target.checked })}
                    className="h-5 w-5 accent-[var(--accent)]"
                  />
                  เปิดเตือน
                </label>
              </div>

              <div className="mt-3">
                <DayPicker compact value={row.days} onChange={(days) => patch(index, { days })} />
              </div>
            </Card>
          );
        })}

        {!loading && (
          <Button variant="secondary" onClick={addRow} disabled={rows.length >= 12} className="w-full border-dashed">
            <Plus size={16} aria-hidden="true" /> เพิ่มกิจกรรมใหม่
          </Button>
        )}
      </div>

      <div className="sticky bottom-[calc(78px+env(safe-area-inset-bottom))] z-20 md:bottom-4">
        <Card className="flex flex-col gap-3 bg-[var(--bg-surface)]/95 backdrop-blur sm:flex-row sm:items-center shadow-lg">
          <div className="text-sm text-[var(--muted)]">
            <span className="font-semibold text-[var(--text)]">
              {saved ? 'บันทึกเรียบร้อยแล้ว' : 'มีรายการที่ยังไม่ได้บันทึก'}
            </span>
            {rows.length > 0 && ` · เปิดใช้งาน ${rows.filter((r) => r.is_active).length} กิจกรรม`}
          </div>
          <div className="flex flex-wrap gap-2 sm:ml-auto">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => { setRows(TEMPLATE.map((row) => ({ ...row }))); setSaved(false); }}
            >
              <RotateCcw size={14} aria-hidden="true" /> ใช้ค่าแนะนำ
            </Button>
            <Button variant="primary" size="md" onClick={handleSave} loading={saving}>
              <Save size={16} aria-hidden="true" /> บันทึกกิจวัตร
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
