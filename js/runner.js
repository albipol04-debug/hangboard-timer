// Motor del temporizador. Trabaja con marcas de tiempo absolutas, así que no
// acumula desfase aunque el navegador retrase los intervalos (pestaña en segundo plano).

export class Runner {
  /**
   * @param {Array<{duration:number}>} steps
   * @param {{onTick?:Function,onStep?:Function,onSecond?:Function,onFinish?:Function}} hooks
   */
  constructor(steps, hooks = {}) {
    this.steps = steps;
    this.h = hooks;
    this.reset();
  }

  reset() {
    this._clear();
    this.i = 0;
    this.remaining = this.steps[0].duration * 1000;
    this.running = false;
    this.finished = false;
    this.announced = -1;
    this.lastSec = null;
  }

  get step() { return this.steps[this.i]; }
  get nextStep() { return this.steps[this.i + 1] || null; }
  get started() { return this.running || this.finished || this.i > 0 || this.remaining < this.step.duration * 1000; }

  get totalRemaining() {
    if (this.finished) return 0;
    let ms = this.remaining;
    for (let k = this.i + 1; k < this.steps.length; k++) ms += this.steps[k].duration * 1000;
    return ms;
  }

  start() {
    if (this.running) return;
    if (this.finished) this.reset();
    this.running = true;
    this.endAt = performance.now() + this.remaining;
    this._timer = setInterval(() => this.tick(), 100);
    this.tick();
  }

  pause() {
    if (!this.running) return;
    this.remaining = Math.max(0, this.endAt - performance.now());
    this.running = false;
    this._clear();
    this.h.onTick?.();
  }

  toggle() { this.running ? this.pause() : this.start(); }

  tick() {
    if (!this.running) return;
    const now = performance.now();
    let rem = this.endAt - now;
    while (rem <= 0) {
      if (this.i >= this.steps.length - 1) return this._finish(true);
      this.i++;
      this.endAt += this.steps[this.i].duration * 1000;
      rem = this.endAt - now;
    }
    this.remaining = rem;
    const sec = Math.ceil(rem / 1000);
    if (this.announced !== this.i) {
      this.announced = this.i;
      this.lastSec = sec;
      this.h.onStep?.(this.step);
    } else if (sec !== this.lastSec) {
      this.lastSec = sec;
      this.h.onSecond?.(sec, this.step);
    }
    this.h.onTick?.();
  }

  jump(idx) {
    this.i = Math.max(0, Math.min(this.steps.length - 1, idx));
    this.finished = false;
    this.remaining = this.step.duration * 1000;
    this.announced = -1;
    this.lastSec = null;
    if (this.running) {
      this.endAt = performance.now() + this.remaining;
      this.tick();
    } else {
      this.h.onTick?.();
    }
  }

  next() {
    if (this.finished) return;
    if (this.i >= this.steps.length - 1) return this._finish(false);
    this.jump(this.i + 1);
  }

  /** Si llevas más de 1,5 s en el paso, vuelve a empezarlo; si no, va al anterior. */
  prev() {
    if (this.finished) return this.jump(this.steps.length - 1);
    const rem = this.running ? this.endAt - performance.now() : this.remaining;
    const elapsed = this.step.duration * 1000 - rem;
    this.jump(elapsed > 1500 || this.i === 0 ? this.i : this.i - 1);
  }

  updateSteps(steps) {
    this.tick();
    if (this.finished) return false;
    const keys = ['kind', 'serie', 'blockNo', 'rep', 'interval', 'hand'];
    const i = steps.findIndex(step => keys.every(k => step[k] === this.step[k]));
    if (i < 0) return false;
    const delta = (steps[i].duration - this.step.duration) * 1000;
    this.steps = steps;
    this.i = this.announced = i;
    this.remaining = Math.max(0, this.remaining + delta);
    this.lastSec = Math.ceil(this.remaining / 1000);
    if (this.running) {
      this.endAt = Math.max(performance.now(), this.endAt + delta);
      this.tick();
    } else if (!this.remaining) this.next();
    return true;
  }

  destroy() {
    this._clear();
    this.running = false;
  }

  _finish(natural) {
    this._clear();
    this.running = false;
    this.finished = true;
    this.remaining = 0;
    this.h.onTick?.();
    if (natural) this.h.onFinish?.();
  }

  _clear() {
    if (this._timer) clearInterval(this._timer);
    this._timer = null;
  }
}
