// Software device simulator — exercises the per-device API without hardware.
//
// 1) Caregiver registers a device in the web app (ตั้งค่า › อุปกรณ์และรหัสเชื่อมต่อ)
//    and copies device_key + device_secret.
// 2) Run (PowerShell):
//      $env:DEVICE_KEY='GW-XXXX-XXXX'; $env:DEVICE_SECRET='gxs_...';
//      node scripts/device-sim.mjs            # loop every 10 s
//      node scripts/device-sim.mjs --once     # single sync + poll, then exit
// Optional env: BASE_URL (default https://geowrisx-ad-final.pages.dev), POLL_SEC, BATTERY.
//
// Never prints DEVICE_SECRET.

const BASE_URL = (process.env.BASE_URL || 'https://geowrisx-ad-final.pages.dev').replace(/\/+$/, '');
const KEY = process.env.DEVICE_KEY || '';
const SECRET = process.env.DEVICE_SECRET || '';
const ONCE = process.argv.includes('--once');
const POLL_MS = Math.max(5, Number(process.env.POLL_SEC) || 10) * 1000;
const BATTERY = Math.min(100, Math.max(0, Number(process.env.BATTERY) || 80));
const FW = 'sim-0.1.0';

if (!KEY || !SECRET) {
  console.error('ต้องตั้งค่า DEVICE_KEY และ DEVICE_SECRET ก่อน (คัดลอกจากหน้าตั้งค่า › อุปกรณ์)');
  process.exit(1);
}

const headers = {
  'x-device-key': KEY,
  'x-device-secret': SECRET,
  'content-type': 'application/json',
};

async function api(path, options = {}) {
  const res = await fetch(`${BASE_URL}/api/${path}`, {
    method: options.method || 'GET',
    headers,
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(`${path} → ${res.status} ${data?.error || ''}`.trim());
  }
  return data;
}

let lastVersion = '';
let lastStatusAt = 0;

async function syncConfig() {
  const cfg = await api(`device-config?fw=${encodeURIComponent(FW)}`);
  if (cfg.version !== lastVersion) {
    lastVersion = cfg.version;
    console.log(`[config] ${cfg.device?.device_name} (${cfg.device?.device_type}) · version ${cfg.version}`);
    console.log(`         ผู้ป่วย: ${cfg.device?.patient_name} · ตารางยา ${cfg.schedules?.length || 0} ช่อง · ambience ${cfg.ambience?.length || 0} · กิจวัตร ${cfg.routines?.length || 0}`);
    for (const s of cfg.schedules || []) {
      console.log(`         ช่อง ${s.compart_no} ${s.at_time} ${s.label || ''} active=${s.is_active}`);
    }
  } else {
    console.log(`[config] ไม่เปลี่ยน (version ${cfg.version})`);
  }
}

async function sendStatus(force = false) {
  if (!force && Date.now() - lastStatusAt < 60_000) return;
  lastStatusAt = Date.now();
  await api('device-event', {
    method: 'POST',
    body: { event_type: 'DEVICE_STATUS', status: 'online', battery_percent: BATTERY },
  });
  console.log(`[event] DEVICE_STATUS online · แบต ${BATTERY}%`);
}

async function pollCommands() {
  const { commands } = await api('device-commands');
  for (const cmd of commands || []) {
    console.log(`[command] ${cmd.command_type}${cmd.compartment_no ? ` ช่อง ${cmd.compartment_no}` : ''} · ${JSON.stringify(cmd.payload)} · หมดอายุ ${cmd.expires_at}`);
    // Simulator only acknowledges; real firmware performs the action here.
    await api('device-commands', {
      method: 'POST',
      body: { command_id: cmd.id, status: 'executed', detail: 'simulated' },
    });
    console.log(`[ack] ${cmd.id.slice(0, 8)} → executed`);
  }
}

async function tick() {
  await syncConfig();
  await pollCommands();
  await sendStatus();
}

try {
  await tick();
  if (!ONCE) {
    console.log(`poll ทุก ${POLL_MS / 1000} วินาที · กด Ctrl+C เพื่อหยุด`);
    setInterval(() => {
      tick().catch((err) => console.error('[error]', err.message));
    }, POLL_MS);
  }
} catch (err) {
  console.error('[error]', err.message);
  process.exit(1);
}
