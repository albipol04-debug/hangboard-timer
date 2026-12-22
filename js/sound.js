// Pitidos generados con Web Audio (sin archivos de audio) y voz con speechSynthesis.

let ctx = null;
let voice = null;

/** Hay que llamarlo desde un toque del usuario para que el móvil deje sonar el audio. */
export function unlock() {
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume();
    // iOS: reproducir un buffer vacío desbloquea la salida de audio.
    const buf = ctx.createBuffer(1, 1, 22050);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.start(0);
  } catch { /* sin audio */ }
  if ('speechSynthesis' in window) speechSynthesis.getVoices();
}

function ready() {
  if (!ctx) return false;
  if (ctx.state === 'suspended') ctx.resume();
  return true;
}

function tone(freq, start, dur, vol = 0.3, type = 'sine') {
  const t = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  gain.gain.setValueAtTime(vol, t + dur * 0.7);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

/** Pitido corto de la cuenta atrás (3, 2, 1). */
export function tick() {
  if (ready()) tone(1000, 0, 0.1, 0.25, 'square');
}

/** Sonido al empezar una fase: agudo y ascendente para trabajar, grave para descansar. */
export function phase(kind) {
  if (!ready()) return;
  if (kind === 'work') {
    tone(1320, 0, 0.16, 0.3, 'square');
    tone(1760, 0.16, 0.34, 0.3, 'square');
  } else if (kind === 'switch') {
    tone(1175, 0, 0.12, 0.3, 'triangle');
    tone(1175, 0.16, 0.12, 0.3, 'triangle');
  } else if (kind === 'rest' || kind === 'seriesRest') {
    tone(880, 0, 0.18, 0.4, 'triangle');
    tone(587, 0.18, 0.4, 0.4, 'triangle');
  } else {
    tone(990, 0, 0.3, 0.35, 'triangle');
  }
}

export function finish() {
  if (!ready()) return;
  [784, 988, 1175, 1568].forEach((f, i) => tone(f, i * 0.14, i === 3 ? 0.6 : 0.3, 0.4, 'triangle'));
}

export function speak(text, pitch = 1) {
  if (!('speechSynthesis' in window)) return;
  const ss = window.speechSynthesis;
  ss.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'es-ES';
  voice ??= ss.getVoices().find(v => v.lang?.toLowerCase().startsWith('es')) || null;
  if (voice) u.voice = voice;
  u.rate = 1.05;
  u.pitch = pitch;
  ss.speak(u);
}

export function stopSpeech() {
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
}
