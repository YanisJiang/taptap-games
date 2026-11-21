import type { Cell, Goal, LevelDef, PetLevel } from './Types';
import { GameConfig } from '../config/GameConfig';

export type MergeOk = { ok: true; kind: 'merge'; newLevel: PetLevel };
export type MoveOk = { ok: true; kind: 'move' };
export type PlayFail = { ok: false; reason: string };
export type MergeResult = MergeOk | PlayFail;
export type PlayResult = MergeOk | MoveOk | PlayFail;

function cloneCell(c: Cell): Cell {
  if (c === null) return null;
  if ('obstacle' in c) return { obstacle: true };
  return { level: c.level };
}

function isPet(c: Cell): c is { level: PetLevel } {
  return c !== null && 'level' in c;
}

function isObstacle(c: Cell): boolean {
  return c !== null && 'obstacle' in c;
}

export class Board {
  private cells: Cell[][];
  private movesLeft: number;
  private readonly movesTotal: number;
  private reviveUsed = 0;
  private readonly def: LevelDef;
  /** 本局已清除的障碍数量（用于 clearObstacles 目标） */
  private obstaclesCleared = 0;
  private readonly initialObstacleCount: number;

  constructor(def: LevelDef) {
    this.def = def;
    this.movesTotal = def.moves;
    this.movesLeft = def.moves;
    this.cells = def.board.map((row) => row.map(cloneCell));
    this.assertSize();
    this.initialObstacleCount = this.countObstacles();
  }

  private assertSize(): void {
    const n = GameConfig.BOARD_SIZE;
    if (this.cells.length !== n || this.cells.some((r) => r.length !== n)) {
      throw new Error(`Board must be ${n}x${n}`);
    }
  }

  getCell(r: number, c: number): Cell {
    return this.cells[r][c];
  }

  getMovesLeft(): number {
    return this.movesLeft;
  }

  getMovesTotal(): number {
    return this.movesTotal;
  }

  getReviveUsed(): number {
    return this.reviveUsed;
  }

  getObstaclesCleared(): number {
    return this.obstaclesCleared;
  }

  cloneBoard(): Cell[][] {
    return this.cells.map((row) => row.map(cloneCell));
  }

  countPetsAtLevel(level: PetLevel): number {
    let n = 0;
    for (const row of this.cells) {
      for (const cell of row) {
        if (isPet(cell) && cell.level === level) n++;
      }
    }
    return n;
  }

  countObstacles(): number {
    let n = 0;
    for (const row of this.cells) {
      for (const cell of row) {
        if (isObstacle(cell)) n++;
      }
    }
    return n;
  }

  private inBounds(r: number, c: number): boolean {
    const n = GameConfig.BOARD_SIZE;
    return r >= 0 && c >= 0 && r < n && c < n;
  }

  private isOrthoAdjacent(r1: number, c1: number, r2: number, c2: number): boolean {
    const dr = Math.abs(r1 - r2);
    const dc = Math.abs(c1 - c2);
    return dr + dc === 1;
  }

  canMerge(r1: number, c1: number, r2: number, c2: number): boolean {
    if (!this.inBounds(r1, c1) || !this.inBounds(r2, c2)) return false;
    if (!this.isOrthoAdjacent(r1, c1, r2, c2)) return false;
    const a = this.cells[r1][c1];
    const b = this.cells[r2][c2];
    if (!isPet(a) || !isPet(b)) return false;
    if (a.level !== b.level) return false;
    if (a.level >= GameConfig.MAX_PET_LEVEL) return false;
    return true;
  }

  /** 萌宠拖到相邻空格 */
  canMove(r1: number, c1: number, r2: number, c2: number): boolean {
    if (!this.inBounds(r1, c1) || !this.inBounds(r2, c2)) return false;
    if (!this.isOrthoAdjacent(r1, c1, r2, c2)) return false;
    const a = this.cells[r1][c1];
    const b = this.cells[r2][c2];
    return isPet(a) && b === null;
  }

  tryMerge(r1: number, c1: number, r2: number, c2: number): MergeResult {
    if (this.movesLeft <= 0) return { ok: false, reason: 'no_moves' };
    if (!this.canMerge(r1, c1, r2, c2)) return { ok: false, reason: 'illegal' };
    const a = this.cells[r1][c1] as { level: PetLevel };
    const newLevel = (a.level + 1) as PetLevel;
    this.cells[r1][c1] = null;
    this.cells[r2][c2] = { level: newLevel };
    this.movesLeft -= 1;
    return { ok: true, kind: 'merge', newLevel };
  }

  tryMove(r1: number, c1: number, r2: number, c2: number): PlayResult {
    if (this.movesLeft <= 0) return { ok: false, reason: 'no_moves' };
    if (!this.canMove(r1, c1, r2, c2)) return { ok: false, reason: 'illegal' };
    this.cells[r2][c2] = cloneCell(this.cells[r1][c1]);
    this.cells[r1][c1] = null;
    this.movesLeft -= 1;
    return { ok: true, kind: 'move' };
  }

  /** 合成优先，否则挪到空格；都非法则失败 */
  tryPlay(r1: number, c1: number, r2: number, c2: number): PlayResult {
    if (this.canMerge(r1, c1, r2, c2)) return this.tryMerge(r1, c1, r2, c2);
    if (this.canMove(r1, c1, r2, c2)) return this.tryMove(r1, c1, r2, c2);
    if (this.movesLeft <= 0) return { ok: false, reason: 'no_moves' };
    return { ok: false, reason: 'illegal' };
  }

  private goalsMet(): boolean {
    for (const g of this.def.goals) {
      if (!this.goalMet(g)) return false;
    }
    return this.def.goals.length > 0;
  }

  private goalMet(g: Goal): boolean {
    if (g.type === 'reachLevel') {
      return this.countPetsAtLevel(g.level) >= g.count;
    }
    return this.obstaclesCleared >= g.count;
  }

  isWon(): boolean {
    return this.goalsMet();
  }

  private forEachOrthoPair(fn: (r: number, c: number, r2: number, c2: number) => boolean): boolean {
    const n = GameConfig.BOARD_SIZE;
    const dirs = [
      [0, 1],
      [1, 0],
    ];
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        for (const [dr, dc] of dirs) {
          const r2 = r + dr;
          const c2 = c + dc;
          if (r2 < n && c2 < n && fn(r, c, r2, c2)) return true;
        }
      }
    }
    return false;
  }

  private hasAnyMerge(): boolean {
    return this.forEachOrthoPair((r, c, r2, c2) => this.canMerge(r, c, r2, c2));
  }

  private hasAnyMove(): boolean {
    return this.forEachOrthoPair((r, c, r2, c2) => this.canMove(r, c, r2, c2));
  }

  isLost(): boolean {
    if (this.isWon()) return false;
    if (this.movesLeft <= 0) return true;
    if (!this.hasAnyMerge() && !this.hasAnyMove()) return true;
    return false;
  }

  applyRevive(): { ok: boolean } {
    if (this.reviveUsed >= this.def.maxRevives) return { ok: false };
    if (this.def.reviveMode === 'addMoves') {
      this.movesLeft += this.def.reviveValue;
      this.reviveUsed += 1;
      return { ok: true };
    }
    // clearCells：清掉最多 reviveValue 个障碍；不足则清空格相邻占位——按 Spec 清格
    let left = this.def.reviveValue;
    const n = GameConfig.BOARD_SIZE;
    for (let r = 0; r < n && left > 0; r++) {
      for (let c = 0; c < n && left > 0; c++) {
        if (isObstacle(this.cells[r][c])) {
          this.cells[r][c] = null;
          this.obstaclesCleared += 1;
          left -= 1;
        }
      }
    }
    // 若障碍不足，再清空任意萌宠格腾空间（仍算复活生效）
    for (let r = 0; r < n && left > 0; r++) {
      for (let c = 0; c < n && left > 0; c++) {
        if (isPet(this.cells[r][c])) {
          this.cells[r][c] = null;
          left -= 1;
        }
      }
    }
    this.reviveUsed += 1;
    return { ok: true };
  }

  clearObstacleAt(r: number, c: number): boolean {
    if (!this.inBounds(r, c)) return false;
    if (!isObstacle(this.cells[r][c])) return false;
    this.cells[r][c] = null;
    this.obstaclesCleared += 1;
    return true;
  }
}
