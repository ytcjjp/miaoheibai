(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory(require('./vendor/javascript-astar/astar.js').astar, require('./lucky-core.js'));
  else root.LinkCore = factory(root.astar, root.LuckyCore);
})(typeof window !== 'undefined' ? window : this, function (astar, random) {
  'use strict';
  const modes = { cozy: { rows: 6, cols: 6 }, classic: { rows: 8, cols: 6 } };
  const names = ['黑糖', '奶盖', '橘子', '蓝莓', '三花', '暹罗', '燕尾服', '银虎斑', '小虎', '折耳', '蝴蝶结', '奶牛'];
  const isMode = mode => mode === 'cozy' || mode === 'classic';
  const directions = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  function board(game) { return { rows: modes[game.mode].rows, cols: modes[game.mode].cols, cells: game.cells }; }
  function route(board, from, to) {
    const { rows, cols, cells } = board;
    if (![from, to].every(value => Number.isInteger(value) && value >= 0 && value < rows * cols)
        || from === to || cells[from] === null || cells[from] !== cells[to]) return null;
    const startRow = Math.floor(from / cols), startCol = from % cols, endRow = Math.floor(to / cols), endCol = to % cols;
    const nodes = new Map();
    function node(r, c, dir, turns) {
      const key = [r, c, dir, turns].join(',');
      if (!nodes.has(key)) {
        const value = { x: c, y: r, dir, turns, isWall: () => false, getCost: () => 1 };
        astar.cleanNode(value); nodes.set(key, value);
      }
      return nodes.get(key);
    }
    const start = node(startRow, startCol, -1, 0), end = node(endRow, endCol, -2, 0);
    // A fresh state graph keeps distinct approaches to the same cell searchable.
    const graph = { cleanDirty() {}, markDirty() {}, neighbors(current) {
      const neighbors = [];
      for (let dir = 0; dir < directions.length; dir++) {
        if (current.dir >= 0 && (current.dir ^ 1) === dir) continue;
        const turns = current.turns + (current.dir >= 0 && current.dir !== dir ? 1 : 0);
        if (turns > 2) continue;
        const r = current.y + directions[dir][0], c = current.x + directions[dir][1];
        if (r < -1 || r > rows || c < -1 || c > cols) continue;
        if (r === endRow && c === endCol) { neighbors.push(end); continue; }
        if (r >= 0 && r < rows && c >= 0 && c < cols && cells[r * cols + c] !== null) continue;
        neighbors.push(node(r, c, dir, turns));
      }
      return neighbors;
    } };
    const found = astar.search(graph, start, end);
    if (!found.length) return null;
    const steps = [start].concat(found).map(value => ({ r: value.y, c: value.x }));
    const corners = [steps[0]];
    for (let i = 1; i < steps.length - 1; i++) {
      if (steps[i].r - steps[i - 1].r !== steps[i + 1].r - steps[i].r
          || steps[i].c - steps[i - 1].c !== steps[i + 1].c - steps[i].c) corners.push(steps[i]);
    }
    corners.push(steps[steps.length - 1]); return corners;
  }
  function findMove(value) {
    const groups = Array.from({ length: names.length }, () => []);
    value.cells.forEach((id, index) => { if (id !== null) groups[id].push(index); });
    for (const group of groups) for (let i = 0; i < group.length; i++) for (let j = i + 1; j < group.length; j++) {
      const path = route(value, group[i], group[j]);
      if (path) return { a: group[i], b: group[j], path };
    }
    return null;
  }
  function shuffled(values, source) {
    const result = values.slice();
    for (let i = result.length - 1; i > 0; i--) {
      const j = random.randomInt(i + 1, source), held = result[i]; result[i] = result[j]; result[j] = held;
    }
    return result;
  }
  function reshuffle(value, source) {
    const positions = [], values = [];
    value.cells.forEach((id, index) => { if (id !== null) { positions.push(index); values.push(id); } });
    if (!positions.length) return value.cells.slice();
    let cells = value.cells.slice();
    for (let attempt = 0; attempt < 8; attempt++) {
      const mixed = shuffled(values, source); positions.forEach((index, i) => { cells[index] = mixed[i]; });
      if (findMove({ ...value, cells })) return cells;
    }
    // The first two occupied cells connect directly or via the empty lane above them.
    const first = positions[0], second = positions[1];
    const other = positions.slice(2).find(index => cells[index] === cells[first]);
    if (cells[first] !== cells[second]) {
      if (other === undefined) throw new Error('unpaired board');
      const held = cells[second]; cells[second] = cells[other]; cells[other] = held;
    }
    if (!findMove({ ...value, cells })) throw new Error('no valid shuffle');
    return cells;
  }
  function create(mode, source) {
    if (!isMode(mode)) throw new Error('invalid mode');
    const size = modes[mode].rows * modes[mode].cols, types = shuffled(names.map((_, i) => i), source), cells = [];
    for (let i = 0; i < size / 2; i++) cells.push(types[i % types.length], types[i % types.length]);
    const game = { mode, cells, elapsed: 0, hints: 0, shuffles: 0, phase: 'playing' };
    game.cells = reshuffle(board(game), source); return game;
  }
  function remove(game, a, b) {
    const path = route(board(game), a, b);
    if (!path) return null;
    const cells = game.cells.slice(); cells[a] = null; cells[b] = null;
    return { game: { ...game, cells, phase: cells.every(value => value === null) ? 'won' : game.phase }, path };
  }
  function validGame(game, mode) {
    if (!game || game.mode !== mode || !isMode(mode) || !['playing', 'paused', 'won'].includes(game.phase)
        || !Array.isArray(game.cells) || game.cells.length !== modes[mode].rows * modes[mode].cols
        || !['elapsed', 'hints', 'shuffles'].every(key => Number.isSafeInteger(game[key]) && game[key] >= 0 && game[key] <= 315360000000)) return false;
    const counts = Array(names.length).fill(0);
    for (const value of game.cells) {
      if (value !== null && (!Number.isInteger(value) || value < 0 || value >= names.length)) return false;
      if (value !== null) counts[value]++;
    }
    return counts.every(count => count % 2 === 0) && (game.phase === 'won') === counts.every(count => count === 0);
  }
  function validSave(saved) {
    return !!saved && saved.version === 1 && isMode(saved.mode) && !!saved.games && !!saved.best
      && Object.keys(modes).every(mode => (saved.games[mode] === null || validGame(saved.games[mode], mode))
        && (saved.best[mode] === null || Number.isSafeInteger(saved.best[mode]) && saved.best[mode] >= 0 && saved.best[mode] <= 315360000000));
  }
  return { modes, names, board, route, findMove, reshuffle, create, remove, validGame, validSave };
});
