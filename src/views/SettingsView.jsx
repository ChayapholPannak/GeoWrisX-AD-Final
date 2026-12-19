import { useEffect, useState } from 'react';
import { useAuth } from '@clerk/react';
import {
  BellRing, Clock3, Download, LogOut, MapPinned, Moon, Pill,
  Save, ShieldCheck, Sun, UserRound, Users,
} from 'lucide-react';
import { Button, Card, Field, Switch, ViewHeader, inputClass } from '../components/ui.jsx';
import DeviceManager from '../components/DeviceManager.jsx';

export default function SettingsView({
  profile,
  email,
  patients,
  devices,
  inviteCount,
  prefs,
  savingPrefs,
  savingProfile,
  onSavePrefs,
  onSaveProfile,
  onBack,
  onNavigate,
  onSignOut,
  authedRequest,
  onReload,
  initialPatientId = '',
  largeText,
  onToggleLargeText,
  dark,
  onToggleDark,
  focusDevice = null,
}) {
  const { getToken } = useAuth();
  const [draft, setDraft] = useState(prefs);
  const [profileDraft, setProfileDraft] = useState(profile);
  const [saveError, setSaveError] = useState('');
  const [savedAt, setSavedAt] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  useEffect(() => { setDraft(prefs); }, [prefs]);
  useEffect(() => { setProfileDraft(profile); }, [profile]);

  const channels = draft.notify_channels || {};
  const ui = draft.ui || {};

  function patch(key, value) {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setSavedAt('');
  }

  function patchChannel(key, value) {
    setDraft((prev) => ({
      ...prev,
      notify_channels: { ...(prev.notify_channels || {}), [key]: value },
    }));
    setSavedAt('');
  }

  function patchUi(key, value) {
    setDraft((prev) => ({
      ...prev,
      ui: { ...(prev.ui || {}), [key]: value },
    }));
    setSavedAt('');
  }

  async function handleSavePrefs() {
    setSaveError('');
    const err = await onSavePrefs(draft);
    if (err) setSaveError(err);
    else setSavedAt(new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }));
  }

  async function handleProfileSubmit(e) {
    e.preventDefault();
    await onSaveProfile(profileDraft);
  }

  async function handleExport() {
    setExportError('');
    setExporting(true);
    try {
      const token = await getToken();
      const response = await fetch('/api/export', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!response.ok) {
        const res = await response.json().catch(() => ({}));
        throw new Error(res.error || 'ดาวน์โหลดข้อมูลไม่สำเร็จ');
      }
      const disposition = response.headers.get('content-disposition') || '';
      const plain = /filename="([^"]+)"/i.exec(disposition);
      const filename = plain ? plain[1] : 'geowrisx-account.json';
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (e) {
      setExportError(e.message || 'ดาวน์โหลดข้อมูลไม่สำเร็จ');
    } finally {
      setExporting(false);
    }
  }

  const activePatients = patients.filter((p) => !p.is_archived);
  const activeDevices = devices.filter((d) => !d.is_archived);

  return (
    <div className="space-y-6">
      <ViewHeader
        title="โปรไฟล์และการตั้งค่า"
        subtitle="แก้ไขข้อมูลส่วนตัว เลือกขนาดตัวอักษร ตั้งค่าการแจ้งเตือน และจัดการบัญชี"
        onBack={onBack}
      />

      {/* Quick jump to specialized settings */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {[
          ['meds', Pill, 'ตั้งค่าช่องยา'],
          ['routines', Clock3, 'กิจวัตรประจำวัน'],
          ['ambience', Moon, 'แสงและเสียง'],
          ['sundown', Sun, 'ประเมินช่วงเย็น–ค่ำ'],
        ].map(([target, Icon, label]) => (
          <button
            key={target}
            type="button"
            onClick={() => onNavigate?.(target)}
            className="gx-card-interactive flex min-h-14 items-center gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-left text-sm font-semibold text-[var(--text)]"
          >
            <Icon size={18} className="shrink-0 text-[var(--accent)]" aria-hidden="true" />
            <span className="truncate">{label}</span>
          </button>
        ))}
      </div>

      {saveError && (
        <div role="alert" className="rounded-xl border border-[var(--negative-border)] bg-[var(--negative-bg)] p-4 text-sm text-[var(--negative)]">
          {saveError}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Left column: Caregiver Profile + Display */}
        <div className="space-y-5">
          <Card aria-labelledby="set-profile">
            <h2 id="set-profile" className="flex items-center gap-2 text-lg font-bold text-[var(--text)]">
              <UserRound size={19} className="text-[var(--accent)]" aria-hidden="true" /> ข้อมูลผู้ดูแล (บัญชีของฉัน)
            </h2>
            <p className="mt-1 text-sm text-[var(--muted)]">
              ชื่อและเบอร์ติดต่อจะแสดงให้สมาชิกในทีมผู้ดูแลเห็น
            </p>
            <form onSubmit={handleProfileSubmit} className="mt-4 space-y-3.5">
              <Field label="ชื่อที่แสดง">
                <input
                  value={profileDraft.full_name}
                  onChange={(e) => setProfileDraft((p) => ({ ...p, full_name: e.target.value }))}
                  required
                  minLength={2}
                  maxLength={100}
                  placeholder="ชื่อ-นามสกุล หรือชื่อเล่น"
                  className={inputClass}
                />
              </Field>
              <Field label="อีเมลบัญชี" hint="จัดการอีเมลและรหัสผ่านได้ที่หน้าบัญชีผู้ใช้">
                <input
                  value={email}
                  readOnly
                  className={`${inputClass} cursor-not-allowed opacity-75`}
                />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="เบอร์โทรศัพท์ (ไม่บังคับ)">
                  <input
                    type="tel"
                    value={profileDraft.phone}
                    onChange={(e) => setProfileDraft((p) => ({ ...p, phone: e.target.value }))}
                    maxLength={30}
                    placeholder="เช่น 081-234-5678"
                    className={inputClass}
                  />
                </Field>
                <Field label="ความสัมพันธ์กับผู้ป่วย">
                  <input
                    value={profileDraft.relationship_to_patient}
                    onChange={(e) => setProfileDraft((p) => ({ ...p, relationship_to_patient: e.target.value }))}
                    maxLength={80}
                    placeholder="เช่น บุตร / ผู้ดูแลหลัก"
                    className={inputClass}
                  />
                </Field>
              </div>
              <Button type="submit" variant="primary" loading={savingProfile}>
                <Save size={16} aria-hidden="true" /> บันทึกข้อมูลส่วนตัว
              </Button>
            </form>
          </Card>

          <Card aria-labelledby="set-display">
            <h2 id="set-display" className="flex items-center gap-2 text-lg font-bold text-[var(--text)]">
              <Sun size={19} className="text-[var(--accent)]" aria-hidden="true" /> การแสดงผลบนหน้าจอ
            </h2>
            <p className="mt-1 text-sm text-[var(--muted)]">
              ปรับให้อ่านสบายตาและใช้งานถนัดตามความต้องการของคุณ
            </p>
            <div className="mt-4 space-y-2.5">
              <Switch
                checked={largeText}
                label="ตัวอักษรขนาดใหญ่"
                hint="ขยายตัวอักษรทั้งแอปให้อ่านง่ายขึ้นสำหรับผู้สูงอายุ"
                onChange={onToggleLargeText}
              />
              <Switch
                checked={dark}
                label="โหมดกลางคืน (พื้นหลังเข้ม)"
                hint="ช่วยลดแสงจ้าเมื่อเปิดดูตอนกลางคืน"
                onChange={onToggleDark}
              />
            </div>
          </Card>

          <Card aria-labelledby="set-team">
            <div className="flex items-center justify-between gap-2">
              <h2 id="set-team" className="flex items-center gap-2 text-lg font-bold text-[var(--text)]">
                <Users size={19} className="text-[var(--accent)]" aria-hidden="true" /> ผู้ป่วยและทีมผู้ดูแล
              </h2>
              <span className="text-sm text-[var(--muted)]">
                {activePatients.length} คน · {inviteCount > 0 ? `คำเชิญรอ ${inviteCount} รายการ` : `${activeDevices.length} เครื่อง`}
              </span>
            </div>
            {activePatients.length === 0 ? (
              <p className="mt-3 text-sm text-[var(--muted)]">ยังไม่มีรายชื่อผู้ป่วย</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {activePatients.map((p) => (
                  <li
                    key={p.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[var(--rule)] bg-[var(--bg-subtle)]/50 px-3.5 py-2.5 text-sm"
                  >
                    <span className="font-semibold text-[var(--text)]">{p.display_name}</span>
                    <span className="text-right text-xs text-[var(--muted)]">
                      {devices.filter((d) => d.patient_id === p.id && !d.is_archived).length} อุปกรณ์
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="tonal" size="sm" onClick={() => onNavigate?.('patients')}>
                <Users size={15} aria-hidden="true" /> จัดการผู้ป่วยและทีม {inviteCount > 0 ? `(มีคำเชิญ ${inviteCount})` : ''}
              </Button>
              <Button variant="secondary" size="sm" onClick={() => onNavigate?.('track')}>
                <MapPinned size={15} aria-hidden="true" /> ตั้งค่าพื้นที่แจ้งเตือน
              </Button>
            </div>
          </Card>
        </div>

        {/* Right column: Notifications + Privacy + Export */}
        <div className="space-y-5">
          <Card aria-labelledby="set-notify">
            <div className="flex items-center justify-between gap-2">
              <h2 id="set-notify" className="flex items-center gap-2 text-lg font-bold text-[var(--text)]">
                <BellRing size={19} className="text-[var(--accent)]" aria-hidden="true" /> การแจ้งเตือนทางอีเมล
              </h2>
            </div>
            <p className="mt-1 text-sm text-[var(--muted)]">
              เลือกเหตุการณ์ที่ต้องการให้ระบบส่งอีเมลแจ้งเตือนผู้ดูแล
            </p>
            <div className="mt-4 space-y-2.5">
              <Switch
                checked={draft.notify_email !== false}
                label="เปิดรับอีเมลแจ้งเตือน"
                hint="ปิดไว้ชั่วคราวหากไม่ต้องการรับอีเมลใดๆ"
                onChange={(v) => patch('notify_email', v)}
              />
              {[
                ['sos', 'ขอความช่วยเหลือ / ตรวจพบการล้ม', 'แจ้งเตือนทันทีเมื่อผู้ป่วยกดปุ่มฉุกเฉินหรือเกิดเหตุ'],
                ['geofence', 'ออกนอกพื้นที่ปลอดภัย', 'แจ้งเมื่อกำไลข้อมือออกนอกบริเวณที่ตั้งไว้'],
                ['tamper', 'ถอดสายรัดออก', 'แจ้งเมื่อกำไลถูกถอดหรือเปิดฝาอุปกรณ์'],
                ['battery', 'แบตเตอรี่ต่ำ', 'แจ้งเตือนล่วงหน้าก่อนแบตเตอรี่อุปกรณ์จะหมด'],
                ['meds', 'ลืมรับประทานยาตามเวลา', 'แจ้งเมื่อเลยเวลารับประทานยาแล้วยังไม่มีการเปิดกล่องยา'],
                ['daily_summary', 'สรุปประจำวัน', 'ส่งรายงานสรุปการดูแลให้วันละ 1 ครั้ง'],
              ].map(([key, label, hint]) => (
                <Switch
                  key={key}
                  checked={channels[key] !== false}
                  disabled={draft.notify_email === false}
                  label={label}
                  hint={hint}
                  onChange={(v) => patchChannel(key, v)}
                />
              ))}
            </div>
          </Card>

          <Card aria-labelledby="set-privacy">
            <h2 id="set-privacy" className="flex items-center gap-2 text-lg font-bold text-[var(--text)]">
              <ShieldCheck size={19} className="text-[var(--accent)]" aria-hidden="true" /> ข้อมูลสุขภาพและความเป็นส่วนตัว
            </h2>
            <div className="mt-4 space-y-2.5">
              <Switch
                checked={ui.show_hr !== false}
                label="แสดงข้อมูลชีพจร (HR)"
                onChange={(v) => patchUi('show_hr', v)}
              />
              <Switch
                checked={ui.show_sleep !== false}
                label="แสดงข้อมูลการนอน"
                onChange={(v) => patchUi('show_sleep', v)}
              />
              <Switch
                checked={ui.show_files !== false}
                label="แสดงเอกสารแนบของผู้ป่วย"
                onChange={(v) => patchUi('show_files', v)}
              />
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-[var(--rule)] pt-4">
              <Button variant="primary" onClick={handleSavePrefs} loading={savingPrefs}>
                <Save size={16} aria-hidden="true" /> บันทึกการตั้งค่าแจ้งเตือน
              </Button>
              {savedAt && (
                <span role="status" className="text-sm font-semibold text-[var(--positive)]">
                  บันทึกแล้วเมื่อ {savedAt}
                </span>
              )}
            </div>

            <p className="mt-4 text-xs leading-5 text-[var(--muted)]">
              ข้อมูลตำแหน่งถูกเก็บไม่เกิน 30 วัน และการแจ้งเตือนที่รับทราบแล้วไม่เกิน 365 วัน ระบบจะลบข้อมูลเก่าอัตโนมัติทุกวัน
            </p>

            {exportError && (
              <div role="alert" className="mt-3 rounded-xl border border-[var(--negative-border)] bg-[var(--negative-bg)] p-3 text-sm text-[var(--negative)]">
                {exportError}
              </div>
            )}

            <div className="mt-4 flex flex-wrap gap-2.5">
              <Button variant="secondary" size="sm" onClick={handleExport} loading={exporting}>
                <Download size={15} aria-hidden="true" /> ดาวน์โหลดข้อมูลของฉัน (JSON)
              </Button>
              <a
                href="/privacy"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-3.5 text-sm font-semibold text-[var(--text)] hover:bg-[var(--bg-subtle)]"
              >
                <ShieldCheck size={15} aria-hidden="true" /> ประกาศความเป็นส่วนตัว
              </a>
            </div>
          </Card>

          {/* Sign out card (especially useful on mobile where topbar stays uncluttered) */}
          <Card className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-bold text-[var(--text)]">ออกจากระบบ</div>
              <div className="text-sm text-[var(--muted)]">ลงชื่อออกจากบัญชี {email || 'ผู้ดูแล'}</div>
            </div>
            <Button variant="danger" onClick={onSignOut}>
              <LogOut size={16} aria-hidden="true" /> ออกจากระบบ
            </Button>
          </Card>
        </div>
      </div>

      <DeviceManager
        patients={patients}
        devices={devices}
        authedRequest={authedRequest}
        onChanged={onReload}
        initialPatientId={initialPatientId || ''}
        focusDevice={focusDevice}
      />
    </div>
  );
}
