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
    if (board[p.r][p.c] !== null) throw new Error('daily overlap');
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
  throw new Error('daily no free cell');
}

export type DailyMeta = {
  title: string;
  blurb: string;
  mode: number;
};

/** 今日挑战文案（与关卡生成同种子） */
export function describeDaily(dateKey: string): DailyMeta {
  const mode = hashStr(dateKey) % 4;
  if (mode === 0) {
    return { title: '今日·连击冲分', blurb: '限步刷分，连击更香', mode };
  }
  if (mode === 1) {
    return { title: '今日·高阶合成', blurb: '步数紧，合出指定高等阶', mode };
  }
  if (mode === 2) {
    return { title: '今日·开局拥挤', blurb: '盘面更挤，先理顺再冲目标', mode };
  }
  return { title: '今日·双倍刷子', blurb: '每步刷两只，小心堵死', mode };
}

/**
 * 按日期生成独立每日关（id=0，不进主线进度）。
 * 四种轮换模式，盘面/目标随日期变。
 */
export function buildDailyLevel(dateKey: string): LevelDef {
  const seed = hashStr(`daily:${dateKey}`);
  const rng = mulberry32(seed);
  const meta = describeDaily(dateKey);
  const used = new Set<string>();
  const board = emptyBoard();
  let goals: Goal[];
  let moves: number;
  let spawnPerPlay = 1;
  let spawnLv2Chance = 0.12;
  const pets: { r: number; c: number; level: PetLevel }[] = [];

  if (meta.mode === 0) {
    // 冲分：几只低阶，目标分数
    for (let i = 0; i < 4; i++) {
      const p = pickPos(rng, used);
      pets.push({ ...p, level: (rng() < 0.35 ? 2 : 1) as PetLevel });
    }
    const score = 220 + Math.floor(rng() * 160);
    goals = [{ type: 'score', count: score }];
    moves = 22 + Math.floor(rng() * 6);
    spawnLv2Chance = 0.15;
  } else if (meta.mode === 1) {
    // 高阶：给一对中阶，冲 Lv5/6
    const target = (rng() < 0.45 ? 6 : 5) as PetLevel;
    for (let i = 0; i < 2; i++) {
      const p = pickPos(rng, used);
      pets.push({ ...p, level: 3 });
    }
    for (let i = 0; i < 3; i++) {
      const p = pickPos(rng, used);
      pets.push({ ...p, level: 1 });
    }
    goals = [{ type: 'reachLevel', level: target, count: 1 }];
    moves = 26 + Math.floor(rng() * 6);
    spawnLv2Chance = 0.18;
  } else if (meta.mode === 2) {
    // 拥挤开局
    for (let i = 0; i < 8; i++) {
      const p = pickPos(rng, used);
      pets.push({ ...p, level: (rng() < 0.25 ? 2 : 1) as PetLevel });
    }
    goals = [{ type: 'reachLevel', level: 4, count: 1 }];
    moves = 24 + Math.floor(rng() * 5);
    spawnPerPlay = 1;
    spawnLv2Chance = 0.1;
  } else {
    // 双刷压力
    for (let i = 0; i < 3; i++) {
      const p = pickPos(rng, used);
      pets.push({ ...p, level: 2 });
    }
    for (let i = 0; i < 2; i++) {
      const p = pickPos(rng, used);
      pets.push({ ...p, level: 1 });
    }
    goals = [{ type: 'reachLevel', level: 5, count: 1 }];
    moves = 28 + Math.floor(rng() * 5);
    spawnPerPlay = 2;
    spawnLv2Chance = 0.16;
  }

  place(board, pets);

  return {
    id: 0,
    moves,
    maxRevives: 1,
    reviveMode: 'addMoves',
    reviveValue: 5,
    board,
    goals,
    spawnPerPlay,
    spawnLv2Chance,
  };
}
