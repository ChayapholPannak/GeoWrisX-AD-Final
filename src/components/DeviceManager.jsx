import { useEffect, useMemo, useState } from 'react';
import {
  Battery, Check, Copy, Cpu, KeyRound, Pill, Plus, RotateCcw, Trash2, Watch,
} from 'lucide-react';
import { Badge, Button, Card, Field, Segmented, inputClass } from './ui.jsx';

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
 * Talks to /api/devices (Clerk session) and asks the dashboard to reload.
 */
export default function DeviceManager({
  patients, devices, authedRequest, onChanged, initialPatientId = '',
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

  useEffect(() => {
    if (initialPatientId) setPatientId(initialPatientId);
  }, [initialPatientId]);

  useEffect(() => {
    if (patientId && activePatients.some((p) => p.id === patientId)) return;
    setPatientId(activePatients[0]?.id || '');
  }, [activePatients, patientId]);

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
      else if (kind === 'archive') setMessage(`เก็บ “${device.device_name}” เข้าคลังแล้ว`);
      else setMessage(`กู้คืน “${device.device_name}” แล้ว`);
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
      <li key={device.id} className="device-mgr-row">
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
        </div>

        {confirming ? (
          <div className="device-confirm" role="group" aria-label="ยืนยันการทำรายการ">
            <p>
              {confirm.kind === 'rotate'
                ? 'สร้างรหัสลับใหม่จะทำให้รหัสเดิมใช้ไม่ได้ทันที ต้องอัปเดตเฟิร์มแวร์ด้วยรหัสใหม่'
                : 'เก็บอุปกรณ์เข้าคลังจะหยุดรับข้อมูลจากอุปกรณ์นี้ และใช้รหัสเชื่อมต่อไม่ได้จนกว่าจะกู้คืน'}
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
          <div className="mt-3 flex flex-wrap gap-2">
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
