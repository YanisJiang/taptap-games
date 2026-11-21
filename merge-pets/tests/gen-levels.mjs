/**
 * 按类型手搓/半生成 25 关，保证：材料够、开局可动、盘面差异大。
 * 运行：node tests/gen-levels.mjs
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

/** cells: [r,c,level]  obs: [r,c] */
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

function assertLevel(def) {
  const errs = [];
  if (!hasPlay(def.board)) errs.push(`L${def.id} no opening move/merge`);
  for (const g of def.goals) {
    if (g.type === 'reachLevel') {
      const need = needMass(g.level, g.count);
      const have = massOf(def.board);
      if (have < need) errs.push(`L${def.id} mass ${have}<${need} for Lv${g.level}x${g.count}`);
    }
  }
  if (errs.length) throw new Error(errs.join('; '));
}

function L(id, pets, opts = {}) {
  const {
    obs = [],
    moves = 20,
    goals,
    maxRevives = 2,
    reviveMode = 'addMoves',
    reviveValue = 5,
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
  };
  assertLevel(def);
  return def;
}

/** —— 1～5 教程：已相邻，教合成 —— */
const levels = [
  L(1, [
    [2, 2, 1],
    [2, 3, 1],
  ], {
    moves: 12,
    goals: [{ type: 'reachLevel', level: 2, count: 1 }],
  }),
  L(2, [
    [1, 1, 1],
    [1, 2, 1],
    [3, 3, 2],
    [3, 4, 2],
  ], {
    moves: 16,
    goals: [{ type: 'reachLevel', level: 3, count: 1 }],
  }),
  L(3, [
    [0, 0, 1],
    [0, 1, 1],
    [1, 0, 1],
    [1, 1, 1],
    [4, 4, 2],
    [4, 5, 2],
  ], {
    moves: 18,
    goals: [{ type: 'reachLevel', level: 3, count: 1 }],
  }),
  L(4, [
    [2, 1, 1],
    [2, 2, 1],
    [2, 3, 2],
    [2, 4, 2],
    [4, 2, 2],
    [4, 3, 2],
  ], {
    moves: 20,
    goals: [{ type: 'reachLevel', level: 4, count: 1 }],
  }),
  L(5, [
    [1, 1, 1],
    [1, 2, 1],
    [1, 3, 1],
    [1, 4, 1],
    [3, 2, 3],
    [3, 3, 3],
  ], {
    moves: 22,
    goals: [{ type: 'reachLevel', level: 4, count: 1 }],
  }),

  /** —— 6～10 拼图挪位：同阶隔开 —— */
  L(6, [
    [1, 1, 1],
    [1, 3, 1],
    [3, 2, 1],
    [3, 4, 1],
  ], {
    moves: 24,
    goals: [{ type: 'reachLevel', level: 3, count: 1 }],
  }),
  L(7, [
    [0, 0, 2],
    [0, 2, 2],
    [2, 5, 2],
    [4, 0, 1],
    [5, 0, 1],
  ], {
    moves: 22,
    goals: [{ type: 'reachLevel', level: 3, count: 1 }],
  }),
  L(8, [
    [0, 1, 2],
    [0, 4, 2],
    [2, 0, 1],
    [2, 2, 1],
    [2, 5, 1],
    [5, 3, 1],
  ], {
    moves: 26,
    goals: [{ type: 'reachLevel', level: 3, count: 1 }],
  }),
  L(9, [
    [1, 0, 3],
    [1, 5, 3],
    [4, 1, 2],
    [4, 3, 2],
    [5, 5, 1],
    [5, 4, 1],
  ], {
    moves: 28,
    goals: [{ type: 'reachLevel', level: 4, count: 1 }],
  }),
  L(10, [
    [0, 0, 1],
    [0, 5, 1],
    [2, 2, 1],
    [2, 3, 1],
    [5, 0, 2],
    [5, 5, 2],
    [3, 5, 2],
  ], {
    moves: 30,
    goals: [{ type: 'reachLevel', level: 4, count: 1 }],
  }),

  /** —— 11～15 障碍迷宫 —— */
  L(
    11,
    [
      [0, 0, 1],
      [0, 1, 1],
      [5, 4, 1],
      [5, 5, 1],
    ],
    {
      obs: [
        [2, 2],
        [2, 3],
        [3, 2],
        [3, 3],
      ],
      moves: 28,
      goals: [{ type: 'reachLevel', level: 3, count: 1 }],
      reviveMode: 'clearCells',
      reviveValue: 2,
    },
  ),
  L(
    12,
    [
      [0, 2, 2],
      [0, 3, 2],
      [5, 2, 1],
      [5, 3, 1],
      [3, 0, 1],
      [3, 5, 1],
    ],
    {
      obs: [
        [1, 1],
        [1, 4],
        [4, 1],
        [4, 4],
        [2, 2],
      ],
      moves: 30,
      goals: [{ type: 'reachLevel', level: 3, count: 1 }],
      reviveMode: 'clearCells',
      reviveValue: 2,
      maxRevives: 2,
    },
  ),
  L(
    13,
    [
      [0, 0, 2],
      [1, 0, 2],
      [0, 5, 2],
      [1, 5, 2],
      [5, 2, 1],
      [5, 3, 1],
    ],
    {
      obs: [
        [2, 1],
        [2, 2],
        [2, 3],
        [2, 4],
        [3, 1],
        [3, 4],
      ],
      moves: 32,
      goals: [{ type: 'reachLevel', level: 4, count: 1 }],
      reviveMode: 'clearCells',
      reviveValue: 2,
    },
  ),
  L(
    14,
    [
      [1, 1, 3],
      [1, 4, 3],
      [4, 1, 2],
      [4, 2, 2],
      [4, 4, 1],
      [5, 4, 1],
    ],
    {
      obs: [
        [0, 2],
        [0, 3],
        [2, 0],
        [2, 5],
        [3, 3],
      ],
      moves: 30,
      goals: [{ type: 'reachLevel', level: 4, count: 1 }],
    },
  ),
  L(
    15,
    [
      [0, 0, 1],
      [0, 1, 1],
      [0, 4, 1],
      [0, 5, 1],
      [5, 0, 2],
      [5, 1, 2],
      [5, 4, 2],
      [5, 5, 2],
    ],
    {
      obs: [
        [2, 0],
        [2, 1],
        [2, 4],
        [2, 5],
        [3, 2],
        [3, 3],
      ],
      moves: 34,
      goals: [{ type: 'reachLevel', level: 4, count: 1 }],
      reviveMode: 'clearCells',
      reviveValue: 2,
    },
  ),

  /** —— 16～20 高压：更满、步数更紧 —— */
  L(16, [
    [0, 0, 1],
    [0, 1, 1],
    [0, 2, 2],
    [1, 0, 1],
    [1, 1, 2],
    [1, 2, 1],
    [2, 0, 2],
    [2, 1, 1],
    [2, 2, 2],
    [4, 4, 1],
    [4, 5, 1],
  ], {
    moves: 16,
    goals: [{ type: 'reachLevel', level: 4, count: 1 }],
    maxRevives: 1,
  }),
  L(17, [
    [0, 0, 2],
    [0, 1, 2],
    [0, 2, 1],
    [0, 3, 1],
    [1, 0, 1],
    [1, 1, 3],
    [1, 2, 3],
    [1, 3, 1],
    [2, 1, 2],
    [2, 2, 2],
    [5, 5, 1],
    [5, 4, 1],
  ], {
    moves: 18,
    goals: [{ type: 'reachLevel', level: 5, count: 1 }],
    maxRevives: 1,
  }),
  L(18, [
    [1, 1, 1],
    [1, 2, 1],
    [1, 3, 1],
    [1, 4, 1],
    [2, 1, 2],
    [2, 2, 2],
    [2, 3, 2],
    [2, 4, 2],
    [3, 2, 3],
    [3, 3, 3],
    [4, 0, 1],
    [5, 0, 1],
  ], {
    moves: 20,
    goals: [{ type: 'reachLevel', level: 5, count: 1 }],
    maxRevives: 1,
  }),
  L(
    19,
    [
      [0, 0, 2],
      [0, 1, 2],
      [0, 2, 2],
      [0, 3, 2],
      [1, 0, 1],
      [1, 1, 1],
      [1, 2, 3],
      [1, 3, 3],
      [2, 2, 1],
      [2, 3, 1],
      [4, 4, 4],
      [5, 4, 1],
      [5, 5, 1],
      [5, 3, 1],
      [4, 5, 1],
    ],
    {
      obs: [
        [3, 0],
        [3, 1],
      ],
      moves: 18,
      goals: [{ type: 'reachLevel', level: 5, count: 1 }],
      maxRevives: 1,
    },
  ),
  L(20, [
    [0, 0, 3],
    [0, 1, 3],
    [0, 2, 2],
    [0, 3, 2],
    [1, 0, 2],
    [1, 1, 2],
    [1, 2, 1],
    [1, 3, 1],
    [2, 0, 1],
    [2, 1, 1],
    [2, 2, 4],
    [3, 3, 1],
    [3, 4, 1],
    [3, 5, 1],
    [4, 3, 1],
  ], {
    moves: 16,
    goals: [{ type: 'reachLevel', level: 5, count: 1 }],
    maxRevives: 1,
    reviveMode: 'addMoves',
    reviveValue: 4,
  }),

  /** —— 21～25 高阶开局 —— */
  L(21, [
    [2, 2, 4],
    [2, 3, 4],
    [4, 1, 2],
    [4, 2, 2],
  ], {
    moves: 20,
    goals: [{ type: 'reachLevel', level: 5, count: 1 }],
  }),
  L(22, [
    [1, 1, 5],
    [1, 2, 5],
    [3, 3, 3],
    [3, 4, 3],
    [5, 0, 2],
    [5, 1, 2],
  ], {
    moves: 22,
    goals: [{ type: 'reachLevel', level: 6, count: 1 }],
  }),
  L(
    23,
    [
      [0, 0, 4],
      [0, 5, 4],
      [2, 2, 5],
      [2, 3, 5],
      [5, 2, 3],
      [5, 3, 3],
    ],
    {
      obs: [
        [1, 2],
        [1, 3],
      ],
      moves: 24,
      goals: [{ type: 'reachLevel', level: 6, count: 1 }],
    },
  ),
  L(24, [
    [1, 1, 6],
    [1, 2, 6],
    [3, 1, 4],
    [3, 2, 4],
    [4, 4, 3],
    [4, 5, 3],
    [5, 4, 2],
    [5, 5, 2],
  ], {
    moves: 24,
    goals: [{ type: 'reachLevel', level: 7, count: 1 }],
    maxRevives: 1,
  }),
  L(
    25,
    [
      [0, 0, 5],
      [0, 1, 5],
      [1, 0, 4],
      [1, 1, 4],
      [2, 4, 6],
      [2, 5, 6],
      [4, 2, 3],
      [4, 3, 3],
      [5, 5, 2],
      [5, 4, 2],
    ],
    {
      obs: [
        [3, 0],
        [3, 1],
        [3, 4],
      ],
      moves: 28,
      goals: [{ type: 'reachLevel', level: 7, count: 1 }],
      maxRevives: 1,
      reviveMode: 'clearCells',
      reviveValue: 2,
    },
  ),
];

if (levels.length !== 25) throw new Error(`expected 25 got ${levels.length}`);

// 深拷贝 board，避免引用共享
const payload = {
  levels: levels.map((l) => ({
    ...l,
    board: cloneBoard(l.board),
  })),
};

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(payload, null, 2));
console.log('wrote', payload.levels.length, 'varied levels ->', out);

// 打印每关指纹便于人工扫一眼差异
for (const l of payload.levels) {
  const pets = [];
  let obs = 0;
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const cell = l.board[r][c];
      if (!cell) continue;
      if (cell.obstacle) obs++;
      else pets.push(cell.level);
    }
  }
  pets.sort((a, b) => a - b);
  console.log(
    `#${l.id} moves=${l.moves} goals=${l.goals.map((g) => g.type + (g.level ?? '')).join('+')} pets=[${pets.join(',')}] obs=${obs}`,
  );
}
