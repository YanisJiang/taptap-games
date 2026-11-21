import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { calcStars } from '../assets/scripts/core/StarCalc.ts';
import {
  setProgressStorage,
  loadProgress,
  saveWin,
  getStars,
  getCandy,
  addCandy,
  spendCandy,
  calcFirstClearCandy,
  calcStarImproveCandy,
  getWinStreak,
  breakWinStreak,
  unlockAlbumPet,
  unlockAlbumWithCandy,
  unlockAlbumWithAd,
  countAlbumUnlocked,
  claimAlbumCompleteBonus,
  listMissingAlbum,
  ensureDailyChallenge,
  claimDailyClearReward,
  claimDailyAdReward,
  todayKey,
  getMaxUnlocked,
  debugUnlockThrough,
  canShowInterstitial,
  markInterstitialShown,
} from '../assets/scripts/core/ProgressStore.ts';
import { GameConfig } from '../assets/scripts/config/GameConfig.ts';
import type { PetLevel } from '../assets/scripts/core/Types.ts';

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

  it('first clear grants full candy; replay same stars grants 0', () => {
    const gain = saveWin(2, 2);
    assert.equal(gain, calcFirstClearCandy(2, 2, 1));
    assert.equal(getCandy(), gain);
    assert.equal(getWinStreak(), 1);
    const again = saveWin(2, 2);
    assert.equal(again, 0);
    assert.equal(getCandy(), gain);
    assert.equal(getWinStreak(), 1);
    addCandy(gain);
    assert.equal(getCandy(), gain * 2);
  });

  it('replay only pays star improve delta', () => {
    saveWin(3, 1);
    const before = getCandy();
    const streak = getWinStreak();
    const bump = saveWin(3, 3);
    assert.equal(bump, calcStarImproveCandy(1, 3));
    assert.equal(bump, 2 * GameConfig.CANDY_PER_STAR);
    assert.equal(getCandy(), before + bump);
    assert.equal(getWinStreak(), streak);
  });

  it('streak grows only on first clears then abandon resets', () => {
    const g1 = saveWin(1, 1);
    const g2 = saveWin(2, 1);
    assert.equal(getWinStreak(), 2);
    assert.ok(g2 > g1);
    assert.equal(saveWin(1, 1), 0);
    assert.equal(getWinStreak(), 2);
    breakWinStreak();
    assert.equal(getWinStreak(), 0);
  });

  it('spendCandy fails when short', () => {
    assert.equal(spendCandy(10), false);
    addCandy(20);
    assert.equal(spendCandy(15), true);
    assert.equal(getCandy(), 5);
  });

  it('migrates missing candy field to 0', () => {
    mem['merge_pets_progress_v1'] = JSON.stringify({
      stars: { '1': 1 },
      lastInterstitialAt: 0,
    });
    assert.equal(loadProgress().candy, 0);
    assert.equal(loadProgress().winStreak, 0);
    assert.equal(getCandy(), 0);
  });

  it('album unlock by play, candy, ad; complete bonus once', () => {
    assert.equal(unlockAlbumPet(1), true);
    assert.equal(unlockAlbumPet(1), false);
    assert.equal(countAlbumUnlocked(), 1);
    addCandy(GameConfig.ALBUM_UNLOCK_COST);
    const bought = unlockAlbumWithCandy();
    assert.equal(bought.ok, true);
    assert.equal(bought.level, 2);
    const ad = unlockAlbumWithAd(() => 0);
    assert.equal(ad.ok, true);
    assert.ok(ad.level && ad.level >= 3);
    for (let lv = 1; lv <= 8; lv++) unlockAlbumPet(lv as PetLevel);
    assert.equal(listMissingAlbum().length, 0);
    const claim = claimAlbumCompleteBonus();
    assert.equal(claim.ok, true);
    assert.equal(claim.gain, GameConfig.ALBUM_COMPLETE_BONUS);
    assert.equal(claimAlbumCompleteBonus().ok, false);
  });

  it('daily challenge grants once then ad bonus', () => {
    const fixed = new Date(2026, 10, 21);
    const info = ensureDailyChallenge(fixed);
    assert.equal(info.date, todayKey(fixed));
    assert.ok(info.dayCode >= 100);
    assert.equal(info.cleared, false);
    const again = ensureDailyChallenge(fixed);
    assert.equal(again.dayCode, info.dayCode);
    const clear = claimDailyClearReward(fixed);
    assert.equal(clear.ok, true);
    assert.equal(clear.gain, GameConfig.DAILY_CLEAR_CANDY);
    assert.equal(claimDailyClearReward(fixed).ok, false);
    const ad = claimDailyAdReward(fixed);
    assert.equal(ad.ok, true);
    assert.equal(ad.gain, GameConfig.DAILY_AD_CANDY);
    assert.equal(claimDailyAdReward(fixed).ok, false);
  });

  it('debugUnlockThrough marks stars and unlocks next', () => {
    assert.equal(getMaxUnlocked(), 1);
    assert.equal(debugUnlockThrough(40), 41);
    assert.equal(getStars(1), 1);
    assert.equal(getStars(40), 1);
    assert.equal(getStars(41), 0);
    saveWin(10, 3);
    assert.equal(getStars(10), 3);
    assert.equal(debugUnlockThrough(40), 41);
    assert.equal(getStars(10), 3);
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
