/**
 * main.js, the board: mode switching, chalk-tray controls, the live
 * equation, and the frame loop.
 */

import { Camera } from './gl.js';
import { Orbitals, rnl, SUP_E } from './orbitals.js';
import { Vsepr, PRESETS } from './vsepr.js';
import { Hyper } from './hyper.js';
import { HypOrb, ORB4_STATES } from './hyporb.js';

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
const hyper = new Hyper(gl);
const hyporb = new HypOrb(gl);
let mode = 'orbitals';

const state = {
  n: 2, l: 1, m: 0,
  hyb: 'sp3', mix: 1,
  bonds: 2, lone: 2,
  supC: [1, 0, 0.9, 0], supPreset: 'antenna',
  hbonds: 5, hlone: 0,
  hview: 'bonds', horb: 2, hw0: 2.5,
};
let supClock = 0, supRunning = true;
let hyporbSweep = true;

// ── what each board is actually computing ──────────────────────────

const ABOUT = {
  orbitals: 'This is not a model or an artist\u2019s drawing. For every pixel, every frame, the graphics card evaluates the exact hydrogen wavefunction (the formula on the board) at about ninety points along the line of sight and adds up the glow, a technique called raymarching. Yellow where \u03c8 is positive, blue where negative; brightness is \u03c8\u00b2. Distances are real Bohr radii (0.53 \u00c5ngstr\u00f6m units), scaled to fit the board.',
  wave: 'The 3-D cloud behind this text is the orbital you last picked, still rendered live. The graph below is its radial part R(r), the same function the shader evaluates, with the shaded curve showing r\u00b2R\u00b2, the probability of finding the electron at each distance from the nucleus.',
  hybrid: 'The slider builds \u03c8 = c\u2080\u00b72s + c\u2081\u00b72p\u2093 + \u2026, a plain weighted sum of the hydrogen solutions, evaluated live exactly like the Orbitals board, with the weights kept normalised. Waves that reinforce on one side and cancel on the other make the directed lobe that real bonds are built from.',
  sup: 'Same raymarched engine as the Orbitals board, but each mixed orbital now carries a clock that ticks at a rate set by its energy (E = \u221213.6/n\u00b2 eV, the AP formula). The board runs those clocks about 10\u00b9\u2075 times slower than reality. Brightness is still \u03c8\u00b2; the yellow and blue tint follows the wave\u2019s phase as it turns.',
  vsepr: 'The atoms are not placed. They are released: each electron domain is a point pinned to a sphere, repelling every other like charges (1/d\u00b2), and the simulation nudges them every frame until they settle. Lone pairs push 1.22\u00d7 harder, because they sit closer to the nucleus and spread wider, and that single bias is why water reads \u2248104.5\u00b0 below. The code was never told that number.',
  hyper: 'The same released-not-placed rule as the VSEPR board, with one change: the domains live on a sphere in four dimensions, so each one is a point (x, y, z, w) at a fixed distance from the nucleus. What you see is that arrangement projected down to 3-D, the way a photograph projects 3-D down to flat. Color carries the missing coordinate on a thermal scale: cool blue leans toward \u2212w, hot red toward +w, grey rides near w = 0. The 5-cell and the 16-cell are never placed by formula; they emerge from repulsion alone. The orbital view is the same raymarcher as the Orbitals board, pointed at true 4-D wavefunctions and cut at the w you choose.',
};

// ── superposition board: presets, spectral readout ─────────────────

const SUP_PRESETS = {
  still: { c: [1, 0, 0, 0], label: 'still' },
  breathe: { c: [1, 0.85, 0, 0], label: 'breathing' },
  antenna: { c: [1, 0, 0.9, 0], label: 'the antenna' },
  hybrid: { c: [0, 1, 1, 0], label: 'frozen hybrid' },
  red: { c: [0, 0, 1, 0.9], label: 'red light' },
};
const SUP_N = [1, 2, 2, 3];
const SUP_NAMES = ['1s', '2s', '2p', '3d'];

function wavelengthColor(nm) {
  if (nm < 380) return '#5a3f8a';
  if (nm > 750) return '#5a1f16';
  let r = 0, g = 0, b = 0;
  if (nm < 440) { r = -(nm - 440) / 60; b = 1; }
  else if (nm < 490) { g = (nm - 440) / 50; b = 1; }
  else if (nm < 510) { g = 1; b = -(nm - 510) / 20; }
  else if (nm < 580) { r = (nm - 510) / 70; g = 1; }
  else if (nm < 645) { r = 1; g = -(nm - 645) / 65; }
  else { r = 1; }
  const q = (v) => Math.round(255 * Math.max(0, Math.min(1, v)));
  return `rgb(${q(r)},${q(g)},${q(b)})`;
}

function updateSupReadout() {
  const host = $('sup-readout');
  if (!host) return;
  const c = state.supC;
  let bi = -1, bj = -1, bw = 0;
  for (let i = 0; i < 4; i++) {
    for (let j = i + 1; j < 4; j++) {
      const w = Math.abs(c[i] * c[j]);
      if (w > 0.02 && SUP_E[i] !== SUP_E[j] && w > bw) { bw = w; bi = i; bj = j; }
    }
  }
  if (bi < 0) {
    host.innerHTML = '<b>All clocks agree.</b> Every ingredient shares one energy, ' +
      'so nothing beats and the cloud holds its shape: a stationary state. ' +
      'This atom is silent: no slosh, no light.';
    return;
  }
  const dE = Math.abs(SUP_E[bi] - SUP_E[bj]);
  const fHz = dE / 4.1357e-15;
  const nm = 1239.8 / dE;
  const series = { 1: 'Lyman series, ultraviolet', 2: 'Balmer series, visible light', 3: 'Paschen series, infrared' }[
    Math.min(SUP_N[bi], SUP_N[bj])];
  const band = nm < 380 ? 'ultraviolet' : nm > 750 ? 'infrared' : 'visible';
  host.innerHTML =
    `<b>${SUP_NAMES[bi]} and ${SUP_NAMES[bj]}</b> are beating.<br/>` +
    `energy gap ΔE = <b>${dE.toFixed(2)} eV</b> → the cloud sloshes ` +
    `<b>${(fHz / 1e15).toFixed(2)} × 10¹⁵</b> times per second → ` +
    `light at <b>${nm.toFixed(0)} nm</b>` +
    `<span class="lightchip" style="background:${wavelengthColor(nm)}"></span>` +
    `${series || band}.`;
}

function refreshSupTray() {
  steps($('sup-presets'), Object.keys(SUP_PRESETS), state.supPreset, (k) => {
    state.supPreset = k;
    state.supC = [...SUP_PRESETS[k].c];
    apply();
  }, (k) => SUP_PRESETS[k].label);
  const host = $('sup-dials');
  host.replaceChildren();
  state.supC.forEach((v, i) => {
    const d = document.createElement('div');
    d.className = 'dial';
    d.innerHTML = `<input type="range" min="0" max="1" step="0.05" value="${v}"><span>${SUP_NAMES[i]}</span>`;
    d.querySelector('input').addEventListener('input', (e) => {
      state.supC[i] = parseFloat(e.target.value);
      state.supPreset = '';
      orbitals.setSuperposition(state.supC);
      updateSupReadout();
    });
    host.append(d);
  });
}

// ── the 4D board: what settled, and how it compares to home ────────

const HYPER_IDEAL = { 2: 180, 3: 120, 4: 109.47, 5: 104.48, 6: 90, 7: 90, 8: 90 };
const HYPER_NAME = {
  2: 'a straight line',
  3: 'a flat triangle',
  4: 'the tetrahedron, unchanged from 3-D',
  5: 'the 5-cell: five bonds, none compromised',
  6: 'an octahedron, fourth axis left to spare',
  7: 'seven corners of the 16-cell',
  8: 'the 16-cell: eight bonds, all at right angles',
};
const HYPER_3D = {
  2: 'Two domains never needed extra room; 3-D gives the same 180°.',
  3: 'Three domains never needed extra room; 3-D gives the same 120°.',
  4: 'Four domains fit a flat 3-D slice, so methane keeps its 109.5° even here.',
  5: 'In 3-D, five domains are forced into unequal jobs: 90° and 120°, the trigonal bipyramid.',
  6: 'Six domains match 3-D’s octahedron; they never needed the extra axis.',
  7: 'In 3-D, seven domains crowd down to 72° (the pentagonal bipyramid of IF₇).',
  8: 'In 3-D, eight domains squeeze to about 75°. Here every neighbor sits at a clean 90°.',
};

function updateHyperReadout() {
  const host = $('hyper-readout');
  if (!host) return;
  const n = state.hbonds + state.hlone;
  const a = hyper.angles();
  if (!a) {
    host.innerHTML = '<b>One bond</b> makes no angles. Give it company.';
    return;
  }
  const settled = Math.abs(a.min - (HYPER_IDEAL[n] ?? a.min)) < 1.5;
  const alike = a.max - a.min < 1.0;
  let angleLine = `smallest bond angle <b>${a.min.toFixed(1)}°</b>`;
  if (alike) angleLine += ', and every pair reads the same';
  else angleLine += ` (widest ${a.max.toFixed(1)}°)`;
  let nameLine;
  if (state.hlone > 0) {
    nameLine = state.hlone === 1
      ? 'The lone pair pushes 1.22× harder and squeezes the bonds, just as in water.'
      : 'The lone pairs push 1.22× harder and squeeze the bonds, just as in water.';
  } else if (settled) {
    nameLine = `Settled: <b>${HYPER_NAME[n]}</b>. ${HYPER_3D[n]}`;
  } else {
    nameLine = 'Still settling. If it jams, hit shake in the tray.';
  }
  host.innerHTML =
    `<b>${n} electron domains</b> released on the sphere in 4-D.<br/>` +
    `${angleLine}.<br/>${nameLine}`;
}

function refreshHyperTray() {
  steps($('hyper-view'), ['bonds', 'orb'], state.hview,
    (v) => { state.hview = v; apply(); },
    (v) => (v === 'bonds' ? 'domains' : 'orbitals'));
  steps($('hyper-bonds'), [2, 3, 4, 5, 6, 7, 8], state.hbonds, (v) => {
    state.hbonds = v;
    state.hlone = Math.min(state.hlone, 8 - v);
    apply();
  });
  steps($('hyper-lone'), [0, 1, 2, 3], state.hlone, (v) => {
    state.hlone = Math.min(v, 8 - state.hbonds);
    apply();
  });
  steps($('hyporb-state'), [0, 1, 2, 3, 4], state.horb,
    (v) => { state.horb = v; apply(); },
    (v) => ORB4_STATES[v].label);
}

/** legend, lessons, tray halves and camera, per hyper view */
function syncHyperChrome() {
  const orb = state.hview === 'orb';
  $('hyper-sub-bonds').hidden = orb;
  $('hyper-sub-orb').hidden = !orb;
  $('hyperlesson').hidden = mode !== 'hyper' || orb;
  $('hyporblesson').hidden = mode !== 'hyper' || !orb;
  const domainView = mode === 'hyper' && !orb;
  $('legend-plus').innerHTML = domainView
    ? '<i class="chip wgrad"></i> −w to +w' : '<i class="chip plus"></i> ψ &gt; 0';
  $('legend-minus').hidden = domainView;
  $('legend-lone').hidden = !(mode === 'vsepr' || (domainView && state.hlone > 0));
  if (mode === 'hyper') cam.dist = orb ? 4.6 : 6.2;
}

function updateHyporbReadout() {
  const host = $('hyporb-readout');
  if (!host) return;
  const w0 = state.hw0;
  const at = `slice at w = <b>${w0.toFixed(1)}</b> bohr radii.<br/>`;
  const k = ORB4_STATES[state.horb].key;
  let body;
  if (k === '2s') {
    const R = 3.75;
    body = Math.abs(w0) < R
      ? `The radial node is a 3-sphere at r = 3.75. Your slice cuts it as a shell of silence, radius <b>${Math.sqrt(R * R - w0 * w0).toFixed(2)}</b>: yellow core inside, blue skirt beyond.`
      : `The slice has passed outside the node 3-sphere entirely. Only the faint blue outer skirt is left.`;
  } else if (k === '2px') {
    body = 'An honest dumbbell, strongest at w = 0, thinning as the slice slides away from its heart. Some orbitals survive the move to 4-D unbothered.';
  } else if (k === '2pw') {
    body = Math.abs(w0) < 0.4
      ? '<b>Gone.</b> Both lobes lie off your slice. The nodal wall between them is not a plane in your world; it is your world.'
      : `You are inside the ${w0 > 0 ? 'yellow (+)' : 'blue (−)'} lobe: one sign of ψ fills every direction you can see.`;
  } else if (k === '3dzw') {
    body = Math.abs(w0) < 0.4
      ? 'Nothing to see: the slice sits exactly between the four lobes. Keep sliding.'
      : `In this slice it wears a 2p<sub>z</sub> costume${w0 > 0 ? '' : ', colors flipped'}. Only the sweep through w betrays the extra node.`;
  } else {
    body = Math.abs(w0) < 0.3
      ? 'At w = 0 the w² term sleeps: a pure yellow pillar along z.'
      : `Nodal walls stand at z = ±${Math.abs(w0).toFixed(1)}; in the slab between them, where w² wins, ψ runs blue.`;
  }
  host.innerHTML = at + body;
}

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
  } else if (mode === 'wave') {
    const { n, l } = state;
    $('eq-title').innerHTML = `<i>\u03c8</i>, the wavefunction`;
    $('eq-body').innerHTML =
      `R(<i>r</i>) \u221d ${fmt(RADIAL_TEXT[`${n},${l}`] || '')} &nbsp; for &nbsp; <b>${n}${SUBSHELL[l]}</b>`;
    $('eq-note').textContent = 'pick n and \u2113 in the tray; the curve, the cloud and the count of nodes follow';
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
      `mixing makes a directed lobe: ${state.hyb} orbitals point ${angle} apart`;
  } else if (mode === 'vsepr') {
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

function drawRadialGraph() {
  const cv = $('radial-graph');
  if (!cv) return;
  const g = cv.getContext('2d');
  const W = cv.width, H = cv.height, pad = 46;
  g.clearRect(0, 0, W, H);
  const { n, l } = state;
  const rmax = n * n * 2.6 + 6;
  const N = 300;
  const Rs = [], Ps = [];
  let maxR = 1e-9, maxP = 1e-9;
  for (let i = 0; i <= N; i++) {
    const r = (i / N) * rmax;
    const R = rnl(n, l, r);
    const P = r * r * R * R;
    Rs.push(R); Ps.push(P);
    maxR = Math.max(maxR, Math.abs(R));
    maxP = Math.max(maxP, P);
  }
  const x = (i) => pad + (i / N) * (W - pad - 16);
  const yMid = H * 0.5;
  // shaded probability r^2 R^2 (yellow chalk)
  g.beginPath();
  g.moveTo(x(0), H - 24);
  for (let i = 0; i <= N; i++) g.lineTo(x(i), H - 24 - (Ps[i] / maxP) * (H - 70));
  g.lineTo(x(N), H - 24);
  g.closePath();
  g.fillStyle = 'rgba(232, 210, 122, 0.20)';
  g.fill();
  g.strokeStyle = 'rgba(232, 210, 122, 0.85)';
  g.lineWidth = 2;
  g.stroke();
  // zero axis for R
  g.strokeStyle = 'rgba(233,231,218,0.25)';
  g.lineWidth = 1;
  g.beginPath(); g.moveTo(pad, yMid); g.lineTo(W - 16, yMid); g.stroke();
  // R(r) in white chalk, drawn about the mid axis
  g.beginPath();
  for (let i = 0; i <= N; i++) {
    const y = yMid - (Rs[i] / maxR) * (H * 0.30);
    i ? g.lineTo(x(i), y) : g.moveTo(x(i), y);
  }
  g.strokeStyle = '#e9e7da';
  g.lineWidth = 2.5;
  g.stroke();
  // node crossings, marked in pink chalk
  let nodes = 0;
  g.fillStyle = '#d8a0b8';
  for (let i = 1; i <= N; i++) {
    if (Rs[i - 1] !== 0 && Math.sign(Rs[i]) !== Math.sign(Rs[i - 1]) && (i / N) * rmax > 0.05) {
      nodes++;
      const xi = x(i);
      g.beginPath(); g.arc(xi, yMid, 5, 0, Math.PI * 2); g.fill();
    }
  }
  // labels
  g.fillStyle = 'rgba(233,231,218,0.6)';
  g.font = 'italic 15px "STIX Two Text", serif';
  g.fillText('R(r)', pad + 6, 26);
  g.fillStyle = 'rgba(232,210,122,0.8)';
  g.fillText('r\u00b2R\u00b2, where the electron lives', pad + 6, H - 34);
  g.fillStyle = 'rgba(233,231,218,0.45)';
  g.fillText('r \u2192 (Bohr radii)', W - 150, H - 6);
  $('graph-caption').textContent =
    `the radial wave of ${state.n}${SUBSHELL[state.l]}: ${nodes} spherical node${nodes === 1 ? '' : 's'} (pink), plus ${state.l} angular`;
}

function refreshWaveTray() {
  steps($('wave-n'), [1, 2, 3, 4], state.n, (v) => {
    state.n = v;
    state.l = Math.min(state.l, v - 1);
    state.m = Math.max(-state.l, Math.min(state.l, state.m));
    apply();
  });
  steps($('wave-l'), [...Array(state.n).keys()], state.l, (v) => {
    state.l = v;
    state.m = 0;
    apply();
  }, (v) => SUBSHELL[v]);
}

function apply() {
  if (mode === 'orbitals') {
    orbitals.setOrbital(state.n, state.l, state.m);
    refreshOrbitalTray();
  } else if (mode === 'wave') {
    orbitals.setOrbital(state.n, state.l, state.m);
    refreshWaveTray();
    drawRadialGraph();
  } else if (mode === 'sup') {
    orbitals.setSuperposition(state.supC);
    refreshSupTray();
    updateSupReadout();
  } else if (mode === 'hybrid') {
    orbitals.setHybrid(state.hyb, state.mix);
    steps($('pick-hyb'), ['sp', 'sp2', 'sp3'], state.hyb,
      (v) => { state.hyb = v; apply(); },
      (v) => v.replace(/(\d)/, '<sup>$1</sup>'));
  } else if (mode === 'hyper') {
    if (state.hview === 'orb') hyporb.set(state.horb);
    else hyper.set(state.hbonds, state.hlone);
    refreshHyperTray();
    syncHyperChrome();
    if (state.hview === 'orb') updateHyporbReadout();
    else updateHyperReadout();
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
    o.textContent = `${p.f}, ${p.bonds} bonds, ${p.lone} lone`;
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
    $('tray-wave').hidden = mode !== 'wave';
    $('tray-hybrid').hidden = mode !== 'hybrid';
    $('tray-sup').hidden = mode !== 'sup';
    $('tray-vsepr').hidden = mode !== 'vsepr';
    $('tray-hyper').hidden = mode !== 'hyper';
    $('lesson').hidden = mode !== 'wave';
    $('suplesson').hidden = mode !== 'sup';
    $('equation').hidden = mode === 'wave' || mode === 'sup' || mode === 'hyper';
    $('legend').style.visibility = mode === 'vsepr' ? 'hidden' : 'visible';
    syncHyperChrome();
    $('board-note-body').textContent = ABOUT[mode];
    $('board-note').open = false;
    cam.dist = mode === 'vsepr' ? 5.4 : mode === 'hyper' ? 6.2 : 4.6;
    apply();
  });
}

$('sup-run').addEventListener('change', (e) => { supRunning = e.target.checked; });
$('hyper-spin4').addEventListener('change', (e) => { hyper.spin4 = e.target.checked; });
$('hyper-shake').addEventListener('click', () => hyper.scatter());
$('hyporb-sweep').addEventListener('change', (e) => { hyporbSweep = e.target.checked; });
$('hyporb-w').addEventListener('input', (e) => {
  state.hw0 = parseFloat(e.target.value);
  if (hyporbSweep) { hyporbSweep = false; $('hyporb-sweep').checked = false; }
  updateHyporbReadout();
});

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

$('board-note-body').textContent = ABOUT[mode];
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
  } else if (mode === 'hyper') {
    if (state.hview === 'orb') {
      if (hyporbSweep) {
        state.hw0 = 6.5 * Math.sin((now / 1000) * 0.35);
        $('hyporb-w').value = String(state.hw0);
      }
      gl.disable(gl.DEPTH_TEST);
      hyporb.render(cam, canvas, now / 1000, state.hw0);
      if ((eqTick++ % 15) === 0) updateHyporbReadout();
    } else {
      hyper.render(cam, canvas, dt);
      if ((eqTick++ % 15) === 0) updateHyperReadout();
    }
  } else {
    if (mode === 'sup' && supRunning) supClock += dt;
    orbitals.supClock = supClock;
    gl.disable(gl.DEPTH_TEST);
    orbitals.render(cam, canvas, now / 1000);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
