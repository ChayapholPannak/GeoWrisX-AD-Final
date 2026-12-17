/**
 * The three spoken phrases used by the evening wind-down protocol.
 * The console previews them with the device's own Thai TTS voice; the pillbox
 * ships the same three lines as pre-rendered clips (≈200 KB in flash), so it
 * never needs a live LLM or a network round-trip.
 */

export const VOICE_PHRASES = [
  {
    id: 'morning',
    label: 'เช้า',
    text: 'อรุณสวัสดิ์ วันนี้เริ่มต้นด้วยข้าวเช้าและยาตามเวลานะ',
  },
  {
    id: 'evening',
    label: 'เย็น',
    text: 'เย็นแล้ว พักผ่อนสักหน่อยนะ เดี๋ยวลูกกลับมาหา',
  },
  {
    id: 'night',
    label: 'ก่อนนอน',
    text: 'ได้เวลานอนแล้ว ปิดไฟแล้วหลับสบายนะ',
  },
];

function pickThaiVoice() {
  const synth = window.speechSynthesis;
  if (!synth) return null;
  const voices = synth.getVoices() || [];
  return voices.find((voice) => /^th/i.test(voice.lang)) || null;
}

export function speechSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

/** Speak Thai text at roughly `volume` (0–100). Returns false when unavailable. */
export function speakThai(text, volume = 80) {
  if (!speechSupported() || !text) return false;
  const synth = window.speechSynthesis;
  synth.cancel();

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'th-TH';
  utterance.rate = 0.92;
  utterance.pitch = 1;
  utterance.volume = Math.max(0.1, Math.min(1, volume / 100));

  const voice = pickThaiVoice();
  if (voice) utterance.voice = voice;

  synth.speak(utterance);
  return true;
}
