import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildCampaignLevel, hasOpeningPlay } from '../assets/scripts/core/CampaignLevel.ts';
import { getCuratedCount, getLevel, setLevels, validateLevels } from '../assets/scripts/core/LevelLoader.ts';
import { Board } from '../assets/scripts/core/Board.ts';
import { calcFirstClearCandy } from '../assets/scripts/core/ProgressStore.ts';
import { GameConfig } from '../assets/scripts/config/GameConfig.ts';
import type { LevelDef } from '../assets/scripts/core/Types.ts';

function stubCurated(n: number): LevelDef[] {
  return Array.from({ length: n }, (_, i) => ({
    id: i + 1,
    moves: 20,
    maxRevives: 1,
    reviveMode: 'addMoves' as const,
    reviveValue: 5,
    board: Array.from({ length: 6 }, () => Array.from({ length: 6 }, () => null)),
    goals: [{ type: 'score' as const, count: 10 }],
  }));
}

describe('CampaignLevel', () => {
  it('same id yields identical level', () => {
    const a = buildCampaignLevel(41);
    const b = buildCampaignLevel(41);
    assert.deepEqual(a.board, b.board);
    assert.deepEqual(a.goals, b.goals);
    assert.equal(a.moves, b.moves);
    assert.equal(a.id, 41);
  });

  it('41 and 100 are playable openings', () => {
    for (const id of [41, 100, 55]) {
      const def = buildCampaignLevel(id);
      assert.ok(hasOpeningPlay(def.board), `id ${id} no opening`);
      const board = new Board(def, () => 0.1);
      assert.equal(board.getMovesLeft(), def.moves);
      assert.ok(def.goals.length >= 1);
    }
  });

  it('boss every 5th level', () => {
    assert.equal(!!buildCampaignLevel(45).boss, true);
    assert.equal(!!buildCampaignLevel(46).boss, false);
  });
});

describe('LevelLoader resolve', () => {
  it('curated vs procedural path', () => {
    const curated = stubCurated(40);
    curated[0].board[2][2] = { level: 1 };
    curated[0].board[2][3] = { level: 1 };
    setLevels(curated);
    assert.equal(getCuratedCount(), 40);
    assert.equal(validateLevels(curated).length, 0);
    assert.equal(getLevel(1).id, 1);
    assert.equal(getLevel(1).board[2][2]?.['level'], 1);
    const proc = getLevel(41);
    assert.equal(proc.id, 41);
    assert.ok(hasOpeningPlay(proc.board));
  });
});

describe('candy level cap', () => {
  it('level 100 first-clear candy matches cap 40', () => {
    assert.equal(calcFirstClearCandy(100, 3, 1), calcFirstClearCandy(GameConfig.CANDY_LEVEL_CAP, 3, 1));
    assert.equal(
      calcFirstClearCandy(100, 2, 1),
      GameConfig.CANDY_BASE + GameConfig.CANDY_LEVEL_CAP * GameConfig.CANDY_PER_LEVEL + 2 * GameConfig.CANDY_PER_STAR,
    );
  });
});
