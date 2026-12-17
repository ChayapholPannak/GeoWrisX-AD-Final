import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2, Clock, LockKeyhole, Pencil, Play, RefreshCw, Save, X, XCircle,
} from 'lucide-react';
import {
  Badge, Button, Card, ColorSwatch, DayPicker, EmptyState, Field, PatientPicker, Segmented, Sheet,
  SkeletonBlock, Slider, Switch, TimeInput, ViewHeader, fmtMinutes, inputClass, toMinutes,
} from '../components/ui.jsx';
import { SOUND_OPTIONS, playSound } from '../lib/sound.js';
import { speakThai, speechSupported } from '../lib/thaiVoice.js';

const COMPARTMENTS = [1, 2, 3, 4, 5, 6];
const FALLBACK_LABEL = ['เช้า', 'กลางวัน', 'เย็น', 'ก่อนนอน', 'สำรอง', 'ตามสั่ง'];

function styleOf(row) {
  const style = row?.alert_style && typeof row.alert_style === 'object' ? row.alert_style : {};
  return {
    sound: style.sound || 'chime_soft',
    volume: Number.isFinite(style.volume) ? style.volume : 60,
    repeat: Number.isFinite(style.repeat) ? style.repeat : 3,
    gapSec: Number.isFinite(style.gap_sec) ? style.gap_sec : 30,
  };
}

function nextDose(rows, nowMin) {
  if (!rows.length) return null;
  const mins = rows.filter((r) => r.is_active).map((r) => toMinutes(r.time_of_day)).sort((a, b) => a - b);
  if (!mins.length) return null;
  const next = mins.find((m) => m >= nowMin);
  return { at: next ?? mins[0], passed: next === undefined };
}

export default function MedBoxView({
  patients, patientId, onPatientChange, authedRequest,
  approvals = [], approvingId = '', onApprove, onNotice, onBack,
}) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editNo, setEditNo] = useState(null);

  const load = useCallback(async () => {
    if (!patientId) { setRows([]); setLoading(false); return; }
    setLoading(true);
    setError('');
    try {
      const result = await authedRequest('med-schedules', { query: { patient_id: patientId }, retries: 1 });
      setRows(result.schedules || []);
    } catch (e) {
      setError(e.message || 'โหลดตารางยาไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, [authedRequest, patientId]);

  useEffect(() => { load(); }, [load]);

  const byCompartment = useMemo(() => {
    const map = new Map();
    for (const row of rows) {
      const no = row.compart_no;
      if (!map.has(no)) map.set(no, []);
      map.get(no).push(row);
    }
    return map;
  }, [rows]);

  const nowMin = useMemo(() => {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  }, []);

  const pending = approvals.filter((item) => item.patient_id === patientId && item.status === 'pending');

  return (
    <div className="space-y-5">
      <ViewHeader
        title="ยาและกล่องยา"
        subtitle="แตะที่ช่องยาแต่ละช่องเพื่อตั้งเวลารับประทาน เสียงเตือน และสีไฟ (แยกอิสระ 6 ช่อง)"
        onBack={onBack}
      >
        <PatientPicker patients={patients} value={patientId} onChange={onPatientChange} />
        <Button variant="secondary" onClick={load} loading={loading}>
          {!loading && <RefreshCw size={15} aria-hidden="true" />} รีเฟรช
        </Button>
      </ViewHeader>

      {error && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-[var(--negative-border)] bg-[var(--negative-bg)] p-4 text-sm text-[var(--negative)]">
          <XCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span className="flex-1">{error}</span>
          <button type="button" onClick={load} className="font-bold underline">ลองใหม่</button>
        </div>
      )}

      {pending.length > 0 && (
        <Card className="border-[var(--warning-border)] bg-[var(--warning-bg)]">
          <h2 className="flex items-center gap-2 text-base font-bold text-[var(--warning)]">
            <LockKeyhole size={18} aria-hidden="true" /> คำขอเปิดกล่องยารออนุมัติ ({pending.length})
          </h2>
          <div className="mt-3 space-y-2.5">
            {pending.map((request) => {
              const canApprove = request.ble_verified && new Date(request.expires_at).getTime() > Date.now();
              return (
                <div key={request.id} className="flex flex-col gap-3 rounded-xl border border-[var(--warning-border)] bg-[var(--bg-surface)] p-3.5 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <div className="text-base font-bold text-[var(--text)]">ช่องยาที่ {request.compartment_no}</div>
                    <div className="mt-0.5 text-sm text-[var(--muted)]">
                      ขอเมื่อ {new Date(request.requested_at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })} น.
                      {request.ble_verified ? ' · ยืนยันว่าอยู่ใกล้กล่องยาแล้ว' : ' · ยังไม่พบสัญญาณใกล้กล่องยา'}
                    </div>
                  </div>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={!onApprove || !canApprove}
                    loading={approvingId === request.id}
                    onClick={() => onApprove?.(request.id)}
                    className="w-full sm:w-auto"
                  >
                    <CheckCircle2 size={15} aria-hidden="true" /> อนุมัติเปิดช่อง
                  </Button>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {!patientId ? (
        <EmptyState
          icon={Clock}
          title="ยังไม่มีรายชื่อผู้ป่วย"
          text="เพิ่มผู้ป่วยในหน้า “ผู้ป่วยและทีม” ก่อน แล้วจึงตั้งค่าช่องยาทั้ง 6 ช่องได้"
        />
      ) : loading ? (
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {COMPARTMENTS.map((n) => <SkeletonBlock key={n} className="h-36 rounded-2xl" />)}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {COMPARTMENTS.map((no) => {
            const compartmentRows = byCompartment.get(no) || [];
            const first = compartmentRows[0];
            const active = compartmentRows.some((row) => row.is_active);
            const next = nextDose(compartmentRows, nowMin);
            const color = first?.led_color || '#cbd5e1';

            return (
              <button
                key={no}
                type="button"
                onClick={() => setEditNo(no)}
                className={`gx-card-interactive group flex min-h-[144px] flex-col justify-between rounded-2xl border p-4 text-left ${
                  active
                    ? 'border-[var(--border)] bg-[var(--bg-surface)]'
                    : 'border-dashed border-[var(--border)] bg-[var(--bg-subtle)]/60'
                }`}
              >
                <div className="flex w-full items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="h-4 w-4 shrink-0 rounded-full border border-black/15"
                      style={{ backgroundColor: color, opacity: active ? 1 : 0.4 }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="text-base font-bold text-[var(--text)]">ช่อง {no}</div>
                      <div className="truncate text-sm text-[var(--muted)]">
                        {first?.label || FALLBACK_LABEL[no - 1]}
                      </div>
                    </div>
                  </div>
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--bg-subtle)] text-[var(--muted)] group-hover:bg-[var(--bg-active)] group-hover:text-[var(--accent)]">
                    <Pencil size={15} aria-hidden="true" />
                  </span>
                </div>

                {compartmentRows.length === 0 ? (
                  <div className="mt-4 text-sm text-[var(--muted)]">
                    ยังไม่ได้ตั้งเวลา · <span className="font-semibold text-[var(--accent)]">แตะเพื่อตั้งค่า</span>
                  </div>
                ) : (
                  <div className="mt-4 space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {compartmentRows.map((row) => (
                        <span
                          key={row.id}
                          className={`rounded-lg px-2.5 py-1 text-sm font-semibold tabular-nums ${
                            row.is_active
                              ? 'bg-[var(--bg-subtle)] text-[var(--text)]'
                              : 'bg-[var(--bg-subtle)] text-[var(--muted)] line-through opacity-70'
                          }`}
                        >
                          {row.time_of_day.slice(0, 5)}
                        </span>
                      ))}
                    </div>
                    <div className="flex items-center gap-1.5 text-xs">
                      {!active ? (
                        <Badge tone="slate">ปิดใช้งานชั่วคราว</Badge>
                      ) : next ? (
                        <>
                          <Clock size={14} className="text-[var(--muted)]" aria-hidden="true" />
                          <span className={next.passed ? 'font-semibold text-[var(--warning)]' : 'text-[var(--muted)]'}>
                            {next.passed ? 'เลยเวลาของวันนี้แล้ว · รอบถัดไป' : 'รอบถัดไป'} {fmtMinutes(next.at)} น.
                          </span>
                        </>
                      ) : null}
                    </div>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}

      <p className="text-xs leading-5 text-[var(--muted)]">
        ข้อมูลเวลาและเสียงเตือนถูกเก็บไว้ในหน่วยความจำของกล่องยา เพื่อให้แจ้งเตือนตรงเวลาแม้ Wi-Fi ขัดข้อง
      </p>

      {editNo !== null && (
        <CompartmentEditor
          key={editNo}
          open
          compartmentNo={editNo}
          rows={byCompartment.get(editNo) || []}
          patientId={patientId}
          authedRequest={authedRequest}
          onClose={() => setEditNo(null)}
          onSaved={async (message) => {
            setEditNo(null);
            await load();
            onNotice?.({ kind: 'success', text: message });
          }}
        />
      )}
    </div>
  );
}

function CompartmentEditor({ open, compartmentNo, rows, patientId, authedRequest, onClose, onSaved }) {
  const first = rows[0];
  const baseStyle = styleOf(first);

  const [label, setLabel] = useState(first?.label || '');
  const [times, setTimes] = useState(rows.length ? rows.map((row) => row.time_of_day.slice(0, 5)) : ['08:00']);
  const [days, setDays] = useState(first?.days?.length ? first.days : [0, 1, 2, 3, 4, 5, 6]);
  const [sound, setSound] = useState(baseStyle.sound);
  const [volume, setVolume] = useState(baseStyle.volume);
  const [repeat, setRepeat] = useState(baseStyle.repeat);
  const [gapSec, setGapSec] = useState(baseStyle.gapSec);
  const [ledColor, setLedColor] = useState(first?.led_color || '#FFB46B');
  const [ledBrightness, setLedBrightness] = useState(first?.led_brightness ?? 80);
  const [oledText, setOledText] = useState(first?.oled_text || '');
  const [escalate, setEscalate] = useState(first?.escalate_after_min ?? 10);
  const [quietOk, setQuietOk] = useState(Boolean(first?.quiet_ok));
  const [active, setActive] = useState(rows.length === 0 ? true : rows.some((row) => row.is_active));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function updateTime(index, value) {
    setTimes((current) => current.map((time, i) => (i === index ? value : time)));
  }

  function removeTime(index) {
    setTimes((current) => (current.length === 1 ? current : current.filter((_, i) => i !== index)));
  }

  function handlePreview() {
    playSound(sound, volume, repeat);
    if (speechSupported()) speakThai(oledText || label || 'ได้เวลารับประทานยาแล้ว', volume);
    authedRequest('device-command', {
      method: 'POST',
      body: {
        patient_id: patientId,
        command_type: 'TEST_ALERT',
        compartment_no: compartmentNo,
        ttl_sec: 30,
        payload: {
          alert_style: { v: 1, sound, volume, repeat, gap_sec: gapSec },
          led_color: ledColor,
          led_brightness: ledBrightness,
          oled_text: oledText || label,
        },
      },
    }).catch(() => {});
  }

  async function handleSave() {
    setError('');
    if (!label.trim()) { setError('กรุณาใส่ชื่อยา'); return; }
    const uniqueTimes = [...new Set(times.filter(Boolean))].sort();
    if (uniqueTimes.length === 0) { setError('ต้องมีอย่างน้อย 1 เวลา'); return; }
    if (days.length === 0) { setError('เลือกอย่างน้อย 1 วัน'); return; }

    setSaving(true);
    try {
      const alertStyle = { v: 1, sound, volume, repeat, gap_sec: gapSec };
      const common = {
        label: label.trim(),
        days,
        alert_style: alertStyle,
        quiet_ok: quietOk,
        escalate_after_min: escalate === '' ? null : Number(escalate),
        oled_text: oledText.trim() || null,
        led_color: ledColor,
        led_brightness: ledBrightness,
        is_active: active,
      };

      const existingByTime = new Map(rows.map((row) => [row.time_of_day.slice(0, 5), row]));

      for (const time of uniqueTimes) {
        const existing = existingByTime.get(time);
        if (existing) {
          existingByTime.delete(time);
          await authedRequest('med-schedules', {
            method: 'PATCH',
            query: { id: existing.id },
            body: { ...common, time_of_day: time },
          });
        } else {
          await authedRequest('med-schedules', {
            method: 'POST',
            body: { patient_id: patientId, compart_no: compartmentNo, time_of_day: time, ...common },
          });
        }
      }

      for (const leftover of existingByTime.values()) {
        await authedRequest('med-schedules', { method: 'DELETE', query: { id: leftover.id } });
      }

      await onSaved(`บันทึกการตั้งค่าช่อง ${compartmentNo} เรียบร้อยแล้ว`);
    } catch (e) {
      setError(e.message || 'บันทึกไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      wide
      title={`ตั้งค่าช่อง ${compartmentNo} · ${label || FALLBACK_LABEL[compartmentNo - 1]}`}
      subtitle="กำหนดชื่อยา เวลา วัน และเสียงเตือนสำหรับช่องนี้"
      footer={
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Button variant="secondary" onClick={handlePreview}>
            <Play size={15} aria-hidden="true" /> ทดลองเสียงเตือน
          </Button>
          <div className="sm:ml-auto">
            <Button variant="primary" onClick={handleSave} loading={saving} className="w-full sm:w-auto">
              <Save size={16} aria-hidden="true" /> บันทึกช่องนี้
            </Button>
          </div>
        </div>
      }
    >
      {error && (
        <div role="alert" className="mb-4 rounded-xl border border-[var(--negative-border)] bg-[var(--negative-bg)] p-3.5 text-sm text-[var(--negative)]">
          {error}
        </div>
      )}

      <div className="space-y-6">
        <section className="space-y-4">
          <h3 className="text-base font-bold text-[var(--text)]">ข้อมูลยาและเวลา</h3>
          <Field label="ชื่อยาหรือมื้อยา">
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              maxLength={120}
              className={inputClass}
              placeholder="เช่น ยาลดความดัน เช้า"
            />
          </Field>

          <div>
            <span className="mb-2 block text-[15px] font-semibold text-[var(--text)]">เวลารับประทาน ({times.length} เวลา)</span>
            <div className="space-y-2">
              {times.map((time, index) => (
                <div key={index} className="flex items-center gap-2">
                  <TimeInput value={time} onChange={(value) => updateTime(index, value)} ariaLabel={`เวลาที่ ${index + 1}`} />
                  <button
                    type="button"
                    onClick={() => removeTime(index)}
                    disabled={times.length === 1}
                    aria-label="ลบเวลานี้"
                    className="grid h-11 w-11 place-items-center rounded-xl border border-[var(--border)] text-[var(--muted)] hover:bg-[var(--bg-subtle)] disabled:opacity-40"
                  >
                    <X size={16} />
                  </button>
                </div>
              ))}
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setTimes((current) => [...current, '12:00'])}
              disabled={times.length >= 6}
              className="mt-2.5"
            >
              + เพิ่มเวลาในช่องนี้
            </Button>
          </div>

          <div>
            <span className="mb-2 block text-[15px] font-semibold text-[var(--text)]">วันที่เตือน</span>
            <DayPicker value={days} onChange={setDays} />
          </div>
        </section>

        <section className="space-y-4 border-t border-[var(--rule)] pt-5">
          <h3 className="text-base font-bold text-[var(--text)]">เสียงเตือน</h3>
          <Segmented ariaLabel="รูปแบบเสียงเตือน" value={sound} onChange={setSound} options={SOUND_OPTIONS} />
          <Field label="ความดังเสียง" hint="กำหนดขั้นต่ำ 20% เพื่อให้ได้ยินชัดเจน">
            <Slider value={volume} min={20} max={100} step={5} onChange={setVolume} ariaLabel="ความดัง" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="เตือนซ้ำ (ครั้ง)">
              <input
                type="number"
                min={1}
                max={5}
                value={repeat}
                onChange={(e) => setRepeat(Math.max(1, Math.min(5, Number(e.target.value) || 1)))}
                className={inputClass}
              />
            </Field>
            <Field label="เว้นระยะ (วินาที)">
              <input
                type="number"
                min={10}
                max={120}
                step={5}
                value={gapSec}
                onChange={(e) => setGapSec(Math.max(10, Math.min(120, Number(e.target.value) || 10)))}
                className={inputClass}
              />
            </Field>
          </div>
        </section>

        <section className="space-y-4 border-t border-[var(--rule)] pt-5">
          <h3 className="text-base font-bold text-[var(--text)]">ไฟนำทางและหน้าจอกล่องยา</h3>
          <div>
            <span className="mb-2 block text-[15px] font-semibold text-[var(--text)]">สีไฟประจำช่อง</span>
            <ColorSwatch value={ledColor} onChange={setLedColor} />
          </div>
          <Field label="ความสว่างไฟ">
            <Slider value={ledBrightness} min={0} max={100} step={5} onChange={setLedBrightness} ariaLabel="ความสว่างไฟ" />
          </Field>
          <Field label="ข้อความสั้นบนหน้าจอกล่องยา" hint={`${oledText.length}/20 ตัวอักษร`}>
            <input
              value={oledText}
              onChange={(e) => setOledText(e.target.value.slice(0, 20))}
              maxLength={20}
              className={inputClass}
              placeholder="เช่น ช่อง 3 · มื้อเย็น"
            />
          </Field>
        </section>

        <section className="space-y-3 border-t border-[var(--rule)] pt-5">
          <h3 className="text-base font-bold text-[var(--text)]">เมื่อผู้ป่วยยังไม่เปิดช่องยา</h3>
          <Field label="รอกี่นาทีก่อนแจ้งเตือนผู้ดูแล">
            <div className="flex items-center gap-2.5">
              <input
                type="number"
                min={0}
                max={120}
                value={escalate}
                onChange={(e) => setEscalate(e.target.value === '' ? '' : Math.max(0, Math.min(120, Number(e.target.value))))}
                className={`${inputClass} w-28 tabular-nums`}
              />
              <span className="text-sm text-[var(--muted)]">นาที</span>
            </div>
          </Field>
          <Switch
            checked={quietOk}
            onChange={setQuietOk}
            label="เตือนเสียงปกติในช่วงเวลาพักผ่อน"
            hint="หากปิด ระบบจะลดระดับเสียงลงอัตโนมัติในช่วงกลางคืน"
          />
          <Switch
            checked={active}
            onChange={setActive}
            label="เปิดใช้งานช่องยานี้"
            hint="ปิดไว้ชั่วคราวเมื่อช่องยาว่าง โดยไม่ต้องลบข้อมูลที่ตั้งไว้"
          />
        </section>
      </div>
    </Sheet>
  );
}
