# VALENCE

A chemistry lecture board that computes what it draws.

**Live: https://mowke.github.io/VALENCE/**

Nothing here is an artist's impression. Every cloud is the Schrödinger
equation evaluated per pixel, and every molecular shape settles out of
simulated repulsion that was never told the answer.

## The boards

- **Orbitals**: exact hydrogen wavefunctions (n ≤ 4, ℓ ≤ 3) raymarched
  live as volumetric chalk. Yellow and blue are the two signs of ψ.
- **The wavefunction**: what ψ actually is, with the radial function,
  its nodes, and r²R² drawn beside the cloud they describe.
- **Hybridization**: sp, sp², sp³ built as live weighted sums of the
  hydrogen solutions; slide from pure s to the directed lobe.
- **Superposition**: time-dependent quantum mechanics. Mix states with
  different energies and the cloud sloshes at the beat frequency; the
  readout converts each beat to its real spectral line (1s + 2p reads
  122 nm, Lyman; 2p + 3d reads 656 nm, the red of every hydrogen lamp).
- **VSEPR**: electron domains pinned to a sphere, repelling until they
  settle. Lone pairs push 1.22× harder, and that single bias is why
  water emerges at ~104.5°. The code was never told that number.
- **4D**: the same physics with one more axis. Five electron domains
  find the 5-cell (104.48°, every bond alike), eight find the 16-cell
  (all right angles), and true 4-D orbitals are shown as 3-D slices
  you sweep through w, including the one whose node is your entire
  universe. The math is written up in
  [the paper](https://mowke.github.io/VALENCE/paper.html).

## Stack

WebGL2 and vanilla ES modules. No frameworks, no build step, no
dependencies. Open `index.html` from any static server.
