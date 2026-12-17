import { useState, useSyncExternalStore } from 'react';
import { Download, Share, SquarePlus, X } from 'lucide-react';
import { Button, Card } from '../components/ui.jsx';

const DISMISS_KEY = 'gx-install-dismissed-at';
const DISMISS_DAYS = 14;

let deferredPrompt = null;
let installed = isStandalone();
const subscribers = new Set();

export function isStandalone() {
  try {
    return window.matchMedia('(display-mode: standalone)').matches
      || window.navigator.standalone === true;
  } catch {
    return false;
  }
}

function isIosSafari() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const ios = /iPad|iPhone|iPod/.test(ua)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const webkit = /WebKit/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA/.test(ua);
  return ios && webkit;
}

function emit() {
  for (const fn of subscribers) fn();
}

function subscribe(fn) {
  subscribers.add(fn);
  return () => subscribers.delete(fn);
}

function snapshot() {
  return `${installed ? 1 : 0}|${deferredPrompt ? 1 : 0}`;
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installed = true;
    emit();
  });
  try {
    window.matchMedia('(display-mode: standalone)')
      .addEventListener('change', () => { installed = isStandalone(); emit(); });
  } catch { /* ignore */ }
}

async function promptInstall() {
  const event = deferredPrompt;
  if (!event) return 'unavailable';
  try {
    event.prompt();
    const choice = await event.userChoice;
    deferredPrompt = null;
    emit();
    return choice?.outcome || 'dismissed';
  } catch {
    return 'error';
  }
}

export function useInstallState() {
  const state = useSyncExternalStore(subscribe, snapshot, snapshot);
  const [isInstalled, canPrompt] = state.split('|').map((value) => value === '1');
  return {
    installed: isInstalled,
    canPrompt,
    isIos: isIosSafari(),
    install: promptInstall,
  };
}

function readDismissed() {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY));
    if (!at || Number.isNaN(at)) return false;
    return Date.now() - at < DISMISS_DAYS * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

export function InstallAppCard() {
  const { installed: alreadyInstalled, canPrompt, isIos, install } = useInstallState();
  const [dismissed, setDismissed] = useState(readDismissed);
  const [showSteps, setShowSteps] = useState(false);
  const [busy, setBusy] = useState(false);

  if (alreadyInstalled || dismissed) return null;
  if (!canPrompt && !isIos) return null;

  function dismiss() {
    setDismissed(true);
    try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch { /* ignore */ }
  }

  async function handleInstall() {
    setBusy(true);
    const outcome = await install();
    setBusy(false);
    if (outcome === 'dismissed') dismiss();
  }

  return (
    <Card aria-labelledby="install-app-title" className="border-[var(--accent-soft)] bg-[var(--info-bg)]">
      <div className="flex items-start gap-3.5">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[var(--accent)] text-[var(--on-accent)]">
          <Download size={20} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="install-app-title" className="text-base font-bold text-[var(--text)]">
            ติดตั้งเป็นแอปบนหน้าจอมือถือ
          </h2>
          <p className="mt-1 text-sm leading-6 text-[var(--muted)]">
            เปิดดูข้อมูลผู้ป่วยได้ทันทีในแตะเดียว เหมือนแอปทั่วไปบนมือถือหรือแท็บเล็ต
          </p>

          {showSteps && (
            <ol className="mt-3 space-y-2 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-3.5 text-sm text-[var(--text)]">
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[var(--bg-active)] text-xs font-bold text-[var(--accent)]">1</span>
                <span>แตะปุ่ม <Share size={14} className="mx-0.5 inline align-[-2px]" aria-hidden="true" /> แชร์ บนแถบเครื่องมือของ Safari</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[var(--bg-active)] text-xs font-bold text-[var(--accent)]">2</span>
                <span>เลือก <SquarePlus size={14} className="mx-0.5 inline align-[-2px]" aria-hidden="true" /> “เพิ่มไปยังหน้าจอโฮม”</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[var(--bg-active)] text-xs font-bold text-[var(--accent)]">3</span>
                <span>แตะ “เพิ่ม” เพื่อสร้างไอคอนทางลัด</span>
              </li>
            </ol>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {canPrompt ? (
              <Button variant="primary" size="sm" onClick={handleInstall} loading={busy}>
                <Download size={15} aria-hidden="true" /> ติดตั้งแอป
              </Button>
            ) : (
              <Button variant="primary" size="sm" onClick={() => setShowSteps((open) => !open)} aria-expanded={showSteps}>
                <Share size={15} aria-hidden="true" /> {showSteps ? 'ซ่อนวิธีติดตั้ง' : 'ดูวิธีติดตั้ง'}
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={dismiss}>
              ไว้ทีหลัง
            </Button>
          </div>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="ปิดคำแนะนำการติดตั้ง"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-[var(--muted)] hover:bg-[var(--bg-surface)]"
        >
          <X size={17} aria-hidden="true" />
        </button>
      </div>
    </Card>
  );
}
