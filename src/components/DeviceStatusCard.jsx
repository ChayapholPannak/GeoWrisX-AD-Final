import {
  AlertTriangle, Battery, BatteryLow, BatteryMedium, ChevronRight, Clock3,
  Cpu, KeyRound, MapPin, Pill, Settings, Watch,
} from 'lucide-react';
import { Badge, Button, StatusIndicator } from './ui.jsx';
import { deviceTypeLabel, formatShortDate, timeAgo } from '../lib/format.js';

const TYPE_ICON = { wristband: Watch, pillbox: Pill, gateway: Cpu };

function batteryMeta(percent) {
  if (percent == null) {
    return { color: 'var(--muted)', label: 'ยังไม่ได้รับข้อมูลแบตเตอรี่', icon: Battery, tone: 'slate' };
  }
  if (percent <= 20) {
    return { color: 'var(--negative)', label: 'แบตต่ำ ควรชาร์จโดยเร็ว', icon: BatteryLow, tone: 'red' };
  }
  if (percent <= 50) {
    return { color: 'var(--warning)', label: 'ควรชาร์จเมื่อสะดวก', icon: BatteryMedium, tone: 'amber' };
  }
  return { color: 'var(--positive)', label: 'แบตเตอรี่เพียงพอ', icon: BatteryMedium, tone: 'green' };
}

function coordText(value) {
  const n = Number(value);
  return value != null && Number.isFinite(n) ? n.toFixed(5) : '';
}

/**
 * Dashboard card for one device: state, battery, last contact, firmware and
 * (for wristbands) the latest GPS fix. Settings live behind their own button
 * so reading status never risks changing credentials or archiving the device.
 */
export default function DeviceStatusCard({ device, onOpenMap, onOpenSettings }) {
  const Icon = TYPE_ICON[device.device_type] || Cpu;
  const online = device.status === 'online';
  const rawBattery = Number(device.battery_percent);
  const battery = device.battery_percent == null || !Number.isFinite(rawBattery)
    ? null
    : Math.max(0, Math.min(100, rawBattery));
  const meta = batteryMeta(battery);
  const BatteryIcon = meta.icon;
  const isWristband = device.device_type === 'wristband';
  const latText = coordText(device.last_lat);
  const lngText = coordText(device.last_lng);
  const hasGps = isWristband && Boolean(latText) && Boolean(lngText) && Boolean(device.gps_at);
  const acc = Number(device.gps_acc_m);
  const speed = Number(device.gps_speed_kmh);

  return (
    <article className={`gx-device-card${online ? ' is-online' : ''}`} aria-label={`สถานะอุปกรณ์ ${device.device_name}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${online ? 'bg-[var(--info-bg)] text-[var(--accent)]' : 'bg-[var(--bg-subtle)] text-[var(--muted)]'}`}
            aria-hidden="true"
          >
            <Icon size={21} />
          </span>
          <div className="min-w-0">
            <h3 className="truncate text-[16px] font-bold text-[var(--text)]">{device.device_name}</h3>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[13px] text-[var(--muted)]">
              <span>{deviceTypeLabel(device.device_type)}</span>
              <span aria-hidden="true">·</span>
              {device.firmware_version
                ? <span>เฟิร์มแวร์ {device.firmware_version}</span>
                : <span>ยังไม่ทราบเฟิร์มแวร์</span>}
            </div>
          </div>
        </div>
        <span className="shrink-0 whitespace-nowrap">
          <StatusIndicator status={device.status} />
        </span>
      </div>

      {/* Battery — the number caregivers look for first */}
      <div className="mt-4 rounded-xl border border-[var(--rule)] bg-[var(--bg-subtle)]/60 p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--muted)]">
            <BatteryIcon size={17} style={{ color: meta.color }} aria-hidden="true" />
            แบตเตอรี่ตอนนี้
          </span>
          <span className="inline-flex items-center gap-2">
            <Badge tone={meta.tone}>{battery == null ? 'ไม่มีข้อมูล' : `${battery}%`}</Badge>
          </span>
        </div>
        <div className="mt-2.5 flex items-baseline gap-1.5">
          <span className="text-3xl font-bold leading-none tabular-nums" style={{ color: meta.color }}>
            {battery == null ? '—' : battery}
          </span>
          {battery != null && <span className="text-base font-semibold" style={{ color: meta.color }}>%</span>}
          <span className="ml-1 text-[13px] font-medium" style={{ color: meta.color }}>{meta.label}</span>
        </div>
        <div
          className="mt-2.5 h-2 overflow-hidden rounded-full bg-[var(--bg-surface)]"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={battery ?? 0}
          aria-label={battery == null ? 'แบตเตอรี่ ยังไม่มีข้อมูล' : `แบตเตอรี่ ${battery}%`}
        >
          <div
            className="h-full rounded-full transition-[width] duration-500"
            style={{ width: `${battery ?? 0}%`, backgroundColor: meta.color }}
          />
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-[var(--muted)]">
          <span className="inline-flex items-center gap-1">
            <Clock3 size={12} aria-hidden="true" />
            {device.last_seen_at ? `เชื่อมล่าสุด ${timeAgo(device.last_seen_at)}` : 'ยังไม่เคยเชื่อมต่อ'}
          </span>
          {battery == null && <span>ลองกด “อัปเดตข้อมูล” หรือตรวจว่าเฟิร์มแวร์ส่ง heartbeat แล้ว</span>}
        </div>
      </div>

      {isWristband && (
        <div className="mt-3 rounded-xl border border-[var(--rule)] p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--muted)]">
              <MapPin size={16} className="text-[var(--accent)]" aria-hidden="true" />
              ตำแหน่งล่าสุดจากสายรัด
            </span>
            <span className="text-xs text-[var(--muted)]">
              {hasGps ? timeAgo(device.gps_at) : 'ยังไม่มีสัญญาณ'}
            </span>
          </div>
          {hasGps ? (
            <>
              <div className="mt-1.5 font-mono text-[15px] font-semibold tabular-nums text-[var(--text)]">
                {latText}, {lngText}
              </div>
              <div className="mt-0.5 text-xs leading-5 text-[var(--muted)]">
                {Number.isFinite(acc) && acc > 0 ? `ความแม่นยำ ±${Math.round(acc)} ม.` : 'ไม่ทราบความแม่นยำ'}
                {Number.isFinite(speed) && speed > 0.5 ? ` · ความเร็ว ${speed.toFixed(1)} กม./ชม.` : ''}
                {' · '}
                {formatShortDate(device.gps_at)}
              </div>
            </>
          ) : (
            <div className="mt-1.5 text-sm leading-6 text-[var(--muted)]">
              ยังไม่มีพิกัด GPS — รอให้สายรัดส่งตำแหน่ง (ทดสอบกลางแจ้งเพื่อรับสัญญาณได้เร็ว)
            </div>
          )}
          {onOpenMap && (
            <button
              type="button"
              onClick={() => onOpenMap(device)}
              className="mt-1.5 inline-flex min-h-10 items-center gap-1 rounded-xl text-sm font-semibold text-[var(--accent)] hover:underline"
            >
              ดูตำแหน่งบนแผนที่ <ChevronRight size={15} aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {!device.device_key && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-[var(--warning-border)] bg-[var(--warning-bg)] p-2.5 text-[13px] font-medium leading-5 text-[var(--warning)]">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>ยังไม่มีรหัสเชื่อมต่อ — สร้างรหัสก่อนเพื่อให้เฟิร์มแวร์ส่งข้อมูลเข้าเว็บได้</span>
        </div>
      )}

      <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-[var(--rule)] pt-3.5">
        <Button
          variant={device.device_key ? 'secondary' : 'primary'}
          size="sm"
          onClick={() => onOpenSettings(device)}
        >
          {device.device_key
            ? <Settings size={15} aria-hidden="true" />
            : <KeyRound size={15} aria-hidden="true" />}
          {device.device_key ? 'ตั้งค่าอุปกรณ์' : 'สร้างรหัสเชื่อมต่อ'}
        </Button>
        {device.device_key && (
          <span className="text-xs text-[var(--muted)]">เปลี่ยนชื่อ · สร้างรหัสใหม่ · เก็บเข้าคลัง</span>
        )}
      </div>
    </article>
  );
}
