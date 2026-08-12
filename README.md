# VALENCE

A chemistry lecture board that computes what it draws.

**[Open the board](https://mowke.github.io/VALENCE/)** · **[Read the paper](https://mowke.github.io/VALENCE/paper.html)**

![A 4f hydrogen orbital, raymarched live from the exact wavefunction, with its equation written in chalk beside it](shots/orbitals-4f.png)

Nothing here is an artist's impression. Every cloud is the Schrödinger
equation evaluated per pixel, every frame, and every molecular shape
settles out of simulated repulsion that was never told the answer. The
point of the board is to make "the electron is a wave" feel less like a
slogan and more like something you watched happen.

## The receipts

A board that computes honestly can be checked against reality. None of
the numbers in the right column appear anywhere in the code; the middle
column is what the simulation finds on its own.

| the simulation is given | what emerges | the accepted value |
| --- | --- | --- |
| 2 bonds + 2 lone pairs, lone pairs repel 1.22× harder | water bends to ≈ 104.5° | 104.45° measured |
| clocks on 1s + 2p, ticking at E = −13.6/n² eV | light at 122 nm, ultraviolet | Lyman α, 121.6 nm |
| clocks on 2p + 3d | light at 656 nm, red | Balmer Hα, 656.3 nm |
| five electron domains repelling in four dimensions | 104.5°, every pair identical | arccos(−1/4) = 104.478°, the 5-cell |
| eight electron domains repelling in four dimensions | 90.0°, all right angles | exactly 90°, the 16-cell (Rankin 1955) |

## The boards

**Orbitals** and **The wavefunction**. Exact hydrogen solutions, every
n ≤ 4 and ℓ ≤ 3, raymarched as volumetric chalk: yellow where ψ is
positive, blue where negative, brightness ψ². The wavefunction tab
explains what ψ actually is, with the radial curve, its nodes, and
r²R² drawn live under the lesson.

**Hybridization**. sp, sp², and sp³ built the way they really are
built: as weighted sums of the hydrogen solutions. A slider walks from
a pure s orbital to the directed lobe that bonds are made of.

**Superposition**. Time-dependent quantum mechanics with no complex
numbers in sight. Every orbital in a mix carries a clock ticking at a
rate set by its energy; clocks in step freeze the cloud, clocks out of
step make it slosh, and a sloshing charge is a tiny antenna. The
readout converts each beat into the real spectral line it would emit.

![The superposition board mid-slosh, its readout deriving the 122 nm Lyman line from the 1s + 2p energy gap](shots/superposition.png)

**VSEPR**. Electron domains pinned to a sphere, repelling until they
settle. Tetrahedral, seesaw, T-shaped: none are placed, all emerge.
Lone pairs push 1.22× harder, and that single bias is the entire reason
water reads about 104.5° below.

![Water on the VSEPR board: two bonds, two pink lone-pair lobes, and an emergent 104.9 degree angle](shots/vsepr-water.png)

**4D**. The same physics with one more axis, in two views. The domains
view releases electron domains on the four-dimensional sphere: five
find the 5-cell, where every bond is 104.48° from every other and the
trigonal bipyramid's compromise disappears; eight find the 16-cell,
where hypervalence fits at right angles. Color carries the fourth
coordinate on a thermal scale, blue toward −w, red toward +w.

![Five bonds settled into the 5-cell, colored by their w coordinate, with the live readout confirming every angle matches](shots/4d-5cell.png)

The orbitals view slices true 4-D hydrogen wavefunctions at a w you
control. The node bookkeeping survives, but the nodes are promoted:
2s hides its node inside a 3-sphere, 3d<sub>zw</sub> disguises itself
as an ordinary 2p in every single slice, and 2p<sub>w</sub> vanishes
entirely at w = 0, because its nodal wall is the whole 3-D world you
are looking from.

![A slice of the 4-D orbital 3d_zw, indistinguishable from a plain 2p until the slice moves](shots/4d-slice-3dzw.png)

## The paper

The math behind the 4D tab is written up as a proper handout:
**[Chemistry with one more axis](https://mowke.github.io/VALENCE/paper.html)**.
It covers the two-line derivation of cos θ = −1/(n − 1), why repulsion
provably finds the 5-cell and 16-cell (Cohn and Kumar's universal
optimality), sp⁴ hybrids, the ten-electron rule that makes element
seven the four-dimensional carbon, and the honest Ehrenfest fine print
about why real 4-D atoms would not hold together at all.

## How it works

- **Rendering**: WebGL2 fragment shaders evaluate ψ analytically at
  about ninety points per ray and integrate the glow with
  emission-absorption, so near lobes occlude far ones. The radial
  polynomials and real spherical harmonics are written out in the
  shader, term by term.
- **Geometry**: VSEPR and the 4D domains are gradient descent on a
  sphere and a 3-sphere respectively, three relaxation steps per frame,
  live forever. What you see mid-settle is the actual optimization.
- **Stack**: vanilla ES modules and WebGL2. No frameworks, no build
  step, no dependencies.

## Run it locally

Any static server works:

```
python3 -m http.server 7778
```

then open http://localhost:7778/.
