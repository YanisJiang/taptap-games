import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(__dirname, '../assets/resources/levels/levels.json');

function empty() {
  return Array.from({ length: 6 }, () => Array.from({ length: 6 }, () => null));
}

function place(board, cells) {
  for (const [r, c, lv] of cells) board[r][c] = { level: lv };
}

const levels = [];
for (let id = 1; id <= 25; id++) {
  const board = empty();
  let moves;
  let goals;
  if (id === 1) {
    place(board, [
      [2, 2, 1],
      [2, 3, 1],
      [3, 2, 1],
      [3, 3, 1],
    ]);
    moves = 20;
    goals = [{ type: 'reachLevel', level: 2, count: 1 }];
  } else if (id === 2) {
    place(board, [
      [1, 1, 1],
      [1, 2, 1],
      [2, 1, 1],
      [2, 2, 1],
      [3, 3, 2],
      [3, 4, 2],
    ]);
    moves = 18;
    goals = [{ type: 'reachLevel', level: 3, count: 1 }];
  } else if (id === 3) {
    place(board, [
      [0, 0, 1],
      [0, 1, 1],
      [1, 0, 1],
      [1, 1, 1],
      [2, 2, 2],
      [2, 3, 2],
      [4, 4, 2],
      [4, 5, 2],
    ]);
    moves = 16;
    goals = [{ type: 'reachLevel', level: 3, count: 1 }];
  } else if (id === 4) {
    place(board, [
      [2, 1, 1],
      [2, 2, 1],
      [2, 3, 1],
      [2, 4, 1],
      [3, 1, 2],
      [3, 2, 2],
      [4, 3, 2],
      [4, 4, 2],
    ]);
    moves = 20;
    goals = [{ type: 'reachLevel', level: 4, count: 1 }];
  } else if (id === 5) {
    place(board, [
      [1, 1, 1],
      [1, 2, 1],
      [1, 3, 2],
      [1, 4, 2],
      [3, 1, 2],
      [3, 2, 2],
      [3, 3, 3],
      [3, 4, 3],
      [5, 2, 1],
      [5, 3, 1],
    ]);
    board[2][2] = { obstacle: true };
    board[2][3] = { obstacle: true };
    moves = 22;
    goals = [{ type: 'reachLevel', level: 4, count: 1 }];
  } else {
    const seed = id * 17;
    const count = 8 + (id % 5);
    for (let i = 0; i < count; i++) {
      const r = (seed + i * 3) % 6;
      const c = (seed + i * 5) % 6;
      const lv = 1 + ((seed + i) % Math.min(3, 1 + Math.floor(id / 8)));
      if (!board[r][c]) board[r][c] = { level: lv };
    }
    if (id % 4 === 0) {
      const r1 = id % 6;
      const c1 = (id * 2) % 6;
      const r2 = (id + 1) % 6;
      const c2 = (id * 3) % 6;
      if (!board[r1][c1]) board[r1][c1] = { obstacle: true };
      if (!board[r2][c2]) board[r2][c2] = { obstacle: true };
    }
    const targetLevel = Math.min(8, 3 + Math.floor((id - 6) / 3));
    moves = 12 + (id % 7);
    goals = [{ type: 'reachLevel', level: targetLevel, count: 1 }];
    if (id % 5 === 0 && board.some((row) => row.some((c) => c && c.obstacle))) {
      goals.push({ type: 'clearObstacles', count: 1 });
    }
  }
  const maxRevives = id <= 10 ? 2 : 1;
  const reviveMode = id % 2 === 0 ? 'clearCells' : 'addMoves';
  const reviveValue = reviveMode === 'addMoves' ? 5 : 2;
  levels.push({ id, moves, maxRevives, reviveMode, reviveValue, board, goals });
}

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ levels }, null, 2));
console.log('wrote', levels.length, out);
