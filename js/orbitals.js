/**
 * orbitals.js — real hydrogen wavefunctions, raymarched as volumetric
 * chalk-smoke. The fragment shader evaluates ψ = R_nl(r) · Y_lm(θ,φ)
 * analytically at every sample: the radial polynomials for n ≤ 4 and the
 * real spherical harmonics for l ≤ 3 are written out below. Density is
 * ψ², and the sign of ψ picks the chalk — yellow for +, blue for −.
 *
 * Hybrid mode replaces (n,l,m) with a coefficient vector over the n = 2
 * basis [2s, 2px, 2py, 2pz]; sp, sp² and sp³ lobes appear as the mix
 * slider walks the coefficients from pure s toward the hybrid.
 */

import { compile } from './gl.js';

const VS = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p * 2.0 - 1.0;
  gl_Position = vec4(vUv, 0.0, 1.0);
}`;

const FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform vec3 uEye;
uniform mat3 uCamBasis;     // columns: right, up, forward
uniform float uAspect;
uniform int uN;
uniform int uL;
uniform int uM;
uniform int uHybrid;        // 1 = use uCoef over [2s,2px,2py,2pz]
uniform vec4 uCoef;
uniform float uRScale;      // world radius -> bohr radii
uniform float uNorm;        // brightness normalisation (JS-computed max psi^2)
uniform float uTime;
uniform int uSup;           // 1 = time-dependent superposition mode
uniform vec4 uC4;           // weights over [1s, 2s, 2pz, 3dz2]
uniform vec4 uPh;           // each basis state's clock angle, E_k * t
out vec4 fragColor;

const vec3 CHALK_PLUS  = vec3(0.91, 0.83, 0.48);   // yellow chalk
const vec3 CHALK_MINUS = vec3(0.56, 0.72, 0.85);   // blue chalk

float Rnl(int n, int l, float r) {
  if (n == 1)            return 2.0 * exp(-r);
  if (n == 2 && l == 0)  return 0.3536 * (2.0 - r) * exp(-r * 0.5);
  if (n == 2 && l == 1)  return 0.2041 * r * exp(-r * 0.5);
  if (n == 3 && l == 0)  return 0.01425 * (27.0 - 18.0 * r + 2.0 * r * r) * exp(-r / 3.0);
  if (n == 3 && l == 1)  return 0.02015 * r * (6.0 - r) * exp(-r / 3.0);
  if (n == 3 && l == 2)  return 0.009016 * r * r * exp(-r / 3.0);
  if (n == 4 && l == 0)  return 0.002602 * (192.0 - 144.0 * r + 24.0 * r * r - r * r * r) * exp(-r * 0.25);
  if (n == 4 && l == 1)  return 0.005087 * r * (20.0 - 5.0 * r + 0.25 * r * r) * exp(-r * 0.25);
  if (n == 4 && l == 2)  return 0.001644 * r * r * (6.0 - 0.5 * r) * exp(-r * 0.25);
  if (n == 4 && l == 3)  return 0.0004884 * r * r * r * exp(-r * 0.25);
  return 0.0;
}

// real spherical harmonics up to l = 3, on the unit direction d
float Ylm(int l, int m, vec3 d) {
  float x = d.x, y = d.y, z = d.z;
  if (l == 0) return 0.2821;
  if (l == 1) {
    if (m == -1) return 0.4886 * y;
    if (m ==  0) return 0.4886 * z;
    return 0.4886 * x;
  }
  if (l == 2) {
    if (m == -2) return 1.0925 * x * y;
    if (m == -1) return 1.0925 * y * z;
    if (m ==  0) return 0.3154 * (3.0 * z * z - 1.0);
    if (m ==  1) return 1.0925 * x * z;
    return 0.5463 * (x * x - y * y);
  }
  if (l == 3) {
    if (m == -3) return 0.5900 * y * (3.0 * x * x - y * y);
    if (m == -2) return 2.8906 * x * y * z;
    if (m == -1) return 0.4570 * y * (5.0 * z * z - 1.0);
    if (m ==  0) return 0.3732 * z * (5.0 * z * z - 3.0);
    if (m ==  1) return 0.4570 * x * (5.0 * z * z - 1.0);
    if (m ==  2) return 1.4453 * z * (x * x - y * y);
    return 0.5900 * x * (x * x - 3.0 * y * y);
  }
  return 0.0;
}

float psi(vec3 p) {
  float wr = length(p);
  float r = wr * uRScale;
  vec3 d = wr > 1e-5 ? p / wr : vec3(0.0, 0.0, 1.0);
  if (uHybrid == 1) {
    float s  = Rnl(2, 0, r) * 0.2821;
    float pr = Rnl(2, 1, r) * 0.4886;
    return uCoef.x * s + uCoef.y * pr * d.x + uCoef.z * pr * d.y + uCoef.w * pr * d.z;
  }
  return Rnl(uN, uL, r) * Ylm(uL, uM, d);
}

// the superposition as a complex number (re, im): every basis orbital
// spins its own clock e^{-iE_k t}; the mix is their weighted sum
vec2 psiC(vec3 p) {
  float wr = length(p);
  vec3 d = wr > 1e-5 ? p / wr : vec3(0.0, 0.0, 1.0);
  float r = wr * uRScale;
  vec4 B = vec4(
    Rnl(1, 0, r) * 0.2821,
    Rnl(2, 0, r) * 0.2821,
    Rnl(2, 1, r) * 0.4886 * d.z,
    Rnl(3, 2, r) * 0.3154 * (3.0 * d.z * d.z - 1.0)
  ) * uC4;
  return vec2(dot(B, cos(uPh)), -dot(B, sin(uPh)));
}

float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void main() {
  vec3 dir = normalize(uCamBasis * vec3(vUv.x * uAspect, vUv.y, -1.6));
  // march through a bounding sphere of radius 1.9 around the origin
  float R = 1.9;
  float b = dot(uEye, dir);
  float c = dot(uEye, uEye) - R * R;
  float h = b * b - c;
  if (h < 0.0) { fragColor = vec4(0.0); return; }
  h = sqrt(h);
  float t0 = max(0.0, -b - h);
  float t1 = -b + h;

  const int STEPS = 88;
  float dt = (t1 - t0) / float(STEPS);
  float t = t0 + dt * hash(vUv * 811.0 + uTime);
  vec3 acc = vec3(0.0);
  float T = 1.0;                       // transmittance: front lobes occlude back
  for (int i = 0; i < STEPS; i++) {
    vec3 p = uEye + dir * t;
    vec2 pc = uSup == 1 ? psiC(p) : vec2(psi(p), 0.0);
    float d2 = dot(pc, pc);
    // superpositions span a huge dynamic range (the 1s core outshines the
    // outer lobes ~60x) — compress it so both stay visible
    float dens = uSup == 1
      ? 1.45 * pow(min(d2 * uNorm, 3.0), 0.55)
      : min(d2 * uNorm, 2.0);
    float w = d2 > 1e-9 ? pc.x * inversesqrt(d2) : 1.0;
    vec3 chalk = mix(CHALK_MINUS, CHALK_PLUS, w * 0.5 + 0.5);
    acc += chalk * dens * dt * T * 1.6;
    T *= exp(-dens * dt * 1.9);
    t += dt;
  }
  acc = 1.0 - exp(-acc * 1.6);
  fragColor = vec4(acc, 1.0);
}`;

// ── JS mirrors of the wavefunctions, for brightness normalisation ──

export function rnl(n, l, r) {
  if (n === 1) return 2 * Math.exp(-r);
  if (n === 2 && l === 0) return 0.3536 * (2 - r) * Math.exp(-r / 2);
  if (n === 2 && l === 1) return 0.2041 * r * Math.exp(-r / 2);
  if (n === 3 && l === 0) return 0.01425 * (27 - 18 * r + 2 * r * r) * Math.exp(-r / 3);
  if (n === 3 && l === 1) return 0.02015 * r * (6 - r) * Math.exp(-r / 3);
  if (n === 3 && l === 2) return 0.009016 * r * r * Math.exp(-r / 3);
  if (n === 4 && l === 0) return 0.002602 * (192 - 144 * r + 24 * r * r - r ** 3) * Math.exp(-r / 4);
  if (n === 4 && l === 1) return 0.005087 * r * (20 - 5 * r + 0.25 * r * r) * Math.exp(-r / 4);
  if (n === 4 && l === 2) return 0.001644 * r * r * (6 - 0.5 * r) * Math.exp(-r / 4);
  if (n === 4 && l === 3) return 0.0004884 * r ** 3 * Math.exp(-r / 4);
  return 0;
}

const R_SCALE = { 1: 4.5, 2: 9.5, 3: 17.0, 4: 27.0 };

// the four basis states of the Superposition board and their energies (eV)
export const SUP_BASIS = ['1s', '2s', '2p', '3d'];
export const SUP_E = [-13.6, -3.4, -3.4, -1.511];
export const SUP_SPEED = 0.45;   // clock radians per second per eV (slowed ~1e15x)

function supPsi(c, d, r, phases) {
  const B = [
    rnl(1, 0, r) * 0.2821,
    rnl(2, 0, r) * 0.2821,
    rnl(2, 1, r) * 0.4886 * d[2],
    rnl(3, 2, r) * 0.3154 * (3 * d[2] * d[2] - 1),
  ];
  let re = 0, im = 0;
  for (let k = 0; k < 4; k++) {
    re += c[k] * B[k] * Math.cos(phases[k]);
    im -= c[k] * B[k] * Math.sin(phases[k]);
  }
  return re * re + im * im;
}

function maxDensity(n, l, hybridCoef) {
  // max of psi^2 along a dense radial sweep of directions
  let peak = 1e-12;
  const dirs = [[0, 0, 1], [0, 0, -1], [1, 0, 0], [0, 1, 0]];
  for (let a = 0; a < 12; a++) {
    for (let b = 0; b < 6; b++) {
      const th = (a / 12) * Math.PI * 2, ph = ((b + 0.5) / 6) * Math.PI;
      dirs.push([Math.sin(ph) * Math.cos(th), Math.sin(ph) * Math.sin(th), Math.cos(ph)]);
    }
  }
  const scale = R_SCALE[n];
  for (const d of dirs) {
    for (let k = 1; k < 160; k++) {
      const wr = (k / 160) * 1.9;
      const r = wr * scale;
      let ps;
      if (hybridCoef) {
        const s = rnl(2, 0, r) * 0.2821;
        const p = rnl(2, 1, r) * 0.4886;
        ps = hybridCoef[0] * s + hybridCoef[1] * p * d[0]
           + hybridCoef[2] * p * d[1] + hybridCoef[3] * p * d[2];
      } else {
        // angular max is bounded ~1; fold it in via the sampled direction set
        ps = rnl(n, l, r) * ylmJS(l, 0, d) || rnl(n, l, r) * 0.5;
      }
      peak = Math.max(peak, ps * ps);
    }
  }
  return peak;
}

function ylmJS(l, m, [x, y, z]) {
  if (l === 0) return 0.2821;
  if (l === 1) return 0.4886 * z;
  if (l === 2) return 0.3154 * (3 * z * z - 1);
  if (l === 3) return 0.3732 * z * (5 * z * z - 3);
  return 0.3;
}

export class Orbitals {
  constructor(gl) {
    this.gl = gl;
    this.prog = compile(gl, VS, FS);
    this.vao = gl.createVertexArray();
    this.state = { n: 2, l: 1, m: 0, hybrid: false, coef: [1, 0, 0, 0] };
    this.refresh();
  }

  setOrbital(n, l, m) {
    this.state = { n, l, m, hybrid: false, sup: false, coef: [1, 0, 0, 0] };
    this.refresh();
  }

  /** weights over [1s, 2s, 2pz, 3dz2]; time evolution happens in render */
  setSuperposition(c4) {
    const len = Math.hypot(...c4) || 1;
    const c = c4.map((v) => v / len);
    this.state = { n: 3, l: 0, m: 0, hybrid: false, sup: true, coef: c };
    // radial scale follows the largest shell in the mix
    const maxN = Math.max(...[1, 2, 2, 3].filter((_, i) => Math.abs(c[i]) > 0.03), 1);
    const scale = R_SCALE[maxN];
    // normalise brightness over sampled directions, radii and clock angles
    let peak = 1e-12;
    const dirs = [[0, 0, 1], [0, 0, -1], [0, 0, 0.6], [1, 0, 0], [0.7, 0, 0.7], [0.7, 0, -0.7]];
    for (const d of dirs) {
      const dl = Math.hypot(...d) || 1;
      const dn = d.map((v) => v / dl);
      for (let k = 1; k < 140; k++) {
        const r = (k / 140) * 1.9 * scale;
        for (const tau of [0, 0.9, 1.8, 2.7, 4.1]) {
          const phases = SUP_E.map((E) => E * tau * SUP_SPEED);
          peak = Math.max(peak, supPsi(c, dn, r, phases));
        }
      }
    }
    this.norm = 0.9 / peak;
    this.rscale = scale;
  }

  /** kind: 'sp' | 'sp2' | 'sp3'; t: 0 = pure 2s, 1 = full hybrid */
  setHybrid(kind, t) {
    const target = {
      sp: [1, 0, 0, 1],
      sp2: [1, 1, 1, 0].map((v, i) => [1, Math.SQRT2, 0, 0][i] ?? v),
      sp3: [1, 1, 1, 1],
    }[kind];
    // walk from pure s to the hybrid, keep the vector normalised
    const raw = target.map((v, i) => (i === 0 ? 1 : v * t));
    const len = Math.hypot(...raw);
    this.state = { n: 2, l: 0, m: 0, hybrid: true, coef: raw.map((v) => v / len) };
    this.refresh();
  }

  refresh() {
    if (this.state.sup) return;
    const { n, l, hybrid, coef } = this.state;
    const peak = maxDensity(n, l, hybrid ? coef : null);
    this.norm = 1.15 / peak;
    this.rscale = R_SCALE[n];
  }

  render(cam, canvas, time) {
    const gl = this.gl;
    gl.useProgram(this.prog);
    const u = (nm) => gl.getUniformLocation(this.prog, nm);
    const eye = cam.eye();
    const zl = Math.hypot(...eye);
    const fwd = eye.map((v) => -v / zl);
    const right = [-fwd[2], 0, fwd[0]];
    const rl = Math.hypot(...right) || 1;
    right[0] /= rl; right[2] /= rl;
    const up = [
      fwd[1] * right[2] - fwd[2] * right[1],
      fwd[2] * right[0] - fwd[0] * right[2],
      fwd[0] * right[1] - fwd[1] * right[0],
    ];
    gl.uniform3fv(u('uEye'), eye.map((v) => v / zl * cam.dist * 0.62));
    gl.uniformMatrix3fv(u('uCamBasis'), false, [
      right[0], right[1], right[2],
      -up[0], -up[1], -up[2],
      -fwd[0], -fwd[1], -fwd[2],
    ]);
    gl.uniform1f(u('uAspect'), canvas.width / canvas.height);
    gl.uniform1i(u('uN'), this.state.n);
    gl.uniform1i(u('uL'), this.state.l);
    gl.uniform1i(u('uM'), this.state.m);
    gl.uniform1i(u('uHybrid'), this.state.hybrid ? 1 : 0);
    gl.uniform4fv(u('uCoef'), this.state.coef);
    gl.uniform1f(u('uRScale'), this.rscale);
    gl.uniform1f(u('uNorm'), this.norm);
    gl.uniform1f(u('uTime'), time);
    gl.uniform1i(u('uSup'), this.state.sup ? 1 : 0);
    gl.uniform4fv(u('uC4'), this.state.sup ? this.state.coef : [0, 0, 0, 0]);
    gl.uniform4fv(u('uPh'), SUP_E.map((E) => E * (this.supClock ?? 0) * SUP_SPEED));
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }
}
