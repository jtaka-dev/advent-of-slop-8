// The page: one hiragana at a time, drawn stroke by stroke in the right order,
// with numbered strokes, direction arrows, the romaji and a spoken pronunciation.

import { ALPHABET, ROWS, type Letter } from './alphabet';
import { STROKES } from './strokes';
import './style.css';

const SVG_NS = 'http://www.w3.org/2000/svg';
const CENTER = 54.5; // middle of the 109 by 109 viewBox

const app = document.querySelector<HTMLElement>('#app');
if (app === null) throw new Error('Missing #app in index.html');

app.innerHTML = `
  <section class="card" aria-label="Hiragana flashcard">
    <header class="top">
      <button id="menu-button" class="chip" type="button" aria-haspopup="dialog">☰&ensp;Alphabet</button>
      <span id="position" class="position"></span>
    </header>

    <div class="stage">
      <svg id="board" viewBox="0 0 109 109" role="img">
        <g class="guides" aria-hidden="true">
          <rect x="3" y="3" width="103" height="103" rx="7"></rect>
          <line x1="54.5" y1="3" x2="54.5" y2="106"></line>
          <line x1="3" y1="54.5" x2="106" y2="54.5"></line>
        </g>
        <g id="ghost" aria-hidden="true"></g>
        <g id="ink" aria-hidden="true"></g>
        <g id="notes" aria-hidden="true"></g>
        <circle id="pen" r="2.6" opacity="0"></circle>
      </svg>
    </div>

    <div class="side">
      <div class="readout">
        <div id="romaji" class="romaji"></div>
        <div id="stroke-count" class="stroke-count"></div>
      </div>

      <div class="controls">
        <div class="nav">
          <button id="previous" class="round" type="button" aria-label="Previous character">←</button>
          <button id="next" class="round" type="button" aria-label="Next character">→</button>
        </div>
        <div class="actions">
          <button id="speak" class="pill accent" type="button"><svg class="spk" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"></path></svg>&ensp;Hear it</button>
          <button id="replay" class="pill" type="button">↻&ensp;Replay</button>
        </div>
      </div>

      <p id="voice-note" class="voice-note" role="status" hidden></p>
      <p class="hint">← → browse&ensp;·&ensp;M alphabet&ensp;·&ensp;R replay&ensp;·&ensp;S sound</p>
    </div>
  </section>

  <div id="sheet" class="sheet" hidden>
    <div class="sheet-panel" role="dialog" aria-modal="true" aria-label="The whole hiragana alphabet">
      <header class="sheet-top">
        <h2>The whole alphabet</h2>
        <button id="sheet-close" class="round" type="button" aria-label="Close the alphabet">×</button>
      </header>
      <div id="grid" class="grid"></div>
    </div>
  </div>
`;

const board = document.querySelector<SVGElement>('#board')!;
const ghostLayer = document.querySelector<SVGElement>('#ghost')!;
const inkLayer = document.querySelector<SVGElement>('#ink')!;
const notesLayer = document.querySelector<SVGElement>('#notes')!;
const pen = document.querySelector<SVGCircleElement>('#pen')!;
const romajiEl = document.querySelector<HTMLElement>('#romaji')!;
const strokeCountEl = document.querySelector<HTMLElement>('#stroke-count')!;
const positionEl = document.querySelector<HTMLElement>('#position')!;
const voiceNote = document.querySelector<HTMLElement>('#voice-note')!;
const speakButton = document.querySelector<HTMLButtonElement>('#speak')!;
const sheet = document.querySelector<HTMLElement>('#sheet')!;
const grid = document.querySelector<HTMLElement>('#grid')!;

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, String(value));
  return el;
}

// ---------------------------------------------------------------- writing board

interface StrokeAnim {
  path: SVGPathElement;
  badge: SVGGElement;
  arrow: SVGGElement;
  length: number;
  delay: number;
  duration: number;
}

let index = 0;
let timeline: StrokeAnim[] = [];
let frameId = 0;

// Where to put the number of a stroke: a little off the stroke's start, on the
// side pointing away from the middle of the box, so it does not sit on the ink.
function badgePoint(path: SVGPathElement): { x: number; y: number } {
  const length = path.getTotalLength();
  const at = (f: number) => path.getPointAtLength(length * f);
  const p = at(0.16);
  const a = at(0.1);
  const b = at(0.22);
  let tx = b.x - a.x;
  let ty = b.y - a.y;
  const norm = Math.hypot(tx, ty) || 1;
  tx /= norm;
  ty /= norm;
  const nx = -ty;
  const ny = tx;
  const away =
    Math.hypot(p.x + nx * 10 - CENTER, p.y + ny * 10 - CENTER) >
    Math.hypot(p.x - nx * 10 - CENTER, p.y - ny * 10 - CENTER)
      ? 1
      : -1;
  return { x: p.x + nx * away * 9.5, y: p.y + ny * away * 9.5 };
}

// Strokes that start near each other (the top of あ, for one) would hide each
// other's number, so overlapping badges are nudged apart and kept in the box.
function spreadBadges(points: { x: number; y: number }[]): void {
  for (let pass = 0; pass < 4; pass++) {
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        const a = points[i]!;
        const b = points[j]!;
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let dist = Math.hypot(dx, dy);
        if (dist >= 14) continue;
        if (dist < 0.01) {
          dx = 1;
          dy = 0;
          dist = 1;
        }
        const push = (14 - dist) / 2;
        a.x -= (dx / dist) * push;
        a.y -= (dy / dist) * push;
        b.x += (dx / dist) * push;
        b.y += (dy / dist) * push;
      }
    }
  }
  for (const p of points) {
    p.x = Math.min(101, Math.max(8, p.x));
    p.y = Math.min(101, Math.max(8, p.y));
  }
}

// A small arrowhead at the end of a stroke, pointing the way the stroke goes.
function endArrow(path: SVGPathElement): { x: number; y: number; angle: number } {
  const length = path.getTotalLength();
  const p = path.getPointAtLength(length);
  const q = path.getPointAtLength(Math.max(0, length - 1.5));
  return { x: p.x, y: p.y, angle: (Math.atan2(p.y - q.y, p.x - q.x) * 180) / Math.PI };
}

function renderBoard(letter: Letter): void {
  cancelAnimationFrame(frameId);
  ghostLayer.replaceChildren();
  inkLayer.replaceChildren();
  notesLayer.replaceChildren();
  pen.setAttribute('opacity', '0');

  const strokes = STROKES[letter.char] ?? [];
  board.setAttribute(
    'aria-label',
    `${letter.char}, read "${letter.romaji}", written in ${strokes.length} ${strokes.length === 1 ? 'stroke' : 'strokes'}`,
  );

  const paths = strokes.map((d) => {
    ghostLayer.append(svg('path', { d, class: 'ghost' }));
    const path = svg('path', { d, class: 'ink' });
    inkLayer.append(path);
    const length = path.getTotalLength();
    path.style.strokeDasharray = String(length);
    path.style.strokeDashoffset = String(length);
    return path;
  });
  const badgePoints = paths.map(badgePoint);
  spreadBadges(badgePoints);

  let delay = 250;
  timeline = paths.map((path, i) => {
    const badgeAt = badgePoints[i]!;
    const number = svg('text', { x: badgeAt.x, y: badgeAt.y });
    number.textContent = String(i + 1);
    const badge = svg('g', { class: 'badge' });
    badge.append(svg('circle', { cx: badgeAt.x, cy: badgeAt.y, r: 6.2 }), number);
    notesLayer.append(badge);

    const arrowAt = endArrow(path);
    const arrow = svg('g', {
      class: 'arrow',
      transform: `translate(${arrowAt.x} ${arrowAt.y}) rotate(${arrowAt.angle})`,
    });
    arrow.append(svg('path', { d: 'M 6.5 0 L -3.5 -4 L -3.5 4 Z' }));
    notesLayer.append(arrow);

    const length = path.getTotalLength();
    const duration = Math.min(900, Math.max(300, length * 15));
    const entry: StrokeAnim = { path, badge, arrow, length, delay, duration };
    delay += duration + 160;
    return entry;
  });
}

const easeInOut = (p: number): number => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);

function play(): void {
  cancelAnimationFrame(frameId);
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced) {
    for (const s of timeline) {
      s.path.style.strokeDashoffset = '0';
      s.badge.classList.add('on');
      s.arrow.classList.add('on');
    }
    return;
  }
  const started = performance.now();
  const frame = (now: number): void => {
    const t = now - started;
    let running = false;
    let penOn = false;
    for (const s of timeline) {
      const p = Math.min(1, Math.max(0, (t - s.delay) / s.duration));
      if (p > 0.02) s.badge.classList.add('on');
      const eased = easeInOut(p);
      s.path.style.strokeDashoffset = String(s.length * (1 - eased));
      if (p >= 1) s.arrow.classList.add('on');
      if (p > 0 && p < 1) {
        running = true;
        penOn = true;
        const pt = s.path.getPointAtLength(s.length * eased);
        pen.setAttribute('cx', String(pt.x));
        pen.setAttribute('cy', String(pt.y));
      } else if (p < 1) {
        running = true;
      }
    }
    pen.setAttribute('opacity', penOn ? '1' : '0');
    if (running) frameId = requestAnimationFrame(frame);
  };
  frameId = requestAnimationFrame(frame);
}

// ------------------------------------------------------------------- pronunciation

const synth = 'speechSynthesis' in window ? window.speechSynthesis : null;
if (synth !== null) {
  synth.getVoices(); // warm up: the voice list arrives asynchronously on some browsers
  synth.onvoiceschanged = () => synth.getVoices();
}

function voiceNoteShow(message: string): void {
  voiceNote.textContent = message;
  voiceNote.hidden = false;
}

function speak(): void {
  const letter = ALPHABET[index]!;
  if (synth === null) {
    voiceNoteShow('This browser cannot speak; try Chrome, Edge, Safari or Firefox.');
    return;
  }
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(letter.char);
  utterance.lang = 'ja-JP';
  utterance.rate = 0.8;
  const japanese = synth.getVoices().find((voice) => voice.lang.toLowerCase().startsWith('ja'));
  if (japanese !== undefined) {
    utterance.voice = japanese;
  } else {
    voiceNoteShow('No Japanese voice on this device, so the browser will guess at the sound.');
  }
  utterance.onstart = () => {
    voiceNote.hidden = true;
    speakButton.classList.add('speaking');
  };
  utterance.onend = () => speakButton.classList.remove('speaking');
  utterance.onerror = () => {
    speakButton.classList.remove('speaking');
    voiceNoteShow('This device would not play the pronunciation.');
  };
  synth.speak(utterance);
}

// -------------------------------------------------------------------------- letter

const cells: HTMLButtonElement[] = [];

function show(next: number): void {
  index = (next + ALPHABET.length) % ALPHABET.length;
  const letter = ALPHABET[index]!;
  const strokes = STROKES[letter.char] ?? [];
  renderBoard(letter);
  romajiEl.textContent = letter.romaji;
  strokeCountEl.textContent = `${strokes.length} ${strokes.length === 1 ? 'stroke' : 'strokes'} · ${ROWS[letter.row]!.ja}`;
  positionEl.textContent = `${index + 1} / ${ALPHABET.length}`;
  cells.forEach((cell, i) => cell.classList.toggle('current', i === index));
  if (synth !== null) synth.cancel();
  play();
}

// ---------------------------------------------------------------------------- menu

let lastFocus: HTMLElement | null = null;

ROWS.forEach((row, rowId) => {
  const rowEl = document.createElement('div');
  rowEl.className = 'grid-row';
  const label = document.createElement('div');
  label.className = 'row-label';
  label.innerHTML = `${row.ja}<span>${row.ro}</span>`;
  const cellsEl = document.createElement('div');
  cellsEl.className = 'cells';
  for (const letter of ALPHABET) {
    if (letter.row !== rowId) continue;
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'cell';
    cell.innerHTML = `<span class="kana">${letter.char}</span><span class="ro">${letter.romaji}</span>`;
    cell.setAttribute('aria-label', `${letter.char}, ${letter.romaji}`);
    cell.addEventListener('click', () => {
      show(ALPHABET.indexOf(letter));
      closeSheet();
    });
    cellsEl.append(cell);
    cells.push(cell);
  }
  rowEl.append(label, cellsEl);
  grid.append(rowEl);
});

function openSheet(): void {
  lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  sheet.hidden = false;
  document.querySelector<HTMLButtonElement>('#sheet-close')!.focus();
}

function closeSheet(): void {
  if (sheet.hidden) return;
  sheet.hidden = true;
  lastFocus?.focus();
}

// ------------------------------------------------------------------------- wiring

document.querySelector('#menu-button')!.addEventListener('click', openSheet);
document.querySelector('#sheet-close')!.addEventListener('click', closeSheet);
sheet.addEventListener('click', (event) => {
  if (event.target === sheet) closeSheet();
});
document.querySelector('#previous')!.addEventListener('click', () => show(index - 1));
document.querySelector('#next')!.addEventListener('click', () => show(index + 1));
document.querySelector('#replay')!.addEventListener('click', play);
speakButton.addEventListener('click', speak);

document.addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key === 'Escape') {
    closeSheet();
    return;
  }
  if (!sheet.hidden) return;
  switch (event.key) {
    case 'ArrowLeft':
      show(index - 1);
      break;
    case 'ArrowRight':
      show(index + 1);
      break;
    case 'm':
    case 'M':
      openSheet();
      break;
    case 'r':
    case 'R':
      play();
      break;
    case 's':
    case 'S':
      speak();
      break;
  }
});

show(0);