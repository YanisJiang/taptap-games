import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildDailyLevel, describeDaily } from '../assets/scripts/core/DailyLevel.ts';
import { Board } from '../assets/scripts/core/Board.ts';

describe('DailyLevel', () => {
  it('same date yields same mode and board signature', () => {
    const a = buildDailyLevel('2026-11-21');
    const b = buildDailyLevel('2026-11-21');
    assert.equal(describeDaily('2026-11-21').mode, describeDaily('2026-11-21').mode);
    assert.deepEqual(a.board, b.board);
    assert.deepEqual(a.goals, b.goals);
    assert.equal(a.moves, b.moves);
    assert.equal(a.id, 0);
  });

  it('different dates can differ', () => {
    const a = buildDailyLevel('2026-11-21');
    const b = buildDailyLevel('2026-11-22');
    const same =
      JSON.stringify(a.board) === JSON.stringify(b.board) &&
      JSON.stringify(a.goals) === JSON.stringify(b.goals) &&
      a.moves === b.moves;
    assert.equal(same, false);
  });

  it('generated level is playable by Board', () => {
    const def = buildDailyLevel('2026-12-01');
    const board = new Board(def, () => 0.1);
    assert.equal(board.getMovesLeft(), def.moves);
    assert.ok(def.goals.length >= 1);
  });
});
