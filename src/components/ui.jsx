import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, RefreshCw, X } from 'lucide-react';

/**
 * Reusable accessible UI primitives for GeoWrisX AD Final.
 * Every interactive control meets >= 44px touch target sizing and visible focus rings.
 */

export function useAnimatedNumber(target, duration = 500) {
  const to = Number(target) || 0;
  const [value, setValue] = useState(() => {
    try {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? to : 0;
    } catch {
      return to;
    }
  });

  useEffect(() => {
    let reduced = false;
    try { reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { /* ignore */ }
    if (reduced) { setValue(to); return undefined; }
    let raf = 0;
    const start = performance.now();
    const tick = (now) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(Math.round(to * eased));
      if (progress < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, duration]);

  return value;
}

export function Button({
  variant = 'secondary',
  size = 'md',
  loading = false,
  disabled = false,
  children,
  className = '',
  type = 'button',
  ...props
}) {
  const variants = {
    primary: 'bg-[var(--accent)] text-[var(--on-accent)] border-transparent hover:bg-[var(--accent-strong)] shadow-xs',
    secondary: 'bg-[var(--bg-surface)] text-[var(--text)] border-[var(--border)] hover:bg-[var(--bg-subtle)]',
    tonal: 'bg-[var(--bg-active)] text-[var(--accent-strong)] border-[var(--accent-soft)] hover:bg-[var(--accent-soft)] dark:text-[var(--accent)]',
    ghost: 'bg-transparent text-[var(--muted)] border-transparent hover:bg-[var(--bg-subtle)] hover:text-[var(--text)]',
    danger: 'bg-[var(--negative-bg)] text-[var(--negative)] border-[var(--negative-border)] hover:brightness-95',
    'danger-solid': 'bg-[var(--negative)] text-white border-transparent hover:brightness-95',
  };
  const sizes = {
    sm: 'min-h-10 px-3.5 text-sm rounded-xl gap-1.5',
    md: 'min-h-11 px-4 text-[15px] rounded-xl gap-2',
    lg: 'min-h-12 px-5 text-base rounded-xl gap-2',
  };

  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center border font-semibold transition-colors ${variants[variant] || variants.secondary} ${sizes[size] || sizes.md} ${className}`}
      {...props}
    >
      {loading && <RefreshCw size={15} className="shrink-0 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}

export function Card({ children, className = '', interactive = false, ...props }) {
  return (
    <section
      className={`gx-card p-4 sm:p-5 ${interactive ? 'gx-card-interactive' : ''} ${className}`}
      {...props}
    >
      {children}
    </section>
  );
}

export function Field({ label, hint, error, children, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 block text-[15px] font-semibold text-[var(--text)]">{label}</span>
      {children}
      {hint && !error && <span className="mt-1.5 block text-[13px] leading-5 text-[var(--muted)]">{hint}</span>}
      {error && <span className="mt-1.5 block text-[13px] font-medium leading-5 text-[var(--negative)]">{error}</span>}
    </label>
  );
}

export const inputClass =
  'min-h-12 w-full rounded-xl border border-[var(--control)] bg-[var(--bg-subtle)] px-3.5 py-2.5 text-base text-[var(--text)] placeholder:text-[var(--text-tertiary)] outline-none transition focus:border-[var(--accent)] focus:bg-[var(--bg-surface)] focus:ring-3 focus:ring-[var(--accent)]/15';

export function Switch({ checked, onChange, label, hint, disabled = false }) {
  return (
    <label
      className={`flex min-h-[60px] items-center justify-between gap-4 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-4 py-3 transition ${
        disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:border-[var(--control)]'
      }`}
    >
      <span className="min-w-0">
        <span className="block text-[15px] font-semibold text-[var(--text)]">{label}</span>
        {hint && <span className="mt-0.5 block text-[13px] leading-5 text-[var(--muted)]">{hint}</span>}
      </span>
      <span className="relative inline-flex shrink-0 items-center">
        <input
          type="checkbox"
          className="peer sr-only"
          checked={Boolean(checked)}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="ui-switch-track h-8 w-14 rounded-full bg-[var(--control)]" />
        <span className="ui-switch-thumb pointer-events-none absolute left-1 h-6 w-6 rounded-full bg-white shadow-sm" />
      </span>
    </label>
  );
}

export function Slider({ value, min = 0, max = 100, step = 5, onChange, suffix = '%', ariaLabel }) {
  return (
    <div className="flex items-center gap-3">
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={ariaLabel}
        onChange={(e) => onChange(Number(e.target.value))}
        className="ui-range h-2.5 w-full cursor-pointer appearance-none rounded-full bg-[var(--border)]"
        style={{ accentColor: 'var(--accent)' }}
      />
      <span className="w-16 shrink-0 text-right text-base font-bold tabular-nums text-[var(--text)]">
        {value}{suffix}
      </span>
    </div>
  );
}

export function Segmented({ value, options, onChange, ariaLabel }) {
  return (
    <div role="group" aria-label={ariaLabel} className="grid auto-cols-fr grid-flow-col gap-1.5 rounded-2xl border border-[var(--border)] bg-[var(--bg-subtle)] p-1">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={`min-h-11 rounded-xl px-3 text-sm font-semibold transition sm:text-[15px] ${
              active
                ? 'bg-[var(--bg-surface)] text-[var(--accent)] shadow-xs'
                : 'text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

const DAY_LABELS = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];

export function DayPicker({ value, onChange, compact = false }) {
  const selected = new Set(value || []);
  const order = [1, 2, 3, 4, 5, 6, 0];
  return (
    <div className="flex flex-wrap gap-1.5">
      {order.map((day) => {
        const active = selected.has(day);
        return (
          <button
            key={day}
            type="button"
            aria-pressed={active}
            onClick={() => {
              const next = new Set(selected);
              if (active) next.delete(day); else next.add(day);
              onChange([...next].sort((a, b) => a - b));
            }}
            className={`${compact ? 'h-10 min-w-10 px-2' : 'h-11 min-w-11 px-2.5'} rounded-xl border text-sm font-semibold transition ${
              active
                ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]'
                : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--muted)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            {DAY_LABELS[day]}
          </button>
        );
      })}
    </div>
  );
}

export function TimeInput({ value, onChange, ariaLabel }) {
  return (
    <input
      type="time"
      value={value || ''}
      aria-label={ariaLabel}
      onChange={(e) => onChange(e.target.value)}
      className="min-h-12 w-36 rounded-xl border border-[var(--control)] bg-[var(--bg-subtle)] px-3 text-base font-medium tabular-nums text-[var(--text)] outline-none focus:border-[var(--accent)] focus:bg-[var(--bg-surface)]"
    />
  );
}

export const LED_COLORS = [
  { value: '#FFB46B', label: 'ไฟอุ่น' },
  { value: '#7BD88F', label: 'สีเขียว' },
  { value: '#FFD84D', label: 'สีเหลือง' },
  { value: '#FF6B6B', label: 'สีแดง' },
];

export function ColorSwatch({ value, onChange }) {
  return (
    <div className="flex flex-wrap gap-2">
      {LED_COLORS.map((color) => {
        const active = color.value.toLowerCase() === String(value).toLowerCase();
        return (
          <button
            key={color.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(color.value)}
            className={`flex min-h-11 items-center gap-2 rounded-xl border px-3.5 text-sm font-semibold transition ${
              active
                ? 'border-[var(--accent)] bg-[var(--bg-active)] text-[var(--accent-strong)] dark:text-[var(--accent)]'
                : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--muted)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            <span
              className="h-4 w-4 rounded-full border border-black/15"
              style={{ backgroundColor: color.value }}
              aria-hidden="true"
            />
            {color.label}
          </button>
        );
      })}
    </div>
  );
}

export function Badge({ tone = 'slate', children, className = '' }) {
  const tones = {
    slate: 'bg-[var(--bg-subtle)] text-[var(--muted)] border-[var(--border)]',
    green: 'bg-[var(--positive-bg)] text-[var(--positive)] border-[var(--positive-border)]',
    amber: 'bg-[var(--warning-bg)] text-[var(--warning)] border-[var(--warning-border)]',
    red: 'bg-[var(--negative-bg)] text-[var(--negative)] border-[var(--negative-border)]',
    teal: 'bg-[var(--info-bg)] text-[var(--info)] border-[var(--info-border)]',
  };
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${tones[tone] || tones.slate} ${className}`}>
      {children}
    </span>
  );
}

export function StatusIndicator({ status }) {
  if (status === 'online') {
    return (
      <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--positive)]">
        <span className="h-2 w-2 rounded-full bg-[var(--positive)]" aria-hidden="true" />
        เชื่อมต่ออยู่
      </span>
    );
  }
  if (status === 'offline') {
    return (
      <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--muted)]">
        <span className="h-2 w-2 rounded-full bg-[var(--control)]" aria-hidden="true" />
        ไม่ได้เชื่อมต่อ
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--muted)]">
      <span className="h-2 w-2 rounded-full border border-[var(--control)]" aria-hidden="true" />
      ยังไม่ทราบสถานะ
    </span>
  );
}

/** Accessible Modal Sheet with focus trap and Escape handling. */
export function Sheet({ open, title, subtitle, onClose, children, footer, wide = false }) {
  const panelRef = useRef(null);
  const restoreRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return undefined;
    restoreRef.current = typeof document !== 'undefined' ? document.activeElement : null;
    function onKey(e) {
      if (e.key === 'Escape') { onCloseRef.current?.(); return; }
      if (e.key !== 'Tab' || !panelRef.current) return;
      const focusable = panelRef.current.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panelRef.current)) {
        e.preventDefault(); last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault(); first.focus();
      }
    }
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (panelRef.current && !panelRef.current.contains(document.activeElement)) {
      panelRef.current.focus();
    }
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
      const back = restoreRef.current;
      if (back && typeof back.focus === 'function' && document.contains(back)) back.focus({ preventScroll: true });
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="gx-scrim fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-6">
      <button type="button" aria-label="ปิดหน้าต่าง" className="absolute inset-0 cursor-default" onClick={onClose} />
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`gx-sheet-enter relative flex max-h-[92vh] w-full flex-col rounded-t-3xl border border-[var(--border)] bg-[var(--bg-surface)] shadow-2xl outline-none sm:rounded-2xl ${wide ? 'sm:max-w-3xl' : 'sm:max-w-xl'}`}
      >
        <div className="mx-auto mt-2.5 h-1.5 w-11 rounded-full bg-[var(--control)] sm:hidden" aria-hidden="true" />
        <div className="flex items-start justify-between gap-4 border-b border-[var(--rule)] px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-[var(--text)]">{title}</h2>
            {subtitle && <p className="mt-0.5 text-[14px] leading-5 text-[var(--muted)]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-[var(--border)] text-[var(--muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text)]"
          >
            <X size={20} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5">{children}</div>
        {footer && (
          <div className="border-t border-[var(--rule)] bg-[var(--bg-surface)] px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4 sm:rounded-b-2xl sm:pb-4">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

/** Accessible Confirmation Dialog — replaces window.confirm for elderly-friendly clarity. */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'ยืนยัน',
  cancelLabel = 'ยกเลิก',
  tone = 'danger',
  loading = false,
  onConfirm,
  onCancel,
}) {
  const cancelRef = useRef(null);
  const onCancelRef = useRef(onCancel);
  const loadingRef = useRef(loading);
  onCancelRef.current = onCancel;
  loadingRef.current = loading;

  useEffect(() => {
    if (!open) return undefined;
    cancelRef.current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape' && !loadingRef.current) onCancelRef.current?.();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open) return null;

  return (
    <div className="gx-scrim fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/55 p-4 backdrop-blur-[2px] sm:items-center">
      <button
        type="button"
        aria-label="ปิด"
        className="absolute inset-0 cursor-default"
        onClick={() => !loading && onCancel()}
      />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-desc"
        className="gx-sheet-enter relative w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-5 shadow-2xl"
      >
        <div className="flex items-start gap-3.5">
          <div
            className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${
              tone === 'danger' ? 'bg-[var(--negative-bg)] text-[var(--negative)]' : 'bg-[var(--info-bg)] text-[var(--accent)]'
            }`}
          >
            {tone === 'danger' ? <AlertTriangle size={22} /> : <CheckCircle2 size={22} />}
          </div>
          <div className="min-w-0 flex-1">
            <h2 id="confirm-title" className="text-lg font-bold text-[var(--text)]">{title}</h2>
            <p id="confirm-desc" className="mt-1.5 text-[15px] leading-6 text-[var(--muted)]">{message}</p>
          </div>
        </div>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button ref={cancelRef} variant="secondary" onClick={onCancel} disabled={loading} className="w-full sm:w-auto">
            {cancelLabel}
          </Button>
          <Button
            variant={tone === 'danger' ? 'danger-solid' : 'primary'}
            onClick={onConfirm}
            loading={loading}
            className="w-full sm:w-auto"
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** 0–100 SVG ring gauge used by the Sundowning screen. */
export function ScoreGauge({ score, flagged }) {
  const value = Math.max(0, Math.min(100, Number(score) || 0));
  const shown = useAnimatedNumber(value, 650);
  const tone = value >= 60 ? 'var(--negative)' : value >= 35 ? 'var(--warning)' : 'var(--positive)';
  const label = value >= 60 ? 'ควรเตรียมดูแล' : value >= 35 ? 'เริ่มผิดปกติ' : 'ปกติ';
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (shown / 100) * circumference;

  return (
    <div className="flex flex-wrap items-center gap-5">
      <div
        className="relative grid h-32 w-32 shrink-0 place-items-center"
        role="img"
        aria-label={`คะแนน ${value} จาก 100 — ${label}`}
      >
        <svg viewBox="0 0 128 128" className="h-32 w-32 -rotate-90" aria-hidden="true">
          <circle cx="64" cy="64" r={radius} fill="none" stroke="var(--rule)" strokeWidth="12" />
          <circle
            cx="64"
            cy="64"
            r={radius}
            fill="none"
            stroke={tone}
            strokeWidth="12"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
          />
        </svg>
        <div className="absolute inset-0 grid place-items-center text-center">
          <div>
            <div className="text-4xl font-bold leading-none tabular-nums text-[var(--text)]">{shown}</div>
            <div className="mt-1 text-xs font-medium text-[var(--muted)]">/ 100</div>
          </div>
        </div>
      </div>
      <div className="min-w-0">
        <div className="text-xl font-bold" style={{ color: tone }}>{label}</div>
        <div className="mt-1 text-sm leading-6 text-[var(--muted)]">
          {flagged ? 'เข้าเกณฑ์ 2 ใน 3 คืนล่าสุด' : 'เทียบกับค่าปกติของผู้ป่วย 14 วันย้อนหลัง'}
        </div>
      </div>
    </div>
  );
}

/** 24-hour ruler with one bar per ambience profile. */
export function Timeline({ profiles }) {
  const marks = [0, 6, 12, 18, 24];
  return (
    <div>
      <div className="relative h-14 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)]">
        {profiles.filter((p) => p.is_active).map((profile) => {
          const segments = profile.start_min < profile.end_min
            ? [[profile.start_min, profile.end_min]]
            : [[profile.start_min, 1440], [0, profile.end_min]];
          return segments.map(([start, end], index) => (
            <div
              key={`${profile.id}-${index}`}
              title={`${profile.name} ${fmtMinutes(profile.start_min)}–${fmtMinutes(profile.end_min)}`}
              className="absolute top-0 h-full border-r border-white/60"
              style={{
                left: `${(start / 1440) * 100}%`,
                width: `${((end - start) / 1440) * 100}%`,
                backgroundColor: profile.led_color,
                opacity: Math.max(0.32, profile.led_brightness / 100),
              }}
            />
          ));
        })}
        <div className="pointer-events-none absolute inset-0">
          {marks.slice(1, -1).map((hour) => (
            <span
              key={hour}
              className="absolute top-0 bottom-0 w-px bg-[var(--border)]/80"
              style={{ left: `${(hour / 24) * 100}%` }}
            />
          ))}
        </div>
      </div>
      <div className="mt-1.5 flex justify-between text-xs font-medium tabular-nums text-[var(--muted)]">
        <span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>24:00</span>
      </div>
    </div>
  );
}

export function fmtMinutes(minutes) {
  const m = ((Number(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

export function toMinutes(hhmm) {
  const [h, m] = String(hhmm || '00:00').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function PatientPicker({ patients, value, onChange, className = '' }) {
  const active = (patients || []).filter((p) => !p.is_archived);
  if (active.length <= 1) return null;
  return (
    <label className={`flex w-full min-w-0 items-center gap-2 sm:w-auto ${className}`}>
      <span className="shrink-0 text-sm font-semibold text-[var(--muted)]">ผู้ป่วย:</span>
      <select
        value={value || ''}
        onChange={(e) => onChange(e.target.value)}
        aria-label="เลือกผู้ป่วย"
        className="min-h-11 w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-3.5 text-[15px] font-semibold text-[var(--text)] outline-none focus:border-[var(--accent)] sm:w-auto"
      >
        {active.map((patient) => (
          <option key={patient.id} value={patient.id}>{patient.display_name}</option>
        ))}
      </select>
    </label>
  );
}

export function ViewHeader({ title, subtitle, onBack, children }) {
  return (
    <header className="mb-6 flex flex-col justify-between gap-4 border-b border-[var(--rule)] pb-5 md:flex-row md:items-end">
      <div className="min-w-0">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="mb-2.5 inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-surface)] px-3.5 text-sm font-semibold text-[var(--muted)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
          >
            <span aria-hidden="true">←</span> กลับหน้าหลัก
          </button>
        )}
        <h1 className="text-2xl font-bold leading-tight tracking-tight text-[var(--text)] sm:text-[1.75rem]">{title}</h1>
        {subtitle && <p className="mt-1.5 max-w-2xl text-[15px] leading-6 text-[var(--muted)]">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2.5">{children}</div>}
    </header>
  );
}

export function EmptyState({ icon: Icon, title, text, action }) {
  return (
    <div className="grid justify-items-center rounded-2xl border border-dashed border-[var(--border)] bg-[var(--bg-subtle)]/50 px-5 py-10 text-center">
      <div className="grid h-12 w-12 place-items-center rounded-2xl bg-[var(--bg-surface)] text-[var(--accent)] shadow-xs">
        <Icon size={22} aria-hidden="true" />
      </div>
      <div className="mt-3.5 text-base font-bold text-[var(--text)]">{title}</div>
      <p className="mt-1 max-w-md text-sm leading-6 text-[var(--muted)]">{text}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function SkeletonBlock({ className = 'h-16 rounded-xl' }) {
  return <div className={`gx-skeleton ${className}`} aria-hidden="true" />;
}
