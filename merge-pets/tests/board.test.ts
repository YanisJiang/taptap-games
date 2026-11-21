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
