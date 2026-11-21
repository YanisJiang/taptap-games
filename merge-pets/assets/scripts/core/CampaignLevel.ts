import { GameConfig } from '../config/GameConfig';
import type { Cell, Goal, LevelDef, PetLevel } from './Types';

const N = GameConfig.BOARD_SIZE;

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function emptyBoard(): Cell[][] {
  return Array.from({ length: N }, () => Array.from({ length: N }, () => null));
}

function place(
  board: Cell[][],
  pets: { r: number; c: number; level: PetLevel }[],
): void {
  for (const p of pets) {
    if (board[p.r][p.c] !== null) throw new Error('campaign overlap');
    board[p.r][p.c] = { level: p.level };
  }
}

function pickPos(rng: () => number, used: Set<string>): { r: number; c: number } {
  for (let i = 0; i < 80; i++) {
    const r = Math.floor(rng() * N);
    const c = Math.floor(rng() * N);
    const k = `${r},${c}`;
    if (!used.has(k)) {
      used.add(k);
      return { r, c };
    }
  }
  throw new Error('campaign no free cell');
}

/** 开局至少有一手：相邻同阶可合，或邻空可拖 */
export function hasOpeningPlay(board: Cell[][]): boolean {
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

function clampPet(n: number): PetLevel {
  return Math.max(1, Math.min(8, Math.floor(n))) as PetLevel;
}

/**
 * 主线程序关（id ≥ curated+1）。
 * 种子固定；四种模式轮换；难度随 id 缓升；每 5 关 boss。
 */
export function buildCampaignLevel(id: number): LevelDef {
  if (!Number.isInteger(id) || id < 1) throw new Error(`bad campaign id ${id}`);

  const seed = hashStr(`campaign:${id}`);
  const rng = mulberry32(seed);
  const mode = id % 4;
  const boss = id % 5 === 0;
  /** 相对精调末的进度；41 → 1 */
  const t = Math.max(1, id - 40);
  const pressure = Math.min(1, (t - 1) / 80);

  const used = new Set<string>();
  const board = emptyBoard();
  const pets: { r: number; c: number; level: PetLevel }[] = [];
  let goals: Goal[];
  let moves: number;
  let spawnPerPlay = 1;
  let spawnLv2Chance = 0.14 + pressure * 0.12;
  let maxRevives = boss ? 1 : pressure > 0.55 ? 1 : 2;
  let reviveValue = boss ? 8 : 6;

  if (mode === 0) {
    // 冲分
    const n = 3 + Math.floor(pressure * 3);
    for (let i = 0; i < n; i++) {
      const p = pickPos(rng, used);
      pets.push({ ...p, level: (rng() < 0.3 + pressure * 0.2 ? 2 : 1) as PetLevel });
    }
    const score = Math.floor(280 + pressure * 420 + rng() * 80);
    goals = [{ type: 'score', count: score }];
    moves = Math.max(18, Math.floor(26 - pressure * 6 + rng() * 4));
    spawnLv2Chance = 0.16 + pressure * 0.1;
  } else if (mode === 1) {
    // 高阶合成
    const target = clampPet(5 + Math.floor(pressure * 2.2) + (rng() < 0.35 ? 1 : 0));
    const mid = clampPet(Math.max(2, target - 3));
    for (let i = 0; i < 2; i++) {
      const p = pickPos(rng, used);
      pets.push({ ...p, level: mid });
    }
    for (let i = 0; i < 2 + Math.floor(pressure * 2); i++) {
      const p = pickPos(rng, used);
      pets.push({ ...p, level: 1 });
    }
    goals = [{ type: 'reachLevel', level: target, count: 1 }];
    moves = Math.max(22, Math.floor(30 - pressure * 5 + rng() * 5));
    spawnLv2Chance = 0.18 + pressure * 0.1;
  } else if (mode === 2) {
    // 拥挤
    const n = 7 + Math.floor(pressure * 4);
    for (let i = 0; i < n; i++) {
      const p = pickPos(rng, used);
      pets.push({ ...p, level: (rng() < 0.28 ? 2 : 1) as PetLevel });
    }
    const target = clampPet(4 + Math.floor(pressure * 2));
    goals = [{ type: 'reachLevel', level: target, count: pressure > 0.7 ? 2 : 1 }];
    moves = Math.max(20, Math.floor(28 - pressure * 6 + rng() * 4));
    spawnLv2Chance = 0.1 + pressure * 0.08;
  } else {
    // 双刷
    for (let i = 0; i < 2 + Math.floor(pressure); i++) {
      const p = pickPos(rng, used);
      pets.push({ ...p, level: 2 });
    }
    for (let i = 0; i < 2; i++) {
      const p = pickPos(rng, used);
      pets.push({ ...p, level: 1 });
    }
    const target = clampPet(5 + Math.floor(pressure * 2));
    goals = [{ type: 'reachLevel', level: target, count: 1 }];
    moves = Math.max(24, Math.floor(32 - pressure * 4 + rng() * 4));
    spawnPerPlay = 2;
    spawnLv2Chance = 0.16 + pressure * 0.1;
  }

  if (boss) {
    moves = Math.max(16, moves - 2);
    spawnLv2Chance = Math.min(0.35, spawnLv2Chance + 0.04);
  }

  place(board, pets);

  if (!hasOpeningPlay(board)) {
    // 强制一对相邻 Lv1，保证能拖合
    outer: for (let r = 0; r < N; r++) {
      for (let c = 0; c < N - 1; c++) {
        if (board[r][c] === null && board[r][c + 1] === null) {
          board[r][c] = { level: 1 };
          board[r][c + 1] = { level: 1 };
          break outer;
        }
      }
    }
  }

  return {
    id,
    moves,
    maxRevives,
    reviveMode: 'addMoves',
    reviveValue,
    board,
    goals,
    spawnPerPlay,
    spawnLv2Chance,
    ...(boss ? { boss: true } : {}),
  };
}
