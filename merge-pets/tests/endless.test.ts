import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Board } from '../assets/scripts/core/Board.ts';
import { buildEndlessLevel, calcEndlessCandy } from '../assets/scripts/core/EndlessLevel.ts';
import { GameConfig } from '../assets/scripts/config/GameConfig.ts';
import type { Cell, LevelDef } from '../assets/scripts/core/Types.ts';

function emptyBoard(): Cell[][] {
  return Array.from({ length: 6 }, () => Array.from({ length: 6 }, () => null));
}

function endlessDef(over: Partial<LevelDef> & { board: Cell[][] }): LevelDef {
  return {
    id: 0,
    endless: true,
    moves: 1_000_000,
    maxRevives: 0,
    reviveMode: 'addMoves',
    reviveValue: 0,
    goals: [],
    spawnPerPlay: 1,
    spawnLv2Chance: 0,
    ...over,
  };
}

/** 成功操作一步：优先邻格移动，否则尝试任意合法合成 */
function moveOnce(b: Board, step: number): void {
  const dirs = [
    { r: 0, c: 1 },
    { r: 1, c: 0 },
    { r: 0, c: -1 },
    { r: -1, c: 0 },
  ];
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 6; c++) {
      const cell = b.getCell(r, c);
      if (!cell || !('level' in cell)) continue;
      for (const d of dirs) {
        const tr = r + d.r;
        const tc = c + d.c;
        if (tr < 0 || tr >= 6 || tc < 0 || tc >= 6) continue;
        if (b.getCell(tr, tc) !== null) continue;
        const res = b.tryPlay(r, c, tr, tc);
        if (res.ok) return;
      }
    }
  }
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 6; c++) {
      const cell = b.getCell(r, c);
      if (!cell || !('level' in cell)) continue;
      for (let r2 = 0; r2 < 6; r2++) {
        for (let c2 = 0; c2 < 6; c2++) {
          if (r === r2 && c === c2) continue;
          const res = b.tryPlay(r, c, r2, c2);
          if (res.ok) return;
        }
      }
    }
  }
  assert.fail(`no legal play at step ${step}`);
}

describe('calcEndlessCandy', () => {
  it('returns 0 when moves below min', () => {
    assert.equal(calcEndlessCandy(9999, GameConfig.ENDLESS_CANDY_MIN_MOVES - 1), 0);
  });

  it('sums score and excess moves when moves >= min', () => {
    const min = GameConfig.ENDLESS_CANDY_MIN_MOVES;
    const score = 250;
    const moves = min + 25;
    const expect =
      Math.floor(score / GameConfig.ENDLESS_CANDY_SCORE_DIV) +
      Math.floor(25 / GameConfig.ENDLESS_CANDY_MOVE_STEP);
    assert.equal(calcEndlessCandy(score, moves), expect);
  });
});

describe('endless Board', () => {
  it('bursts lv8+lv8 and clears both cells', () => {
    const board = emptyBoard();
    board[0][0] = { level: 8 };
    board[0][1] = { level: 8 };
    const b = new Board(endlessDef({ board, spawnPerPlay: 0 }));
    const r = b.tryPlay(0, 0, 0, 1);
    assert.equal(r.ok, true);
    if (r.ok && r.kind === 'merge') {
      assert.equal(r.burst, true);
      assert.equal(r.newLevel, 8);
    }
    assert.equal(b.getCell(0, 0), null);
    assert.equal(b.getCell(0, 1), null);
    assert.ok(b.getScore() >= GameConfig.ENDLESS_BURST_SCORE);
  });

  it('normal board still rejects lv8 merge', () => {
    const board = emptyBoard();
    board[0][0] = { level: 8 };
    board[0][1] = { level: 8 };
    const b = new Board({
      id: 1,
      moves: 5,
      maxRevives: 0,
      reviveMode: 'addMoves',
      reviveValue: 0,
      board,
      goals: [{ type: 'score', count: 99999 }],
      spawnPerPlay: 0,
    });
    assert.equal(b.tryPlay(0, 0, 0, 1).ok, false);
  });

  it('marks lost when spawn needs 2 but only 1 empty after merge', () => {
    const board = emptyBoard();
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 6; c++) {
        board[r][c] = { level: 1 };
      }
    }
    // 满盘同阶相邻合成后空出 1 格，刷×2 → 堵死
    const b = new Board(endlessDef({ board, spawnPerPlay: 2 }));
    const r = b.tryPlay(0, 0, 0, 1);
    assert.equal(r.ok, true);
    assert.equal(b.isSpawnBlocked(), true);
    assert.equal(b.isLost(), true);
  });

  it('cycles spawn 1→2 after NORMAL hold plays', () => {
    const board = emptyBoard();
    board[5][0] = { level: 5 };
    const b = new Board(endlessDef({ board, spawnPerPlay: 1, spawnLv2Chance: 0 }));
    assert.equal(b.getSpawnPerPlay(), 1);
    const hold = GameConfig.ENDLESS_SPAWN_HOLD_NORMAL;
    for (let i = 0; i < hold - 1; i++) {
      moveOnce(b, i);
      assert.equal(b.getSpawnPerPlay(), 1);
    }
    moveOnce(b, hold - 1);
    assert.equal(b.getSpawnPerPlay(), 2);
  });

  it('cycles spawn 2→-1 after NORMAL hold plays', () => {
    const board = emptyBoard();
    board[5][0] = { level: 5 };
    const b = new Board(endlessDef({ board, spawnPerPlay: 2, spawnLv2Chance: 0 }));
    const hold = GameConfig.ENDLESS_SPAWN_HOLD_NORMAL;
    for (let i = 0; i < hold - 1; i++) {
      moveOnce(b, i);
      assert.equal(b.getSpawnPerPlay(), 2);
    }
    moveOnce(b, hold - 1);
    assert.equal(b.getSpawnPerPlay(), -1);
  });

  it('spawn -1 does not clear when only one pet left', () => {
    const board = emptyBoard();
    board[0][0] = { level: 1 };
    board[5][0] = { level: 5 };
    const b = new Board(endlessDef({ board, spawnPerPlay: -1, spawnLv2Chance: 0 }), () => 0);
    // 先清掉唯一 Lv1，盘上剩 Lv5
    assert.equal(b.tryPlay(5, 0, 5, 1).ok, true);
    assert.equal(b.getCell(0, 0), null);
    assert.ok(b.getCell(5, 1) && 'level' in (b.getCell(5, 1) as object));
    // 再操作：仅剩 1 只，-1 不得再删
    assert.equal(b.tryPlay(5, 1, 5, 0).ok, true);
    assert.ok(b.getCell(5, 0) && 'level' in (b.getCell(5, 0) as object));
    let pets = 0;
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 6; c++) {
        const cell = b.getCell(r, c);
        if (cell && 'level' in cell) pets++;
      }
    }
    assert.equal(pets, 1);
  });

  it('spawn -1 clears one random lowest pet and holds 5 plays', () => {
    const board = emptyBoard();
    // 角落堆 Lv1 供清除；右侧留一只 Lv5 来回走，避免无棋可动
    for (let c = 0; c < 5; c++) board[0][c] = { level: 1 };
    board[5][0] = { level: 5 };
    board[5][1] = null;
    const rng = () => 0;
    const b = new Board(endlessDef({ board, spawnPerPlay: -1, spawnLv2Chance: 0 }), rng);
    const countLv1 = () => {
      let n = 0;
      for (let c = 0; c < 5; c++) {
        const cell = b.getCell(0, c);
        if (cell && 'level' in cell && cell.level === 1) n++;
      }
      return n;
    };
    assert.equal(countLv1(), 5);
    assert.equal(b.tryPlay(5, 0, 5, 1).ok, true);
    assert.equal(countLv1(), 4);
    assert.equal(b.getSpawnPerPlay(), -1);
    // 已 1 步（棋在 5,1）；再 3 步仍 -1；第 5 步切到 0
    // 路径：1→0，0→1，1→0，再 0→1
    const shuttle = [
      [1, 0],
      [0, 1],
      [1, 0],
      [0, 1],
    ] as const;
    for (let i = 0; i < 3; i++) {
      const [fromC, toC] = shuttle[i];
      assert.equal(b.tryPlay(5, fromC, 5, toC).ok, true, `shuttle ${i}`);
      assert.equal(b.getSpawnPerPlay(), -1);
    }
    assert.equal(b.tryPlay(5, shuttle[3][0], 5, shuttle[3][1]).ok, true);
    assert.equal(b.getSpawnPerPlay(), 0);
    assert.equal(countLv1(), 0);
  });

  it('spawn 0 does not add pets and advances to 1 after 5 holds', () => {
    const board = emptyBoard();
    board[0][0] = { level: 2 };
    board[0][1] = { level: 2 };
    board[5][0] = { level: 5 };
    const b = new Board(endlessDef({ board, spawnPerPlay: 0, spawnLv2Chance: 0 }));
    const countPets = () => {
      let n = 0;
      for (let r = 0; r < 6; r++) {
        for (let c = 0; c < 6; c++) {
          const cell = b.getCell(r, c);
          if (cell && 'level' in cell) n++;
        }
      }
      return n;
    };
    const before = countPets();
    assert.equal(b.tryPlay(0, 0, 0, 1).ok, true);
    assert.equal(countPets(), before - 1);
    assert.equal(b.getSpawnPerPlay(), 0);
    // 已 1；再 3 仍 0；第 5 步 → 1
    for (let i = 0; i < 3; i++) {
      const fromC = i % 2 === 0 ? 0 : 1;
      const toC = i % 2 === 0 ? 1 : 0;
      assert.equal(b.tryPlay(5, fromC, 5, toC).ok, true);
      assert.equal(b.getSpawnPerPlay(), 0);
    }
    assert.equal(b.tryPlay(5, 1, 5, 0).ok, true);
    assert.equal(b.getSpawnPerPlay(), 1);
  });

  it('buildEndlessLevel marks endless and spawn 1', () => {
    const def = buildEndlessLevel(() => 0.1);
    assert.equal(def.endless, true);
    assert.equal(def.spawnPerPlay, 1);
    assert.equal(def.goals.length, 0);
  });
});
