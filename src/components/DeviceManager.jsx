import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Battery, Check, Copy, Cpu, KeyRound, Pill, Plus, RotateCcw, Save, Settings,
  Trash2, Watch,
} from 'lucide-react';
import { Badge, Button, Card, Field, Segmented, inputClass } from './ui.jsx';
import EasyConnect from './EasyConnect.jsx';

const TYPE_META = {
  pillbox: { label: 'กล่องยา', icon: Pill },
  wristband: { label: 'สายรัด', icon: Watch },
  gateway: { label: 'เกตเวย์', icon: Cpu },
};

const TYPE_OPTIONS = [
  { value: 'pillbox', label: 'กล่องยา' },
  { value: 'wristband', label: 'สายรัด' },
  { value: 'gateway', label: 'เกตเวย์' },
];

const STATUS_TEXT = {
  online: 'ออนไลน์',
  offline: 'ออฟไลน์',
  unknown: 'ยังไม่เชื่อมต่อ',
};

function when(value) {
  if (!value) return 'ยังไม่เคยเชื่อมต่อ';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('th-TH', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  });
}

/**
 * Device registry inside Settings: register a device, copy its one-time
 * credentials into the firmware, rotate the secret or archive the device.
 * Device-specific actions (rename, notes, rotate, archive) live in a separate
 * settings panel opened from each device's "ตั้งค่าอุปกรณ์" button.
 * Talks to /api/devices (Clerk session) and asks the dashboard to reload.
 */
export default function DeviceManager({
  patients, devices, authedRequest, onChanged, initialPatientId = '', focusDevice = null,
}) {
  const activePatients = useMemo(() => patients.filter((p) => !p.is_archived), [patients]);
  const [patientId, setPatientId] = useState(initialPatientId || activePatients[0]?.id || '');
  const [deviceType, setDeviceType] = useState('pillbox');
  const [deviceName, setDeviceName] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [credentials, setCredentials] = useState(null);
  const [copied, setCopied] = useState('');
  const [confirm, setConfirm] = useState(null); // { id, kind: 'rotate' | 'archive' }
  const [settingsId, setSettingsId] = useState('');
  const [deviceDraft, setDeviceDraft] = useState({ device_name: '', notes: '' });
  const [savingDetails, setSavingDetails] = useState(false);
  const rowRefs = useRef(new Map());
  const handledFocusRef = useRef(null);

  useEffect(() => {
    if (initialPatientId) setPatientId(initialPatientId);
  }, [initialPatientId]);

  useEffect(() => {
    if (patientId && activePatients.some((p) => p.id === patientId)) return;
    setPatientId(activePatients[0]?.id || '');
  }, [activePatients, patientId]);

  // Deep link from a dashboard device card: jump to the right patient and
  // open that device's settings panel once (not again after every reload).
  useEffect(() => {
    if (!focusDevice) return;
    const key = focusDevice.nonce || `${focusDevice.patientId || ''}:${focusDevice.deviceId || ''}`;
    if (handledFocusRef.current === key) return;
    const target = focusDevice.deviceId
      ? devices.find((d) => d.id === focusDevice.deviceId)
      : null;
    if (focusDevice.deviceId && !target) return;
    handledFocusRef.current = key;
    if (target) {
      setPatientId(target.patient_id);
      setSettingsId(target.id);
      setDeviceDraft({ device_name: target.device_name || '', notes: target.notes || '' });
      setConfirm(null);
      setError('');
      setMessage('');
    } else if (focusDevice.patientId) {
      setPatientId(focusDevice.patientId);
    }
  }, [focusDevice, devices]);

  useEffect(() => {
    if (!settingsId) return undefined;
    const timer = window.setTimeout(() => {
      rowRefs.current.get(settingsId)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, 90);
    return () => window.clearTimeout(timer);
  }, [settingsId, patientId]);

  const patientDevices = useMemo(
    () => devices.filter((d) => d.patient_id === patientId),
    [devices, patientId],
  );
  const activeDevices = patientDevices.filter((d) => !d.is_archived);
  const archivedDevices = patientDevices.filter((d) => d.is_archived);
  const activeDeviceCount = devices.filter((d) => !d.is_archived).length;
  const selectedPatient = activePatients.find((p) => p.id === patientId);

  async function copyText(text, key) {
    setError('');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      window.setTimeout(() => setCopied((current) => (current === key ? '' : current)), 2000);
    } catch {
      setError('คัดลอกอัตโนมัติไม่ได้ กรุณาเลือกข้อความแล้วคัดลอกเอง');
    }
  }

  async function handleCreate(event) {
    event.preventDefault();
    setError('');
    setMessage('');
    const name = deviceName.trim();
    if (!patientId) { setError('เลือกผู้ป่วยก่อนเพิ่มอุปกรณ์'); return; }
    if (!name) { setError('ตั้งชื่ออุปกรณ์ก่อน'); return; }
    setBusy('create');
    try {
      const result = await authedRequest('devices', {
        method: 'POST',
        body: { patient_id: patientId, device_type: deviceType, device_name: name },
      });
      setCredentials({
        ...result.credentials,
        device_name: result.device?.device_name || name,
        mode: 'new',
      });
      setDeviceName('');
      setMessage(`เพิ่ม “${result.device?.device_name || name}” แล้ว`);
      await onChanged?.();
    } catch (err) {
      setError(err.message || 'เพิ่มอุปกรณ์ไม่สำเร็จ');
    } finally {
      setBusy('');
    }
  }

  function toggleSettings(device) {
    setError('');
    setMessage('');
    setConfirm(null);
    if (settingsId === device.id) {
      setSettingsId('');
      return;
    }
    setSettingsId(device.id);
    setDeviceDraft({ device_name: device.device_name || '', notes: device.notes || '' });
  }

  async function saveDetails(device) {
    const name = deviceDraft.device_name.trim();
    if (!name) { setError('ตั้งชื่ออุปกรณ์ก่อน'); return; }
    setError('');
    setMessage('');
    setSavingDetails(true);
    try {
      const result = await authedRequest('devices', {
        method: 'PATCH',
        body: {
          device_id: device.id,
          device_name: name,
          notes: deviceDraft.notes.trim(),
        },
      });
      setMessage(`บันทึกการตั้งค่าของ “${result.device?.device_name || name}” แล้ว`);
      await onChanged?.();
    } catch (err) {
      setError(err.message || 'บันทึกการตั้งค่าอุปกรณ์ไม่สำเร็จ');
    } finally {
      setSavingDetails(false);
    }
  }

  async function patchDevice(device, patch, kind) {
    setError('');
    setMessage('');
    setBusy(`${device.id}:${kind}`);
    try {
      const result = await authedRequest('devices', {
        method: 'PATCH',
        body: { device_id: device.id, ...patch },
      });
      if (result.credentials) {
        setCredentials({
          ...result.credentials,
          device_name: result.device?.device_name || device.device_name,
          mode: 'rotate',
        });
      }
      if (kind === 'rotate') setMessage(`สร้างรหัสใหม่ให้ “${device.device_name}” แล้ว`);
      else if (kind === 'archive') {
        setMessage(`เก็บ “${device.device_name}” เข้าคลังแล้ว`);
        setSettingsId('');
      } else setMessage(`กู้คืน “${device.device_name}” แล้ว`);
      setConfirm(null);
      await onChanged?.();
    } catch (err) {
      setError(err.message || 'แก้ไขอุปกรณ์ไม่สำเร็จ');
    } finally {
      setBusy('');
    }
  }

  function renderDevice(device) {
    const meta = TYPE_META[device.device_type] || TYPE_META.pillbox;
    const Icon = meta.icon;
    const online = device.status === 'online';
    const confirming = confirm && confirm.id === device.id;
    const working = busy.startsWith(`${device.id}:`);
    const panelOpen = settingsId === device.id;

    if (device.is_archived) {
      return (
        <li key={device.id} className="device-mgr-row is-muted">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Icon size={16} aria-hidden="true" className="text-[var(--muted)]" />
                <span className="font-semibold text-[var(--muted)]">{device.device_name}</span>
                <Badge tone="slate">เก็บเข้าคลัง</Badge>
              </div>
              <div className="mt-1 text-[13px] text-[var(--muted)]">
                {meta.label} · {device.device_key || 'ไม่มีรหัสเชื่อมต่อ'}
              </div>
            </div>
            <Button
              variant="secondary"
              size="md"
              onClick={() => patchDevice(device, { is_archived: false }, 'restore')}
              loading={working}
            >
              {!working && <RotateCcw size={15} aria-hidden="true" />}
              กู้คืน
            </Button>
          </div>
        </li>
      );
    }

    return (
      <li
        key={device.id}
        ref={(el) => {
          if (el) rowRefs.current.set(device.id, el);
          else rowRefs.current.delete(device.id);
        }}
        className={`device-mgr-row${panelOpen ? ' is-focused' : ''}`}
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Icon size={16} aria-hidden="true" className="shrink-0 text-[var(--accent)]" />
            <span className="text-[15px] font-bold text-[var(--text)]">{device.device_name}</span>
            <Badge tone="slate">{meta.label}</Badge>
            <span className={`inline-flex shrink-0 items-center gap-1.5 text-[13px] font-medium ${online ? 'text-[var(--positive)]' : 'text-[var(--muted)]'}`}>
              <span className={`h-2 w-2 rounded-full ${online ? 'bg-[var(--positive)]' : 'bg-[var(--control)]'}`} aria-hidden="true" />
              {STATUS_TEXT[device.status] || STATUS_TEXT.unknown}
            </span>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-[var(--muted)]">
            <span className="inline-flex items-center gap-1">
              <Battery size={13} aria-hidden="true" />
              {device.battery_percent == null ? 'ไม่มีข้อมูลแบตเตอรี่' : `แบตเตอรี่ ${device.battery_percent}%`}
            </span>
            <span>เชื่อมล่าสุด {when(device.last_seen_at)}</span>
            {device.firmware_version && <span>เฟิร์มแวร์ {device.firmware_version}</span>}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[13px]">
            {device.device_key ? (
              <>
                <code className="code-pill">{device.device_key}</code>
                <button
                  type="button"
                  onClick={() => copyText(device.device_key, `key:${device.id}`)}
                  className="link-btn"
                >
                  {copied === `key:${device.id}` ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                  {copied === `key:${device.id}` ? 'คัดลอกแล้ว' : 'คัดลอกรหัส'}
                </button>
              </>
            ) : (
              <span className="font-medium text-[var(--warning)]">
                ยังไม่มีรหัสเชื่อมต่อ — สร้างรหัสเพื่อให้เฟิร์มแวร์เรียกข้อมูลและรับคำสั่งได้
              </span>
            )}
          </div>
          {device.notes && !panelOpen && (
            <div className="mt-1.5 text-[13px] text-[var(--muted)]">บันทึก: {device.notes}</div>
          )}
        </div>

        {/* Separate settings button — status stays read-only until pressed */}
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            variant={panelOpen ? 'tonal' : 'secondary'}
            size="md"
            onClick={() => toggleSettings(device)}
            aria-expanded={panelOpen}
            aria-controls={`device-settings-${device.id}`}
          >
            <Settings size={15} aria-hidden="true" />
            {panelOpen ? 'ปิดการตั้งค่า' : 'ตั้งค่าอุปกรณ์'}
          </Button>
        </div>

        {panelOpen && (
          <div id={`device-settings-${device.id}`} className="device-settings-panel">
            <form
              onSubmit={(event) => {
                event.preventDefault();
                saveDetails(device);
              }}
            >
              <div className="grid gap-3 md:grid-cols-2">
                <Field label="ชื่ออุปกรณ์">
                  <input
                    value={deviceDraft.device_name}
                    onChange={(event) => setDeviceDraft((prev) => ({ ...prev, device_name: event.target.value }))}
                    maxLength={120}
                    required
                    placeholder="เช่น สายรัดข้อมือซ้าย"
                    className={inputClass}
                  />
                </Field>
                <Field label="บันทึกช่วยจำ (ไม่บังคับ)" hint="เช่น ใส่ข้อมือซ้าย / เก็บในห้องนอน">
                  <input
                    value={deviceDraft.notes}
                    onChange={(event) => setDeviceDraft((prev) => ({ ...prev, notes: event.target.value }))}
                    maxLength={300}
                    placeholder="รายละเอียดเพิ่มเติมเกี่ยวกับอุปกรณ์นี้"
                    className={inputClass}
                  />
                </Field>
              </div>
              <Button type="submit" variant="primary" size="md" className="mt-3" loading={savingDetails}>
                {!savingDetails && <Save size={15} aria-hidden="true" />}
                บันทึกชื่อและบันทึก
              </Button>
            </form>

            <div className="mt-4 border-t border-[var(--rule)] pt-3.5">
              <div className="text-sm font-bold text-[var(--text)]">รหัสเชื่อมต่อและสถานะอุปกรณ์</div>
              <p className="mt-1 text-[13px] leading-5 text-[var(--muted)]">
                สร้างรหัสใหม่จะทำให้รหัสลับเดิมใช้ไม่ได้ทันที ต้องอัปเดตเฟิร์มแวร์ด้วยรหัสใหม่
                ส่วนการเก็บเข้าคลังจะหยุดรับข้อมูลจากอุปกรณ์นี้จนกว่าจะกู้คืน
              </p>
              {confirming ? (
                <div className="device-confirm" role="group" aria-label="ยืนยันการทำรายการ">
                  <p>
                    {confirm.kind === 'rotate'
                      ? 'ยืนยันสร้างรหัสลับใหม่? รหัสเดิมจะใช้ไม่ได้ทันที'
                      : 'ยืนยันเก็บอุปกรณ์นี้เข้าคลัง? ระบบจะหยุดรับข้อมูลจนกว่าจะกู้คืน'}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => patchDevice(
                        device,
                        confirm.kind === 'rotate' ? { rotate_secret: true } : { is_archived: true },
                        confirm.kind,
                      )}
                      disabled={working}
                      className="btn-warn"
                    >
                      {confirm.kind === 'rotate' ? <KeyRound size={15} aria-hidden="true" /> : <Trash2 size={15} aria-hidden="true" />}
                      {confirm.kind === 'rotate' ? 'ยืนยันสร้างรหัสใหม่' : 'ยืนยันเก็บเข้าคลัง'}
                    </button>
                    <Button variant="ghost" size="md" onClick={() => setConfirm(null)}>
                      ยกเลิก
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    size="md"
                    onClick={() => setConfirm({ id: device.id, kind: 'rotate' })}
                    disabled={working}
                  >
                    {device.device_key ? <RotateCcw size={15} aria-hidden="true" /> : <KeyRound size={15} aria-hidden="true" />}
                    {device.device_key ? 'สร้างรหัสใหม่' : 'สร้างรหัสเชื่อมต่อ'}
                  </Button>
                  <Button
                    variant="ghost"
                    size="md"
                    onClick={() => setConfirm({ id: device.id, kind: 'archive' })}
                    disabled={working}
                  >
                    <Trash2 size={15} aria-hidden="true" /> เก็บเข้าคลัง
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}
      </li>
    );
  }

  const credentialJson = credentials
    ? JSON.stringify({
      device_key: credentials.device_key,
      device_secret: credentials.device_secret,
    }, null, 2)
    : '';

  return (
    <Card aria-labelledby="set-devices">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="set-devices" className="flex items-center gap-2 text-lg font-bold text-[var(--text)]">
          <KeyRound size={19} className="text-[var(--accent)]" aria-hidden="true" /> อุปกรณ์และรหัสเชื่อมต่อ
        </h2>
        <span className="text-sm text-[var(--muted)]">{activePatients.length} ราย · {activeDeviceCount} เครื่อง</span>
      </div>
      <p className="mt-1 text-sm leading-6 text-[var(--muted)]">
        เพิ่มอุปกรณ์ของผู้ป่วยแต่ละราย แล้วนำรหัสอุปกรณ์และรหัสลับไปตั้งค่าในเฟิร์มแวร์
        ระบบเก็บรหัสลับแบบแฮชและแสดงรหัสลับเพียงครั้งเดียว
      </p>

      {error && (
        <div role="alert" className="mt-3 rounded-xl border border-[var(--negative-border)] bg-[var(--negative-bg)] p-3 text-sm text-[var(--negative)]">{error}</div>
      )}
      {message && !error && (
        <div role="status" className="mt-3 rounded-xl border border-[var(--positive-border)] bg-[var(--positive-bg)] p-3 text-sm text-[var(--positive)]">{message}</div>
      )}

      {credentials && (
        <div className="cred-box mt-3" role="status" aria-live="polite">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2 font-bold text-[var(--text)]">
                <KeyRound size={16} aria-hidden="true" />
                {credentials.mode === 'rotate' ? 'รหัสใหม่ของ' : 'รหัสเชื่อมต่อของ'} “{credentials.device_name}”
              </div>
              <p className="mt-1 text-[13px] leading-5 text-[var(--muted)]">
                คัดลอกไปตั้งค่าในเฟิร์มแวร์ตอนนี้ ระบบจะไม่แสดงรหัสลับนี้อีก — ถ้าทำหายให้กด “สร้างรหัสใหม่”
              </p>
            </div>
            <Button variant="secondary" size="md" onClick={() => setCredentials(null)}>
              บันทึกไว้แล้ว
            </Button>
          </div>
          <dl className="mt-3 grid gap-2.5 text-[13px]">
            <div>
              <dt className="font-medium text-[var(--muted)]">รหัสอุปกรณ์ (device_key)</dt>
              <dd className="mt-1 flex flex-wrap items-center gap-2">
                <code className="code-pill text-[15px]">{credentials.device_key}</code>
                <button
                  type="button"
                  onClick={() => copyText(credentials.device_key, 'cred:key')}
                  className="link-btn"
                >
                  {copied === 'cred:key' ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                  {copied === 'cred:key' ? 'คัดลอกแล้ว' : 'คัดลอก'}
                </button>
              </dd>
            </div>
            <div>
              <dt className="font-medium text-[var(--muted)]">รหัสลับอุปกรณ์ (device_secret)</dt>
              <dd className="mt-1 flex flex-wrap items-start gap-2">
                <code className="code-pill break-all text-[13px]">{credentials.device_secret}</code>
                <button
                  type="button"
                  onClick={() => copyText(credentials.device_secret, 'cred:secret')}
                  className="link-btn"
                >
                  {copied === 'cred:secret' ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                  {copied === 'cred:secret' ? 'คัดลอกแล้ว' : 'คัดลอก'}
                </button>
              </dd>
            </div>
          </dl>
          <Button variant="secondary" size="md" className="mt-3" onClick={() => copyText(credentialJson, 'cred:all')}>
            {copied === 'cred:all' ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
            {copied === 'cred:all' ? 'คัดลอกทั้งชุดแล้ว' : 'คัดลอกทั้งชุด (JSON)'}
          </Button>
        </div>
      )}

      <EasyConnect credentials={credentials} />

      {activePatients.length === 0 ? (
        <p className="mt-4 text-sm text-[var(--muted)]">ยังไม่มีผู้ป่วย — เพิ่มผู้ป่วยที่เมนู “ผู้ป่วยและทีม” ก่อน</p>
      ) : (
        <>
          {activePatients.length > 1 && (
            <Field label="เลือกผู้ป่วย" className="mt-4 max-w-sm">
              <select
                value={patientId}
                onChange={(event) => setPatientId(event.target.value)}
                className={inputClass}
              >
                {activePatients.map((patient) => (
                  <option key={patient.id} value={patient.id}>{patient.display_name}</option>
                ))}
              </select>
            </Field>
          )}

          <div className="mt-4">
            <h3 className="text-[15px] font-bold text-[var(--text)]">
              อุปกรณ์ของ {selectedPatient?.display_name || 'ผู้ป่วย'}
              <span className="ml-2 text-[13px] font-normal text-[var(--muted)]">{activeDevices.length} เครื่อง</span>
            </h3>
            {activeDevices.length === 0 ? (
              <p className="mt-2 rounded-xl border border-dashed border-[var(--border)] p-3 text-sm text-[var(--muted)]">
                ยังไม่มีอุปกรณ์ใช้งาน — เพิ่มอุปกรณ์แรกจากฟอร์มด้านล่าง
              </p>
            ) : (
              <ul className="mt-2.5 space-y-2.5">
                {activeDevices.map(renderDevice)}
              </ul>
            )}
            {archivedDevices.length > 0 && (
              <details className="mt-3">
                <summary className="cursor-pointer py-1 text-sm font-medium text-[var(--muted)]">
                  อุปกรณ์ที่เก็บเข้าคลัง ({archivedDevices.length})
                </summary>
                <ul className="mt-2 space-y-2.5">
                  {archivedDevices.map(renderDevice)}
                </ul>
              </details>
            )}
          </div>

          <form onSubmit={handleCreate} className="mt-5 border-t border-[var(--rule)] pt-4">
            <h3 className="text-[15px] font-bold text-[var(--text)]">เพิ่มอุปกรณ์ใหม่</h3>
            <div className="mt-2.5 grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <Field label="ประเภทอุปกรณ์">
                <Segmented
                  value={deviceType}
                  options={TYPE_OPTIONS}
                  onChange={setDeviceType}
                  ariaLabel="ประเภทอุปกรณ์"
                />
              </Field>
              <Field label="ชื่ออุปกรณ์" hint="ตั้งชื่อให้รู้ว่าเครื่องไหน เช่น กล่องยาห้องนอน">
                <input
                  value={deviceName}
                  onChange={(event) => setDeviceName(event.target.value)}
                  maxLength={120}
                  required
                  placeholder="เช่น กล่องยาห้องนอน"
                  className={inputClass}
                />
              </Field>
            </div>
            <Button type="submit" variant="primary" size="md" className="mt-3" loading={busy === 'create'}>
              {busy !== 'create' && <Plus size={16} aria-hidden="true" />}
              เพิ่มอุปกรณ์
            </Button>
          </form>
        </>
      )}
    </Card>
  );
}
