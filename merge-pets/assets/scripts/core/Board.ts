import type { Cell, Goal, LevelDef, PetLevel } from './Types';
import { GameConfig } from '../config/GameConfig';

export type Pos = { r: number; c: number };

export type MergeOk = {
  ok: true;
  kind: 'merge';
  newLevel: PetLevel;
  path: Pos[];
  /** 无尽 8+8：两格清空，不升阶 */
  burst?: boolean;
};
export type MoveOk = { ok: true; kind: 'move'; path: Pos[] };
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

const DIRS: Pos[] = [
  { r: 0, c: 1 },
  { r: 1, c: 0 },
  { r: 0, c: -1 },
  { r: -1, c: 0 },
];

export class Board {
  private cells: Cell[][];
  private movesLeft: number;
  private readonly movesTotal: number;
  private reviveUsed = 0;
  private helpUsed = 0;
  private readonly def: LevelDef;
  private obstaclesCleared = 0;
  private readonly rng: () => number;
  private score = 0;
  private combo = 0;
  private movesUsed = 0;
  private spawnPerPlay: number;
  /** 无尽：当前刷档剩余成功操作次数（含本档已开始） */
  private endlessSpawnHoldLeft = 0;
  /** 无尽：空位不足以完成本次刷子 */
  private spawnBlocked = false;
  /** 最近一次刷子位置，供 UI 高亮 */
  lastSpawn: Pos | null = null;
  /** 本步得分，供 UI 飘字 */
  lastScoreGain = 0;

  constructor(def: LevelDef, rng: () => number = Math.random) {
    this.def = def;
    this.rng = rng;
    this.movesTotal = def.moves;
    this.movesLeft = def.moves;
    this.spawnPerPlay = def.spawnPerPlay ?? GameConfig.DEFAULT_SPAWN_PER_PLAY;
    if (def.endless) {
      this.endlessSpawnHoldLeft = Board.endlessHoldFor(this.spawnPerPlay);
    }
    this.cells = def.board.map((row) => row.map(cloneCell));
    this.assertSize();
  }

  /** 无尽刷档留存步数：1/2→NORMAL，-1/0→SPECIAL */
  private static endlessHoldFor(mode: number): number {
    return mode <= 0
      ? GameConfig.ENDLESS_SPAWN_HOLD_SPECIAL
      : GameConfig.ENDLESS_SPAWN_HOLD_NORMAL;
  }

  /** 无尽刷档下一档：1→2→-1→0→1… */
  private static nextEndlessSpawn(mode: number): number {
    if (mode === 1) return 2;
    if (mode === 2) return -1;
    if (mode === -1) return 0;
    return 1;
  }

  getScore(): number {
    return this.score;
  }

  getCombo(): number {
    return this.combo;
  }

  getMovesUsed(): number {
    return this.movesUsed;
  }

  getSpawnPerPlay(): number {
    return this.spawnPerPlay;
  }

  isEndless(): boolean {
    return !!this.def.endless;
  }

  isSpawnBlocked(): boolean {
    return this.spawnBlocked;
  }

  private allowMaxMerge(): boolean {
    return !!this.def.endless;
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

  getHelpUsed(): number {
    return this.helpUsed;
  }

  /** 局内广告加步；每关限 1 次 */
  applyHelpMoves(amount: number): { ok: boolean } {
    if (this.helpUsed >= 1) return { ok: false };
    if (amount <= 0) return { ok: false };
    this.movesLeft += amount;
    this.helpUsed += 1;
    return { ok: true };
  }

  /** 花糖果加步（不占广告求助次数） */
  addMoves(amount: number): void {
    if (amount > 0) this.movesLeft += amount;
  }

  /** 清掉最低阶的若干只（堵盘回旋） */
  clearLowestPets(count: number): { ok: boolean; cleared: number } {
    if (count <= 0) return { ok: false, cleared: 0 };
    const pets: { r: number; c: number; level: number }[] = [];
    const n = GameConfig.BOARD_SIZE;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const cell = this.cells[r][c];
        if (isPet(cell)) pets.push({ r, c, level: cell.level });
      }
    }
    if (!pets.length) return { ok: false, cleared: 0 };
    pets.sort((a, b) => a.level - b.level || a.r - b.r || a.c - b.c);
    const take = Math.min(count, pets.length);
    for (let i = 0; i < take; i++) {
      const p = pets[i];
      this.cells[p.r][p.c] = null;
    }
    return { ok: true, cleared: take };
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
    return Math.abs(r1 - r2) + Math.abs(c1 - c2) === 1;
  }

  private key(r: number, c: number): string {
    return `${r},${c}`;
  }

  /**
   * 从起点经空格走到终点（终点须为空）。
   * 起点有棋子时视为离开后腾空，路径含起点与终点。
   */
  findPathToEmpty(sr: number, sc: number, tr: number, tc: number): Pos[] | null {
    if (!this.inBounds(sr, sc) || !this.inBounds(tr, tc)) return null;
    if (!isPet(this.cells[sr][sc])) return null;
    if (this.cells[tr][tc] !== null) return null;
    if (sr === tr && sc === tc) return null;

    const n = GameConfig.BOARD_SIZE;
    const q: Pos[] = [{ r: sr, c: sc }];
    const prev = new Map<string, string | null>();
    prev.set(this.key(sr, sc), null);

    while (q.length) {
      const cur = q.shift()!;
      if (cur.r === tr && cur.c === tc) {
        return this.rebuildPath(prev, sr, sc, tr, tc);
      }
      for (const d of DIRS) {
        const nr = cur.r + d.r;
        const nc = cur.c + d.c;
        if (!this.inBounds(nr, nc)) continue;
        const k = this.key(nr, nc);
        if (prev.has(k)) continue;
        const cell = this.cells[nr][nc];
        // 可走：空格；或仍是起点（不会再进）
        if (cell !== null && !(nr === sr && nc === sc)) continue;
        prev.set(k, this.key(cur.r, cur.c));
        q.push({ r: nr, c: nc });
      }
    }
    return null;
  }

  private rebuildPath(
    prev: Map<string, string | null>,
    sr: number,
    sc: number,
    tr: number,
    tc: number,
  ): Pos[] {
    const path: Pos[] = [];
    let k: string | null = this.key(tr, tc);
    while (k) {
      const [r, c] = k.split(',').map(Number);
      path.push({ r, c });
      k = prev.get(k) ?? null;
    }
    path.reverse();
    if (path.length < 2 || path[0].r !== sr || path[0].c !== sc) return [];
    return path;
  }

  canMerge(r1: number, c1: number, r2: number, c2: number): boolean {
    if (!this.inBounds(r1, c1) || !this.inBounds(r2, c2)) return false;
    if (!this.isOrthoAdjacent(r1, c1, r2, c2)) return false;
    const a = this.cells[r1][c1];
    const b = this.cells[r2][c2];
    if (!isPet(a) || !isPet(b)) return false;
    if (a.level !== b.level) return false;
    if (a.level >= GameConfig.MAX_PET_LEVEL && !this.allowMaxMerge()) return false;
    return true;
  }

  /** 空格：存在经空格的路径即可（不限相邻） */
  canMove(r1: number, c1: number, r2: number, c2: number): boolean {
    const path = this.findPathToEmpty(r1, c1, r2, c2);
    return !!path && path.length >= 2;
  }

  /**
   * 同阶合成：已相邻，或能经空格走到目标旁的空格再合上。
   * 返回走近路径（最后一格为合成目标）。
   */
  findMergePath(r1: number, c1: number, r2: number, c2: number): Pos[] | null {
    if (!this.inBounds(r1, c1) || !this.inBounds(r2, c2)) return null;
    const a = this.cells[r1][c1];
    const b = this.cells[r2][c2];
    if (!isPet(a) || !isPet(b)) return null;
    if (a.level !== b.level) return null;
    if (a.level >= GameConfig.MAX_PET_LEVEL && !this.allowMaxMerge()) return null;
    if (r1 === r2 && c1 === c2) return null;

    if (this.isOrthoAdjacent(r1, c1, r2, c2)) {
      return [
        { r: r1, c: c1 },
        { r: r2, c: c2 },
      ];
    }

    for (const d of DIRS) {
      const ar = r2 + d.r;
      const ac = c2 + d.c;
      if (!this.inBounds(ar, ac)) continue;
      if (this.cells[ar][ac] !== null) continue;
      const toApproach = this.findPathToEmpty(r1, c1, ar, ac);
      if (!toApproach || toApproach.length < 2) continue;
      return [...toApproach, { r: r2, c: c2 }];
    }
    return null;
  }

  tryMerge(r1: number, c1: number, r2: number, c2: number): MergeResult {
    if (this.movesLeft <= 0) return { ok: false, reason: 'no_moves' };
    const path = this.findMergePath(r1, c1, r2, c2);
    if (!path) return { ok: false, reason: 'illegal' };
    const a = this.cells[r1][c1] as { level: PetLevel };
    const burst = a.level >= GameConfig.MAX_PET_LEVEL && this.allowMaxMerge();
    this.cells[r1][c1] = null;
    if (burst) {
      this.cells[r2][c2] = null;
      this.movesLeft -= 1;
      return {
        ok: true,
        kind: 'merge',
        newLevel: GameConfig.MAX_PET_LEVEL,
        path,
        burst: true,
      };
    }
    const newLevel = (a.level + 1) as PetLevel;
    this.cells[r2][c2] = { level: newLevel };
    this.movesLeft -= 1;
    return { ok: true, kind: 'merge', newLevel, path };
  }

  tryMove(r1: number, c1: number, r2: number, c2: number): PlayResult {
    if (this.movesLeft <= 0) return { ok: false, reason: 'no_moves' };
    const path = this.findPathToEmpty(r1, c1, r2, c2);
    if (!path || path.length < 2) return { ok: false, reason: 'illegal' };
    this.cells[r2][c2] = cloneCell(this.cells[r1][c1]);
    this.cells[r1][c1] = null;
    this.movesLeft -= 1;
    return { ok: true, kind: 'move', path };
  }

  /** 一笔拖到位：合成或经空格移动，成功整次只扣 1 步；未过关则刷子 */
  tryPlay(r1: number, c1: number, r2: number, c2: number): PlayResult {
    if (this.movesLeft <= 0) return { ok: false, reason: 'no_moves' };
    if (r1 === r2 && c1 === c2) return { ok: false, reason: 'illegal' };

    this.lastSpawn = null;
    this.lastScoreGain = 0;
    let result: PlayResult;
    const mergePath = this.findMergePath(r1, c1, r2, c2);
    if (mergePath) result = this.tryMerge(r1, c1, r2, c2);
    else if (this.cells[r2][c2] === null) result = this.tryMove(r1, c1, r2, c2);
    else return { ok: false, reason: 'illegal' };

    if (result.ok) {
      this.movesUsed += 1;
      this.applyScore(result);
      if (!this.isWon()) this.spawnAfterPlay();
      if (this.def.endless) this.maybeToggleEndlessSpawn();
    }
    return result;
  }

  private maybeToggleEndlessSpawn(): void {
    if (this.endlessSpawnHoldLeft <= 0) {
      this.endlessSpawnHoldLeft = Board.endlessHoldFor(this.spawnPerPlay);
    }
    this.endlessSpawnHoldLeft -= 1;
    if (this.endlessSpawnHoldLeft > 0) return;
    this.spawnPerPlay = Board.nextEndlessSpawn(this.spawnPerPlay);
    this.endlessSpawnHoldLeft = Board.endlessHoldFor(this.spawnPerPlay);
  }

  private applyScore(result: PlayResult) {
    if (!result.ok) return;
    if (result.kind === 'merge') {
      this.combo += 1;
      if (result.burst) {
        this.lastScoreGain = GameConfig.ENDLESS_BURST_SCORE * this.combo;
      } else {
        this.lastScoreGain = 10 * result.newLevel * this.combo;
      }
      this.score += this.lastScoreGain;
    } else {
      this.combo = 0;
      this.lastScoreGain = 0;
    }
  }

  private emptyCells(): Pos[] {
    const out: Pos[] = [];
    const n = GameConfig.BOARD_SIZE;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (this.cells[r][c] === null) out.push({ r, c });
      }
    }
    return out;
  }

  private spawnLevel(): PetLevel {
    const chance =
      this.def.spawnLv2Chance ?? GameConfig.DEFAULT_SPAWN_LV2_CHANCE;
    if (chance > 0 && this.rng() < chance) return 2;
    return 1;
  }

  /** 操作成功后：刷子 / 无尽 -1 清最低 / 0 不刷 */
  spawnAfterPlay(): Pos | null {
    const count = this.spawnPerPlay;
    if (count === -1) {
      const cleared = this.clearRandomLowestPet();
      this.lastSpawn = cleared;
      return cleared;
    }
    if (count <= 0) {
      this.lastSpawn = null;
      return null;
    }
    const empties0 = this.emptyCells();
    if (this.def.endless && empties0.length < count) {
      // 空位不足以完成本次刷新 → 堵死结束（不部分刷）
      this.spawnBlocked = true;
      this.lastSpawn = null;
      return null;
    }
    let last: Pos | null = null;
    for (let i = 0; i < count; i++) {
      const empties = this.emptyCells();
      if (!empties.length) break;
      const pick = empties[Math.floor(this.rng() * empties.length)];
      this.cells[pick.r][pick.c] = { level: this.spawnLevel() };
      last = pick;
    }
    this.lastSpawn = last;
    return last;
  }

  /** 无尽 -1：在最低等级棋子中随机清 1 只；仅剩 1 只时不删 */
  private clearRandomLowestPet(): Pos | null {
    const pets: { r: number; c: number; level: number }[] = [];
    const n = GameConfig.BOARD_SIZE;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const cell = this.cells[r][c];
        if (isPet(cell)) pets.push({ r, c, level: cell.level });
      }
    }
    if (pets.length <= 1) return null;
    let minLv = pets[0].level;
    for (const p of pets) if (p.level < minLv) minLv = p.level;
    const lowest = pets.filter((p) => p.level === minLv);
    const pick = lowest[Math.floor(this.rng() * lowest.length)];
    this.cells[pick.r][pick.c] = null;
    return { r: pick.r, c: pick.c };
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
    if (g.type === 'score') {
      return this.score >= g.count;
    }
    return this.obstaclesCleared >= g.count;
  }

  isWon(): boolean {
    return this.goalsMet();
  }

  private hasAnyMerge(): boolean {
    const n = GameConfig.BOARD_SIZE;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (!isPet(this.cells[r][c])) continue;
        for (let r2 = 0; r2 < n; r2++) {
          for (let c2 = 0; c2 < n; c2++) {
            if (this.findMergePath(r, c, r2, c2)) return true;
          }
        }
      }
    }
    return false;
  }

  private hasAnyMove(): boolean {
    const n = GameConfig.BOARD_SIZE;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (!isPet(this.cells[r][c])) continue;
        for (let r2 = 0; r2 < n; r2++) {
          for (let c2 = 0; c2 < n; c2++) {
            if (this.canMove(r, c, r2, c2)) return true;
          }
        }
      }
    }
    return false;
  }

  isLost(): boolean {
    if (this.isWon()) return false;
    if (this.def.endless) {
      if (this.spawnBlocked) return true;
      if (!this.hasAnyMerge() && !this.hasAnyMove()) return true;
      return false;
    }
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
