import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth, useClerk, useUser } from '@clerk/react';
import {
  Activity, BellRing, CalendarCheck, CheckCircle2, ChevronLeft, ChevronRight,
  ClipboardList, Clock3, HeartPulse, LogOut, MapPinned, Menu, Moon, Pill,
  RefreshCw, Settings, ShieldCheck, Sun, Users, WifiOff, X, XCircle,
} from 'lucide-react';
import { apiDownload, apiRequest, apiUpload } from './lib/api.js';
import { SkeletonBlock } from './components/ui.jsx';
import AuthScreen from './views/AuthScreen.jsx';
import HomeView from './views/HomeView.jsx';

const PatientsView = lazy(() => import('./views/PatientsView.jsx'));
const SettingsView = lazy(() => import('./views/SettingsView.jsx'));
const TrackView = lazy(() => import('./TrackView.jsx'));
const CareLogView = lazy(() => import('./CareLogView.jsx'));
const AppointmentsView = lazy(() => import('./AppointmentsView.jsx'));
const MedBoxView = lazy(() => import('./views/MedBoxView.jsx'));
const AlertsView = lazy(() => import('./views/AlertsView.jsx'));
const AmbienceView = lazy(() => import('./views/AmbienceView.jsx'));
const RoutineView = lazy(() => import('./views/RoutineView.jsx'));
const SundownView = lazy(() => import('./views/SundownView.jsx'));

const emptyData = {
  patients: [],
  devices: [],
  alerts: [],
  approvals: [],
  commands: [],
  files: [],
};

const THEME_KEY = 'gx-theme';
const TEXT_SIZE_KEY = 'gx-textsize';
const SIDEBAR_KEY = 'gx-sidebar-mini';

function systemPrefersDark() {
  try { return window.matchMedia('(prefers-color-scheme: dark)').matches; } catch { return false; }
}

function themeIsDark(theme, systemDark) {
  return theme === 'dark' || (theme === 'system' && systemDark);
}

function useMediaQuery(query) {
  const [matches, setMatches] = useState(() => {
    try { return window.matchMedia(query).matches; } catch { return false; }
  });
  useEffect(() => {
    let mq;
    try { mq = window.matchMedia(query); } catch { return undefined; }
    const onChange = () => setMatches(mq.matches);
    onChange();
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else mq.addListener(onChange);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', onChange);
      else mq.removeListener(onChange);
    };
  }, [query]);
  return matches;
}

const VIEW_TITLES = {
  dashboard: ['หน้าหลัก', 'ภาพรวมการดูแลวันนี้'],
  patients: ['ผู้ป่วย', 'ผู้ป่วยและทีมผู้ดูแล'],
  track: ['ตำแหน่ง', 'ตำแหน่งและพื้นที่ปลอดภัย'],
  meds: ['กล่องยา', 'ยาและกล่องยา'],
  alerts: ['แจ้งเตือน', 'ศูนย์การแจ้งเตือน'],
  appoint: ['ตารางนัด', 'ตารางนัดหมาย'],
  carelog: ['บันทึกสุขภาพ', 'บันทึกการดูแลและสุขภาพ'],
  routines: ['กิจวัตร', 'กิจวัตรประจำวัน'],
  ambience: ['แสงและเสียง', 'แสงและเสียงตามเวลา'],
  sundown: ['ช่วงเย็น–ค่ำ', 'ประเมินอาการช่วงเย็น–ค่ำ'],
  settings: ['ตั้งค่า', 'โปรไฟล์และการตั้งค่า'],
};

function NavItem({ icon: Icon, label, active = false, count = 0, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-current={active ? 'page' : undefined}
      className={`gx-nav-item ${active ? 'is-active' : ''}`}
    >
      <Icon size={20} className="shrink-0" aria-hidden="true" />
      <span className="gx-nav-label flex-1 truncate">{label}</span>
      {count > 0 && (
        <span className="gx-nav-badge grid h-5 min-w-5 place-items-center rounded-full bg-[var(--negative)] px-1.5 text-xs font-bold text-white tabular-nums">
          {count > 99 ? '99+' : count}
        </span>
      )}
    </button>
  );
}

function Dashboard() {
  const { getToken } = useAuth();
  const { user } = useUser();
  const { signOut } = useClerk();

  const [data, setData] = useState(emptyData);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(null);

  const [view, setView] = useState('dashboard');
  const [selectedPatientId, setSelectedPatientId] = useState('');
  const [deviceFocus, setDeviceFocus] = useState(null);
  const [approvingId, setApprovingId] = useState('');
  const [ackingId, setAckingId] = useState('');

  const [caregiverProfile, setCaregiverProfile] = useState({
    full_name: user?.fullName || '',
    phone: '',
    relationship_to_patient: '',
  });
  const [profileEmail, setProfileEmail] = useState(user?.primaryEmailAddress?.emailAddress || '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [pendingInvites, setPendingInvites] = useState([]);
  const [acceptingInviteId, setAcceptingInviteId] = useState('');
  const [dismissedInvites, setDismissedInvites] = useState([]);
  const [urlInviteToken, setUrlInviteToken] = useState(() => {
    try { return new URLSearchParams(window.location.search).get('invite') || ''; } catch { return ''; }
  });

  // Preferences & Appearance
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem(THEME_KEY) || 'light'; } catch { return 'light'; }
  });
  const [systemDark, setSystemDark] = useState(systemPrefersDark);
  const dark = themeIsDark(theme, systemDark);

  const [largeText, setLargeText] = useState(() => {
    try { return localStorage.getItem(TEXT_SIZE_KEY) === 'large'; } catch { return false; }
  });
  const [sidebarMini, setSidebarMini] = useState(() => {
    try { return localStorage.getItem(SIDEBAR_KEY) === '1'; } catch { return false; }
  });
  const [menuOpen, setMenuOpen] = useState(false);
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));

  const mainRef = useRef(null);
  const menuButtonRef = useRef(null);
  const viewMountedRef = useRef(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e) => setSystemDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    try { localStorage.setItem(THEME_KEY, theme); } catch { /* ignore */ }
    const root = document.documentElement;
    root.classList.add('theme-switching');
    root.classList.toggle('dark', dark);
    root.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0c1011' : '#f5f7f6');
    void root.getBoundingClientRect();
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('theme-switching')));
  }, [theme, dark]);

  useEffect(() => {
    document.documentElement.classList.toggle('text-large', largeText);
    try { localStorage.setItem(TEXT_SIZE_KEY, largeText ? 'large' : 'normal'); } catch { /* ignore */ }
  }, [largeText]);

  useEffect(() => {
    try { localStorage.setItem(SIDEBAR_KEY, sidebarMini ? '1' : '0'); } catch { /* ignore */ }
  }, [sidebarMini]);

  useEffect(() => {
    const label = (VIEW_TITLES[view] || VIEW_TITLES.dashboard)[0];
    document.title = `${label} · GeoWrisX AD`;
    if (!viewMountedRef.current) { viewMountedRef.current = true; return; }
    mainRef.current?.focus({ preventScroll: true });
  }, [view]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    function onKeyDown(e) {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!notice) return undefined;
    const ms = notice.kind === 'error' ? 6500 : 4000;
    const timer = window.setTimeout(() => setNotice(null), ms);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const requireToken = useCallback(async () => {
    const token = await getToken();
    if (!token) throw new Error('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่อีกครั้ง');
    return token;
  }, [getToken]);

  const authedRequest = useCallback(async (functionName, options = {}) => {
    const token = await requireToken();
    return apiRequest(functionName, { ...options, token });
  }, [requireToken]);

  const authedDownload = useCallback(async (functionName, options = {}) => {
    const token = await requireToken();
    return apiDownload(functionName, { ...options, token });
  }, [requireToken]);

  // Preferences persisted via /api/prefs
  const [prefs, setPrefs] = useState({
    notify_email: true,
    notify_channels: { sos: true, geofence: true, tamper: true, battery: true, meds: true, daily_summary: false },
    ui: { show_hr: true, show_sleep: true, show_files: true },
  });
  const [savingPrefs, setSavingPrefs] = useState(false);

  const loadPrefs = useCallback(async () => {
    try {
      const result = await authedRequest('prefs', { retries: 1 });
      if (result?.prefs && typeof result.prefs === 'object') {
        setPrefs((current) => ({ ...current, ...result.prefs }));
      }
    } catch { /* fallback to defaults */ }
  }, [authedRequest]);

  useEffect(() => { loadPrefs(); }, [loadPrefs]);

  const savePrefs = useCallback(async (next) => {
    setSavingPrefs(true);
    const previous = prefs;
    setPrefs(next);
    try {
      const result = await authedRequest('prefs', { method: 'PUT', body: { prefs: next } });
      if (result?.prefs) setPrefs((current) => ({ ...current, ...result.prefs }));
      return null;
    } catch (e) {
      setPrefs(previous);
      return e.message || 'บันทึกการตั้งค่าไม่สำเร็จ';
    } finally {
      setSavingPrefs(false);
    }
  }, [authedRequest, prefs]);

  const loadDashboard = useCallback(async (quiet = false) => {
    if (quiet) setRefreshing(true); else setLoading(true);
    setError('');
    try {
      const result = await authedRequest('dashboard', { retries: 2 });
      setData({ ...emptyData, ...result });
    } catch (e) {
      setError(e.status === 503
        ? 'ระบบกำลังเตรียมฐานข้อมูล กรุณากด “อัปเดตข้อมูล” อีกครั้ง'
        : e.message || 'โหลดข้อมูลไม่สำเร็จ');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [authedRequest]);

  useEffect(() => { loadDashboard(); }, [loadDashboard]);

  useEffect(() => {
    function onOffline() { setOnline(false); }
    function onOnline() {
      setOnline(true);
      setNotice({ kind: 'success', text: 'กลับมาออนไลน์แล้ว กำลังอัปเดตข้อมูลล่าสุด' });
      loadDashboard(true);
    }
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, [loadDashboard]);

  const [appointments, setAppointments] = useState([]);
  const loadAppointments = useCallback(async () => {
    const targets = (data.patients || []).filter((p) => !p.is_archived);
    if (!targets.length) { setAppointments([]); return; }
    const collected = [];
    for (const patient of targets) {
      try {
        const result = await authedRequest('appointments', { query: { patient_id: patient.id }, retries: 1 });
        for (const apt of result.appointments || []) collected.push({ ...apt, patient_name: patient.display_name });
      } catch { /* keep loading other patients */ }
    }
    setAppointments(collected);
  }, [authedRequest, data.patients]);

  useEffect(() => { loadAppointments(); }, [loadAppointments]);

  const upcomingAppointments = useMemo(() => (
    appointments
      .filter((a) => a.status === 'scheduled' && new Date(a.occurs_at).getTime() > Date.now())
      .sort((a, b) => new Date(a.occurs_at) - new Date(b.occurs_at))
  ), [appointments]);

  useEffect(() => {
    const active = data.patients.filter((patient) => !patient.is_archived);
    if (!active.some((patient) => patient.id === selectedPatientId)) {
      setSelectedPatientId(active[0]?.id || '');
    }
  }, [data.patients, selectedPatientId]);

  const loadInvites = useCallback(async () => {
    try {
      const result = await authedRequest('invites', { retries: 1 });
      setPendingInvites(result.invites || []);
    } catch {
      setPendingInvites([]);
    }
  }, [authedRequest]);

  useEffect(() => { loadInvites(); }, [loadInvites]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const result = await authedRequest('caregiver-profile');
        if (!active) return;
        setCaregiverProfile({
          full_name: result.profile?.full_name || user?.fullName || '',
          phone: result.profile?.phone || '',
          relationship_to_patient: result.profile?.relationship_to_patient || '',
        });
        setProfileEmail(result.email || user?.primaryEmailAddress?.emailAddress || '');
      } catch (e) {
        if (active) setNotice({ kind: 'error', text: e.message || 'โหลดข้อมูลผู้ดูแลไม่สำเร็จ' });
      }
    })();
    return () => { active = false; };
  }, [authedRequest, user?.fullName, user?.primaryEmailAddress?.emailAddress]);

  const ackAlert = useCallback(async (alertId, acknowledged = true) => {
    setAckingId(alertId);
    try {
      await authedRequest('alerts', {
        method: 'PATCH',
        query: { id: alertId },
        body: { acknowledged },
      });
      await loadDashboard(true);
      setNotice({ kind: 'success', text: acknowledged ? 'รับทราบการแจ้งเตือนแล้ว' : 'เปิดการแจ้งเตือนกลับมาเป็นยังไม่อ่านแล้ว' });
    } catch (e) {
      setNotice({ kind: 'error', text: e.message || 'ดำเนินการไม่สำเร็จ' });
    } finally {
      setAckingId('');
    }
  }, [authedRequest, loadDashboard]);

  const approvePillbox = useCallback(async (requestId) => {
    setApprovingId(requestId);
    setNotice(null);
    try {
      const result = await authedRequest('approve-pillbox', { method: 'POST', body: { request_id: requestId } });
      setNotice({
        kind: 'success',
        text: `${result.message} กล่องยาจะได้รับคำสั่งเมื่อเชื่อมต่อและดึงคิวคำสั่งครั้งถัดไป`,
      });
      await loadDashboard(true);
    } catch (e) {
      setNotice({ kind: 'error', text: e.message || 'อนุมัติไม่สำเร็จ' });
    } finally {
      setApprovingId('');
    }
  }, [authedRequest, loadDashboard]);

  const saveCaregiverProfile = useCallback(async (profilePayload) => {
    setSavingProfile(true);
    setNotice(null);
    try {
      const result = await authedRequest('caregiver-profile', { method: 'PUT', body: profilePayload });
      setCaregiverProfile({
        full_name: result.profile?.full_name || '',
        phone: result.profile?.phone || '',
        relationship_to_patient: result.profile?.relationship_to_patient || '',
      });
      setProfileEmail(result.email || profileEmail);
      setNotice({ kind: 'success', text: 'บันทึกข้อมูลผู้ดูแลเรียบร้อยแล้ว' });
    } catch (e) {
      setNotice({ kind: 'error', text: e.message || 'บันทึกข้อมูลผู้ดูแลไม่สำเร็จ' });
    } finally {
      setSavingProfile(false);
    }
  }, [authedRequest, profileEmail]);

  const acceptInvite = useCallback(async (token) => {
    setAcceptingInviteId(token);
    setNotice(null);
    try {
      const result = await authedRequest('invites', { method: 'POST', body: { token } });
      setUrlInviteToken('');
      window.history.replaceState(null, '', window.location.pathname);
      await Promise.all([loadDashboard(true), loadInvites()]);
      setNotice({
        kind: 'success',
        text: result.patient?.display_name
          ? `เข้าร่วมดูแล “${result.patient.display_name}” เรียบร้อยแล้ว`
          : 'ยอมรับคำเชิญเรียบร้อยแล้ว',
      });
    } catch (e) {
      setNotice({ kind: 'error', text: e.message || 'ยอมรับคำเชิญไม่สำเร็จ' });
    } finally {
      setAcceptingInviteId('');
    }
  }, [authedRequest, loadDashboard, loadInvites]);

  const activePatients = useMemo(() => data.patients.filter((p) => !p.is_archived), [data.patients]);
  const focusPatient = activePatients.find((p) => p.id === selectedPatientId) || activePatients[0] || null;
  const unacknowledgedAlerts = data.alerts.filter((alert) => !alert.acknowledged_at).length;
  const pendingApprovals = data.approvals.filter((item) => item.status === 'pending').length;
  const displayName = caregiverProfile.full_name || user?.fullName || profileEmail || 'ผู้ดูแล';
  const isDesktop = useMediaQuery('(min-width: 1024px)');

  function gotoView(next) {
    if (next !== 'settings') setDeviceFocus(null);
    setView(next);
    setMenuOpen(false);
    try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch { /* ignore */ }
  }

  function openSettings() {
    setDeviceFocus(null);
    gotoView('settings');
  }

  function openDeviceSettings(patientId, deviceId = '') {
    const pid = patientId || selectedPatientId || activePatients[0]?.id || '';
    if (pid) setSelectedPatientId(pid);
    setDeviceFocus({ patientId: pid, deviceId: deviceId || '', nonce: Date.now() });
    gotoView('settings');
  }

  return (
    <div className={`gx-shell${sidebarMini ? ' is-collapsed' : ''}`}>
      <a href="#main" className="skip-link">ข้ามไปยังเนื้อหาหลัก</a>

      {/* Desktop & Tablet Sidebar */}
      <aside className="gx-sidebar" aria-label="เมนูหลัก">
        <div className="mb-5 flex items-center justify-between gap-2 px-1">
          <button
            type="button"
            onClick={() => gotoView('dashboard')}
            className="flex min-w-0 items-center gap-2.5 rounded-xl p-1 text-left"
            aria-label="กลับไปหน้าหลัก GeoWrisX AD"
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--accent)] text-[var(--on-accent)]">
              <HeartPulse size={20} aria-hidden="true" />
            </span>
            <span className="gx-brand-text min-w-0">
              <span className="block truncate text-[15px] font-bold text-[var(--text)]">
                GeoWrisX <span className="text-[var(--accent)]">AD</span>
              </span>
              <span className="block text-xs text-[var(--muted)]">สำหรับผู้ดูแล</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSidebarMini((v) => !v)}
            aria-label={sidebarMini ? 'ขยายแถบเมนู' : 'ย่อแถบเมนู'}
            title={sidebarMini ? 'ขยายแถบเมนู' : 'ย่อแถบเมนู'}
            className="hidden h-8 w-8 shrink-0 place-items-center rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--accent)] xl:grid"
          >
            {sidebarMini ? <ChevronRight size={15} aria-hidden="true" /> : <ChevronLeft size={15} aria-hidden="true" />}
          </button>
        </div>

        <div className="gx-nav-section-title px-3 pb-1.5 text-xs font-semibold text-[var(--muted)]">ภาพรวมและติดตาม</div>
        <nav className="flex flex-col gap-1" aria-label="ภาพรวมและติดตาม">
          <NavItem icon={Activity} label="หน้าหลัก" active={view === 'dashboard'} onClick={() => gotoView('dashboard')} />
          <NavItem icon={Users} label="ผู้ป่วยและทีม" active={view === 'patients'} onClick={() => gotoView('patients')} />
          <NavItem icon={MapPinned} label="ตำแหน่งและพื้นที่" active={view === 'track'} onClick={() => gotoView('track')} />
        </nav>

        <div className="gx-nav-section-divider" aria-hidden="true" />
        <div className="gx-nav-section-title mt-5 px-3 pb-1.5 text-xs font-semibold text-[var(--muted)]">การดูแลประจำวัน</div>
        <nav className="flex flex-col gap-1" aria-label="การดูแลประจำวัน">
          <NavItem icon={Pill} label="ยาและกล่องยา" active={view === 'meds'} count={pendingApprovals} onClick={() => gotoView('meds')} />
          <NavItem icon={BellRing} label="การแจ้งเตือน" active={view === 'alerts'} count={unacknowledgedAlerts} onClick={() => gotoView('alerts')} />
          <NavItem icon={CalendarCheck} label="ตารางนัดหมาย" active={view === 'appoint'} count={upcomingAppointments.length} onClick={() => gotoView('appoint')} />
          <NavItem icon={ClipboardList} label="บันทึกสุขภาพ" active={view === 'carelog'} onClick={() => gotoView('carelog')} />
        </nav>

        <div className="gx-nav-section-divider" aria-hidden="true" />
        <div className="gx-nav-section-title mt-5 px-3 pb-1.5 text-xs font-semibold text-[var(--muted)]">ปรับแต่งและบัญชี</div>
        <nav className="flex flex-col gap-1" aria-label="ปรับแต่งและบัญชี">
          <NavItem icon={Clock3} label="กิจวัตรประจำวัน" active={view === 'routines'} onClick={() => gotoView('routines')} />
          <NavItem icon={Moon} label="แสงและเสียง" active={view === 'ambience'} onClick={() => gotoView('ambience')} />
          <NavItem icon={Sun} label="ช่วงเย็น–ค่ำ" active={view === 'sundown'} onClick={() => gotoView('sundown')} />
          <NavItem icon={Settings} label="โปรไฟล์และการตั้งค่า" active={view === 'settings'} onClick={openSettings} />
        </nav>

        <div className="mt-auto pt-4">
          <div className="gx-sidebar-foot-text rounded-xl border border-[var(--rule)] bg-[var(--bg-subtle)]/70 p-3">
            <div className="truncate text-sm font-semibold text-[var(--text)]">{displayName}</div>
            <div className="mt-0.5 flex items-center gap-1.5 text-xs text-[var(--muted)]">
              <ShieldCheck size={13} aria-hidden="true" /> ต้นแบบเพื่อการวิจัย
            </div>
          </div>
        </div>
      </aside>

      {/* Main Workspace */}
      <main className="gx-main" id="main" ref={mainRef} tabIndex={-1}>
        <header className="gx-topbar">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => gotoView('dashboard')}
              className="flex items-center gap-2.5 md:hidden"
              aria-label="กลับหน้าหลัก"
            >
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-[var(--accent)] text-[var(--on-accent)]">
                <HeartPulse size={18} aria-hidden="true" />
              </span>
              <span className="text-left">
                <span className="block text-sm font-bold leading-tight text-[var(--text)]">GeoWrisX AD</span>
                <span className="block text-xs text-[var(--muted)]">{(VIEW_TITLES[view] || VIEW_TITLES.dashboard)[0]}</span>
              </span>
            </button>

            <div className="hidden min-w-0 md:block">
              <div className="truncate text-base font-bold text-[var(--text)]">
                {(VIEW_TITLES[view] || VIEW_TITLES.dashboard)[1]}
              </div>
              {focusPatient && (
                <div className="truncate text-xs text-[var(--muted)]">
                  ผู้ป่วยที่เลือก: {focusPatient.display_name}
                </div>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setLargeText((v) => !v)}
              aria-pressed={largeText}
              aria-label={largeText ? 'ใช้ตัวอักษรขนาดปกติ' : 'เปิดโหมดตัวอักษรขนาดใหญ่'}
              title={largeText ? 'ใช้ตัวอักษรขนาดปกติ' : 'เปิดโหมดตัวอักษรขนาดใหญ่'}
              className={`inline-flex h-11 min-w-11 items-center justify-center rounded-xl border px-3 text-sm font-bold transition ${
                largeText
                  ? 'border-[var(--accent)] bg-[var(--bg-active)] text-[var(--accent)]'
                  : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              <span aria-hidden="true">Aa</span>
            </button>

            <button
              type="button"
              onClick={() => setTheme(dark ? 'light' : 'dark')}
              aria-label={dark ? 'สลับเป็นโหมดสว่าง' : 'สลับเป็นโหมดมืด'}
              title={dark ? 'สลับเป็นโหมดสว่าง' : 'สลับเป็นโหมดมืด'}
              className="grid h-11 w-11 place-items-center rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--muted)] transition hover:text-[var(--text)]"
            >
              {dark ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
            </button>

            <button
              type="button"
              onClick={() => signOut()}
              aria-label="ออกจากระบบ"
              className="hidden h-11 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-3.5 text-sm font-semibold text-[var(--muted)] transition hover:border-[var(--negative-border)] hover:text-[var(--negative)] md:inline-flex"
            >
              <LogOut size={16} aria-hidden="true" />
              <span className="hidden lg:inline">ออกจากระบบ</span>
            </button>
          </div>
        </header>

        {refreshing && <div className="gx-top-progress" role="progressbar" aria-label="กำลังอัปเดตข้อมูล" />}

        {!online && (
          <div className="gx-offline-bar" role="status">
            <WifiOff size={17} aria-hidden="true" />
            <span className="flex-1">ไม่ได้เชื่อมต่ออินเทอร์เน็ต — ข้อมูลที่แสดงอาจยังไม่ล่าสุด</span>
            <button
              type="button"
              onClick={() => {
                setOnline(typeof navigator === 'undefined' ? true : navigator.onLine);
                loadDashboard(true);
              }}
              className="min-h-10 rounded-xl border border-current px-3 text-sm font-bold"
            >
              ลองเชื่อมต่อใหม่
            </button>
          </div>
        )}

        <div key={view} className="gx-view-enter gx-content">
          <Suspense fallback={<div className="space-y-4"><SkeletonBlock className="h-28 rounded-2xl" /><SkeletonBlock className="h-44 rounded-2xl" /></div>}>
          {view === 'dashboard' ? (
            <HomeView
              displayName={displayName}
              loading={loading}
              refreshing={refreshing}
              error={error}
              activePatients={activePatients}
              focusPatient={focusPatient}
              selectedPatientId={selectedPatientId}
              onSelectPatient={setSelectedPatientId}
              devices={data.devices}
              alerts={data.alerts}
              approvals={data.approvals}
              upcomingAppointments={upcomingAppointments}
              pendingInvites={pendingInvites}
              dismissedInvites={dismissedInvites}
              urlInviteToken={urlInviteToken}
              acceptingInviteId={acceptingInviteId}
              approvingId={approvingId}
              ackingId={ackingId}
              isDesktop={isDesktop}
              authedRequest={authedRequest}
              onRefresh={() => loadDashboard(true)}
              onGoto={gotoView}
              onAckAlert={(id) => ackAlert(id, true)}
              onApprovePillbox={approvePillbox}
              onAcceptInvite={acceptInvite}
              onDismissUrlInvite={() => {
                setUrlInviteToken('');
                window.history.replaceState(null, '', window.location.pathname);
              }}
              onDismissPendingInvite={(id) => setDismissedInvites((list) => [...list, id])}
              onOpenDeviceSettings={openDeviceSettings}
            />
          ) : view === 'patients' ? (
            <PatientsView
              patients={data.patients}
              devices={data.devices}
              files={data.files}
              viewerId={data.viewer_user_id || user?.id || ''}
              showFiles={prefs?.ui?.show_files !== false}
              authedRequest={authedRequest}
              requireToken={requireToken}
              apiUpload={apiUpload}
              apiDownload={apiDownload}
              onReload={() => loadDashboard(true)}
              onNotice={setNotice}
              onSelectPatient={setSelectedPatientId}
              onGoto={gotoView}
            />
          ) : view === 'track' ? (
            <TrackView
              patients={data.patients}
              patientId={selectedPatientId}
              onPatientChange={setSelectedPatientId}
              viewerUserId={data.viewer_user_id || user?.id || ''}
              authedRequest={authedRequest}
              onNotice={setNotice}
              onBack={() => gotoView('dashboard')}
            />
          ) : view === 'meds' ? (
            <MedBoxView
              patients={data.patients}
              patientId={selectedPatientId}
              onPatientChange={setSelectedPatientId}
              authedRequest={authedRequest}
              approvals={data.approvals}
              approvingId={approvingId}
              onApprove={approvePillbox}
              onNotice={setNotice}
              onBack={() => gotoView('dashboard')}
            />
          ) : view === 'alerts' ? (
            <AlertsView
              patients={data.patients}
              patientId={selectedPatientId}
              onPatientChange={setSelectedPatientId}
              alerts={data.alerts}
              acknowledgingId={ackingId}
              onAck={ackAlert}
              onBack={() => gotoView('dashboard')}
            />
          ) : view === 'appoint' ? (
            <AppointmentsView
              patients={data.patients}
              patientId={selectedPatientId}
              onPatientChange={setSelectedPatientId}
              viewerUserId={data.viewer_user_id || user?.id || ''}
              authedRequest={authedRequest}
              onNotice={setNotice}
              onBack={() => gotoView('dashboard')}
              onChanged={() => loadAppointments()}
            />
          ) : view === 'carelog' ? (
            <CareLogView
              patients={data.patients}
              patientId={selectedPatientId}
              onPatientChange={setSelectedPatientId}
              viewerUserId={data.viewer_user_id || user?.id || ''}
              showHr={prefs?.ui?.show_hr !== false}
              showSleep={prefs?.ui?.show_sleep !== false}
              authedRequest={authedRequest}
              authedDownload={authedDownload}
              onNotice={setNotice}
              onBack={() => gotoView('dashboard')}
            />
          ) : view === 'ambience' ? (
            <AmbienceView
              patients={data.patients}
              patientId={selectedPatientId}
              onPatientChange={setSelectedPatientId}
              authedRequest={authedRequest}
              onNotice={setNotice}
              onBack={() => gotoView('dashboard')}
            />
          ) : view === 'routines' ? (
            <RoutineView
              patients={data.patients}
              patientId={selectedPatientId}
              onPatientChange={setSelectedPatientId}
              authedRequest={authedRequest}
              onNotice={setNotice}
              onBack={() => gotoView('dashboard')}
            />
          ) : view === 'sundown' ? (
            <SundownView
              patients={data.patients}
              patientId={selectedPatientId}
              onPatientChange={setSelectedPatientId}
              authedRequest={authedRequest}
              onNotice={setNotice}
              onBack={() => gotoView('dashboard')}
            />
          ) : (
            <SettingsView
              profile={caregiverProfile}
              email={profileEmail}
              patients={data.patients}
              devices={data.devices}
              inviteCount={pendingInvites.length}
              prefs={prefs}
              savingPrefs={savingPrefs}
              savingProfile={savingProfile}
              onSavePrefs={savePrefs}
              onSaveProfile={saveCaregiverProfile}
              onBack={() => {
                setDeviceFocus(null);
                gotoView('dashboard');
              }}
              onNavigate={gotoView}
              onSignOut={() => signOut()}
              authedRequest={authedRequest}
              onReload={() => loadDashboard(true)}
              initialPatientId={selectedPatientId}
              focusDevice={deviceFocus}
              largeText={largeText}
              onToggleLargeText={() => setLargeText((v) => !v)}
              dark={dark}
              onToggleDark={() => setTheme(dark ? 'light' : 'dark')}
            />
          )}
          </Suspense>
        </div>
      </main>

      {/* Mobile Bottom Navigation (5 Predictable Tabs) */}
      <nav className="gx-tabbar" aria-label="เมนูหลักมือถือ">
        <button
          type="button"
          className={`gx-tab ${view === 'dashboard' ? 'is-active' : ''}`}
          aria-current={view === 'dashboard' ? 'page' : undefined}
          onClick={() => gotoView('dashboard')}
        >
          <span className="gx-tab-pill"><Activity size={21} aria-hidden="true" /></span>
          <span>หน้าหลัก</span>
        </button>

        <button
          type="button"
          className={`gx-tab ${view === 'patients' ? 'is-active' : ''}`}
          aria-current={view === 'patients' ? 'page' : undefined}
          onClick={() => gotoView('patients')}
        >
          <span className="gx-tab-pill"><Users size={21} aria-hidden="true" /></span>
          <span>ผู้ป่วย</span>
        </button>

        <button
          type="button"
          className={`gx-tab ${view === 'meds' ? 'is-active' : ''}`}
          aria-current={view === 'meds' ? 'page' : undefined}
          onClick={() => gotoView('meds')}
        >
          <span className="gx-tab-pill"><Pill size={21} aria-hidden="true" /></span>
          <span>กล่องยา</span>
          {pendingApprovals > 0 && <span className="gx-tab-dot">{pendingApprovals > 9 ? '9+' : pendingApprovals}</span>}
        </button>

        <button
          type="button"
          className={`gx-tab ${view === 'alerts' ? 'is-active' : ''}`}
          aria-current={view === 'alerts' ? 'page' : undefined}
          onClick={() => gotoView('alerts')}
        >
          <span className="gx-tab-pill"><BellRing size={21} aria-hidden="true" /></span>
          <span>แจ้งเตือน</span>
          {unacknowledgedAlerts > 0 && <span className="gx-tab-dot">{unacknowledgedAlerts > 9 ? '9+' : unacknowledgedAlerts}</span>}
        </button>

        <button
          type="button"
          ref={menuButtonRef}
          className={`gx-tab ${['track', 'appoint', 'carelog', 'routines', 'ambience', 'sundown', 'settings'].includes(view) ? 'is-active' : ''}`}
          aria-haspopup="dialog"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen(true)}
        >
          <span className="gx-tab-pill"><Menu size={21} aria-hidden="true" /></span>
          <span>เพิ่มเติม</span>
        </button>
      </nav>

      {/* Mobile "More" Drawer Sheet */}
      {menuOpen && (
        <div
          className="gx-scrim fixed inset-0 z-50 flex items-end bg-slate-950/50 backdrop-blur-[2px]"
          onClick={(e) => { if (e.target === e.currentTarget) setMenuOpen(false); }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="เมนูเพิ่มเติม"
            className="gx-sheet-enter w-full max-h-[85vh] overflow-y-auto overscroll-contain rounded-t-3xl border-t border-[var(--border)] bg-[var(--bg-surface)] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl"
          >
            <div className="mx-auto mb-3 h-1.5 w-11 rounded-full bg-[var(--control)]" aria-hidden="true" />
            <div className="flex items-center justify-between gap-3 border-b border-[var(--rule)] pb-3.5">
              <div>
                <div className="text-lg font-bold text-[var(--text)]">เมนูทั้งหมด</div>
                <div className="text-xs text-[var(--muted)]">เลือกฟีเจอร์ที่ต้องการใช้งาน</div>
              </div>
              <button
                type="button"
                autoFocus
                onClick={() => setMenuOpen(false)}
                aria-label="ปิดเมนู"
                className="grid h-11 w-11 place-items-center rounded-xl border border-[var(--border)] text-[var(--muted)]"
              >
                <X size={20} />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <div className="px-2 pb-1.5 text-xs font-semibold text-[var(--muted)]">ติดตามและดูแล</div>
                <div className="space-y-1">
                  <NavItem icon={MapPinned} label="ตำแหน่งและพื้นที่ปลอดภัย" active={view === 'track'} onClick={() => gotoView('track')} />
                  <NavItem icon={CalendarCheck} label="ตารางนัดหมาย" active={view === 'appoint'} count={upcomingAppointments.length} onClick={() => gotoView('appoint')} />
                  <NavItem icon={ClipboardList} label="บันทึกสุขภาพ" active={view === 'carelog'} onClick={() => gotoView('carelog')} />
                </div>
              </div>

              <div>
                <div className="px-2 pb-1.5 text-xs font-semibold text-[var(--muted)]">กิจวัตรและบรรยากาศ</div>
                <div className="space-y-1">
                  <NavItem icon={Clock3} label="กิจวัตรประจำวัน" active={view === 'routines'} onClick={() => gotoView('routines')} />
                  <NavItem icon={Moon} label="แสงและเสียง" active={view === 'ambience'} onClick={() => gotoView('ambience')} />
                  <NavItem icon={Sun} label="ประเมินอาการช่วงเย็น–ค่ำ" active={view === 'sundown'} onClick={() => gotoView('sundown')} />
                </div>
              </div>

              <div className="border-t border-[var(--rule)] pt-3">
                <NavItem icon={Settings} label="โปรไฟล์และการตั้งค่า" active={view === 'settings'} onClick={openSettings} />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Global Toast Notification */}
      {notice && (
        <div
          key={`${notice.kind}-${notice.text}`}
          className={`gx-toast ${notice.kind === 'error' ? 'is-error' : ''}`}
          role={notice.kind === 'error' ? 'alert' : 'status'}
          aria-live="polite"
        >
          {notice.kind === 'error' ? (
            <XCircle size={20} className="mt-0.5 shrink-0 text-rose-200" aria-hidden="true" />
          ) : (
            <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-emerald-300" aria-hidden="true" />
          )}
          <div className="min-w-0 flex-1 text-[15px] font-medium leading-6">{notice.text}</div>
          <button
            type="button"
            aria-label="ปิดการแจ้งเตือน"
            onClick={() => setNotice(null)}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-white/85 hover:bg-white/15"
          >
            <X size={17} />
          </button>
          <span className="gx-toast-bar" aria-hidden="true" />
        </div>
      )}
    </div>
  );
}

export default function App() {
  const { isLoaded, isSignedIn } = useAuth();

  if (!isLoaded) {
    return (
      <div className="grid min-h-screen place-items-center bg-[var(--bg-canvas)]">
        <div className="flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] px-5 py-4 text-sm font-semibold text-[var(--muted)] shadow-xs">
          <RefreshCw className="animate-spin text-[var(--accent)]" size={18} aria-hidden="true" />
          กำลังตรวจสอบสถานะการเข้าสู่ระบบ…
        </div>
      </div>
    );
  }

  return isSignedIn ? <Dashboard /> : <AuthScreen />;
}
