import { GameConfig } from '../config/GameConfig';
import type { Cell, LevelDef } from './Types';

function emptyBoard(): Cell[][] {
  return Array.from({ length: GameConfig.BOARD_SIZE }, () =>
    Array.from({ length: GameConfig.BOARD_SIZE }, () => null),
  );
}

/** 无尽开局：撒若干 Lv1，留足空位可操作 */
export function buildEndlessLevel(rng: () => number = Math.random): LevelDef {
  const board = emptyBoard();
  const n = GameConfig.BOARD_SIZE;
  const slots: { r: number; c: number }[] = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) slots.push({ r, c });
  }
  for (let i = slots.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = slots[i];
    slots[i] = slots[j];
    slots[j] = t;
  }
  const place = Math.min(8, slots.length);
  for (let i = 0; i < place; i++) {
    const { r, c } = slots[i];
    board[r][c] = { level: 1 };
  }
  return {
    id: 0,
    endless: true,
    moves: 1_000_000,
    maxRevives: 0,
    reviveMode: 'addMoves',
    reviveValue: 0,
    board,
    goals: [],
    spawnPerPlay: 1,
    spawnLv2Chance: GameConfig.DEFAULT_SPAWN_LV2_CHANCE,
  };
}

/**
 * 无尽结算糖：步数 < MIN → 0；
 * 否则 floor(积分/DIV) + floor((步数-MIN)/STEP)
 */
export function calcEndlessCandy(score: number, moves: number): number {
  const min = GameConfig.ENDLESS_CANDY_MIN_MOVES;
  if (moves < min) return 0;
  const s = Math.max(0, Math.floor(score));
  const m = Math.max(0, Math.floor(moves));
  const fromScore = Math.floor(s / GameConfig.ENDLESS_CANDY_SCORE_DIV);
  const fromMoves = Math.floor((m - min) / GameConfig.ENDLESS_CANDY_MOVE_STEP);
  return Math.max(0, fromScore) + Math.max(0, fromMoves);
}
