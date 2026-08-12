/**
 * main.js — the board: mode switching, chalk-tray controls, the live
 * equation, and the frame loop.
 */

import { Camera } from './gl.js';
import { Orbitals } from './orbitals.js';
import { Vsepr, PRESETS } from './vsepr.js';

const $ = (id) => document.getElementById(id);
const canvas = $('view');
const gl = canvas.getContext('webgl2', { antialias: true, preserveDrawingBuffer: true, alpha: false });
if (!gl) {
  $('gl-error').classList.add('show');
  throw new Error('no webgl2');
}
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  $('gl-error').classList.add('show');
});

const cam = new Camera(canvas);
const orbitals = new Orbitals(gl);
const vsepr = new Vsepr(gl);
let mode = 'orbitals';

const state = {
  n: 2, l: 1, m: 0,
  hyb: 'sp3', mix: 1,
  bonds: 2, lone: 2,
};

// ── the live equation, written in chalk ─────────────────────────────

const RADIAL_TEXT = {
  '1,0': 'e^{−r}',
  '2,0': '(2 − r) e^{−r/2}',
  '2,1': 'r e^{−r/2}',
  '3,0': '(27 − 18r + 2r²) e^{−r/3}',
  '3,1': 'r(6 − r) e^{−r/3}',
  '3,2': 'r² e^{−r/3}',
  '4,0': '(192 − 144r + 24r² − r³) e^{−r/4}',
  '4,1': 'r(20 − 5r + r²/4) e^{−r/4}',
  '4,2': 'r²(6 − r/2) e^{−r/4}',
  '4,3': 'r³ e^{−r/4}',
};

const ANGULAR_TEXT = {
  '0,0': '1',
  '1,-1': 'y/r', '1,0': 'z/r', '1,1': 'x/r',
  '2,-2': 'xy/r²', '2,-1': 'yz/r²', '2,0': '(3z² − r²)/r²', '2,1': 'xz/r²', '2,2': '(x² − y²)/r²',
  '3,-3': 'y(3x² − y²)/r³', '3,-2': 'xyz/r³', '3,-1': 'y(5z² − r²)/r³',
  '3,0': 'z(5z² − 3r²)/r³', '3,1': 'x(5z² − r²)/r³', '3,2': 'z(x² − y²)/r³', '3,3': 'x(x² − 3y²)/r³',
};

const SUBSHELL = ['s', 'p', 'd', 'f'];

function sup(s) { return `<sup>${s}</sup>`; }

function fmt(expr) {
  return expr
    .replace(/e\^\{([^}]+)\}/g, (_, p) => `<i>e</i><sup>${p}</sup>`)
    .replace(/r²/g, '<i>r</i>²').replace(/r³/g, '<i>r</i>³')
    .replace(/\br\b/g, '<i>r</i>')
    .replace(/x/g, '<i>x</i>').replace(/y(?!z)/g, '<i>y</i>')
    .replace(/(?<!e\^{−r\/\d)z/g, '<i>z</i>');
}

function updateEquation() {
  if (mode === 'orbitals') {
    const { n, l, m } = state;
    $('eq-title').innerHTML =
      `<b>${n}${SUBSHELL[l]}</b> &nbsp; <i>ψ</i><sub>${n},${l},${m}</sub>`;
    $('eq-body').innerHTML =
      `<i>ψ</i> ∝ ${fmt(RADIAL_TEXT[`${n},${l}`] || '')} · ${fmt(ANGULAR_TEXT[`${l},${m}`] || '')}`;
    $('eq-note').textContent =
      `an exact solution of the Schrödinger equation for hydrogen · ${n - l - 1} radial node${n - l - 1 === 1 ? '' : 's'}, ${l} angular`;
  } else if (mode === 'hybrid') {
    const eq = {
      sp: '<i>ψ</i> = (s + p<sub>z</sub>) / √2',
      sp2: '<i>ψ</i> = (s + √2 p<sub>x</sub>) / √3',
      sp3: '<i>ψ</i> = (s + p<sub>x</sub> + p<sub>y</sub> + p<sub>z</sub>) / 2',
    }[state.hyb];
    const angle = { sp: '180°', sp2: '120°', sp3: '109.5°' }[state.hyb];
    $('eq-title').innerHTML = `<b>${state.hyb.replace(/(\d)/, '$1')}</b> hybrid`;
    $('eq-body').innerHTML = eq;
    $('eq-note').textContent =
      `mixing makes a directed lobe — ${state.hyb} orbitals point ${angle} apart`;
  } else {
    const labels = vsepr.labels();
    const a = vsepr.minAngle();
    const preset = PRESETS.find((p) => p.bonds === state.bonds && p.lone === state.lone);
    $('eq-title').innerHTML =
      `<b>${preset ? preset.f : 'AX' + state.bonds + (state.lone ? 'E' + state.lone : '')}</b>`;
    $('eq-body').innerHTML =
      `${state.bonds + state.lone} domains · ${state.bonds} bond${state.bonds === 1 ? '' : 's'} + ${state.lone} lone → <b>${labels.shape}</b>`;
    $('eq-note').textContent =
      `electron geometry ${labels.electron}` + (a ? ` · smallest bond angle ${a.toFixed(1)}°` : '');
  }
}

// ── chalk-tray controls ─────────────────────────────────────────────

function steps(host, values, current, onPick, label = (v) => v) {
  host.replaceChildren();
  for (const v of values) {
    const b = document.createElement('button');
    b.className = 'step' + (v === current ? ' on' : '');
    b.innerHTML = label(v);
    b.addEventListener('click', () => onPick(v));
    host.append(b);
  }
}

function refreshOrbitalTray() {
  steps($('pick-n'), [1, 2, 3, 4], state.n, (v) => {
    state.n = v;
    state.l = Math.min(state.l, v - 1);
    state.m = Math.max(-state.l, Math.min(state.l, state.m));
    apply();
  });
  steps($('pick-l'), [...Array(state.n).keys()], state.l, (v) => {
    state.l = v;
    state.m = Math.max(-v, Math.min(v, state.m));
    apply();
  }, (v) => SUBSHELL[v]);
  const ms = [];
  for (let m = -state.l; m <= state.l; m++) ms.push(m);
  steps($('pick-m'), ms, state.m, (v) => { state.m = v; apply(); },
    (v) => (v > 0 ? '+' + v : String(v)));
}

function refreshVseprTray() {
  steps($('pick-bonds'), [1, 2, 3, 4, 5, 6], state.bonds, (v) => {
    state.bonds = v;
    state.lone = Math.min(state.lone, 6 - v);
    apply();
  });
  steps($('pick-lone'), [0, 1, 2, 3], state.lone, (v) => {
    state.lone = Math.min(v, 6 - state.bonds);
    apply();
  });
  const sel = $('pick-mol');
  const preset = PRESETS.findIndex((p) => p.bonds === state.bonds && p.lone === state.lone);
  sel.value = preset >= 0 ? String(preset) : '';
}

function apply() {
  if (mode === 'orbitals') {
    orbitals.setOrbital(state.n, state.l, state.m);
    refreshOrbitalTray();
  } else if (mode === 'hybrid') {
    orbitals.setHybrid(state.hyb, state.mix);
    steps($('pick-hyb'), ['sp', 'sp2', 'sp3'], state.hyb,
      (v) => { state.hyb = v; apply(); },
      (v) => v.replace(/(\d)/, '<sup>$1</sup>'));
  } else {
    vsepr.set(state.bonds, state.lone);
    refreshVseprTray();
  }
  updateEquation();
}

// molecule dropdown
{
  const sel = $('pick-mol');
  PRESETS.forEach((p, i) => {
    const o = document.createElement('option');
    o.value = String(i);
    o.textContent = `${p.f} — ${p.bonds} bonds, ${p.lone} lone`;
    sel.append(o);
  });
  sel.addEventListener('change', () => {
    const p = PRESETS[parseInt(sel.value, 10)];
    if (p) { state.bonds = p.bonds; state.lone = p.lone; apply(); }
  });
}

$('hyb-mix').addEventListener('input', (e) => {
  state.mix = parseFloat(e.target.value);
  orbitals.setHybrid(state.hyb, state.mix);
});

// mode switching
for (const btn of document.querySelectorAll('.mode')) {
  btn.addEventListener('click', () => {
    mode = btn.dataset.mode;
    document.querySelectorAll('.mode').forEach((b) => b.classList.toggle('on', b === btn));
    $('tray-orbitals').hidden = mode !== 'orbitals';
    $('tray-hybrid').hidden = mode !== 'hybrid';
    $('tray-vsepr').hidden = mode !== 'vsepr';
    $('legend').style.visibility = mode === 'vsepr' ? 'hidden' : 'visible';
    $('legend-lone').hidden = mode !== 'vsepr';
    cam.dist = mode === 'vsepr' ? 5.4 : 4.6;
    apply();
  });
}

$('ctl-spin').addEventListener('change', (e) => { cam.autoSpin = e.target.checked; });
$('btn-shot').addEventListener('click', () => {
  const a = document.createElement('a');
  a.download = `valence-${mode}.png`;
  a.href = canvas.toDataURL('image/png');
  a.click();
});
window.addEventListener('keydown', (e) => {
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
  if (e.key === ' ') { e.preventDefault(); cam.autoSpin = !cam.autoSpin; $('ctl-spin').checked = cam.autoSpin; }
  if (e.key === 's' || e.key === 'S') $('btn-shot').click();
});

// ── loop ────────────────────────────────────────────────────────────

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.6); // raymarch budget
  const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
  const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w; canvas.height = h;
  }
}

apply();
let last = performance.now(), eqTick = 0;
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  resize();
  cam.tick(dt);
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.clearColor(0.078, 0.11, 0.094, 1);   // deep slate
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  if (mode === 'vsepr') {
    vsepr.render(cam, canvas, dt);
    if ((eqTick++ % 15) === 0) updateEquation();   // live angle readout
  } else {
    gl.disable(gl.DEPTH_TEST);
    orbitals.render(cam, canvas, now / 1000);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
