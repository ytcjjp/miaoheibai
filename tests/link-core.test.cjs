const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../app/src/main/assets/link-core.js');
function rng(seed = 1) { return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0); }
function oracle(board, a, b) {
  const { rows, cols, cells } = board;
  const from = { r: Math.floor(a / cols), c: a % cols }, to = { r: Math.floor(b / cols), c: b % cols };
  function clear(points) {
    for (let i = 1; i < points.length; i++) {
      let { r, c } = points[i - 1]; const end = points[i];
      const dr = Math.sign(end.r - r), dc = Math.sign(end.c - c);
      if (dr && dc) return false;
      while (r !== end.r || c !== end.c) {
        r += dr; c += dc;
        const index = r * cols + c;
        if (r >= 0 && r < rows && c >= 0 && c < cols && index !== a && index !== b && cells[index] !== null) return false;
      }
    }
    return true;
  }
  // An independent oracle enumerates all V-H-V and H-V-H polylines.
  for (let r = -1; r <= rows; r++) if (clear([from, { r, c: from.c }, { r, c: to.c }, to])) return true;
  for (let c = -1; c <= cols; c++) if (clear([from, { r: from.r, c }, { r: to.r, c }, to])) return true;
  return false;
}

test('A* turn-state adapter agrees with an independent oracle for all 4608 small obstacle configurations', () => {
  let count = 0;
  for (let a = 0; a < 9; a++) for (let b = a + 1; b < 9; b++) {
    const other = Array.from({ length: 9 }, (_, i) => i).filter(i => i !== a && i !== b);
    for (let mask = 0; mask < 128; mask++) {
      const cells = Array(9).fill(null); cells[a] = 0; cells[b] = 0;
      other.forEach((index, bit) => { if (mask & 1 << bit) cells[index] = 1; });
      const board = { rows: 3, cols: 3, cells }, path = core.route(board, a, b);
      assert.equal(!!path, oracle(board, a, b), JSON.stringify({ a, b, mask }));
      if (path) {
        assert.ok(path.length <= 4);
        assert.deepEqual(path[0], { r: Math.floor(a / 3), c: a % 3 });
        assert.deepEqual(path[path.length - 1], { r: Math.floor(b / 3), c: b % 3 });
        for (let i = 1; i < path.length; i++) {
          const start = path[i - 1], end = path[i];
          assert.ok(start.r === end.r || start.c === end.c, 'no diagonals');
          let r = start.r, c = start.c;
          while (r !== end.r || c !== end.c) {
            r += Math.sign(end.r - start.r); c += Math.sign(end.c - start.c);
            assert.ok(r >= -1 && r <= 3 && c >= -1 && c <= 3);
            if (r >= 0 && r < 3 && c >= 0 && c < 3 && r * 3 + c !== b) assert.equal(cells[r * 3 + c], null);
          }
        }
      }
      count++;
    }
  }
  assert.equal(count, 4608);
});

test('connections reject different cats, empty/self/out-of-range tiles and a three-turn corridor', () => {
  const simple = { rows: 2, cols: 2, cells: [0, 0, 1, null] };
  assert.equal(core.route(simple, 0, 0), null);
  assert.equal(core.route(simple, 0, 2), null);
  assert.equal(core.route(simple, 3, 3), null);
  assert.equal(core.route(simple, -1, 0), null);
  assert.equal(core.route(simple, 0, 4), null);
  const cells = Array(25).fill(1); cells[6] = 0; cells[18] = 0;
  for (const index of [7, 12, 13]) cells[index] = null;
  assert.equal(core.route({ rows: 5, cols: 5, cells }, 6, 18), null);
});

test('deadlock fallback guarantees a move while preserving every tile and hole', () => {
  const locked = { rows: 2, cols: 2, cells: [0, 1, 1, 0] };
  assert.equal(core.findMove(locked), null);
  let n = 0; const unchangedShuffle = () => [3, 2, 1][n++ % 3];
  const mixed = core.reshuffle(locked, unchangedShuffle);
  assert.ok(core.findMove({ ...locked, cells: mixed }));
  assert.deepEqual(mixed.slice().sort(), [0, 0, 1, 1]);
  const sparse = { rows: 3, cols: 3, cells: [null, 0, null, 1, null, 0, 1, null, null] };
  const result = core.reshuffle(sparse, rng(7));
  assert.deepEqual(result.map(value => value === null), sparse.cells.map(value => value === null));
  assert.deepEqual(result.filter(value => value !== null).sort(), [0, 0, 1, 1]);
  assert.ok(core.findMove({ ...sparse, cells: result }));
});

test('both board sizes can be played to completion, reshuffling safely whenever required', () => {
  for (const mode of ['cozy', 'classic']) for (let seed = 1; seed <= 12; seed++) {
    const source = rng(seed); let game = core.create(mode, source), removed = 0;
    assert.equal(core.validGame(game, mode), true);
    while (game.phase !== 'won') {
      let move = core.findMove(core.board(game));
      if (!move) { game.cells = core.reshuffle(core.board(game), source); move = core.findMove(core.board(game)); }
      assert.ok(move);
      const old = JSON.stringify(game), result = core.remove(game, move.a, move.b);
      assert.equal(JSON.stringify(game), old, 'moves must not mutate saved state');
      game = result.game; removed += 2;
      assert.equal(core.validGame(game, mode), true);
    }
    assert.equal(removed, core.modes[mode].rows * 6);
  }
});

test('persisted games reject odd counts, forged wins, invalid modes, invalid clocks and malformed best times', () => {
  const game = core.create('cozy', rng(99));
  const saved = { version: 1, mode: 'cozy', games: { cozy: game, classic: null }, best: { cozy: null, classic: null } };
  assert.equal(core.validSave(JSON.parse(JSON.stringify(saved))), true);
  assert.equal(core.validGame({ ...game, cells: game.cells.slice(1) }, 'cozy'), false);
  assert.equal(core.validGame({ ...game, phase: 'won' }, 'cozy'), false);
  assert.equal(core.validGame({ ...game, elapsed: -1 }, 'cozy'), false);
  assert.equal(core.validGame({ ...game, cells: game.cells.map((id, i) => i === 0 ? null : id) }, 'cozy'), false);
  assert.equal(core.validSave({ ...saved, mode: '__proto__' }), false);
  assert.equal(core.validSave({ ...saved, best: { cozy: -1, classic: null } }), false);
  assert.throws(() => core.create('constructor'));
  assert.throws(() => core.create('cozy', () => { throw new Error('entropy'); }));
});
