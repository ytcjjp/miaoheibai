# javascript-astar

Vendored unchanged from https://github.com/bgrins/javascript-astar at commit
`ef5ec96002f87f8ae9854c9a411e6f482d20ff35` (source header: 0.4.1).

`astar.js` SHA-256: `aca1ef194a0db41e9faa8fd27af1fb19929e3d82fcc7270b675dc3acae4c0e62`.
The adjacent LICENSE contains the upstream MIT license. The source also retains
the BinaryHeap attribution to Marijn Haverbeke.

The cat matching game supplies a graph whose nodes include position, incoming
direction and turn count. Search only visits orthogonal routes with at most two
turns; an empty outer lane permits connections around the board. No CDN or network
access is required at runtime.
