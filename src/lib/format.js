/**
 * Shared formatting and status helpers (no circular dependencies with App.jsx).
 */

export function formatDate(value) {
  if (!value) return 'ยังไม่มีข้อมูล';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'ยังไม่มีข้อมูล';
  return new Intl.DateTimeFormat('th-TH', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export function formatShortDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('th-TH', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('th-TH', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

export function statusLabel(status) {
  if (status === 'online') return 'เชื่อมต่ออยู่';
  if (status === 'offline') return 'ไม่ได้เชื่อมต่อ';
  return 'ยังไม่ทราบสถานะ';
}

/** Thai relative time, e.g. "2 นาทีที่แล้ว" — falls back to a short date. */
export function timeAgo(value) {
  if (!value) return 'ยังไม่เคยเชื่อมต่อ';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const diffSec = Math.round((date.getTime() - Date.now()) / 1000);
  const abs = Math.abs(diffSec);
  if (abs < 45) return 'เมื่อสักครู่';
  try {
    const rtf = new Intl.RelativeTimeFormat('th', { numeric: 'auto' });
    if (abs < 3600) return rtf.format(Math.round(diffSec / 60), 'minute');
    if (abs < 86400) return rtf.format(Math.round(diffSec / 3600), 'hour');
    if (abs < 86400 * 7) return rtf.format(Math.round(diffSec / 86400), 'day');
  } catch { /* fall through */ }
  return formatShortDate(value);
}

export function deviceTypeLabel(type) {
  if (type === 'wristband') return 'สายรัดข้อมือ';
  if (type === 'pillbox') return 'กล่องยาอัจฉริยะ';
  if (type === 'gateway') return 'เกตเวย์';
  return 'อุปกรณ์';
}

export function greetingLabel() {
  const hour = new Date().getHours();
  if (hour < 12) return 'สวัสดีตอนเช้า';
  if (hour < 17) return 'สวัสดีตอนบ่าย';
  return 'สวัสดีตอนเย็น';
}

export function inviteLink(token) {
  return `${window.location.origin}${window.location.pathname}?invite=${encodeURIComponent(token)}`;
}
