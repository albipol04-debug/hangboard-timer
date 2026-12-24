import { loadTimers, saveTimers, loadSettings, saveSettings } from './storage.js';
import {
  buildSequence, totalDuration, summary, fmt, fmtShort, uid, newInterval, newBlock, newTimer,
  COLORS, PALETTE, DEFAULT_NAMES, textOn, countdownBeeps, LEAD_MIN, LEAD_MAX,
  parseInsults, pickInsult,
} from './model.js';
import { Runner } from './runner.js';
import * as sound from './sound.js';

const $app = document.getElementById('app');
const $modal = document.getElementById('modal-root');

let timers = loadTimers();
let settings = loadSettings();
let draft = null;      // copia del temporizador que se está editando
let draftFor = null;   // id de la ruta de edición a la que pertenece el borrador
let runner = null;
let runCtl = null;     // acciones de la pantalla de temporizador (para el teclado)
let autostart = false;
let wakeLock = null;

// Insultos del modo diablo: los de insultos.txt, salvo que se haya escrito una lista propia en Ajustes.
let fileInsults = [];
fetch('./insultos.txt').then(r => (r.ok ? r.text() : '')).then(txt => { fileInsults = parseInsults(txt); }).catch(() => {});
const insultList = () => settings.insults ?? fileInsults;

const PRESETS = [3, 5, 7, 10, 15, 20, 30, 45, 60, 90, 120, 180, 300];

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const go = path => { location.hash = path; };
const persist = () => saveTimers(timers);

// ---------- Iconos ----------
const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const I = {
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  check: svg('<path d="M5 12.5l4.5 4.5L19 7"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  sliders: svg('<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>'),
  play: svg('<path class="f" d="M8 5.5v13l11-6.5z"/>'),
  pause: svg('<path class="f" d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/>'),
  prev: svg('<path class="f" d="M18 6v12l-8.5-6z"/><path d="M6 6v12"/>'),
  next: svg('<path class="f" d="M6 6v12l8.5-6z"/><path d="M18 6v12"/>'),
  edit: svg('<path d="M4 20h4L19 9l-4-4L4 16z"/>'),
  copy: svg('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>'),
  trash: svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
  soundOn: svg('<path class="f" d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>'),
  soundOff: svg('<path class="f" d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l5 6M22 9l-5 6"/>'),
  restart: svg('<path d="M4 12a8 8 0 1 0 2.5-5.8M4 4v5h5"/>'),
  up: svg('<path d="M6 15l6-6 6 6"/>'),
  down: svg('<path d="M6 9l6 6 6-6"/>'),
};

// Mano vista por el dorso (como cuando cuelgas de la regleta). La izquierda es la misma reflejada.
const HAND_SVG = `<svg class="hand-svg" viewBox="-6 0 108 120" aria-hidden="true"><g>
  <rect x="23" y="18" width="13" height="52" rx="6.5"/><rect x="38" y="6" width="13" height="62" rx="6.5"/>
  <rect x="53" y="10" width="13" height="58" rx="6.5"/><rect x="68" y="24" width="12" height="46" rx="6"/>
  <rect x="14" y="60" width="15" height="40" rx="7.5" transform="rotate(-35 29 98)"/>
  <rect x="21" y="50" width="59" height="62" rx="20"/></g></svg>`;
const handBadge = (side, extra = '') =>
  `<span class="hand ${side === 'R' ? 'right' : 'left'} ${extra}">${HAND_SVG}<b>${side === 'R' ? 'D' : 'I'}</b></span>`;

// ---------- Rutas ----------
function route() {
  const [, view = '', id = ''] = (location.hash.slice(1) || '/').split('/');
  if (view !== 'run' && runner && (runner.finished || !runner.started)) stopRun();
  closeModal();
  window.scrollTo(0, 0);
  if (view === 'edit') return renderEdit(id);
  if (view === 'run') return renderRun(id);
  draft = null;
  draftFor = null;
  renderHome();
}

// ---------- Lista de temporizadores ----------
function liveBar(edit = false) {
  if (!runner) return '';
  return `<div class="live-bar">
    <button data-act="resume" ${edit ? 'disabled' : ''}><strong id="liveTime"></strong>
      <small>${edit ? 'Sesión actual' : 'Volver al entrenamiento'}</small></button>
    ${edit ? '' : '<button data-act="stop">Finalizar</button>'}
  </div>`;
}

function paintLive() {
  const label = document.getElementById('liveTime');
  if (!label || !runner) return;
  const text = runner.finished ? '¡Terminado!' :
    (runner.running ? '' : 'Pausa · ') + runner.step.name + ' · ' + fmt(Math.ceil(runner.remaining / 1000));
  if (label.textContent !== text) label.textContent = text;
  const modalTime = document.getElementById('modalTime');
  if (modalTime && modalTime.textContent !== text) modalTime.textContent = text;
}

function renderHome() {
  document.body.dataset.view = 'home';
  $app.innerHTML = `
  <div class="screen home">
    <header class="topbar">
      <div class="brand"><i class="brand-dot"></i>HANG<em>TIMER</em></div>
      <button class="icon-btn" data-act="settings" aria-label="Ajustes">${I.sliders}</button>
    </header>
    ${liveBar()}
    <main class="list">
      ${timers.length ? timers.map(cardHTML).join('') : '<p class="empty">No tienes temporizadores.<br>Crea uno con el botón +</p>'}
    </main>
    <button class="fab" data-act="new" aria-label="Nuevo temporizador">${I.plus}</button>
  </div>`;

  paintLive();
  $app.onclick = e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const id = b.closest('[data-id]')?.dataset.id;
    const t = timers.find(x => x.id === id);
    switch (b.dataset.act) {
      case 'resume': return go('/run/' + runCtl.id);
      case 'stop':
        stopRun();
        return renderHome();
      case 'settings': return openSettings();
      case 'new': return go('/edit/new');
      case 'run':
        if (runCtl?.id === id) return go('/run/' + id);
        if (runner && !runner.finished && !confirm('¿Finalizar el entrenamiento actual y empezar otro?')) return;
        if (runner) stopRun();
        sound.unlock();
        autostart = true;
        return go('/run/' + id);
      case 'edit': return go('/edit/' + id);
      case 'dup': {
        const copy = structuredClone(t);
        copy.id = uid();
        copy.name = `${t.name} (copia)`;
        timers.splice(timers.indexOf(t) + 1, 0, copy);
        persist();
        return renderHome();
      }
      case 'del':
        if (runCtl?.id === id) return alert('Finaliza primero el entrenamiento activo.');
        if (confirm(`¿Eliminar «${t.name}»?`)) {
          timers = timers.filter(x => x.id !== id);
          persist();
          renderHome();
        }
    }
  };
}

function cardHTML(t) {
  const colors = [COLORS.prepare, ...new Set(t.blocks.flatMap(b => b.intervals.map(iv => iv.color)))];
  if (t.hands?.enabled) colors.splice(2, 0, COLORS.switch);
  return `
  <article class="card" data-id="${esc(t.id)}">
    <div class="card-stripe">${colors.map(c => `<i style="background:${esc(c)}"></i>`).join('')}</div>
    <div class="card-body" data-act="run">
      <h2>${esc(t.name)}</h2>
      <p>${esc(summary(t))}</p>
      <div class="card-tags">
        <span class="card-total">${fmt(totalDuration(t))}</span>
        ${t.hands?.enabled ? `<span class="tag">${handBadge('R', 'mini')}${handBadge('L', 'mini')}UNA MANO</span>` : ''}
      </div>
    </div>
    <div class="card-actions">
      <button class="icon-btn sm" data-act="edit" aria-label="Editar">${I.edit}</button>
      <button class="icon-btn sm" data-act="dup" aria-label="Duplicar">${I.copy}</button>
      <button class="icon-btn sm" data-act="del" aria-label="Eliminar">${I.trash}</button>
    </div>
    <button class="card-play" data-act="run" aria-label="Empezar ${esc(t.name)}">${I.play}</button>
  </article>`;
}

function openSettings() {
  const row = (k, label, desc) => `
    <label class="toggle-row"><span><b>${label}</b><small>${desc}</small></span>
      <input type="checkbox" data-k="${k}" ${settings[k] ? 'checked' : ''}><i class="switch"></i></label>`;
  openModal(`
    <h3>AJUSTES</h3>
    ${runner ? '<strong id="modalTime"></strong>' : ''}
    <div>
      ${row('sound', 'Sonido', 'Pitido al cambiar de fase')}
      ${row('countdown', 'Cuenta atrás', 'Pitidos antes de que acabe cada fase')}
      <div class="toggle-row static"><span><b>Avisar antes de colgar</b><small>Segundos de pitidos antes de empezar</small></span>
        <div class="stepper">
          <button data-act="lead" data-d="-1" aria-label="Menos segundos">−</button>
          <output id="leadOut">${settings.leadSecs}s</output>
          <button data-act="lead" data-d="1" aria-label="Más segundos">+</button>
        </div></div>
      ${row('voice', 'Voz', 'Anuncia cada fase en voz alta')}
      ${row('vibrate', 'Vibración', 'Vibra al cambiar de fase (Android)')}
      ${row('wakeLock', 'Pantalla encendida', 'Evita que se apague mientras entrenas')}
      ${row('devil', '😈 Modo diablo', 'Te insulta en cada fase, con voz y en pantalla')}
      <button class="btn wide" data-act="insults">${I.edit} LISTA DE INSULTOS (${insultList().length})</button>
    </div>
    <div class="modal-actions"><button class="btn primary" data-act="close">LISTO</button></div>`, {
    onClick(act, b, root) {
      if (act === 'close') return closeModal();
      if (act === 'insults') return openInsults();
      if (act === 'lead') {
        settings.leadSecs = clamp(settings.leadSecs + +b.dataset.d, LEAD_MIN, LEAD_MAX);
        saveSettings(settings);
        root.querySelector('#leadOut').textContent = `${settings.leadSecs}s`;
      }
    },
    onMount: root => root.addEventListener('change', e => {
      const k = e.target.dataset.k;
      if (!k) return;
      settings[k] = e.target.checked;
      if (k === 'wakeLock') {
        if (!settings.wakeLock) releaseWake();
        else if (runner?.running) requestWake();
      }
      saveSettings(settings);
    }),
  });
}

function openInsults() {
  openModal(`
    <h3>😈 LISTA DE INSULTOS</h3>
    <p class="hint">Escribe uno por línea. Saldrán al azar, por ejemplo: «Prepárate, maldito inútil». Los cambios solo se guardan en este dispositivo; si la dejas vacía vuelve la lista original.</p>
    <textarea class="insults-input" rows="10" aria-label="Lista de insultos" placeholder="maldito inútil">${esc(insultList().join('\n'))}</textarea>
    <div class="modal-actions">
      <button class="btn" data-act="close">CANCELAR</button>
      <button class="btn primary" data-act="ok">GUARDAR</button>
    </div>`, {
    onClick(act, b, root) {
      if (act === 'ok') {
        const list = parseInsults(root.querySelector('textarea').value);
        // Vacía o igual que insultos.txt: se sigue usando el archivo.
        settings.insults = list.length && list.join('\n') !== fileInsults.join('\n') ? list : null;
        saveSettings(settings);
      }
      openSettings();
    },
  });
}

// ---------- Editor ----------
function renderEdit(id) {
  document.body.dataset.view = 'edit';
  if (!draft || draftFor !== id) {
    const src = id === 'new' ? newTimer() : timers.find(t => t.id === id);
    if (!src) return go('/');
    draft = structuredClone(src);
    draftFor = id;
  }
  const d = draft;
  const durRow = (field, label, color) => `
    <button class="row" data-act="dur" data-field="${field}">
      <span class="dot" style="background:${color}"></span>
      <span class="row-label">${label}</span>
      <span class="row-val ${d[field] ? '' : 'off'}">${d[field] ? fmtShort(d[field]) : 'NO'}</span>
    </button>`;
  const stepper = (k, val, bi = '') => `
    <div class="stepper">
      <button data-act="step" data-k="${k}" data-b="${bi}" data-d="-1" aria-label="Menos">−</button>
      <output>${val}</output>
      <button data-act="step" data-k="${k}" data-b="${bi}" data-d="1" aria-label="Más">+</button>
    </div>`;

  $app.innerHTML = `
  <div class="screen edit">
    <header class="topbar">
      <button class="icon-btn" data-act="cancel" aria-label="Cancelar">${I.close}</button>
      <h1>${id === 'new' ? 'NUEVO TEMPORIZADOR' : 'EDITAR TEMPORIZADOR'}</h1>
      <button class="icon-btn ok" data-act="save" aria-label="Guardar">${I.check}</button>
    </header>
    ${liveBar(true)}
    <main class="edit-body">
      <input class="name-input" id="tName" value="${esc(d.name)}" maxlength="40" placeholder="Nombre" aria-label="Nombre">

      <section class="group hands-group ${d.hands.enabled ? 'on' : ''}">
        <label class="toggle-row in-group">
          <span class="hands-title">${handBadge('R', 'mini')}${handBadge('L', 'mini')}<span><b>MODO UNA MANO</b>
            <small>Cada repetición: derecha → cambio → izquierda</small></span></span>
          <input type="checkbox" id="tHands" ${d.hands.enabled ? 'checked' : ''}><i class="switch"></i>
        </label>
        ${d.hands.enabled ? `
        <button class="row" data-act="switch-time">
          <span class="dot" style="background:${COLORS.switch}"></span>
          <span class="row-label">CAMBIO DE MANO</span>
          <span class="row-val">${fmtShort(d.hands.switchTime)}</span>
        </button>` : ''}
      </section>

      <section class="group">${durRow('prepare', 'PREPÁRATE', COLORS.prepare)}</section>

      ${d.blocks.map((b, bi) => `
      <section class="group">
        <div class="group-head">
          <span>${d.blocks.length > 1 ? `BLOQUE ${bi + 1}` : 'CADA REPETICIÓN'}</span>
          ${d.blocks.length > 1 ? `<button class="link danger" data-act="del-block" data-b="${bi}">ELIMINAR</button>` : ''}
        </div>
        ${b.intervals.map((iv, ii) => `
        <button class="row" data-act="iv" data-b="${bi}" data-i="${ii}">
          <span class="dot" style="background:${esc(iv.color)}"></span>
          <span class="row-label">${esc(iv.name)}</span>
          ${d.hands.enabled && iv.kind === 'work' ? `<span class="row-kind">D + I</span>` : `<span class="row-kind">${iv.kind === 'rest' ? 'DESCANSO' : 'TRABAJO'}</span>`}
          <span class="row-val">${fmtShort(iv.duration)}</span>
        </button>`).join('')}
        <button class="row add" data-act="add-iv" data-b="${bi}">${I.plus}<span>AÑADIR INTERVALO</span></button>
        <div class="row static"><span class="row-label">REPETICIONES</span>${stepper('reps', b.reps, bi)}</div>
      </section>`).join('')}

      <button class="btn ghost wide" data-act="add-block">${I.plus} AÑADIR BLOQUE</button>

      <section class="group">
        <div class="row static"><span class="row-label">SERIES</span>${stepper('series', d.series)}</div>
        ${durRow('restBetweenSeries', 'DESCANSO ENTRE SERIES', COLORS.seriesRest)}
        ${durRow('cooldown', 'VUELTA A LA CALMA', COLORS.cooldown)}
      </section>

      <div class="edit-total"><span>DURACIÓN TOTAL</span><b>${fmt(totalDuration(d))}</b></div>
      ${id !== 'new' ? `<button class="btn danger wide" data-act="delete">${I.trash} ELIMINAR TEMPORIZADOR</button>` : ''}
    </main>
  </div>`;

  $app.querySelector('#tName').oninput = e => { d.name = e.target.value; };
  $app.querySelector('#tHands').onchange = e => {
    d.hands.enabled = e.target.checked;
    renderEdit(id);
  };

  paintLive();
  $app.onclick = e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const bi = b.dataset.b ? +b.dataset.b : null;
    switch (b.dataset.act) {
      case 'cancel':
        draft = null;
        draftFor = null;
        return go('/');
      case 'save': {
        d.name = d.name.trim() || 'Temporizador';
        if (runCtl?.id === d.id && !runner.finished && !runner.updateSteps(buildSequence(d)) && !runner.finished)
          alert('La fase actual ya no existe en la nueva configuración. Los cambios se aplicarán al próximo entrenamiento.');
        const i = timers.findIndex(t => t.id === d.id);
        if (i >= 0) timers[i] = d; else timers.push(d);
        persist();
        draft = null;
        draftFor = null;
        return go('/');
      }
      case 'delete':
        if (runCtl?.id === d.id) return alert('Finaliza primero el entrenamiento activo.');
        if (confirm('¿Eliminar este temporizador?')) {
          timers = timers.filter(t => t.id !== d.id);
          persist();
          draft = null;
          draftFor = null;
          go('/');
        }
        return;
      case 'dur': {
        const f = b.dataset.field;
        const labels = { prepare: 'PREPÁRATE', restBetweenSeries: 'DESCANSO ENTRE SERIES', cooldown: 'VUELTA A LA CALMA' };
        return openDuration(labels[f], d[f], 0, v => { d[f] = v; renderEdit(id); });
      }
      case 'switch-time':
        return openDuration('CAMBIO DE MANO', d.hands.switchTime, 1, v => { d.hands.switchTime = v; renderEdit(id); });
      case 'step': {
        const delta = +b.dataset.d;
        if (b.dataset.k === 'reps') d.blocks[bi].reps = clamp(d.blocks[bi].reps + delta, 1, 99);
        else d.series = clamp(d.series + delta, 1, 99);
        return renderEdit(id);
      }
      case 'iv': return openInterval(bi, +b.dataset.i);
      case 'add-iv': return openInterval(bi, null);
      case 'add-block':
        d.blocks.push(newBlock());
        return renderEdit(id);
      case 'del-block':
        d.blocks.splice(bi, 1);
        return renderEdit(id);
    }
  };
}

// Selector de duración (minutos : segundos) reutilizado en varias ventanas.
function durationPickerHTML(sec) {
  return `
  <div class="dur">
    <div class="dur-col">
      <button data-act="dur-inc" data-u="m" data-d="1" aria-label="Más minutos">${I.up}</button>
      <input type="number" inputmode="numeric" min="0" max="99" data-u="m" value="${Math.floor(sec / 60)}" aria-label="Minutos">
      <button data-act="dur-inc" data-u="m" data-d="-1" aria-label="Menos minutos">${I.down}</button>
      <small>MIN</small>
    </div>
    <div class="dur-sep">:</div>
    <div class="dur-col">
      <button data-act="dur-inc" data-u="s" data-d="1" aria-label="Más segundos">${I.up}</button>
      <input type="number" inputmode="numeric" min="0" max="59" data-u="s" value="${String(sec % 60).padStart(2, '0')}" aria-label="Segundos">
      <button data-act="dur-inc" data-u="s" data-d="-1" aria-label="Menos segundos">${I.down}</button>
      <small>SEG</small>
    </div>
  </div>
  <div class="chips">${PRESETS.map(p => `<button class="chip" data-act="preset" data-v="${p}">${fmtShort(p)}</button>`).join('')}</div>`;
}
const readDur = root => {
  const m = Math.round(+root.querySelector('input[data-u=m]').value || 0);
  const s = Math.round(+root.querySelector('input[data-u=s]').value || 0);
  return clamp(m * 60 + s, 0, 99 * 60 + 59);
};
const writeDur = (root, sec) => {
  root.querySelector('input[data-u=m]').value = Math.floor(sec / 60);
  root.querySelector('input[data-u=s]').value = String(sec % 60).padStart(2, '0');
};
function handleDurAct(act, b, root, min) {
  if (act === 'dur-inc') {
    const step = b.dataset.u === 'm' ? 60 : 1;
    writeDur(root, clamp(readDur(root) + step * +b.dataset.d, min, 5999));
    return true;
  }
  if (act === 'preset') {
    writeDur(root, +b.dataset.v);
    return true;
  }
  return false;
}
const normalizeOnChange = (root, min) => root.addEventListener('change', e => {
  if (e.target.dataset.u) writeDur(root, Math.max(min, readDur(root)));
});

function openDuration(title, value, min, onSave) {
  openModal(`
    <h3>${title}</h3>
    ${durationPickerHTML(value)}
    ${min === 0 ? '<p class="hint">Pon 0:00 para desactivarlo.</p>' : ''}
    <div class="modal-actions">
      <button class="btn" data-act="close">CANCELAR</button>
      <button class="btn primary" data-act="ok">GUARDAR</button>
    </div>`, {
    onClick(act, b, root) {
      if (handleDurAct(act, b, root, min)) return;
      if (act === 'close') return closeModal();
      if (act === 'ok') {
        const v = Math.max(min, readDur(root));
        closeModal();
        onSave(v);
      }
    },
    onMount: root => normalizeOnChange(root, min),
  });
}

function openInterval(bi, ii) {
  const block = draft.blocks[bi];
  const isNew = ii == null;
  const iv = isNew
    ? newInterval(block.intervals.at(-1)?.kind === 'work' ? 'rest' : 'work')
    : { ...block.intervals[ii] };
  const done = () => { closeModal(); renderEdit(draftFor); };

  openModal(`
    <h3>${isNew ? 'NUEVO INTERVALO' : 'EDITAR INTERVALO'}</h3>
    <input class="name-input sm" data-f="name" value="${esc(iv.name)}" maxlength="24" placeholder="Nombre (p. ej. Colgar)" aria-label="Nombre del intervalo">
    <div class="seg" role="group" aria-label="Tipo">
      <button data-act="kind" data-v="work" class="${iv.kind === 'work' ? 'on' : ''}">TRABAJO</button>
      <button data-act="kind" data-v="rest" class="${iv.kind === 'rest' ? 'on' : ''}">DESCANSO</button>
    </div>
    ${draft.hands.enabled ? '<p class="hint">Modo una mano: los intervalos de trabajo se hacen con la derecha y luego con la izquierda.</p>' : ''}
    <div class="swatches">${PALETTE.map(c => `<button class="sw ${c === iv.color ? 'on' : ''}" data-act="color" data-v="${c}" style="background:${c}" aria-label="Color ${c}"></button>`).join('')}</div>
    ${durationPickerHTML(iv.duration)}
    <div class="modal-actions">
      ${isNew ? '' : `
        <button class="icon-btn" data-act="move" data-d="-1" aria-label="Subir" ${ii === 0 ? 'disabled' : ''}>${I.up}</button>
        <button class="icon-btn" data-act="move" data-d="1" aria-label="Bajar" ${ii === block.intervals.length - 1 ? 'disabled' : ''}>${I.down}</button>
        <button class="icon-btn danger" data-act="del" aria-label="Eliminar intervalo">${I.trash}</button>`}
      <span class="grow"></span>
      <button class="btn" data-act="close">CANCELAR</button>
      <button class="btn primary" data-act="ok">GUARDAR</button>
    </div>`, {
    onClick(act, b, root) {
      if (handleDurAct(act, b, root, 1)) return;
      const nameInput = root.querySelector('[data-f=name]');
      switch (act) {
        case 'kind': {
          const prev = iv.kind;
          iv.kind = b.dataset.v;
          if (iv.color === COLORS[prev]) {
            iv.color = COLORS[iv.kind];
            root.querySelectorAll('.sw').forEach(x => x.classList.toggle('on', x.dataset.v === iv.color));
          }
          if (nameInput.value.trim() === DEFAULT_NAMES[prev]) nameInput.value = DEFAULT_NAMES[iv.kind];
          root.querySelectorAll('[data-act=kind]').forEach(x => x.classList.toggle('on', x === b));
          return;
        }
        case 'color':
          iv.color = b.dataset.v;
          root.querySelectorAll('.sw').forEach(x => x.classList.toggle('on', x === b));
          return;
        case 'close': return closeModal();
        case 'del':
          if (block.intervals.length <= 1) return alert('Cada repetición necesita al menos un intervalo.');
          block.intervals.splice(ii, 1);
          return done();
        case 'move': {
          const j = ii + +b.dataset.d;
          if (j < 0 || j >= block.intervals.length) return;
          [block.intervals[ii], block.intervals[j]] = [block.intervals[j], block.intervals[ii]];
          return done();
        }
        case 'ok':
          iv.name = nameInput.value.trim() || DEFAULT_NAMES[iv.kind];
          iv.duration = Math.max(1, readDur(root));
          if (isNew) block.intervals.push(iv); else block.intervals[ii] = iv;
          return done();
      }
    },
    onMount: root => normalizeOnChange(root, 1),
  });
}

// ---------- Ventanas (hojas inferiores) ----------
function openModal(html, { onClick, onMount } = {}) {
  $modal.innerHTML = `<div class="backdrop"><div class="sheet" role="dialog" aria-modal="true">${html}</div></div>`;
  paintLive();
  const root = $modal.querySelector('.sheet');
  $modal.onclick = e => {
    if (e.target.classList.contains('backdrop')) return closeModal();
    const b = e.target.closest('[data-act]');
    if (b && root.contains(b)) onClick?.(b.dataset.act, b, root);
  };
  onMount?.(root);
  requestAnimationFrame(() => $modal.firstElementChild?.classList.add('open'));
}

function closeModal() {
  $modal.innerHTML = '';
  $modal.onclick = null;
}

// ---------- Pantalla del temporizador ----------
function renderRun(id) {
  if (runner && runCtl.id !== id) {
    if (!runner.finished && !confirm('¿Finalizar el entrenamiento actual?')) return go('/');
    stopRun();
  }
  document.body.dataset.view = 'run';
  const t = timers.find(x => x.id === id);
  if (!t) return go('/');
  const steps = runner?.steps ?? buildSequence(t);
  if (!steps.length) {
    alert('Este temporizador no tiene intervalos.');
    return go('/');
  }
  const total = steps.reduce((a, s) => a + s.duration, 0);

  $app.innerHTML = `
  <div class="run" id="run">
    <header class="run-top">
      <button class="icon-btn" data-act="exit" aria-label="Volver a la lista">${svg('<path d="M20 12H4m7-7-7 7 7 7"/>')}</button>
      <div class="run-title"><div class="run-name">${esc(t.name)}</div><div class="run-total" id="rTotal"></div></div>
      <button class="icon-btn" data-act="mute" id="rMute" aria-label="Silenciar"></button>
    </header>
    <section class="run-main" id="rMain" data-act="toggle">
      <div class="run-hint" id="rHint"></div>
      <div class="hands">${handBadge('R')}<span class="hands-arrow">${svg('<path d="M4 12h15M13 6l6 6-6 6"/>')}</span>${handBadge('L')}</div>
      <div class="run-phase" id="rPhase"></div>
      <div class="run-time" id="rTime"></div>
      <div class="run-insult" id="rInsult"></div>
      <div class="run-meta" id="rMeta"></div>
      <div class="run-progress"><i id="rBar"></i></div>
    </section>
    <section class="run-next" id="rNext" data-act="toggle">
      <div class="next-label">A CONTINUACIÓN</div>
      <div class="next-row"><span class="next-name" id="rNextName"></span><span class="next-time" id="rNextTime"></span></div>
    </section>
    <footer class="run-bottom">
      <div class="counter"><div class="counter-val blue" id="rReps"></div><div class="counter-label">REPES</div></div>
      <div class="controls">
        <button class="ctrl" data-act="prev" aria-label="Anterior">${I.prev}</button>
        <button class="ctrl main" data-act="toggle" id="rPlay" aria-label="Empezar o pausar"></button>
        <button class="ctrl" data-act="next" aria-label="Siguiente">${I.next}</button>
      </div>
      <div class="counter"><div class="counter-val yellow" id="rSeries"></div><div class="counter-label">SERIES</div></div>
    </footer>
  </div>`;

  const $ = s => $app.querySelector(s);
  const el = {
    run: $('#run'), main: $('#rMain'), hint: $('#rHint'), phase: $('#rPhase'), time: $('#rTime'), meta: $('#rMeta'), insult: $('#rInsult'),
    bar: $('#rBar'), next: $('#rNext'), nextName: $('#rNextName'), nextTime: $('#rNextTime'),
    reps: $('#rReps'), series: $('#rSeries'), play: $('#rPlay'), total: $('#rTotal'), mute: $('#rMute'),
  };
  let playState = '';
  let insult = '';
  let insultStep = null;  // paso al que pertenece el insulto actual

  const metaText = st => {
    if (st.kind === 'prepare' || st.kind === 'cooldown') return '';
    if (st.kind === 'seriesRest') return `SIGUIENTE: SERIE ${st.serie}/${st.series}`;
    const parts = [];
    if (st.detail) parts.push(st.detail);
    if (st.blockCount > 1) parts.push(`BLOQUE ${st.blockNo}/${st.blockCount}`);
    parts.push(`REPE ${st.rep}/${st.reps}`);
    if (st.series > 1) parts.push(`SERIE ${st.serie}/${st.series}`);
    return parts.join(' · ');
  };

  function paint() {
    const r = runner;
    if (!el.run.isConnected) return paintLive();
    const st = r.step;
    const nx = r.nextStep;
    const fin = r.finished;
    const color = fin ? COLORS.done : st.color;
    el.main.style.setProperty('--c', color);
    el.main.style.color = textOn(color);
    el.main.dataset.hand = fin || !st.hand ? '' : st.kind === 'switch' ? 'switch' : st.hand;
    el.phase.textContent = fin ? '¡Terminado!' : st.name;
    el.time.textContent = fin ? fmt(total) : fmt(Math.ceil(r.remaining / 1000));
    el.meta.textContent = fin ? 'BUEN TRABAJO' : metaText(st);
    el.insult.textContent = insultStep === (fin ? 'fin' : st) ? insult : '';
    el.bar.style.transform = `scaleX(${fin ? 1 : 1 - r.remaining / (st.duration * 1000)})`;

    if (nx && !fin) {
      el.next.classList.remove('empty');
      el.next.style.setProperty('--c', nx.color);
      el.next.style.color = textOn(nx.color);
      el.nextName.textContent = nx.name;
      el.nextTime.textContent = fmtShort(nx.duration);
    } else {
      el.next.classList.add('empty');
      el.next.style.removeProperty('--c');
      el.next.style.color = '';
      el.nextName.textContent = fin ? 'REPETIR' : 'FIN';
      el.nextTime.textContent = '';
    }

    el.reps.textContent = fin ? 0 : st.repsLeft;
    el.series.textContent = fin ? 0 : st.seriesLeft;
    el.total.textContent = fmt(Math.ceil(r.totalRemaining / 1000));

    const ps = fin ? 'fin' : r.running ? 'run' : 'pause';
    if (ps !== playState) {
      playState = ps;
      el.play.innerHTML = fin ? I.restart : r.running ? I.pause : I.play;
      el.run.classList.toggle('paused', ps === 'pause');
      el.hint.textContent = ps === 'pause' ? (r.started ? 'EN PAUSA · TOCA PARA SEGUIR' : 'TOCA PARA EMPEZAR') : '';
    }
    el.mute.innerHTML = settings.muted ? I.soundOff : I.soundOn;
  }

  // En modo diablo habla siempre (salvo silencio), con voz más grave y un insulto al azar.
  function say(text, step) {
    insult = settings.devil ? pickInsult(insultList(), insult) : '';
    insultStep = step;
    if (settings.muted || !(settings.voice || settings.devil)) return;
    sound.speak(insult ? `${text}, ${insult}` : text, settings.devil ? 0.6 : 1);
  }

  function announce(step) {
    if (!settings.muted && settings.sound) sound.phase(step.kind);
    say(step.name, step);
    if (settings.vibrate && navigator.vibrate) navigator.vibrate(step.kind === 'work' ? [350] : [120, 80, 120]);
  }

  const hooks = {
    onTick: paint,
    onStep: announce,
    onSecond: (sec, step) => {
      if (!settings.muted && settings.sound && settings.countdown
        && countdownBeeps(sec, step, runner.nextStep, settings.leadSecs)) sound.tick();
    },
    onFinish: () => {
      if (!settings.muted && settings.sound) sound.finish();
      say('Entrenamiento terminado', 'fin');
      paint();
      if (settings.vibrate && navigator.vibrate) navigator.vibrate([200, 100, 200, 100, 500]);
      releaseWake();
    },
  };
  if (runner) runner.h = hooks;
  else runner = new Runner(steps, hooks);

  const toggle = () => {
    sound.unlock();
    runner.toggle();
    if (runner.running) requestWake();
    paint();
  };
  runCtl = {
    id,
    toggle,
    prev: () => runner.prev(),
    next: () => runner.next(),
    exit: () => go('/'),
  };

  $app.onclick = e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    switch (b.dataset.act) {
      case 'exit': return go('/');
      case 'toggle': return toggle();
      case 'prev': return runner.prev();
      case 'next': return runner.next();
      case 'mute':
        settings.muted = !settings.muted;
        saveSettings(settings);
        if (settings.muted) sound.stopSpeech();
        return paint();
    }
  };

  paint();
  if (autostart) {
    autostart = false;
    toggle();
  }
}

function stopRun() {
  runner?.destroy();
  runner = null;
  runCtl = null;
  releaseWake();
  sound.stopSpeech();
}

// ---------- Pantalla encendida ----------
async function requestWake() {
  if (!settings.wakeLock || !('wakeLock' in navigator) || wakeLock) return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => { wakeLock = null; });
  } catch { /* el navegador lo ha denegado */ }
}

function releaseWake() {
  wakeLock?.release().catch(() => {});
  wakeLock = null;
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !runner) return;
  runner.tick();
  if (runner.running) requestWake();
});

document.addEventListener('keydown', e => {
  if (!runCtl || document.body.dataset.view !== 'run' || e.target.matches?.('input, textarea')) return;
  const map = { ' ': 'toggle', Enter: 'toggle', ArrowLeft: 'prev', ArrowRight: 'next', Escape: 'exit' };
  const act = map[e.key];
  if (act) {
    e.preventDefault();
    runCtl[act]();
  }
});

window.addEventListener('hashchange', route);
route();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
