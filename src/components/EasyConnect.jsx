import { useEffect, useState } from 'react';
import { Cable, Check, Copy, KeyRound, Smartphone, Usb, Wifi } from 'lucide-react';
import { Button, Field, inputClass } from './ui.jsx';

function splitCode(raw) {
  const text = String(raw || '').trim();
  const idx = text.indexOf(':');
  if (idx < 0) return null;
  const key = text.slice(0, idx).trim().toUpperCase();
  const secret = text.slice(idx + 1).trim();
  if (!/^GW-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(key)) return null;
  if (!/^gxs_[A-Za-z0-9_-]{17,}$/.test(secret)) return null;
  return { key, secret };
}

/**
 * Easy onboarding for the StickS3 wristband. Two no-code routes:
 *  1) SoftAP: the stick broadcasts "GeoWrisX-Setup" -> open 192.168.4.1 on any phone.
 *  2) Web Serial: plug USB into a Chrome/Edge device, send Wi-Fi + setup code here.
 * The setup code is "GW-XXXX-XXXX:gxs_..." and only exists right after create/rotate.
 */
export default function EasyConnect({ credentials }) {
  const [ssid, setSsid] = useState('');
  const [pass, setPass] = useState('');
  const [code, setCode] = useState('');
  const [copied, setCopied] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null); // { kind: 'ok' | 'error' | 'info', text }
  const serialSupported = typeof navigator !== 'undefined' && 'serial' in navigator;

  useEffect(() => {
    if (credentials?.device_key && credentials?.device_secret) {
      setCode(`${credentials.device_key}:${credentials.device_secret}`);
    }
  }, [credentials]);

  async function copyText(text, key) {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      window.setTimeout(() => setCopied((cur) => (cur === key ? '' : cur)), 2000);
    } catch {
      setStatus({ kind: 'error', text: 'คัดลอกอัตโนมัติไม่ได้ กรุณาเลือกข้อความแล้วคัดลอกเอง' });
    }
  }

  async function connectUsb() {
    setStatus(null);
    const wifiName = ssid.trim();
    if (!wifiName) { setStatus({ kind: 'error', text: 'กรอกชื่อ Wi-Fi บ้านก่อน' }); return; }
    const parsed = splitCode(code);
    if (!parsed) {
      setStatus({
        kind: 'error',
        text: 'โค้ดเชื่อมต่อไม่ถูกต้อง — ต้องเป็น GW-XXXX-XXXX:gxs_... (สร้าง/สร้างรหัสใหม่ก่อน)',
      });
      return;
    }
    if (!serialSupported) {
      setStatus({
        kind: 'error',
        text: 'เบราว์เซอร์นี้ไม่รองรับ Web Serial — ใช้ Chrome/Edge บนคอม หรือใช้วิธี Wi-Fi (GeoWrisX-Setup) แทน',
      });
      return;
    }
    setBusy(true);
    let port;
    let reader;
    let writer;
    try {
      port = await navigator.serial.requestPort();
      await port.open({ baudRate: 115200 });
      writer = port.writable.getWriter();
      const encoder = new TextEncoder();
      const decoder = new TextDecoder();
      const payload = `GEO_CONFIG ${JSON.stringify({ ssid: wifiName, pass, key: parsed.key, secret: parsed.secret })}\n`;
      await writer.write(encoder.encode(payload));
      writer.releaseLock();
      writer = null;

      reader = port.readable.getReader();
      const started = Date.now();
      let buffer = '';
      let result = '';
      let pending = reader.read();
      while (Date.now() - started < 12000) {
        const res = await Promise.race([
          pending,
          new Promise((resolve) => { window.setTimeout(() => resolve({ stalled: true }), 250); }),
        ]);
        if (res.stalled) continue;
        if (res.done) break;
        pending = reader.read();
        buffer += decoder.decode(res.value, { stream: true });
        if (buffer.includes('GEO_CONFIG_OK')) { result = 'ok'; break; }
        const errMatch = /GEO_CONFIG_ERR[^\r\n]*/.exec(buffer);
        if (errMatch) { result = errMatch[0]; break; }
      }
      if (result === 'ok') {
        setStatus({
          kind: 'ok',
          text: `ส่งค่าให้ StickS3 แล้ว — บันทึกและกำลังรีสตาร์ท รอสัก 20–40 วินาทีแล้วดูการ์ดอุปกรณ์บน Dashboard`,
        });
      } else if (result) {
        const reason = result.replace('GEO_CONFIG_ERR', '').trim();
        const hint = reason === 'bad_key' || reason === 'bad_secret'
          ? 'รหัสอุปกรณ์ไม่ถูกต้องหรือถูกสร้างใหม่แล้ว — คัดลอกโค้ดชุดล่าสุดจากกล่องด้านบน'
          : 'อุปกรณ์ตอบกลับผิดพลาด ลองใหม่อีกครั้ง';
        setStatus({ kind: 'error', text: `StickS3 ปฏิเสธค่า: ${reason || 'unknown'} — ${hint}` });
      } else {
        setStatus({
          kind: 'error',
          text: 'ไม่ได้รับคำตอบจาก StickS3 — ตรวจว่าเสียบ USB-C แบบส่งข้อมูลอยู่ และเฟิร์มแวร์เป็น v0.2.0 ขึ้นไป',
        });
      }
    } catch (err) {
      const msg = String(err?.message || err || '');
      if (/no device selected|No port selected/i.test(msg)) {
        setStatus({ kind: 'info', text: 'ยกเลิกการเลือกพอร์ตแล้ว' });
      } else if (/failed to open|access denied|busy/i.test(msg)) {
        setStatus({ kind: 'error', text: 'เปิดพอร์ต USB ไม่ได้ — ปิด Serial Monitor/โปรแกรมอื่นที่ใช้พอร์ตนี้อยู่ก่อน' });
      } else {
        setStatus({ kind: 'error', text: `ตั้งค่าผ่าน USB ไม่สำเร็จ: ${msg}` });
      }
    } finally {
      try { if (reader) { await reader.cancel(); reader.releaseLock(); } } catch { /* ignore */ }
      try { if (writer) writer.releaseLock(); } catch { /* ignore */ }
      try { if (port) await port.close(); } catch { /* ignore */ }
      setBusy(false);
    }
  }

  return (
    <section className="easy-connect mt-4" aria-labelledby="easy-connect-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="easy-connect-title" className="flex items-center gap-2 text-[15px] font-bold text-[var(--text)]">
          <KeyRound size={17} className="text-[var(--accent)]" aria-hidden="true" />
          เชื่อมต่อง่าย (ไม่ต้องแก้โค้ด)
        </h3>
        <span className="text-xs text-[var(--muted)]">ใช้ได้ทั้งมือถือ โน้ตบุ๊ค คอม</span>
      </div>

      <div className="mt-3 rounded-xl border border-[var(--rule)] bg-[var(--bg-subtle)]/50 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-semibold text-[var(--text)]">โค้ดเชื่อมต่อ (setup code)</span>
          {code && (
            <span className="text-xs text-[var(--muted)]">มีรหัสลับในโค้ด — อย่าแชร์ให้คนอื่น</span>
          )}
        </div>
        {code ? (
          <>
            <code className="code-pill mt-2 block w-full break-all text-[13px] leading-5">{code}</code>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button variant="primary" size="md" onClick={() => copyText(code, 'code')}>
                {copied === 'code' ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                {copied === 'code' ? 'คัดลอกแล้ว' : 'คัดลอกโค้ดเชื่อมต่อ'}
              </Button>
            </div>
          </>
        ) : (
          <p className="mt-1.5 text-sm leading-6 text-[var(--muted)]">
            รหัสลับจะแสดงเพียงครั้งเดียวตอน <b>เพิ่มอุปกรณ์</b> หรือ <b>สร้างรหัสใหม่</b> — ถ้าทำหายให้เปิดการ์ดอุปกรณ์ › ตั้งค่าอุปกรณ์ › สร้างรหัสใหม่ก่อน
            หรือถ้าเคยบันทึกโค้ดไว้แล้ว วางในช่องด้านล่างได้เลย
          </p>
        )}
      </div>

      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-[var(--rule)] p-3">
          <div className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
            <Smartphone size={16} className="text-[var(--accent)]" aria-hidden="true" />
            วิธีที่ 1 · มือถือ/คอมต่อ Wi-Fi ของ StickS3
          </div>
          <ol className="easy-steps mt-2">
            <li><b>ทำให้ StickS3 อยู่ในโหมดตั้งค่า:</b> กดปุ่ม <b>KEY2</b> (ปุ่มด้านข้าง) <b>ค้าง 3 วินาที</b> แล้วปล่อย จนหน้าจอเปลี่ยนเป็น <b>SETUP</b><br />
              <span className="text-xs">เปิดเครื่องครั้งแรกที่ยังไม่เคยตั้งค่าจะเข้าหน้า SETUP เองทันที — ถ้าจอขึ้น WiFi OK เครื่องกำลังทำงานปกติ จึงยังไม่ปล่อย Wi-Fi</span>
            </li>
            <li>มองหา Wi-Fi ชื่อ <code>GeoWrisX-Setup</code> ในมือถือ/คอม แล้วกดต่อ (มือถืออาจเตือน “ไม่มีอินเทอร์เน็ต” → เลือก “เชื่อมต่อต่อไป”)</li>
            <li>เปิดเบราว์เซอร์ไปที่ <code>192.168.4.1</code> (มือถือส่วนใหญ่เด้งหน้าให้เอง)</li>
            <li>ใส่ Wi-Fi บ้าน 2.4GHz + วางโค้ดเชื่อมต่อ แล้วกด “บันทึกและเชื่อมต่อ”</li>
            <li>StickS3 รีสตาร์ทเอง → กลับมาออนไลน์บน Dashboard</li>
          </ol>
        </div>

        <div className="rounded-xl border border-[var(--rule)] p-3">
          <div className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
            <Usb size={16} className="text-[var(--accent)]" aria-hidden="true" />
            วิธีที่ 2 · เสียบ USB แล้วตั้งค่าจากหน้านี้
          </div>
          <p className="mt-1.5 text-xs leading-5 text-[var(--muted)]">
            เสียบ StickS3 เข้าคอม/Android ด้วยสาย USB-C แบบส่งข้อมูล แล้วกรอกแล้วกดปุ่มด้านล่าง
            (ต้องใช้ Chrome หรือ Edge · ไม่ต้องติดตั้งโปรแกรม)
          </p>
          <Field label="ชื่อ Wi-Fi บ้าน (2.4GHz)" className="mt-2.5">
            <input
              value={ssid}
              onChange={(event) => setSsid(event.target.value)}
              maxLength={32}
              placeholder="เช่น true_home2G_xxxx"
              autoCapitalize="none"
              autoCorrect="off"
              className={inputClass}
            />
          </Field>
          <Field label="รหัสผ่าน Wi-Fi" className="mt-2">
            <input
              value={pass}
              onChange={(event) => setPass(event.target.value)}
              type="password"
              maxLength={64}
              placeholder="รหัสผ่าน Wi-Fi (เว้นว่างได้ถ้าเปิด)"
              autoCapitalize="none"
              autoCorrect="off"
              className={inputClass}
            />
          </Field>
          <Field label="โค้ดเชื่อมต่อ" className="mt-2">
            <textarea
              value={code}
              onChange={(event) => setCode(event.target.value)}
              rows={2}
              placeholder="GW-XXXX-XXXX:gxs_..."
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              className={inputClass}
            />
          </Field>
          <Button
            variant="primary"
            size="md"
            className="mt-3"
            onClick={connectUsb}
            loading={busy}
            disabled={busy}
          >
            {!busy && <Cable size={16} aria-hidden="true" />}
            {busy ? 'กำลังส่งค่า...' : 'ตั้งค่าผ่าน USB'}
          </Button>
          {!serialSupported && (
            <p className="mt-2 text-xs leading-5 text-[var(--muted)]">
              เบราว์เซอร์นี้ไม่รองรับ Web Serial — ใช้วิธีที่ 1 (Wi-Fi GeoWrisX-Setup) แทนได้ทุกเครื่อง
            </p>
          )}
        </div>
      </div>

      {status && (
        <div
          role={status.kind === 'error' ? 'alert' : 'status'}
          className={`mt-3 rounded-xl p-3 text-sm leading-6 ${
            status.kind === 'ok'
              ? 'border border-[var(--positive-border)] bg-[var(--positive-bg)] text-[var(--positive)]'
              : status.kind === 'error'
                ? 'border border-[var(--negative-border)] bg-[var(--negative-bg)] text-[var(--negative)]'
                : 'border border-[var(--rule)] bg-[var(--bg-subtle)] text-[var(--muted)]'
          }`}
        >
          {status.kind === 'ok' && <Wifi size={15} className="mr-1.5 inline" aria-hidden="true" />}
          {status.text}
        </div>
      )}
    </section>
  );
}
