import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, Info, Music4, Play, RefreshCw, Save, Volume2, XCircle,
} from 'lucide-react';
import {
  Badge, Button, Card, EmptyState, PatientPicker, ScoreGauge, SkeletonBlock, ViewHeader, inputClass,
} from '../components/ui.jsx';
import { VOICE_PHRASES, speakThai, speechSupported } from '../lib/thaiVoice.js';
import { playSound } from '../lib/sound.js';

const BREAKDOWN_ORDER = ['exits', 'tamper', 'requests', 'missed', 'sleep', 'diary'];

export default function SundownView({ patients, patientId, onPatientChange, authedRequest, onNotice, onBack }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [diaryScore, setDiaryScore] = useState(null);
  const [savingDiary, setSavingDiary] = useState(false);
  const [phrase, setPhrase] = useState('evening');
  const [busy, setBusy] = useState(false);
  const [playlistUrl, setPlaylistUrl] = useState('');

  const load = useCallback(async () => {
    if (!patientId) { setData(null); setLoading(false); return; }
    setLoading(true);
    setError('');
    try {
      const result = await authedRequest('sundowning', { query: { patient_id: patientId }, retries: 1 });
      setData(result);
      const today = result.today?.day;
      const entry = (result.diary || []).find((row) => row.day === today);
      setDiaryScore(entry ? entry.score : null);
    } catch (e) {
      setError(e.message || 'โหลดข้อมูลอาการช่วงเย็นไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, [authedRequest, patientId]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    let active = true;
    authedRequest('prefs', { retries: 1 })
      .then((result) => {
        if (active && typeof result?.prefs?.playlist_url === 'string') setPlaylistUrl(result.prefs.playlist_url);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [authedRequest]);

  const breakdown = useMemo(() => {
    const rows = data?.today?.breakdown || {};
    return BREAKDOWN_ORDER
      .filter((key) => rows[key])
      .map((key) => ({ key, ...rows[key] }));
  }, [data]);

  const maxScore = useMemo(
    () => Math.max(100, ...(data?.days || []).map((day) => day.score)),
    [data],
  );

  async function saveDiary(score) {
    if (!patientId) return;
    setDiaryScore(score);
    setSavingDiary(true);
    try {
      await authedRequest('sundowning', { method: 'POST', body: { patient_id: patientId, score } });
      onNotice?.({ kind: 'success', text: 'บันทึกคะแนนสังเกตอาการวันนี้แล้ว' });
      await load();
    } catch (e) {
      onNotice?.({ kind: 'error', text: e.message || 'บันทึกคะแนนไม่สำเร็จ' });
    } finally {
      setSavingDiary(false);
    }
  }

  async function savePlaylist() {
    try {
      const result = await authedRequest('prefs', { retries: 1 });
      const current = result?.prefs && typeof result.prefs === 'object' ? result.prefs : {};
      await authedRequest('prefs', {
        method: 'PUT',
        body: { prefs: { ...current, playlist_url: playlistUrl.trim() } },
      });
      onNotice?.({ kind: 'success', text: 'บันทึกลิงก์เพลงผ่อนคลายแล้ว' });
    } catch (e) {
      onNotice?.({ kind: 'error', text: e.message || 'บันทึกลิงก์ไม่สำเร็จ' });
    }
  }

  async function startWindDown() {
    if (!patientId) return;
    setBusy(true);
    try {
      const text = VOICE_PHRASES.find((item) => item.id === phrase)?.text || '';
      if (speechSupported()) speakThai(text, 70);
      playSound('chime_soft', 35, 1);

      await authedRequest('device-command', {
        method: 'POST',
        body: {
          patient_id: patientId,
          command_type: 'PLAY_CALM_AUDIO',
          ttl_sec: 60,
          payload: { phrase, volume: 35, led_color: '#FFB46B', led_brightness: 45 },
        },
      });

      onNotice?.({ kind: 'success', text: 'เริ่มโหมดผ่อนคลายช่วงเย็นแล้ว — ปรับไฟอุ่นและลดเสียงเตือน' });
    } catch (e) {
      onNotice?.({ kind: 'error', text: e.message || 'ส่งคำสั่งไปอุปกรณ์ไม่สำเร็จ (อุปกรณ์อาจไม่ได้เชื่อมต่อ)' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <ViewHeader
        title="อาการช่วงเย็น–ค่ำ (Sundowning)"
        subtitle="ประเมินแนวโน้มความกระสับกระส่ายช่วงเย็น เทียบกับค่าปกติของผู้ป่วยใน 14 วันที่ผ่านมา"
        onBack={onBack}
      >
        <PatientPicker patients={patients} value={patientId} onChange={onPatientChange} />
        <Button variant="secondary" onClick={load} loading={loading}>
          {!loading && <RefreshCw size={15} aria-hidden="true" />} รีเฟรช
        </Button>
      </ViewHeader>

      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-[var(--negative-border)] bg-[var(--negative-bg)] p-4 text-sm text-[var(--negative)]">
          <XCircle size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span className="flex-1">{error}</span>
          <button type="button" onClick={load} className="font-bold underline">ลองใหม่</button>
        </div>
      )}

      {loading && <SkeletonBlock className="h-44 rounded-2xl" />}

      {!loading && data?.today && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card>
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-base font-bold text-[var(--text)]">คะแนนประเมินวันนี้</h2>
              <Badge tone={data.today.score >= 60 ? 'red' : data.today.score >= 35 ? 'amber' : 'green'}>
                {data.today.score >= 60 ? 'ควรเตรียมดูแล' : data.today.score >= 35 ? 'เริ่มผิดปกติ' : 'ปกติ'}
              </Badge>
            </div>

            <div className="mt-4">
              <ScoreGauge score={data.today.score} flagged={data.flagged} />
            </div>

            {data.flagged && (
              <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[var(--negative-border)] bg-[var(--negative-bg)] p-3.5 text-sm text-[var(--negative)]">
                <AlertTriangle size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>พบคะแนนสูงติดต่อกัน 2 ใน 3 คืนล่าสุด — แนะนำให้เปิดไฟสว่างก่อน 17:30 น. และเริ่มเสียงผ่อนคลาย</span>
              </div>
            )}

            <p className="mt-4 flex items-start gap-1.5 text-xs leading-5 text-[var(--muted)]">
              <Info size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              {data.disclaimer}
            </p>
          </Card>

          <Card>
            <h2 className="text-base font-bold text-[var(--text)]">แนวโน้ม 14 วันย้อนหลัง</h2>
            <div className="mt-4 flex h-44 items-end gap-1.5" role="img" aria-label="กราฟคะแนนช่วงเย็น 14 วัน">
              {(data.days || []).map((day) => {
                const height = Math.max(6, Math.round((day.score / maxScore) * 100));
                const bg = day.score >= 60 ? 'var(--negative)' : day.score >= 35 ? 'var(--warning)' : 'var(--positive)';
                return (
                  <div key={day.day} className="group flex flex-1 flex-col items-center justify-end gap-1" title={`${day.day}: ${day.score}/100`}>
                    <span className="text-[11px] font-semibold tabular-nums text-[var(--muted)]">{day.score}</span>
                    <div className="w-full rounded-t-md transition-[height] duration-300" style={{ height: `${height}%`, backgroundColor: bg, opacity: 0.85 }} />
                    <span className="text-[11px] tabular-nums text-[var(--muted)]">{day.day.slice(8)}</span>
                  </div>
                );
              })}
            </div>
          </Card>

          <Card>
            <h2 className="text-base font-bold text-[var(--text)]">ปัจจัยที่นำมาคำนวณ</h2>
            <div className="mt-4 space-y-3">
              {breakdown.map((item) => (
                <div key={item.key}>
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="font-semibold text-[var(--text)]">{item.label}</span>
                    <span className="tabular-nums text-[var(--muted)]">{item.points} / {item.max}</span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                    <div
                      className="h-full rounded-full bg-[var(--accent)]"
                      style={{ width: `${item.max ? (item.points / item.max) * 100 : 0}%` }}
                    />
                  </div>
                </div>
              ))}
              {breakdown.length === 0 && <p className="text-sm text-[var(--muted)]">ยังไม่มีข้อมูลเพียงพอ</p>}
            </div>
          </Card>

          <Card>
            <h2 className="text-base font-bold text-[var(--text)]">บันทึกคะแนนจากผู้ดูแล</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">
              0 = สงบปกติ ถึง 10 = กระสับกระส่ายมาก เพื่อเปรียบเทียบกับคะแนนจากอุปกรณ์
            </p>
            <div className="mt-3.5 flex flex-wrap gap-1.5">
              {Array.from({ length: 11 }, (_, score) => (
                <button
                  key={score}
                  type="button"
                  aria-pressed={diaryScore === score}
                  disabled={savingDiary}
                  onClick={() => saveDiary(score)}
                  className={`h-11 w-11 rounded-xl border text-sm font-bold tabular-nums transition ${
                    diaryScore === score
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]'
                      : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--text)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  {score}
                </button>
              ))}
            </div>
            {diaryScore !== null && (
              <p className="mt-2.5 text-xs font-semibold text-[var(--accent)]">
                บันทึกไว้ {diaryScore}/10 คะแนน — แตะเลขอื่นเพื่อแก้ไขได้
              </p>
            )}

            <div className="mt-5 border-t border-[var(--rule)] pt-4">
              <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
                <Music4 size={16} className="text-[var(--accent)]" aria-hidden="true" /> ลิงก์เพลงผ่อนคลาย (เปิดจากมือถือ)
              </h3>
              <div className="mt-2.5 flex gap-2">
                <input
                  value={playlistUrl}
                  onChange={(e) => setPlaylistUrl(e.target.value)}
                  placeholder="วางลิงก์ไฟล์เสียง https://..."
                  className={inputClass}
                  aria-label="ลิงก์เพลงผ่อนคลาย"
                />
                <Button variant="secondary" size="sm" onClick={savePlaylist} className="shrink-0">
                  <Save size={14} aria-hidden="true" /> บันทึก
                </Button>
              </div>
              {playlistUrl && (
                <audio className="mt-3 w-full" controls src={playlistUrl} preload="none">
                  เบราว์เซอร์ของคุณไม่รองรับการเล่นเสียง
                </audio>
              )}
            </div>
          </Card>

          <Card className="border-[var(--accent-soft)] bg-[var(--info-bg)] lg:col-span-2">
            <h2 className="flex items-center gap-2 text-base font-bold text-[var(--text)]">
              <Volume2 size={18} className="text-[var(--accent)]" aria-hidden="true" /> เปิดโหมดผ่อนคลายก่อนค่ำ
            </h2>
            <p className="mt-1 text-sm text-[var(--muted)]">
              ปรับแสงไฟบนกล่องยาให้อุ่นขึ้น ลดเสียงเตือน และเปิดข้อความเสียงสั้นๆ เพื่อช่วยให้ผู้ป่วยรู้สึกสงบ
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              {VOICE_PHRASES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={phrase === item.id}
                  onClick={() => { setPhrase(item.id); speakThai(item.text, 70); }}
                  className={`min-h-11 rounded-xl border px-4 text-sm font-semibold transition ${
                    phrase === item.id
                      ? 'border-[var(--accent)] bg-[var(--bg-surface)] text-[var(--accent)]'
                      : 'border-[var(--border)] bg-[var(--bg-surface)]/70 text-[var(--muted)] hover:text-[var(--text)]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
              <Button variant="primary" onClick={startWindDown} loading={busy} className="sm:ml-auto">
                {!busy && <Play size={16} aria-hidden="true" />} เริ่มโหมดผ่อนคลาย
              </Button>
            </div>
          </Card>
        </div>
      )}

      {!loading && !data?.today && !error && (
        <EmptyState
          icon={Info}
          title="ยังไม่มีข้อมูลเพียงพอ"
          text="ระบบต้องมีข้อมูลเหตุการณ์จากอุปกรณ์อย่างน้อย 1 วันเพื่อคำนวณคะแนน"
        />
      )}
    </div>
  );
}
