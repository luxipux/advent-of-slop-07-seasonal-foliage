// A rotary dial, like the set-point knobs on a hydroponic controller. Drag up/down (or sideways),
// scroll, or use the arrow keys.
import { h, s, setText } from './dom.ts';

export interface KnobOptions {
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  value: number;
  /** Coloured bands on the scale: [from, to, colour]. */
  zones: [number, number, string][];
  ticks: number[];
  format: (v: number) => string;
  onInput: (v: number) => void;
}

const START = -135;
const END = 135;
const R = 46;
const C = 60;

const polar = (deg: number, r: number): [number, number] => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [C + r * Math.cos(a), C + r * Math.sin(a)];
};

const arc = (a0: number, a1: number, r: number): string => {
  const [x0, y0] = polar(a0, r);
  const [x1, y1] = polar(a1, r);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
};

export class Knob {
  readonly el: HTMLElement;
  private readonly o: KnobOptions;
  private value: number;
  private readonly pointer: SVGLineElement;
  private readonly cap: SVGGElement;
  private readonly valueText: HTMLElement;
  private readonly reading: HTMLElement;
  private readonly dial: HTMLElement;

  constructor(o: KnobOptions) {
    this.o = o;
    this.value = o.value;
    const svg = s('svg', { viewBox: '0 0 120 120', 'aria-hidden': 'true' });
    svg.append(s('path', { d: arc(START, END, R), class: 'knob-track' }));
    const deg = (v: number): number => START + ((v - o.min) / (o.max - o.min)) * (END - START);
    for (const [a, b, color] of o.zones) svg.append(s('path', { d: arc(deg(a), deg(b), R), stroke: color, class: 'knob-zone' }));
    for (const t of o.ticks) {
      const [x0, y0] = polar(deg(t), R + 5);
      const [x1, y1] = polar(deg(t), R + 9);
      svg.append(s('line', { x1: x0, y1: y0, x2: x1, y2: y1, class: 'knob-tick' }));
      const [tx, ty] = polar(deg(t), R + 15);
      const label = s('text', { x: tx, y: ty + 3, class: 'knob-ticklabel' });
      label.textContent = String(t);
      svg.append(label);
    }
    this.cap = s('g');
    this.cap.append(s('circle', { cx: C, cy: C, r: 30, class: 'knob-cap' }));
    this.pointer = s('line', { x1: C, y1: C - 14, x2: C, y2: C - 27, class: 'knob-pointer' });
    this.cap.append(this.pointer);
    svg.append(this.cap);
    this.valueText = h('span', { class: 'knob-value' });
    this.reading = h('span', { class: 'knob-reading' });
    this.dial = h('div', {
      class: 'knob-dial', role: 'slider', tabindex: 0, 'aria-label': `${o.label} set point`,
      'aria-valuemin': o.min, 'aria-valuemax': o.max,
    }, svg, this.valueText);
    this.el = h('div', { class: 'knob' }, this.dial, h('span', { class: 'knob-label' }, o.label), this.reading);
    this.bind();
    this.render();
  }

  private bind(): void {
    let startY = 0;
    let startX = 0;
    let startV = 0;
    let dragging = false;
    this.dial.addEventListener('pointerdown', (e) => {
      dragging = true;
      startY = e.clientY;
      startX = e.clientX;
      startV = this.value;
      this.dial.setPointerCapture(e.pointerId);
      this.dial.focus();
      e.preventDefault();
    });
    this.dial.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const d = (startY - e.clientY + (e.clientX - startX)) / 160;
      this.input(startV + d * (this.o.max - this.o.min));
    });
    const stop = (): void => {
      dragging = false;
    };
    this.dial.addEventListener('pointerup', stop);
    this.dial.addEventListener('pointercancel', stop);
    this.dial.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.input(this.value + (e.deltaY < 0 ? 1 : -1) * this.o.step);
    }, { passive: false });
    this.dial.addEventListener('keydown', (e) => {
      const big = (this.o.max - this.o.min) / 10;
      const map: Record<string, number> = { ArrowUp: this.o.step, ArrowRight: this.o.step, ArrowDown: -this.o.step, ArrowLeft: -this.o.step, PageUp: big, PageDown: -big };
      if (e.key in map) {
        this.input(this.value + (map[e.key] ?? 0));
        e.preventDefault();
      } else if (e.key === 'Home') {
        this.input(this.o.min);
        e.preventDefault();
      } else if (e.key === 'End') {
        this.input(this.o.max);
        e.preventDefault();
      }
    });
  }

  private input(v: number): void {
    const q = Math.round(Math.min(this.o.max, Math.max(this.o.min, v)) / this.o.step) * this.o.step;
    const fixed = Number(q.toFixed(4));
    if (fixed === this.value) return;
    this.value = fixed;
    this.render();
    this.o.onInput(fixed);
  }

  set(v: number): void {
    this.value = v;
    this.render();
  }

  setReading(text: string, warn: boolean): void {
    setText(this.reading, text);
    this.reading.classList.toggle('warn', warn);
  }

  private render(): void {
    const deg = START + ((this.value - this.o.min) / (this.o.max - this.o.min)) * (END - START);
    this.cap.setAttribute('transform', `rotate(${deg.toFixed(1)} ${C} ${C})`);
    const text = this.o.format(this.value);
    setText(this.valueText, text);
    this.dial.setAttribute('aria-valuenow', String(this.value));
    this.dial.setAttribute('aria-valuetext', `${text} ${this.o.unit}`);
  }
}
