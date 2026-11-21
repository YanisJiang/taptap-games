import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { calcStars } from '../assets/scripts/core/StarCalc.ts';
import {
  setProgressStorage,
  loadProgress,
  saveWin,
  getStars,
  getMaxUnlocked,
  canShowInterstitial,
  markInterstitialShown,
} from '../assets/scripts/core/ProgressStore.ts';
import { GameConfig } from '../assets/scripts/config/GameConfig.ts';

describe('StarCalc', () => {
  it('maps remaining ratio to stars', () => {
    assert.equal(calcStars(5, 10), 3);
    assert.equal(calcStars(2, 10), 2);
    assert.equal(calcStars(1, 10), 1);
  });
});

describe('ProgressStore', () => {
  const mem: Record<string, string> = {};
  beforeEach(() => {
    for (const k of Object.keys(mem)) delete mem[k];
    setProgressStorage({
      getItem: (k) => mem[k] ?? null,
      setItem: (k, v) => {
        mem[k] = v;
      },
    });
  });

  it('falls back on corrupt json', () => {
    mem['merge_pets_progress_v1'] = '{not-json';
    const p = loadProgress();
    assert.deepEqual(p.stars, {});
  });

  it('saves stars and unlocks next', () => {
    saveWin(1, 3);
    assert.equal(getStars(1), 3);
    assert.equal(getMaxUnlocked(), 2);
  });

  it('skips interstitial for early levels and cooldown', () => {
    assert.equal(canShowInterstitial(1), false);
    assert.equal(canShowInterstitial(GameConfig.INTERSTITIAL_SKIP_FIRST_LEVELS), false);
    const t0 = 1_000_000;
    assert.equal(canShowInterstitial(10, t0), true);
    markInterstitialShown(t0);
    assert.equal(canShowInterstitial(10, t0 + 1000), false);
    assert.equal(
      canShowInterstitial(10, t0 + GameConfig.INTERSTITIAL_COOLDOWN_SEC * 1000),
      true,
    );
  });
});
