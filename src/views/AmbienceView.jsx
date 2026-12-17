import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Moon, Pencil, Play, Plus, RefreshCw, Save, Sparkles, Sun, Trash2, XCircle,
} from 'lucide-react';
import {
  Badge, Button, Card, ColorSwatch, ConfirmDialog, DayPicker, Field, PatientPicker, Sheet,
  SkeletonBlock, Slider, Switch, TimeInput, Timeline, ViewHeader, fmtMinutes, inputClass, toMinutes,
} from '../components/ui.jsx';

function windowLength(profile) {
  return profile.start_min < profile.end_min
    ? profile.end_min - profile.start_min
    : 1440 - profile.start_min + profile.end_min;
}

function containsNow(profile, nowMin, nowDow) {
  if (!(profile.days || []).includes(nowDow)) return false;
  if (profile.start_min < profile.end_min) {
    return nowMin >= profile.start_min && nowMin < profile.end_min;
  }
  return nowMin >= profile.start_min || nowMin < profile.end_min;
}

export default function AmbienceView({ patients, patientId, onPatientChange, authedRequest, onNotice, onBack }) {
  const [profiles, setProfiles] = useState([]);
  const [defaults, setDefaults] = useState([]);
  const [nowMin, setNowMin] = useState(0);
  const [nowDow, setNowDow] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);

  const load = useCallback(async () => {
    if (!patientId) { setProfiles([]); setLoading(false); return; }
    setLoading(true);
    setError('');
    try {
      const result = await authedRequest('ambience', { query: { patient_id: patientId }, retries: 1 });
      setProfiles(result.profiles || []);
      setDefaults(result.defaults || []);
      setNowMin(result.now_min ?? 0);
      setNowDow(result.now_dow ?? 0);
    } catch (e) {
      setError(e.message || 'โหลดช่วงเวลาไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, [authedRequest, patientId]);

  useEffect(() => { load(); }, [load]);

  const active = useMemo(() => {
    const matches = profiles
      .filter((profile) => profile.is_active && containsNow(profile, nowMin, nowDow))
      .sort((a, b) => windowLength(a) - windowLength(b));
    return matches[0] || null;
  }, [profiles, nowMin, nowDow]);

  async function seedDefaults() {
    setBusy('seed');
    try {
      await authedRequest('ambience', { method: 'POST', body: { patient_id: patientId, defaults: true } });
      await load();
      onNotice?.({ kind: 'success', text: 'เพิ่มช่วงเวลาแนะนำ 3 ช่วงเรียบร้อยแล้ว' });
    } catch (e) {
      onNotice?.({ kind: 'error', text: e.message || 'เพิ่มค่าแนะนำไม่สำเร็จ' });
    } finally {
      setBusy('');
    }
  }

  async function toggle(profile) {
    setBusy(profile.id);
    try {
      await authedRequest('ambience', { method: 'PATCH', query: { id: profile.id }, body: { is_active: !profile.is_active } });
      await load();
    } catch (e) {
      onNotice?.({ kind: 'error', text: e.message || 'เปลี่ยนสถานะไม่สำเร็จ' });
    } finally {
      setBusy('');
    }
  }

  async function confirmRemove() {
    if (!deleteTarget) return;
    setBusy(deleteTarget.id);
    try {
      await authedRequest('ambience', { method: 'DELETE', query: { id: deleteTarget.id } });
      setDeleteTarget(null);
      await load();
      onNotice?.({ kind: 'success', text: 'ลบช่วงเวลาแล้ว' });
    } catch (e) {
      onNotice?.({ kind: 'error', text: e.message || 'ลบไม่สำเร็จ' });
    } finally {
      setBusy('');
    }
  }

  async function preview(profile) {
    setBusy(`preview-${profile.id}`);
    try {
      await authedRequest('device-command', {
        method: 'POST',
        body: {
          patient_id: patientId,
          command_type: 'SET_AMBIENCE',
          ttl_sec: 30,
          payload: {
            led_brightness: profile.led_brightness,
            led_color: profile.led_color,
            volume: profile.volume,
            wrist_brightness: profile.wrist_brightness,
            mute_amp: profile.mute_amp,
          },
        },
      });
      onNotice?.({ kind: 'success', text: 'ส่งค่าแสงและเสียงไปทดสอบที่อุปกรณ์เป็นเวลา 30 วินาทีแล้ว' });
    } catch (e) {
      onNotice?.({ kind: 'error', text: e.message || 'ส่งคำสั่งไม่สำเร็จ (อุปกรณ์อาจไม่ได้เชื่อมต่อ)' });
    } finally {
      setBusy('');
    }
  }

  return (
    <div className="space-y-5">
      <ViewHeader
        title="แสงและเสียงตามเวลา"
        subtitle="ตั้งเวลาหรี่ไฟ ลดความดังเสียง และปรับความสว่างหน้าจอกำไลให้เหมาะกับช่วงพักผ่อน"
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
          <button type="button" onClick={load} className="font-bold underline">ลองใหม่</button>
        </div>
      )}

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-[var(--text)]">แผนผังตลอด 24 ชั่วโมง</h2>
          <div className="text-sm text-[var(--muted)]">
            เวลาปัจจุบัน {fmtMinutes(nowMin)} น.
            {active ? ` · กำลังใช้ “${active.name}”` : ' · ยังไม่มีช่วงที่ทำงานตอนนี้'}
          </div>
        </div>
        <div className="mt-3.5">
          <Timeline profiles={profiles} />
        </div>
        {active && (
          <div className="mt-3.5 flex flex-wrap items-center gap-2 rounded-xl bg-[var(--bg-active)] px-3.5 py-2.5 text-sm text-[var(--accent-strong)] dark:text-[var(--accent)]">
            <Moon size={16} aria-hidden="true" />
            <span className="font-bold">{active.name}:</span>
            <span>ไฟ {active.led_brightness}% · เสียง {active.volume}% · จอกำไล {active.wrist_brightness}%</span>
          </div>
        )}
      </Card>

      <div className="space-y-3">
        {loading && <SkeletonBlock className="h-32 rounded-2xl" />}

        {!loading && profiles.length === 0 && (
          <Card className="border-dashed p-8 text-center">
            <Sparkles size={28} className="mx-auto text-[var(--accent)]" aria-hidden="true" />
            <h2 className="mt-3 text-lg font-bold text-[var(--text)]">ยังไม่มีช่วงเวลาแสงและเสียง</h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm leading-6 text-[var(--muted)]">
              เริ่มต้นอย่างรวดเร็วด้วย 3 ช่วงเวลาแนะนำ หรือสร้างช่วงเวลาใหม่ตามกิจวัตรของบ้าน
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2.5">
              <Button variant="primary" onClick={seedDefaults} loading={busy === 'seed'} disabled={defaults.length === 0}>
                <Sparkles size={16} aria-hidden="true" /> ใช้ 3 ช่วงแนะนำ
              </Button>
              <Button variant="secondary" onClick={() => setEditing('new')}>
                <Plus size={16} aria-hidden="true" /> สร้างเอง
              </Button>
            </div>
          </Card>
        )}

        {profiles.map((profile) => (
          <Card key={profile.id} className={profile.is_active ? '' : 'opacity-75 bg-[var(--bg-subtle)]/50'}>
            <div className="flex flex-col gap-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-start gap-3.5">
                <span
                  className="mt-0.5 h-9 w-9 shrink-0 rounded-xl border border-black/10"
                  style={{ backgroundColor: profile.led_color, opacity: profile.is_active ? 0.92 : 0.35 }}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-bold text-[var(--text)]">{profile.name}</span>
                    {profile.id === active?.id && <Badge tone="teal">กำลังใช้งาน</Badge>}
                    {!profile.is_active && <Badge tone="slate">ปิดอยู่</Badge>}
                  </div>
                  <div className="mt-1 text-sm text-[var(--muted)]">
                    {fmtMinutes(profile.start_min)}–{fmtMinutes(profile.end_min)} น. · ไฟ {profile.led_brightness}% · เสียง {profile.volume}% · จอกำไล {profile.wrist_brightness}%
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {(profile.days || []).length === 7 ? (
                      <span className="text-xs text-[var(--muted)]">ทุกวัน</span>
                    ) : (
                      (profile.days || []).map((day) => (
                        <span key={day} className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-xs font-semibold text-[var(--text)]">
                          {['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'][day]}
                        </span>
                      ))
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  loading={busy === `preview-${profile.id}`}
                  onClick={() => preview(profile)}
                >
                  <Play size={14} aria-hidden="true" /> ทดสอบบนเครื่อง
                </Button>
                <Button variant="secondary" size="sm" onClick={() => setEditing(profile)}>
                  <Pencil size={14} aria-hidden="true" /> แก้ไข
                </Button>
                <Button variant="secondary" size="sm" loading={busy === profile.id} onClick={() => toggle(profile)}>
                  {profile.is_active ? <Moon size={14} aria-hidden="true" /> : <Sun size={14} aria-hidden="true" />}
                  {profile.is_active ? 'ปิด' : 'เปิด'}
                </Button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(profile)}
                  disabled={busy === profile.id}
                  aria-label={`ลบช่วงเวลา ${profile.name}`}
                  className="grid h-10 w-10 place-items-center rounded-xl border border-[var(--border)] text-[var(--muted)] hover:border-[var(--negative-border)] hover:bg-[var(--negative-bg)] hover:text-[var(--negative)]"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          </Card>
        ))}

        {profiles.length > 0 && (
          <Button variant="secondary" onClick={() => setEditing('new')} className="w-full border-dashed">
            <Plus size={16} aria-hidden="true" /> เพิ่มช่วงเวลาใหม่
          </Button>
        )}
      </div>

      {editing && (
        <AmbienceEditor
          key={editing === 'new' ? 'new' : editing.id}
          profile={editing === 'new' ? null : editing}
          patientId={patientId}
          authedRequest={authedRequest}
          onClose={() => setEditing(null)}
          onSaved={async (message) => {
            setEditing(null);
            await load();
            onNotice?.({ kind: 'success', text: message });
          }}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="ลบช่วงเวลานี้?"
        message={`ต้องการลบช่วงเวลา “${deleteTarget?.name || ''}” ออกจากตารางหรือไม่`}
        confirmLabel="ลบช่วงเวลา"
        tone="danger"
        loading={Boolean(deleteTarget && busy === deleteTarget.id)}
        onConfirm={confirmRemove}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

function AmbienceEditor({ profile, patientId, authedRequest, onClose, onSaved }) {
  const isNew = !profile;

  const [name, setName] = useState(profile?.name || '');
  const [start, setStart] = useState(fmtMinutes(profile?.start_min ?? 13 * 60));
  const [end, setEnd] = useState(fmtMinutes(profile?.end_min ?? 15 * 60));
  const [days, setDays] = useState(profile?.days?.length ? profile.days : [0, 1, 2, 3, 4, 5, 6]);
  const [ledBrightness, setLedBrightness] = useState(profile?.led_brightness ?? 25);
  const [ledColor, setLedColor] = useState(profile?.led_color || '#FFB46B');
  const [volume, setVolume] = useState(profile?.volume ?? 30);
  const [wristBrightness, setWristBrightness] = useState(profile?.wrist_brightness ?? 20);
  const [muteAmp, setMuteAmp] = useState(Boolean(profile?.mute_amp));
  const [isActive, setIsActive] = useState(profile?.is_active !== false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSave() {
    setError('');
    if (!name.trim()) { setError('กรุณาตั้งชื่อช่วงเวลา'); return; }
    if (toMinutes(start) === toMinutes(end)) { setError('เวลาเริ่มและสิ้นสุดต้องไม่ตรงกัน'); return; }
    if (days.length === 0) { setError('เลือกอย่างน้อย 1 วัน'); return; }

    setSaving(true);
    try {
      const body = {
        name: name.trim(),
        start_min: toMinutes(start),
        end_min: toMinutes(end),
        days,
        led_brightness: ledBrightness,
        led_color: ledColor,
        volume,
        wrist_brightness: wristBrightness,
        mute_amp: muteAmp,
        is_active: isActive,
      };

      if (isNew) {
        await authedRequest('ambience', { method: 'POST', body: { patient_id: patientId, ...body } });
      } else {
        await authedRequest('ambience', { method: 'PATCH', query: { id: profile.id }, body });
      }

      await onSaved(isNew ? 'เพิ่มช่วงเวลาเรียบร้อยแล้ว' : 'บันทึกช่วงเวลาเรียบร้อยแล้ว');
    } catch (e) {
      setError(e.message || 'บันทึกไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={isNew ? 'เพิ่มช่วงเวลาใหม่' : `แก้ไขช่วง “${profile.name}”`}
      subtitle="สามารถตั้งเวลาคร่อมเที่ยงคืนได้ เช่น 21:30–06:30"
      footer={
        <Button variant="primary" onClick={handleSave} loading={saving} className="w-full">
          <Save size={16} aria-hidden="true" /> บันทึกช่วงเวลา
        </Button>
      }
    >
      {error && (
        <div role="alert" className="mb-4 rounded-xl border border-[var(--negative-border)] bg-[var(--negative-bg)] p-3.5 text-sm text-[var(--negative)]">
          {error}
        </div>
      )}

      <div className="space-y-4">
        <Field label="ชื่อช่วงเวลา">
          <input value={name} onChange={(e) => setName(e.target.value.slice(0, 60))} maxLength={60} className={inputClass} placeholder="เช่น ช่วงเข้านอน" />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="เวลาเริ่ม">
            <TimeInput value={start} onChange={setStart} ariaLabel="เวลาเริ่ม" />
          </Field>
          <Field label="เวลาสิ้นสุด">
            <TimeInput value={end} onChange={setEnd} ariaLabel="เวลาสิ้นสุด" />
          </Field>
        </div>

        <div>
          <span className="mb-2 block text-[15px] font-semibold text-[var(--text)]">วันที่ใช้งาน</span>
          <DayPicker value={days} onChange={setDays} />
        </div>

        <Field label="ความสว่างไฟนำทาง">
          <Slider value={ledBrightness} onChange={setLedBrightness} ariaLabel="ความสว่างไฟ" />
        </Field>

        <div>
          <span className="mb-2 block text-[15px] font-semibold text-[var(--text)]">สีไฟ</span>
          <ColorSwatch value={ledColor} onChange={setLedColor} />
        </div>

        <Field label="ความดังเสียงเตือน">
          <Slider value={volume} min={20} max={100} onChange={setVolume} ariaLabel="ความดังเสียง" />
        </Field>

        <Field label="ความสว่างหน้าจอกำไลข้อมือ">
          <Slider value={wristBrightness} onChange={setWristBrightness} ariaLabel="ความสว่างหน้าจอกำไล" />
        </Field>

        <Switch checked={muteAmp} onChange={setMuteAmp} label="ปิดเสียงเตือนชั่วคราวในช่วงนี้" hint="แสดงเฉพาะแสงไฟเตือนแทนเสียง" />
        <Switch checked={isActive} onChange={setIsActive} label="เปิดใช้งานช่วงเวลานี้" />
      </div>
    </Sheet>
  );
}
