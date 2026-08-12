/**
 * vsepr.js: molecular geometry as it actually arises: electron domains
 * confined to a sphere, repelling each other until they settle. Nothing
 * is placed by formula; tetrahedral, seesaw, T-shaped all *emerge* from
 * the repulsion, live. Lone pairs repel a little harder than bonds,
 * which is the whole reason water sits at 104.5° instead of 109.5°.
 */

import { compile, perspective, lookAt } from './gl.js';

export const LONE_WEIGHT = 1.22;

export const VS = `#version 300 es
precision highp float;
in vec3 aPos;
in vec3 aNrm;
uniform mat4 uView;
uniform mat4 uProj;
uniform mat4 uModel;
uniform vec3 uColor;
uniform float uAlpha;
out vec3 vNrm;
out vec3 vCol;
out float vAlpha;
void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  gl_Position = uProj * uView * wp;
  vNrm = mat3(uModel) * aNrm;
  vCol = uColor;
  vAlpha = uAlpha;
}`;

export const FS = `#version 300 es
precision highp float;
in vec3 vNrm;
in vec3 vCol;
in float vAlpha;
out vec4 fragColor;
void main() {
  vec3 N = normalize(vNrm);
  vec3 L = normalize(vec3(0.5, 0.9, 0.4));
  float lit = 0.42 + 0.58 * max(dot(N, L), 0.0);
  float rim = pow(1.0 - abs(N.z), 2.0) * 0.25;
  fragColor = vec4((vCol * lit + rim) * vAlpha, vAlpha);
}`;

// ── meshes ──

export function icosphere(subdiv) {
  const t = (1 + Math.sqrt(5)) / 2;
  let verts = [
    [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
    [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
    [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
  ].map((v) => norm(v));
  let faces = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];
  for (let s = 0; s < subdiv; s++) {
    const next = [];
    for (const [a, b, c] of faces) {
      const ab = verts.push(norm(mid(verts[a], verts[b]))) - 1;
      const bc = verts.push(norm(mid(verts[b], verts[c]))) - 1;
      const ca = verts.push(norm(mid(verts[c], verts[a]))) - 1;
      next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    faces = next;
  }
  const out = [];
  for (const f of faces) for (const i of f) out.push(...verts[i], ...verts[i]);
  return new Float32Array(out);
}

export function cylinder(seg = 14) {
  const out = [];
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
    const p0 = [Math.cos(a0), Math.sin(a0)], p1 = [Math.cos(a1), Math.sin(a1)];
    // two triangles per side quad; axis along +Z from 0 to 1
    const quad = [
      [p0[0], p0[1], 0], [p1[0], p1[1], 0], [p1[0], p1[1], 1],
      [p0[0], p0[1], 0], [p1[0], p1[1], 1], [p0[0], p0[1], 1],
    ];
    for (const v of quad) out.push(v[0], v[1], v[2], v[0], v[1], 0);
  }
  return new Float32Array(out);
}

export const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];

// model matrix helpers (column-major)
export function trs(pos, zdir, scale, zscale = null) {
  const z = norm(zdir);
  const h = Math.abs(z[1]) < 0.98 ? [0, 1, 0] : [1, 0, 0];
  const x = norm([h[1] * z[2] - h[2] * z[1], h[2] * z[0] - h[0] * z[2], h[0] * z[1] - h[1] * z[0]]);
  const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  const sz = zscale ?? scale;
  return new Float32Array([
    x[0] * scale, x[1] * scale, x[2] * scale, 0,
    y[0] * scale, y[1] * scale, y[2] * scale, 0,
    z[0] * sz, z[1] * sz, z[2] * sz, 0,
    pos[0], pos[1], pos[2], 1,
  ]);
}

export const PRESETS = [
  { f: 'CO₂', bonds: 2, lone: 0 }, { f: 'SnCl₂', bonds: 2, lone: 1 },
  { f: 'BF₃', bonds: 3, lone: 0 }, { f: 'NH₃', bonds: 3, lone: 1 },
  { f: 'CH₄', bonds: 4, lone: 0 }, { f: 'H₂O', bonds: 2, lone: 2 },
  { f: 'PCl₅', bonds: 5, lone: 0 }, { f: 'SF₄', bonds: 4, lone: 1 },
  { f: 'ClF₃', bonds: 3, lone: 2 }, { f: 'XeF₂', bonds: 2, lone: 3 },
  { f: 'SF₆', bonds: 6, lone: 0 }, { f: 'BrF₅', bonds: 5, lone: 1 },
  { f: 'XeF₄', bonds: 4, lone: 2 },
];

const E_GEOMETRY = { 2: 'linear', 3: 'trigonal planar', 4: 'tetrahedral', 5: 'trigonal bipyramidal', 6: 'octahedral' };
const SHAPES = {
  '2,0': 'linear', '2,1': 'bent', '3,0': 'trigonal planar', '3,1': 'trigonal pyramidal',
  '2,2': 'bent', '4,0': 'tetrahedral', '3,2': 'T-shaped', '2,3': 'linear',
  '5,0': 'trigonal bipyramidal', '4,1': 'seesaw', '6,0': 'octahedral',
  '5,1': 'square pyramidal', '4,2': 'square planar',
};

export class Vsepr {
  constructor(gl) {
    this.gl = gl;
    this.prog = compile(gl, VS, FS);
    this.sphere = this.mesh(icosphere(2));
    this.tube = this.mesh(cylinder());
    this.set(2, 2); // start with water
  }

  mesh(data) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const pl = gl.getAttribLocation(this.prog, 'aPos');
    gl.enableVertexAttribArray(pl);
    gl.vertexAttribPointer(pl, 3, gl.FLOAT, false, 24, 0);
    const nl = gl.getAttribLocation(this.prog, 'aNrm');
    gl.enableVertexAttribArray(nl);
    gl.vertexAttribPointer(nl, 3, gl.FLOAT, false, 24, 12);
    gl.bindVertexArray(null);
    return { vao, count: data.length / 6 };
  }

  set(bonds, lone) {
    this.bonds = bonds;
    this.lone = lone;
    const n = bonds + lone;
    this.domains = [];
    for (let i = 0; i < n; i++) {
      const th = 2.399963 * i;          // golden-angle scatter start
      const z = 1 - (2 * (i + 0.5)) / n;
      const r = Math.sqrt(Math.max(0, 1 - z * z));
      this.domains.push({
        v: norm([r * Math.cos(th) + 0.02 * Math.random(), z, r * Math.sin(th)]),
        lone: i >= bonds,
      });
    }
  }

  relax(dt) {
    const F = this.domains.map(() => [0, 0, 0]);
    for (let i = 0; i < this.domains.length; i++) {
      for (let j = 0; j < this.domains.length; j++) {
        if (i === j) continue;
        const a = this.domains[i], b = this.domains[j];
        const d = [a.v[0] - b.v[0], a.v[1] - b.v[1], a.v[2] - b.v[2]];
        const l2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2 + 1e-5;
        const w = (a.lone ? LONE_WEIGHT : 1) * (b.lone ? LONE_WEIGHT : 1);
        const s = (w / (l2 * Math.sqrt(l2))) * dt * 2.2;
        F[i][0] += d[0] * s; F[i][1] += d[1] * s; F[i][2] += d[2] * s;
      }
    }
    this.domains.forEach((dom, i) => {
      const v = dom.v.map((x, k) => x + F[i][k]);
      dom.v = norm(v);
    });
  }

  /** smallest bond-central-bond angle, in degrees */
  minAngle() {
    const bs = this.domains.filter((d) => !d.lone);
    let best = 180;
    for (let i = 0; i < bs.length; i++) {
      for (let j = i + 1; j < bs.length; j++) {
        const dot = bs[i].v[0] * bs[j].v[0] + bs[i].v[1] * bs[j].v[1] + bs[i].v[2] * bs[j].v[2];
        best = Math.min(best, Math.acos(Math.max(-1, Math.min(1, dot))) * 180 / Math.PI);
      }
    }
    return bs.length > 1 ? best : null;
  }

  labels() {
    const n = this.bonds + this.lone;
    return {
      electron: E_GEOMETRY[n] || 'crowded',
      shape: SHAPES[`${this.bonds},${this.lone}`] || 'custom',
    };
  }

  draw(vao, count, model, color, alpha, mats) {
    const gl = this.gl;
    const u = (nm) => gl.getUniformLocation(this.prog, nm);
    gl.uniformMatrix4fv(u('uModel'), false, model);
    gl.uniform3fv(u('uColor'), color);
    gl.uniform1f(u('uAlpha'), alpha);
    gl.bindVertexArray(vao);
    gl.drawArrays(gl.TRIANGLES, 0, count);
    gl.bindVertexArray(null);
  }

  render(cam, canvas, dt) {
    for (let k = 0; k < 3; k++) this.relax(Math.min(dt, 0.02));
    const gl = this.gl;
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(this.prog);
    const u = (nm) => gl.getUniformLocation(this.prog, nm);
    const mats = {
      view: lookAt(cam.eye()),
      proj: perspective(44, canvas.width / canvas.height),
    };
    gl.uniformMatrix4fv(u('uView'), false, mats.view);
    gl.uniformMatrix4fv(u('uProj'), false, mats.proj);

    const CHALK = [0.88, 0.87, 0.82], YELLOW = [0.85, 0.77, 0.42], PINK = [0.78, 0.56, 0.66];
    const BOND_LEN = 1.35;
    // central atom
    this.draw(this.sphere.vao, this.sphere.count, trs([0, 0, 0], [0, 0, 1], 0.34), CHALK, 1, mats);
    for (const d of this.domains) {
      if (d.lone) continue;
      const tip = d.v.map((x) => x * BOND_LEN);
      this.draw(this.tube.vao, this.tube.count,
        trs([0, 0, 0], d.v, 0.055, BOND_LEN), [0.55, 0.57, 0.53], 1, mats);
      this.draw(this.sphere.vao, this.sphere.count, trs(tip, d.v, 0.22), YELLOW, 1, mats);
    }
    // lone pairs: translucent chalk-pink lobes, drawn last
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    for (const d of this.domains) {
      if (!d.lone) continue;
      const at = d.v.map((x) => x * 0.78);
      this.draw(this.sphere.vao, this.sphere.count, trs(at, d.v, 0.30, 0.52), PINK, 0.5, mats);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
}
