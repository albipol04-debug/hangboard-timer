// Modelo de datos de los temporizadores y construcción de la secuencia de pasos.
//
// Un temporizador tiene:
//   prepare            segundos de preparación al principio
//   blocks[]           bloques de intervalos; cada bloque se repite `reps` veces
//   series             cuántas veces se repite todo (todos los bloques)
//   restBetweenSeries  descanso entre series
//   cooldown           vuelta a la calma al final
//   hands              { enabled, switchTime }  modo una mano: cada intervalo de
//                      trabajo es derecha → cambio de mano → izquierda y cuenta
//                      como UNA repetición.

export const COLORS = {
  prepare: '#F7E733',
  work: '#86E33A',
  rest: '#EF4B36',
  switch: '#FF8A1F',
  seriesRest: '#3B9BFF',
  cooldown: '#A66CFF',
  done: '#86E33A',
};

export const PALETTE = ['#EF4B36', '#FF8A1F', '#F7E733', '#86E33A', '#3B9BFF', '#A66CFF', '#EDEDED'];

export const DEFAULT_NAMES = { work: 'Colgar', rest: 'Descanso' };

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export function newInterval(kind = 'work') {
  return { id: uid(), name: DEFAULT_NAMES[kind], kind, duration: kind === 'work' ? 7 : 3, color: COLORS[kind] };
}

export function newBlock() {
  return { id: uid(), reps: 6, intervals: [newInterval('work'), newInterval('rest')] };
}

export function newTimer() {
  return {
    id: uid(), name: 'Nuevo temporizador', prepare: 10, blocks: [newBlock()],
    series: 1, restBetweenSeries: 0, cooldown: 0, hands: { enabled: false, switchTime: 3 },
  };
}

function make(name, prepare, blocks, series = 1, restBetweenSeries = 0, hands = null) {
  return {
    id: uid(), name, prepare,
    blocks: blocks.map(([reps, intervals]) => ({
      id: uid(), reps,
      intervals: intervals.map(([n, kind, duration]) => ({ id: uid(), name: n, kind, duration, color: COLORS[kind] })),
    })),
    series, restBetweenSeries, cooldown: 0,
    hands: hands ?? { enabled: false, switchTime: 3 },
  };
}

export function defaultTimers() {
  return [
    make('Repeaters 7/3', 10, [[6, [['Colgar', 'work', 7], ['Descanso', 'rest', 3]]]], 5, 180),
    make('Una mano', 10, [[4, [['Colgar', 'work', 10], ['Descanso', 'rest', 5]]]], 2, 20, { enabled: true, switchTime: 3 }),
    make('Suspensiones máximas', 10, [[5, [['Colgar', 'work', 10], ['Descanso', 'rest', 170]]]]),
    make('Tabata', 10, [[8, [['Trabajo', 'work', 20], ['Descanso', 'rest', 10]]]]),
  ];
}

/** Acepta temporizadores guardados con el formato antiguo y rellena lo que falte. */
export function normalizeTimer(t) {
  return {
    id: String(t.id || uid()),
    name: String(t.name || 'Temporizador'),
    prepare: num(t.prepare, 10),
    blocks: (t.blocks || []).map(b => ({
      id: String(b.id || uid()),
      reps: Math.max(1, num(b.reps, 1)),
      intervals: (b.intervals || []).map(iv => ({
        id: String(iv.id || uid()),
        name: String(iv.name || DEFAULT_NAMES[iv.kind] || 'Intervalo'),
        kind: iv.kind === 'rest' ? 'rest' : 'work',
        duration: Math.max(1, num(iv.duration, 5)),
        color: /^#[0-9a-f]{6}$/i.test(iv.color) ? iv.color : COLORS[iv.kind === 'rest' ? 'rest' : 'work'],
      })),
    })),
    series: Math.max(1, num(t.series, 1)),
    restBetweenSeries: num(t.restBetweenSeries, 0),
    cooldown: num(t.cooldown, 0),
    hands: { enabled: !!t.hands?.enabled, switchTime: Math.max(1, num(t.hands?.switchTime, 3)) },
  };
}

function num(v, d) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 0 ? n : d;
}

/**
 * Convierte un temporizador en la lista plana de pasos que se van a cronometrar.
 * Cada paso lleva lo necesario para pintar la pantalla (color, repes y series restantes, mano...).
 */
export function buildSequence(t) {
  const steps = [];
  const series = Math.max(1, t.series | 0);
  const blocks = t.blocks.filter(b => b.reps > 0 && b.intervals.some(iv => iv.duration > 0));
  if (!blocks.length) return steps;
  const hands = !!t.hands?.enabled;
  const switchTime = Math.max(1, t.hands?.switchTime | 0 || 3);

  const base = { blockNo: 1, blockCount: blocks.length, rep: 1, reps: blocks[0].reps, serie: 1, series };

  if (t.prepare > 0) {
    steps.push({ ...base, name: 'Prepárate', kind: 'prepare', duration: t.prepare, color: COLORS.prepare,
      repsLeft: blocks[0].reps, seriesLeft: series, hand: hands ? 'R' : null });
  }

  for (let s = 0; s < series; s++) {
    blocks.forEach((block, bi) => {
      for (let r = 0; r < block.reps; r++) {
        let ivs = block.intervals.filter(iv => iv.duration > 0);
        // En la última repetición de la serie no hace falta el descanso final
        // si después viene el descanso entre series o el final del entreno.
        const lastOfSerie = bi === blocks.length - 1 && r === block.reps - 1;
        if (lastOfSerie && (s === series - 1 || t.restBetweenSeries > 0)) {
          let end = ivs.length;
          while (end > 1 && ivs[end - 1].kind === 'rest') end--;
          ivs = ivs.slice(0, end);
        }
        const info = { blockNo: bi + 1, blockCount: blocks.length, rep: r + 1, reps: block.reps,
          repsLeft: block.reps - r, serie: s + 1, series, seriesLeft: series - s };
        for (const [index, iv] of ivs.entries()) {
          info.interval = index;
          const label = iv.name || DEFAULT_NAMES[iv.kind];
          if (hands && iv.kind === 'work') {
            steps.push({ ...info, name: 'Mano derecha', detail: label, kind: 'work', hand: 'R', duration: iv.duration, color: iv.color });
            steps.push({ ...info, name: 'Cambio de mano', kind: 'switch', hand: 'L', duration: switchTime, color: COLORS.switch });
            steps.push({ ...info, name: 'Mano izquierda', detail: label, kind: 'work', hand: 'L', duration: iv.duration, color: iv.color });
          } else {
            steps.push({ ...info, name: label, kind: iv.kind, duration: iv.duration, color: iv.color,
              hand: null });
          }
        }
      }
    });
    if (s < series - 1 && t.restBetweenSeries > 0) {
      steps.push({ ...base, name: 'Descanso entre series', kind: 'seriesRest', duration: t.restBetweenSeries,
        color: COLORS.seriesRest, repsLeft: blocks[0].reps, seriesLeft: series - s - 1, serie: s + 2, hand: null });
    }
  }

  if (t.cooldown > 0) {
    steps.push({ ...base, name: 'Vuelta a la calma', kind: 'cooldown', duration: t.cooldown, color: COLORS.cooldown,
      repsLeft: 0, seriesLeft: 0, hand: null });
  }
  return steps;
}

/** Límites de la antelación configurable de los pitidos antes de colgar. */
export const LEAD_MIN = 3;
export const LEAD_MAX = 30;

/**
 * ¿Suena el pitido de cuenta atrás cuando quedan `sec` segundos de `step`?
 * Antes de una fase de trabajo se avisa con `lead` segundos; en el resto, con 3.
 */
export function countdownBeeps(sec, step, next, lead) {
  const from = next?.kind === 'work' && step.kind !== 'work' ? lead : 3;
  return sec >= 1 && sec <= from && sec < step.duration;
}

/** Convierte el texto de Ajustes en lista: un insulto por línea, sin líneas vacías ni comentarios (#). */
export const parseInsults = text => text.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'));

/** Insulto al azar, sin repetir el anterior si hay más de uno. */
export function pickInsult(list, last = '') {
  const pool = list.length > 1 ? list.filter(x => x !== last) : list;
  return pool[Math.floor(Math.random() * pool.length)] ?? '';
}

export const totalDuration = t => buildSequence(t).reduce((a, s) => a + s.duration, 0);

export function summary(t) {
  const parts = [];
  if (t.blocks.length === 1) {
    const b = t.blocks[0];
    parts.push(`${b.reps} × (${b.intervals.map(iv => fmtShort(iv.duration)).join(' / ')})`);
  } else {
    parts.push(`${t.blocks.length} bloques`);
  }
  if (t.series > 1) {
    parts.push(`${t.series} series` + (t.restBetweenSeries ? ` · desc. ${fmtShort(t.restBetweenSeries)}` : ''));
  }
  return parts.join(' · ');
}

/** 75 → "01:15", 3725 → "1:02:05" */
export function fmt(sec) {
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  const mm = String(m).padStart(2, '0'), ss = String(s).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** 7 → "7s", 180 → "3:00" */
export function fmtShort(sec) {
  if (sec < 60) return `${sec}s`;
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

/** Color de texto legible sobre un fondo dado. */
export function textOn(hex) {
  const n = parseInt(hex.slice(1), 16);
  const l = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return l > 0.6 ? '#0b0b0b' : '#ffffff';
}
