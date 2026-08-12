/**
 * hyper.js: VSEPR with one more axis. Electron domains live on the unit
 * sphere in four dimensions, each a point (x, y, z, w) pinned at a fixed
 * distance from the nucleus, repelling by the same 1/d² rule as the 3-D
 * board. Nothing is placed by formula here either: the regular 5-cell
 * and 16-cell emerge from repulsion alone. For display the arrangement
 * is projected 4D → 3D with a perspective divide on w, and color
 * carries the lost coordinate on a thermal scale: cool blue toward −w,
 * hot red toward +w, neutral grey near w = 0.
 */

import { compile, perspective, lookAt } from './gl.js';
import { VS, FS, icosphere, cylinder, trs, norm, LONE_WEIGHT } from './vsepr.js';

const BOND_LEN = 1.35;
const EYE_W = 3.4;   // 4D camera distance for the w divide

const norm4 = (v) => {
  const l = Math.hypot(v[0], v[1], v[2], v[3]) || 1e-9;
  return [v[0] / l, v[1] / l, v[2] / l, v[3] / l];
};

/** thermal ramp for w, t ∈ [0,1]: deep blue, neutral grey, hot red */
function thermal(t) {
  const stops = [[0.15, 0.25, 0.95], [0.60, 0.60, 0.66], [0.98, 0.26, 0.16]];
  const f = Math.min(Math.max(t, 0), 1) * 2;
  const a = stops[f < 1 ? 0 : 1], b = stops[f < 1 ? 1 : 2], u = f < 1 ? f : f - 1;
  return a.map((x, i) => x + (b[i] - x) * u);
}

/** gaussian 4-vector, normalised: uniform on the 3-sphere */
function randomS3() {
  const g = () => {
    const u = Math.random() || 1e-9;
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random());
  };
  return norm4([g(), g(), g(), g()]);
}

export class Hyper {
  constructor(gl) {
    this.gl = gl;
    this.prog = compile(gl, VS, FS);
    this.sphere = this.mesh(icosphere(2));
    this.tube = this.mesh(cylinder());
    this.rot = 0;        // xw-plane display rotation; an isometry, so the physics never feels it
    this.spin4 = true;
    this.set(5, 0);      // open on the star of the show: five perfect bonds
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
    this.domains = [];
    for (let i = 0; i < bonds + lone; i++) {
      this.domains.push({ v: randomS3(), lone: i >= bonds });
    }
  }

  /** fresh random start with the same counts, for escaping a bad settle */
  scatter() {
    for (const d of this.domains) d.v = randomS3();
  }

  relax(dt) {
    const F = this.domains.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < this.domains.length; i++) {
      for (let j = 0; j < this.domains.length; j++) {
        if (i === j) continue;
        const a = this.domains[i], b = this.domains[j];
        const d = [a.v[0] - b.v[0], a.v[1] - b.v[1], a.v[2] - b.v[2], a.v[3] - b.v[3]];
        const l2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2 + d[3] ** 2 + 1e-5;
        const w = (a.lone ? LONE_WEIGHT : 1) * (b.lone ? LONE_WEIGHT : 1);
        const s = (w / (l2 * Math.sqrt(l2))) * dt * 2.2;
        for (let k = 0; k < 4; k++) F[i][k] += d[k] * s;
      }
    }
    this.domains.forEach((dom, i) => {
      dom.v = norm4(dom.v.map((x, k) => x + F[i][k]));
    });
  }

  /** smallest and largest bond-central-bond angle, degrees, physics frame */
  angles() {
    const bs = this.domains.filter((d) => !d.lone);
    if (bs.length < 2) return null;
    let lo = 180, hi = 0;
    for (let i = 0; i < bs.length; i++) {
      for (let j = i + 1; j < bs.length; j++) {
        const dot = bs[i].v[0] * bs[j].v[0] + bs[i].v[1] * bs[j].v[1]
                  + bs[i].v[2] * bs[j].v[2] + bs[i].v[3] * bs[j].v[3];
        const a = Math.acos(Math.max(-1, Math.min(1, dot))) * 180 / Math.PI;
        lo = Math.min(lo, a); hi = Math.max(hi, a);
      }
    }
    return { min: lo, max: hi };
  }

  /** rotate xw, then perspective-divide w away: the 4D analog of a photo */
  project(v) {
    const c = Math.cos(this.rot), s = Math.sin(this.rot);
    const x = v[0] * c - v[3] * s;
    const w = v[0] * s + v[3] * c;
    const tipW = w * BOND_LEN;
    const scale = EYE_W / (EYE_W - tipW);
    return { p: [x * BOND_LEN * scale, v[1] * BOND_LEN * scale, v[2] * BOND_LEN * scale], w, scale };
  }

  render(cam, canvas, dt) {
    for (let k = 0; k < 3; k++) this.relax(Math.min(dt, 0.02));
    if (this.spin4) this.rot += 0.25 * dt;
    const gl = this.gl;
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(this.prog);
    const u = (nm) => gl.getUniformLocation(this.prog, nm);
    gl.uniformMatrix4fv(u('uView'), false, lookAt(cam.eye()));
    gl.uniformMatrix4fv(u('uProj'), false, perspective(44, canvas.width / canvas.height));

    const CHALK = [0.88, 0.87, 0.82], PINK = [0.78, 0.56, 0.66];
    const GREY = [0.55, 0.57, 0.53];
    const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
    const draw = (m, model, color, alpha) => {
      gl.uniformMatrix4fv(u('uModel'), false, model);
      gl.uniform3fv(u('uColor'), color);
      gl.uniform1f(u('uAlpha'), alpha);
      gl.bindVertexArray(m.vao);
      gl.drawArrays(gl.TRIANGLES, 0, m.count);
      gl.bindVertexArray(null);
    };

    // nucleus sits at the origin, w = 0, so the projection leaves it alone
    draw(this.sphere, trs([0, 0, 0], [0, 0, 1], 0.34), CHALK, 1);

    // stretch the thermal scale to this arrangement's actual w spread so a
    // settled shape uses the full blue-to-red range (the floor keeps
    // near-flat arrangements from amplifying noise into color)
    const proj = this.domains.filter((d) => !d.lone).map((d) => this.project(d.v));
    const maxW = Math.max(0.3, ...proj.map((q) => Math.abs(q.w)));
    for (const { p, w, scale } of proj) {
      const len = Math.hypot(...p);
      const col = thermal(0.5 + 0.5 * (w / maxW));
      draw(this.tube, trs([0, 0, 0], p, 0.055 * scale, len), mix(GREY, col, 0.45), 1);
      draw(this.sphere, trs(p, p, 0.22 * scale), col, 1);
    }

    // lone pairs: translucent pink lobes, nearer the nucleus, drawn last
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    for (const d of this.domains) {
      if (!d.lone) continue;
      const { p, scale } = this.project(d.v);
      const at = p.map((x) => x * 0.58);
      draw(this.sphere, trs(at, p, 0.30 * scale, 0.52 * scale), PINK, 0.5);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
}
