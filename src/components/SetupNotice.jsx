import { HeartPulse, ShieldCheck } from 'lucide-react';

/**
 * Shown when VITE_CLERK_PUBLISHABLE_KEY is missing, so the app explains the
 * setup instead of crashing inside ClerkProvider.
 */
export default function SetupNotice() {
  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] p-5 text-[var(--text)] lg:grid lg:grid-cols-[1fr_0.75fr] lg:items-center lg:p-8">
      <section className="hidden rounded-3xl bg-[#0e4d51] p-12 text-white lg:flex lg:min-h-[540px] lg:flex-col lg:justify-between">
        <div className="flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-xl bg-white/15 text-white">
            <HeartPulse size={23} aria-hidden="true" />
          </div>
          <div>
            <div className="text-lg font-bold">
              GeoWrisX <span className="text-[#8ee0db]">AD</span>
            </div>
            <div className="text-xs text-white/80">Caregiver Safety Console</div>
          </div>
        </div>
        <div className="max-w-md">
          <p className="text-sm font-semibold text-[#8ee0db]">Before the first sign-in</p>
          <h2 className="mt-3 text-3xl font-bold leading-tight text-white">
            เชื่อมต่อ Clerk
            <br />
            <span className="text-[#8ee0db]">และ Neon ก่อนเริ่มใช้งาน</span>
          </h2>
          <p className="mt-5 text-sm leading-7 text-white/85">
            เว็บแอปใช้เฉพาะ Publishable Key ของ Clerk ส่วนคีย์ลับ ฐานข้อมูล และที่เก็บไฟล์จะอยู่ฝั่ง
            Cloudflare Pages Functions เท่านั้น
          </p>
        </div>
        <p className="text-xs text-white/75">ต้นแบบเพื่อการวิจัย · ไม่ใช่อุปกรณ์การแพทย์ที่ผ่านการรับรอง</p>
      </section>

      <div className="grid place-items-center lg:p-8">
        <div className="w-full max-w-lg rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-7 shadow-sm">
          <div className="mb-4 grid h-12 w-12 place-items-center rounded-xl bg-[var(--accent)] text-[var(--on-accent)]">
            <ShieldCheck aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold text-[var(--text)]">ตั้งค่า GeoWrisX AD Final</h1>
          <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
            ยังไม่ได้ตั้งค่า Clerk ให้สร้างไฟล์{' '}
            <code className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[var(--text)]">.env</code> จาก{' '}
            <code className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[var(--text)]">.env.example</code> แล้วใส่
            Publishable Key ของโปรเจกต์ Clerk จากนั้นรีสตาร์ตเซิร์ฟเวอร์
          </p>
          <div className="mt-5 rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] p-4 text-xs leading-6 text-[var(--text)]">
            VITE_CLERK_PUBLISHABLE_KEY=pk_test_...
          </div>
          <p className="mt-4 text-xs leading-5 text-[var(--muted)]">
            ฝั่งเซิร์ฟเวอร์ใช้ <code className="rounded bg-[var(--bg-subtle)] px-1 py-0.5">.dev.vars</code>{' '}
            สำหรับ <code className="rounded bg-[var(--bg-subtle)] px-1 py-0.5">NEON_DATABASE_URL</code>,{' '}
            <code className="rounded bg-[var(--bg-subtle)] px-1 py-0.5">CLERK_SECRET_KEY</code>,{' '}
            <code className="rounded bg-[var(--bg-subtle)] px-1 py-0.5">RESEND_API_KEY</code> และ KV binding{' '}
            <code className="rounded bg-[var(--bg-subtle)] px-1 py-0.5">FILES</code> — ดูรายละเอียดใน README
          </p>
        </div>
      </div>
    </div>
  );
}
