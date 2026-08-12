/**
 * hyporb.js: true four-dimensional hydrogen orbitals, shown the only
 * honest way a 3-D screen can: as slices. The fragment shader evaluates
 * ψ(x, y, z, w₀) analytically on the slice w = w₀ and raymarches the
 * density, exactly like the Orbitals board. Sliding w₀ sweeps through
 * the orbital; nodes appear as shells, walls, and total blackouts.
 *
 * The 4-D radial functions use the effective quantum number ν = n + ½
 * (hydrogen in four dimensions binds as E ∝ −1/(n + ½)²), so the node
 * counts and positions are the real ones, not decoration. The angular
 * parts are 4-D harmonics: w/r is a legitimate p orbital here.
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
uniform mat3 uCamBasis;
uniform float uAspect;
uniform int uState;         // index into the showcase states below
uniform float uW0;          // slice position along the fourth axis, bohr
uniform float uRScale;      // world radius -> bohr radii
uniform float uNorm;
uniform float uTime;
out vec4 fragColor;

const vec3 CHALK_PLUS  = vec3(0.91, 0.83, 0.48);
const vec3 CHALK_MINUS = vec3(0.56, 0.72, 0.85);

// 4-D hydrogen showcase states; r is the full 4-D radius in bohr.
// nu = n + 0.5:  2s,2p -> 2.5   3d -> 3.5
float psi4(vec3 q, float w) {
  float r = sqrt(dot(q, q) + w * w);
  if (uState == 0) return (3.0 - 0.8 * r) * exp(-r / 2.5);   // 2s: node 3-sphere at r = 3.75
  if (uState == 1) return q.x * exp(-r / 2.5);               // 2p_x: a p we can point at
  if (uState == 2) return w * exp(-r / 2.5);                 // 2p_w: its node is the slice itself
  if (uState == 3) return q.z * w * exp(-r / 3.5);           // 3d_zw: wears a 2p_z costume per slice
  return (q.z * q.z - w * w) * exp(-r / 3.5);                // 3d_z2w2: nodal walls at z = ±w0
}

float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void main() {
  vec3 dir = normalize(uCamBasis * vec3(vUv.x * uAspect, vUv.y, -1.6));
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
  float T = 1.0;
  for (int i = 0; i < STEPS; i++) {
    vec3 p = uEye + dir * t;
    float ps = psi4(p * uRScale, uW0);
    float dens = min(ps * ps * uNorm, 2.0);
    vec3 chalk = mix(CHALK_MINUS, CHALK_PLUS, ps >= 0.0 ? 1.0 : 0.0);
    acc += chalk * dens * dt * T * 1.6;
    T *= exp(-dens * dt * 1.9);
    t += dt;
  }
  acc = 1.0 - exp(-acc * 1.6);
  fragColor = vec4(acc, 1.0);
}`;

export const ORB4_STATES = [
  { key: '2s', label: '2s', scale: 11 },
  { key: '2px', label: '2p<sub>x</sub>', scale: 11 },
  { key: '2pw', label: '2p<sub>w</sub>', scale: 11 },
  { key: '3dzw', label: '3d<sub>zw</sub>', scale: 16 },
  { key: '3dz2w2', label: '3d<sub>z²−w²</sub>', scale: 16 },
];

function psi4JS(st, q, w) {
  const r = Math.sqrt(q[0] ** 2 + q[1] ** 2 + q[2] ** 2 + w * w);
  if (st === 0) return (3 - 0.8 * r) * Math.exp(-r / 2.5);
  if (st === 1) return q[0] * Math.exp(-r / 2.5);
  if (st === 2) return w * Math.exp(-r / 2.5);
  if (st === 3) return q[2] * w * Math.exp(-r / 3.5);
  return (q[2] * q[2] - w * w) * Math.exp(-r / 3.5);
}

export class HypOrb {
  constructor(gl) {
    this.gl = gl;
    this.prog = compile(gl, VS, FS);
    this.vao = gl.createVertexArray();
    this.norms = ORB4_STATES.map((s, i) => {
      // peak psi^2 over the whole w sweep, so a real vanishing stays dark
      // instead of being renormalised back to full brightness
      let peak = 1e-12;
      const dirs = [[1, 0, 0], [0, 0, 1], [0.7, 0, 0.7], [0.5, 0.5, 0.7]];
      for (let wi = -13; wi <= 13; wi++) {
        const w = wi * 0.5;
        for (const d of dirs) {
          for (let k = 0; k <= 150; k++) {
            const rho = (k / 150) * 1.9 * s.scale;
            const ps = psi4JS(i, [d[0] * rho, d[1] * rho, d[2] * rho], w);
            peak = Math.max(peak, ps * ps);
          }
        }
      }
      return 1.15 / peak;
    });
    this.set(2);   // open on the orbital that hides
  }

  set(state) {
    this.state = state;
    this.rscale = ORB4_STATES[state].scale;
    this.norm = this.norms[state];
  }

  render(cam, canvas, time, w0) {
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
    gl.uniform1i(u('uState'), this.state);
    gl.uniform1f(u('uW0'), w0);
    gl.uniform1f(u('uRScale'), this.rscale);
    gl.uniform1f(u('uNorm'), this.norm);
    gl.uniform1f(u('uTime'), time);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }
}
