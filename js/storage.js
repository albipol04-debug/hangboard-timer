import { defaultTimers, normalizeTimer } from './model.js';

const TIMERS_KEY = 'hangtimer.timers.v1';
const SETTINGS_KEY = 'hangtimer.settings.v1';

export const DEFAULT_SETTINGS = {
  muted: false,     // silencio general (botón del altavoz en la pantalla del temporizador)
  sound: true,      // pitido al cambiar de fase
  countdown: true,  // pitidos de cuenta atrás al final de cada fase
  leadSecs: 5,      // segundos de antelación de esos pitidos antes de colgar
  voice: false,     // anunciar cada fase en voz alta
  vibrate: true,
  wakeLock: true,   // mantener la pantalla encendida
  devil: false,     // modo diablo: añade un insulto aleatorio al anunciar cada fase
  insults: null,    // lista propia escrita en Ajustes; null = usar insultos.txt
};

export function loadTimers() {
  try {
    const raw = localStorage.getItem(TIMERS_KEY);
    if (raw !== null) {
      const list = JSON.parse(raw);
      if (Array.isArray(list)) return list.filter(t => t && Array.isArray(t.blocks)).map(normalizeTimer);
    }
  } catch { /* datos corruptos: se vuelve a los de ejemplo */ }
  const defaults = defaultTimers();
  saveTimers(defaults);
  return defaults;
}

export function saveTimers(timers) {
  try { localStorage.setItem(TIMERS_KEY, JSON.stringify(timers)); } catch { /* sin espacio o modo privado */ }
}

export function loadSettings() {
  try {
    const s = { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') };
    if (!Array.isArray(s.insults)) s.insults = null;
    return s;
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* ignorar */ }
}
