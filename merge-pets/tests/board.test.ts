import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Board } from '../assets/scripts/core/Board.ts';
import type { Cell, LevelDef } from '../assets/scripts/core/Types.ts';

function emptyBoard(): Cell[][] {
  return Array.from({ length: 6 }, () => Array.from({ length: 6 }, () => null));
}

function baseDef(over: Partial<LevelDef> & { board: Cell[][] }): LevelDef {
  return {
    id: 1,
    moves: 10,
    maxRevives: 2,
    reviveMode: 'addMoves',
    reviveValue: 3,
    goals: [{ type: 'reachLevel', level: 3, count: 1 }],
    spawnPerPlay: 0,
    spawnLv2Chance: 0,
    ...over,
  };
}

describe('Board', () => {
  it('merges adjacent same level and spends a move', () => {
    const board = emptyBoard();
    board[0][0] = { level: 1 };
    board[0][1] = { level: 1 };
    const b = new Board(baseDef({ board, moves: 5 }));
    const r = b.tryMerge(0, 0, 0, 1);
    assert.equal(r.ok, true);
    if (r.ok) assert.equal(r.newLevel, 2);
    assert.equal(b.getCell(0, 0), null);
    assert.deepEqual(b.getCell(0, 1), { level: 2 });
    assert.equal(b.getMovesLeft(), 4);
  });

  it('rejects adjacent-only merge API for diagonal, but path merge may succeed', () => {
    const board = emptyBoard();
    board[0][0] = { level: 1 };
    board[1][1] = { level: 1 };
    const b = new Board(baseDef({ board }));
    assert.equal(b.canMerge(0, 0, 1, 1), false);
    // 对角可通过空格绕到邻格再合成
    assert.equal(b.tryPlay(0, 0, 1, 1).ok, true);
  });

  it('rejects merge when obstacle blocks all approaches', () => {
    const board = emptyBoard();
    board[0][0] = { level: 1 };
    board[0][2] = { level: 1 };
    board[0][1] = { obstacle: true };
    board[1][0] = { obstacle: true };
    board[1][1] = { obstacle: true };
    board[1][2] = { obstacle: true };
    const b = new Board(baseDef({ board }));
    assert.equal(b.tryPlay(0, 0, 0, 2).ok, false);
  });

  it('wins when reachLevel goal met', () => {
    const board = emptyBoard();
    board[0][0] = { level: 2 };
    board[0][1] = { level: 2 };
    const b = new Board(
      baseDef({
        board,
        goals: [{ type: 'reachLevel', level: 3, count: 1 }],
      }),
    );
    assert.equal(b.isWon(), false);
    b.tryMerge(0, 0, 0, 1);
    assert.equal(b.isWon(), true);
  });

  it('loses when moves hit zero without win', () => {
    const board = emptyBoard();
    board[0][0] = { level: 1 };
    board[0][1] = { level: 2 };
    const b = new Board(
      baseDef({
        board,
        moves: 1,
        goals: [{ type: 'reachLevel', level: 8, count: 1 }],
      }),
    );
    b.tryMerge(0, 0, 0, 1); // illegal, no spend? — different levels → fail, moves stay
    // force spend via same-level merge that doesn't win
    board[1][0] = { level: 1 };
    board[1][1] = { level: 1 };
    const b2 = new Board(
      baseDef({
        board: (() => {
          const x = emptyBoard();
          x[0][0] = { level: 1 };
          x[0][1] = { level: 1 };
          return x;
        })(),
        moves: 1,
        goals: [{ type: 'reachLevel', level: 8, count: 1 }],
      }),
    );
    b2.tryMerge(0, 0, 0, 1);
    assert.equal(b2.getMovesLeft(), 0);
    assert.equal(b2.isWon(), false);
    assert.equal(b2.isLost(), true);
  });

  it('moves pet into adjacent empty and spends a move', () => {
    const board = emptyBoard();
    board[0][0] = { level: 2 };
    const b = new Board(baseDef({ board, moves: 4 }));
    const r = b.tryPlay(0, 0, 0, 1);
    assert.equal(r.ok, true);
    if (r.ok) assert.equal(r.kind, 'move');
    assert.equal(b.getCell(0, 0), null);
    assert.deepEqual(b.getCell(0, 1), { level: 2 });
    assert.equal(b.getMovesLeft(), 3);
  });

  it('can relocate then merge to win sparse layout', () => {
    const board = emptyBoard();
    board[0][0] = { level: 2 };
    board[0][2] = { level: 2 };
    const b = new Board(
      baseDef({
        board,
        moves: 5,
        goals: [{ type: 'reachLevel', level: 3, count: 1 }],
      }),
    );
    assert.equal(b.tryPlay(0, 0, 0, 1).ok, true); // move into gap
    assert.equal(b.tryPlay(0, 1, 0, 2).ok, true); // merge onto other 2
    assert.equal(b.isWon(), true);
  });

  it('one stroke moves across empty cells costing one move', () => {
    const board = emptyBoard();
    board[0][0] = { level: 1 };
    const b = new Board(baseDef({ board, moves: 3 }));
    const r = b.tryPlay(0, 0, 0, 4);
    assert.equal(r.ok, true);
    if (r.ok) {
      assert.equal(r.kind, 'move');
      assert.ok(r.path.length >= 5);
    }
    assert.deepEqual(b.getCell(0, 4), { level: 1 });
    assert.equal(b.getCell(0, 0), null);
    assert.equal(b.getMovesLeft(), 2);
  });

  it('one stroke merge via empty path costs one move', () => {
    const board = emptyBoard();
    board[0][0] = { level: 2 };
    board[0][3] = { level: 2 };
    const b = new Board(
      baseDef({
        board,
        moves: 2,
        goals: [{ type: 'reachLevel', level: 3, count: 1 }],
      }),
    );
    const r = b.tryPlay(0, 0, 0, 3);
    assert.equal(r.ok, true);
    if (r.ok) assert.equal(r.kind, 'merge');
    assert.deepEqual(b.getCell(0, 3), { level: 3 });
    assert.equal(b.getCell(0, 0), null);
    assert.equal(b.getMovesLeft(), 1);
    assert.equal(b.isWon(), true);
  });

  it('spawns a pet into empty after successful play', () => {
    const board = emptyBoard();
    board[0][0] = { level: 1 };
    board[0][1] = { level: 1 };
    let i = 0;
    const seq = [0, 0.99]; // pick first empty, always Lv1
    const b = new Board(
      baseDef({
        board,
        spawnPerPlay: 1,
        spawnLv2Chance: 0,
        goals: [{ type: 'reachLevel', level: 8, count: 1 }],
      }),
      () => seq[Math.min(i++, seq.length - 1)],
    );
    const beforeEmpty = 36 - 2;
    b.tryPlay(0, 0, 0, 1);
    // merge frees one then spawn fills one → pet count 2 (Lv2 + spawn Lv1)
    assert.ok(b.lastSpawn);
    assert.deepEqual(b.getCell(0, 1), { level: 2 });
    let pets = 0;
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 6; c++) {
        const cell = b.getCell(r, c);
        if (cell && 'level' in cell) pets++;
      }
    }
    assert.equal(pets, 2);
    assert.equal(beforeEmpty, 34);
  });

  it('builds combo score on consecutive merges and resets on move', () => {
    const board = emptyBoard();
    board[0][0] = { level: 1 };
    board[0][1] = { level: 1 };
    board[1][0] = { level: 1 };
    board[1][1] = { level: 1 };
    const b = new Board(
      baseDef({
        board,
        moves: 10,
        spawnPerPlay: 0,
        goals: [{ type: 'score', count: 9999 }],
      }),
    );
    b.tryPlay(0, 0, 0, 1); // -> Lv2 at 0,1, combo1, +20
    assert.equal(b.getCombo(), 1);
    assert.equal(b.getScore(), 20);
    b.tryPlay(1, 0, 1, 1); // -> Lv2 at 1,1, combo2, +40
    assert.equal(b.getCombo(), 2);
    assert.equal(b.getScore(), 60);
    b.tryPlay(0, 1, 0, 2); // move Lv2, combo reset
    assert.equal(b.getCombo(), 0);
    assert.equal(b.getScore(), 60);
  });

  it('applyHelpMoves once per board', () => {
    const board = emptyBoard();
    board[0][0] = { level: 1 };
    board[0][1] = { level: 1 };
    const b = new Board(baseDef({ board, moves: 5, spawnPerPlay: 0 }));
    assert.equal(b.applyHelpMoves(5).ok, true);
    assert.equal(b.getMovesLeft(), 10);
    assert.equal(b.getHelpUsed(), 1);
    assert.equal(b.applyHelpMoves(5).ok, false);
    assert.equal(b.getMovesLeft(), 10);
  });

  it('clearLowestPets removes lowest levels first', () => {
    const board = emptyBoard();
    board[0][0] = { level: 3 };
    board[0][1] = { level: 1 };
    board[0][2] = { level: 2 };
    board[1][0] = { level: 1 };
    const b = new Board(baseDef({ board, moves: 5, spawnPerPlay: 0 }));
    const r = b.clearLowestPets(2);
    assert.equal(r.ok, true);
    assert.equal(r.cleared, 2);
    assert.equal(b.getCell(0, 1), null);
    assert.equal(b.getCell(1, 0), null);
    assert.deepEqual(b.getCell(0, 2), { level: 2 });
    assert.deepEqual(b.getCell(0, 0), { level: 3 });
  });

  it('does not spawn when already won', () => {
    const board = emptyBoard();
    board[0][0] = { level: 2 };
    board[0][1] = { level: 2 };
    const b = new Board(
      baseDef({
        board,
        spawnPerPlay: 1,
        goals: [{ type: 'reachLevel', level: 3, count: 1 }],
      }),
      () => 0,
    );
    b.tryPlay(0, 0, 0, 1);
    assert.equal(b.isWon(), true);
    assert.equal(b.lastSpawn, null);
    assert.deepEqual(b.getCell(0, 1), { level: 3 });
  });

  it('applyRevive addMoves increases moves and respects max', () => {
    const board = emptyBoard();
    board[0][0] = { level: 1 };
    const b = new Board(
      baseDef({
        board,
        moves: 0,
        maxRevives: 1,
        reviveMode: 'addMoves',
        reviveValue: 5,
        goals: [{ type: 'reachLevel', level: 8, count: 1 }],
      }),
    );
    assert.equal(b.isLost(), true);
    assert.equal(b.applyRevive().ok, true);
    assert.equal(b.getMovesLeft(), 5);
    assert.equal(b.getReviveUsed(), 1);
    assert.equal(b.applyRevive().ok, false);
  });
});
