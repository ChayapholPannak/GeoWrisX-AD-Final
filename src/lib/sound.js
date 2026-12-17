/**
 * The five built-in alert tones, synthesised in the browser so the console can
 * preview exactly what the firmware generates. No audio files ship with the
 * app; the ESP32 uses the same five identifiers.
 */

export const SOUND_OPTIONS = [
  { value: 'chime_soft', label: 'กระดิ่งนุ่ม' },
  { value: 'bell', label: 'ระฆัง' },
  { value: 'beep', label: 'บี๊บสั้น' },
  { value: 'pulse', label: 'จังหวะเตือน' },
  { value: 'none', label: 'ไม่ใช้เสียง' },
];

const TONES = {
  chime_soft: { notes: [[880, 0], [1318.5, 0.16]], type: 'sine', dur: 0.9 },
  bell: { notes: [[659.25, 0], [987.77, 0.01]], type: 'triangle', dur: 1.3 },
  beep: { notes: [[1000, 0], [1000, 0.2]], type: 'square', dur: 0.12 },
  pulse: { notes: [[740, 0]], type: 'sine', dur: 0.14 },
};

let audioContext = null;

function getContext() {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return null;
  if (!audioContext) audioContext = new Ctor();
  if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
  return audioContext;
}

function playOnce(tone, volume) {
  const ctx = getContext();
  if (!ctx) return;

  // 0.22 keeps the preview at a comfortable level even at 100%.
  const peak = Math.max(0.0001, (volume / 100) * 0.22);
  const start = ctx.currentTime;

  for (const [frequency, offset] of tone.notes) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = tone.type;
    osc.frequency.value = frequency;

    gain.gain.setValueAtTime(0.0001, start + offset);
    gain.gain.exponentialRampToValueAtTime(peak, start + offset + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + tone.dur);

    osc.connect(gain).connect(ctx.destination);
    osc.start(start + offset);
    osc.stop(start + offset + tone.dur + 0.05);
  }
}

/** Play a tone `repeat` times. Returns a cleanup function. */
export function playSound(id, volume = 60, repeat = 1) {
  if (id === 'none') return () => {};
  const tone = TONES[id];
  if (!tone) return () => {};

  const times = Math.max(1, Math.min(5, Number(repeat) || 1));
  const gapMs = id === 'pulse' ? 240 : 700;
  const timers = [];

  for (let i = 0; i < times; i += 1) {
    timers.push(window.setTimeout(() => playOnce(tone, volume), i * gapMs));
  }

  return () => timers.forEach((timer) => window.clearTimeout(timer));
}
