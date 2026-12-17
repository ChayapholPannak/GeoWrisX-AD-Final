import { SignIn } from '@clerk/react';
import { HeartPulse, LockKeyhole, MapPinned, ShieldCheck } from 'lucide-react';

/**
 * Calm, reassuring Sign-In experience with clear Thai copy and accessible Clerk styling.
 */
export default function AuthScreen() {
  return (
    <main className="grid min-h-screen bg-[var(--bg-canvas)] text-[var(--text)] lg:grid-cols-[1.05fr_0.95fr]" id="main">
      <a href="#main" className="skip-link">ข้ามไปยังเนื้อหาหลัก</a>

      <section className="relative hidden flex-col justify-between overflow-hidden bg-[#0e4d51] p-12 text-white lg:flex">
        <div className="flex items-center gap-3.5">
          <div className="grid h-11 w-11 place-items-center rounded-xl bg-white/15 text-white">
            <HeartPulse size={23} aria-hidden="true" />
          </div>
          <div>
            <div className="text-lg font-bold tracking-tight">
              GeoWrisX <span className="text-[#8ee0db]">AD</span>
            </div>
            <div className="text-xs text-white/80">ระบบช่วยดูแลผู้ป่วยอัลไซเมอร์</div>
          </div>
        </div>

        <div className="max-w-lg py-10">
          <h2 className="text-3xl font-bold leading-snug tracking-tight text-white">
            ดูแลคนที่คุณรักได้อุ่นใจ
            <br />
            <span className="text-[#8ee0db]">เข้าใจง่ายในหน้าเดียว</span>
          </h2>
          <p className="mt-4 text-[15px] leading-7 text-white/85">
            ตรวจสอบตำแหน่ง พื้นที่ปลอดภัย สถานะกำไลข้อมือ และการรับประทานยา พร้อมแจ้งเตือนผู้ดูแลทันทีเมื่อมีเหตุสำคัญ
          </p>

          <div className="mt-10 grid grid-cols-2 gap-4 border-t border-white/15 pt-6">
            <div>
              <MapPinned size={19} className="text-[#8ee0db]" aria-hidden="true" />
              <div className="mt-2 text-sm font-semibold text-white">ตำแหน่งและพื้นที่ปลอดภัย</div>
              <p className="mt-1 text-xs leading-5 text-white/75">
                ดูตำแหน่งล่าสุดและแจ้งเตือนเมื่อออกนอกบริเวณที่กำหนด
              </p>
            </div>
            <div>
              <LockKeyhole size={19} className="text-[#8ee0db]" aria-hidden="true" />
              <div className="mt-2 text-sm font-semibold text-white">กล่องยาอัจฉริยะ</div>
              <p className="mt-1 text-xs leading-5 text-white/75">
                ตั้งเวลาทานยาแยก 6 ช่อง และอนุมัติเปิดเมื่ออยู่ใกล้เครื่องจริง
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-white/75">
          <ShieldCheck size={14} aria-hidden="true" />
          <span>ต้นแบบเพื่อการวิจัย · ยังไม่ใช่อุปกรณ์การแพทย์ที่ผ่านการรับรอง</span>
        </div>
      </section>

      <section className="grid place-items-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-md">
          <div className="mb-7 flex items-center gap-3 lg:hidden">
            <div className="grid h-11 w-11 place-items-center rounded-xl bg-[var(--accent)] text-[var(--on-accent)]">
              <HeartPulse size={22} aria-hidden="true" />
            </div>
            <div>
              <div className="text-lg font-bold text-[var(--text)]">
                GeoWrisX <span className="text-[var(--accent)]">AD</span>
              </div>
              <div className="text-xs text-[var(--muted)]">ระบบช่วยดูแลผู้ป่วยอัลไซเมอร์</div>
            </div>
          </div>

          <h1 className="text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">
            เข้าสู่ระบบผู้ดูแล
          </h1>
          <p className="mt-2 text-[15px] leading-6 text-[var(--muted)]">
            ใช้อีเมลและรหัสผ่านของคุณเพื่อเข้าใช้งาน
          </p>

          <div className="mt-6">
            <SignIn
              routing="hash"
              appearance={{
                variables: {
                  colorPrimary: '#0f6a6e',
                  colorBackground: '#ffffff',
                  colorText: '#0f2428',
                  colorTextSecondary: '#4b6267',
                  borderRadius: '12px',
                  fontFamily: "'Anuphan', 'IBM Plex Sans Thai', ui-sans-serif, system-ui, sans-serif",
                },
                elements: {
                  rootBox: 'w-full',
                  cardBox: 'w-full shadow-none border border-[var(--border)] rounded-2xl',
                  card: 'shadow-none rounded-2xl',
                  headerTitle: 'hidden',
                  headerSubtitle: 'hidden',
                  formButtonPrimary: 'shadow-none min-h-12 text-[15px] font-semibold',
                  socialButtonsBlockButton: 'min-h-12 border-[var(--border)] shadow-none',
                  formFieldInput: 'min-h-12 text-base border-[var(--control)]',
                  footer: 'bg-[var(--bg-subtle)]',
                },
              }}
            />
          </div>

          <p className="mt-8 border-t border-[var(--rule)] pt-5 text-center text-[13px] leading-5 text-[var(--muted)]">
            ใช้เฉพาะข้อมูลทดสอบ · การเข้าใช้งานถือว่ายอมรับ{' '}
            <a href="/privacy" className="font-semibold text-[var(--accent)] underline underline-offset-2">
              ประกาศความเป็นส่วนตัว
            </a>
          </p>
        </div>
      </section>
    </main>
  );
}
