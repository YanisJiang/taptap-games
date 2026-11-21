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

  it('toggles spawn 1->2 after every 10 plays', () => {
    const board = emptyBoard();
    board[0][0] = { level: 1 };
    const b = new Board(endlessDef({ board, spawnPerPlay: 1, spawnLv2Chance: 0 }));
    assert.equal(b.getSpawnPerPlay(), 1);
    for (let i = 0; i < 10; i++) {
      let pr = -1;
      let pc = -1;
      for (let r = 0; r < 6; r++) {
        for (let c = 0; c < 6; c++) {
          const cell = b.getCell(r, c);
          if (cell && 'level' in cell) {
            pr = r;
            pc = c;
            break;
          }
        }
        if (pr >= 0) break;
      }
      assert.ok(pr >= 0, `need a pet at step ${i}`);
      const dirs = [
        { r: 0, c: 1 },
        { r: 1, c: 0 },
        { r: 0, c: -1 },
        { r: -1, c: 0 },
      ];
      let moved = false;
      for (const d of dirs) {
        const tr = pr + d.r;
        const tc = pc + d.c;
        if (tr < 0 || tr >= 6 || tc < 0 || tc >= 6) continue;
        if (b.getCell(tr, tc) !== null) continue;
        const r = b.tryPlay(pr, pc, tr, tc);
        assert.equal(r.ok, true, `move fail at ${i}`);
        moved = true;
        break;
      }
      assert.ok(moved, `no empty neighbor at ${i}`);
    }
    assert.equal(b.getMovesUsed(), 10);
    assert.equal(b.getSpawnPerPlay(), 2);
  });

  it('buildEndlessLevel marks endless and spawn 1', () => {
    const def = buildEndlessLevel(() => 0.1);
    assert.equal(def.endless, true);
    assert.equal(def.spawnPerPlay, 1);
    assert.equal(def.goals.length, 0);
  });
});
