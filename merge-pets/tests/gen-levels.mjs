/**
 * 关卡递进：前 5 教程 → 入门刷子 → 障碍 → 中盘 → 冲分变奏 → 高压 → 终局
 * node tests/gen-levels.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(__dirname, '../assets/resources/levels/levels.json');
const N = 6;

function empty() {
  return Array.from({ length: N }, () => Array.from({ length: N }, () => null));
}

function cloneBoard(b) {
  return b.map((row) => row.map((c) => (c == null ? null : { ...c })));
}

function build(pets, obs = []) {
  const board = empty();
  for (const [r, c] of obs) board[r][c] = { obstacle: true };
  for (const [r, c, lv] of pets) {
    if (board[r][c]) throw new Error(`overlap ${r},${c}`);
    board[r][c] = { level: lv };
  }
  return board;
}

function massOf(board) {
  let m = 0;
  for (const row of board) {
    for (const c of row) {
      if (c && 'level' in c) m += 2 ** (c.level - 1);
    }
  }
  return m;
}

function needMass(level, count) {
  return count * 2 ** (level - 1);
}

function hasPlay(board) {
  const dirs = [
    [0, 1],
    [1, 0],
    [0, -1],
    [-1, 0],
  ];
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const a = board[r][c];
      if (!a || !('level' in a)) continue;
      for (const [dr, dc] of dirs) {
        const r2 = r + dr;
        const c2 = c + dc;
        if (r2 < 0 || c2 < 0 || r2 >= N || c2 >= N) continue;
        const b = board[r2][c2];
        if (b === null) return true;
        if (b && 'level' in b && b.level === a.level && a.level < 8) return true;
      }
    }
  }
  return false;
}

function L(id, pets, opts = {}) {
  const {
    obs = [],
    moves = 40,
    goals,
    maxRevives = 2,
    reviveMode = 'addMoves',
    reviveValue = 6,
    spawnPerPlay = 1,
    spawnLv2Chance = 0.1,
  } = opts;
  const board = build(pets, obs);
  const def = {
    id,
    moves,
    maxRevives,
    reviveMode,
    reviveValue,
    board,
    goals,
    spawnPerPlay,
    spawnLv2Chance,
  };
  if (!hasPlay(def.board)) throw new Error(`L${id} no opening play`);
  for (const g of def.goals) {
    if (g.type === 'reachLevel') {
      const need = needMass(g.level, g.count);
      const have = massOf(def.board);
      if (have < Math.ceil(need * 0.35) && spawnPerPlay === 0) {
        throw new Error(`L${id} mass too low without spawn`);
      }
    }
  }
  return def;
}

const levels = [
  // —— 1～5 教程：每种只教一件事 ——
  // 1 相邻合成 → Lv2
  L(1, [[2, 2, 1], [2, 3, 1]], {
    moves: 6,
    goals: [{ type: 'reachLevel', level: 2, count: 1 }],
    spawnPerPlay: 0,
    spawnLv2Chance: 0,
  }),
  // 2 多步升阶：四个 1 → Lv3
  L(2, [[2, 1, 1], [2, 2, 1], [3, 3, 1], [3, 4, 1]], {
    moves: 20,
    goals: [{ type: 'reachLevel', level: 3, count: 1 }],
    spawnPerPlay: 0,
    spawnLv2Chance: 0,
  }),
  // 3 拖空位整理：两对不相邻的 1，先靠近再合成
  L(3, [[1, 1, 1], [1, 4, 1], [4, 1, 1], [4, 4, 1]], {
    moves: 28,
    goals: [{ type: 'reachLevel', level: 3, count: 1 }],
    spawnPerPlay: 0,
    spawnLv2Chance: 0,
  }),
  // 4 第一次刷子（每步 +1）
  L(4, [[2, 2, 1], [2, 3, 1], [3, 2, 1]], {
    moves: 32,
    goals: [{ type: 'reachLevel', level: 3, count: 1 }],
    spawnPerPlay: 1,
    spawnLv2Chance: 0,
  }),
  // 5 刷子下冲 Lv4
  L(5, [[2, 2, 1], [2, 3, 1], [3, 3, 2]], {
    moves: 40,
    goals: [{ type: 'reachLevel', level: 4, count: 1 }],
    spawnPerPlay: 1,
    spawnLv2Chance: 0,
  }),

  // —— 6～8 入门：稳定刷 + Lv4 ——
  L(6, [[1, 2, 1], [1, 3, 1], [4, 2, 1], [4, 3, 1]], {
    moves: 42,
    goals: [{ type: 'reachLevel', level: 4, count: 1 }],
    spawnPerPlay: 1,
    spawnLv2Chance: 0.05,
  }),
  L(7, [[2, 1, 2], [2, 2, 1], [2, 4, 1]], {
    moves: 44,
    goals: [{ type: 'reachLevel', level: 4, count: 1 }],
    spawnPerPlay: 1,
    spawnLv2Chance: 0.08,
  }),
  L(8, [[0, 0, 1], [0, 1, 1], [5, 4, 1], [5, 5, 1]], {
    moves: 46,
    goals: [{ type: 'reachLevel', level: 4, count: 1 }],
    spawnPerPlay: 1,
    spawnLv2Chance: 0.1,
  }),

  // —— 9～12 障碍：Lv4 → Lv5 ——
  L(9, [[0, 0, 1], [0, 1, 1], [5, 4, 1], [5, 5, 1]], {
    obs: [[2, 2], [2, 3]],
    moves: 48,
    goals: [{ type: 'reachLevel', level: 4, count: 1 }],
    spawnPerPlay: 1,
    spawnLv2Chance: 0.08,
    reviveMode: 'clearCells',
    reviveValue: 2,
  }),
  L(10, [[0, 2, 2], [0, 3, 1], [5, 2, 1], [5, 3, 1]], {
    obs: [[2, 1], [2, 4], [3, 1], [3, 4]],
    moves: 50,
    goals: [{ type: 'reachLevel', level: 4, count: 1 }],
    spawnPerPlay: 1,
    spawnLv2Chance: 0.1,
  }),
  L(11, [[1, 0, 1], [1, 5, 1], [4, 0, 2], [4, 5, 2]], {
    obs: [[2, 2], [2, 3], [3, 2]],
    moves: 52,
    goals: [{ type: 'reachLevel', level: 5, count: 1 }],
    spawnPerPlay: 1,
    spawnLv2Chance: 0.12,
    reviveMode: 'clearCells',
    reviveValue: 2,
  }),
  L(12, [[0, 0, 2], [0, 5, 2], [5, 0, 1], [5, 5, 1]], {
    obs: [[2, 0], [2, 5], [3, 2], [3, 3]],
    moves: 54,
    goals: [{ type: 'reachLevel', level: 5, count: 1 }],
    spawnPerPlay: 1,
    spawnLv2Chance: 0.12,
  }),

  // —— 13～15 中盘 Lv5（先巩固合成，再冲分）——
  L(13, [[1, 1, 2], [1, 2, 2], [4, 3, 1], [4, 4, 1]], {
    moves: 55,
    goals: [{ type: 'reachLevel', level: 5, count: 1 }],
    spawnPerPlay: 1,
    spawnLv2Chance: 0.12,
  }),
  L(14, [[0, 1, 1], [0, 2, 1], [3, 3, 3]], {
    moves: 56,
    goals: [{ type: 'reachLevel', level: 5, count: 1 }],
    spawnPerPlay: 1,
    spawnLv2Chance: 0.15,
  }),
  L(15, [[2, 1, 2], [2, 3, 2], [4, 4, 1]], {
    obs: [[3, 2]],
    moves: 58,
    goals: [{ type: 'reachLevel', level: 5, count: 2 }],
    spawnPerPlay: 1,
    spawnLv2Chance: 0.15,
  }),

  // —— 16～17 变奏：学会连击冲分 ——
  L(16, [[2, 2, 1], [2, 3, 1], [3, 2, 1]], {
    moves: 40,
    goals: [{ type: 'score', count: 200 }],
    spawnPerPlay: 1,
    spawnLv2Chance: 0.12,
  }),
  L(17, [[2, 1, 1], [2, 2, 1], [2, 4, 2]], {
    moves: 48,
    goals: [{ type: 'score', count: 360 }],
    spawnPerPlay: 1,
    spawnLv2Chance: 0.15,
    maxRevives: 1,
  }),

  // —— 18～22 高压：Lv6 + 双刷/障碍 ——
  L(18, [[0, 0, 1], [0, 1, 1], [5, 5, 3]], {
    moves: 58,
    goals: [{ type: 'reachLevel', level: 6, count: 1 }],
    spawnPerPlay: 1,
    spawnLv2Chance: 0.18,
    maxRevives: 1,
    reviveValue: 8,
  }),
  L(19, [[1, 2, 2], [1, 3, 2], [4, 2, 1]], {
    moves: 55,
    goals: [{ type: 'reachLevel', level: 6, count: 1 }],
    spawnPerPlay: 1,
    spawnLv2Chance: 0.2,
    maxRevives: 1,
  }),
  L(20, [[2, 2, 3], [2, 3, 3]], {
    moves: 52,
    goals: [{ type: 'reachLevel', level: 6, count: 1 }],
    spawnPerPlay: 1,
    spawnLv2Chance: 0.2,
    maxRevives: 1,
  }),
  L(21, [[1, 2, 1], [1, 3, 1], [4, 2, 1]], {
    moves: 48,
    goals: [{ type: 'reachLevel', level: 6, count: 1 }],
    spawnPerPlay: 2,
    spawnLv2Chance: 0.15,
    maxRevives: 1,
    reviveValue: 8,
  }),
  L(22, [[0, 0, 2], [0, 1, 2], [5, 4, 2], [5, 5, 2]], {
    obs: [[2, 2], [2, 3]],
    moves: 55,
    goals: [{ type: 'reachLevel', level: 6, count: 1 }],
    spawnPerPlay: 1,
    spawnLv2Chance: 0.22,
    maxRevives: 1,
    reviveMode: 'clearCells',
    reviveValue: 2,
  }),

  // —— 23～25 终局 Lv6～7 ——
  L(23, [[2, 2, 4], [2, 3, 4]], {
    moves: 50,
    goals: [{ type: 'reachLevel', level: 6, count: 1 }],
    spawnPerPlay: 1,
    spawnLv2Chance: 0.22,
    maxRevives: 1,
  }),
  L(24, [[1, 1, 3], [1, 2, 3], [4, 3, 2]], {
    moves: 58,
    goals: [{ type: 'reachLevel', level: 7, count: 1 }],
    spawnPerPlay: 1,
    spawnLv2Chance: 0.25,
    maxRevives: 1,
    reviveValue: 10,
  }),
  L(25, [[2, 1, 4], [2, 2, 4], [4, 4, 3]], {
    obs: [[0, 3], [3, 0]],
    moves: 60,
    goals: [{ type: 'reachLevel', level: 7, count: 1 }],
    spawnPerPlay: 1,
    spawnLv2Chance: 0.28,
    maxRevives: 1,
    reviveMode: 'addMoves',
    reviveValue: 10,
  }),
];

if (levels.length !== 25) throw new Error(`expected 25 got ${levels.length}`);

const payload = { levels: levels.map((l) => ({ ...l, board: cloneBoard(l.board) })) };
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(payload, null, 2));
console.log('wrote', payload.levels.length, out);
for (const l of payload.levels) {
  const g = l.goals
    .map((x) =>
      x.type === 'reachLevel'
        ? `Lv${x.level}x${x.count}`
        : x.type === 'score'
          ? `score${x.count}`
          : `obs${x.count}`,
    )
    .join('+');
  console.log(
    `#${l.id} moves=${l.moves} spawn=${l.spawnPerPlay}/${l.spawnLv2Chance} goal=${g}`,
  );
}
