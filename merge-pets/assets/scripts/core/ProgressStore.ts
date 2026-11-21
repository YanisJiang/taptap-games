import { GameConfig } from '../config/GameConfig';
import type { PetLevel, ProgressData } from './Types';

const KEY = 'merge_pets_progress_v1';

function defaultData(): ProgressData {
  return {
    stars: {},
    lastInterstitialAt: 0,
    candy: 0,
    winStreak: 0,
    album: {},
    albumCompleteClaimed: false,
    dailyDate: '',
    dailyLevelId: 0,
    dailyCleared: false,
    dailyAdClaimed: false,
  };
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function todayKey(now = new Date()): string {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

function defaultStorage(): StorageLike {
  return {
    getItem: (k) => {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const g = globalThis as any;
        const sys = g.cc?.sys;
        if (sys?.localStorage) return sys.localStorage.getItem(k);
        if (g.localStorage) return g.localStorage.getItem(k);
        if (!g.__mergePetsMem) g.__mergePetsMem = {};
        return g.__mergePetsMem[k] ?? null;
      } catch {
        return null;
      }
    },
    setItem: (k, v) => {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const g = globalThis as any;
        const sys = g.cc?.sys;
        if (sys?.localStorage) {
          sys.localStorage.setItem(k, v);
          return;
        }
        if (g.localStorage) {
          g.localStorage.setItem(k, v);
          return;
        }
        if (!g.__mergePetsMem) g.__mergePetsMem = {};
        g.__mergePetsMem[k] = v;
      } catch {
        /* ignore */
      }
    },
  };
}

let storage: StorageLike = defaultStorage();

/** 测试可注入 */
export function setProgressStorage(s: StorageLike): void {
  storage = s;
}

export function loadProgress(): ProgressData {
  const raw = storage.getItem(KEY);
  if (!raw) return defaultData();
  try {
    const parsed = JSON.parse(raw) as ProgressData;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.stars !== 'object') {
      return defaultData();
    }
    if (typeof parsed.lastInterstitialAt !== 'number') parsed.lastInterstitialAt = 0;
    if (typeof parsed.candy !== 'number' || !Number.isFinite(parsed.candy) || parsed.candy < 0) {
      parsed.candy = 0;
    }
    if (
      typeof parsed.winStreak !== 'number' ||
      !Number.isFinite(parsed.winStreak) ||
      parsed.winStreak < 0
    ) {
      parsed.winStreak = 0;
    }
    if (!parsed.album || typeof parsed.album !== 'object') parsed.album = {};
    if (typeof parsed.albumCompleteClaimed !== 'boolean') parsed.albumCompleteClaimed = false;
    if (typeof parsed.dailyDate !== 'string') parsed.dailyDate = '';
    if (typeof parsed.dailyLevelId !== 'number') parsed.dailyLevelId = 0;
    if (typeof parsed.dailyCleared !== 'boolean') parsed.dailyCleared = false;
    if (typeof parsed.dailyAdClaimed !== 'boolean') parsed.dailyAdClaimed = false;
    return parsed;
  } catch {
    return defaultData();
  }
}

function save(data: ProgressData): void {
  storage.setItem(KEY, JSON.stringify(data));
}

export function getCandy(): number {
  return loadProgress().candy;
}

export function getWinStreak(): number {
  return loadProgress().winStreak;
}

/** 放弃 / 失败回选关：打断连胜 */
export function breakWinStreak(): void {
  const data = loadProgress();
  if (data.winStreak === 0) return;
  data.winStreak = 0;
  save(data);
}

/** 首次通关满额（含连胜加成） */
export function calcFirstClearCandy(levelId: number, stars: number, streakAfter = 0): number {
  const s = Math.min(3, Math.max(1, stars));
  const cappedId = Math.min(Math.max(1, levelId), GameConfig.CANDY_LEVEL_CAP);
  const base =
    GameConfig.CANDY_BASE +
    cappedId * GameConfig.CANDY_PER_LEVEL +
    s * GameConfig.CANDY_PER_STAR;
  const streakLayers = Math.min(
    GameConfig.CANDY_STREAK_CAP,
    Math.max(0, streakAfter - 1),
  );
  return base + streakLayers * GameConfig.CANDY_STREAK_BONUS;
}

/** @deprecated 用 calcFirstClearCandy；保留别名给旧测试迁移 */
export function calcWinCandy(levelId: number, stars: number, streakAfter = 0): number {
  return calcFirstClearCandy(levelId, stars, streakAfter);
}

/** 重打升星：只补星差 */
export function calcStarImproveCandy(prevStars: number, newStars: number): number {
  const prev = Math.min(3, Math.max(0, prevStars));
  const next = Math.min(3, Math.max(0, newStars));
  if (next <= prev) return 0;
  return (next - prev) * GameConfig.CANDY_PER_STAR;
}

export function addCandy(amount: number): number {
  if (amount <= 0) return getCandy();
  const data = loadProgress();
  data.candy = (data.candy || 0) + amount;
  save(data);
  return data.candy;
}

export function spendCandy(amount: number): boolean {
  if (amount <= 0) return true;
  const data = loadProgress();
  if ((data.candy || 0) < amount) return false;
  data.candy = (data.candy || 0) - amount;
  save(data);
  return true;
}

/**
 * 通关发糖：
 * - 首次通关：满额 + 连胜+1
 * - 重打升星：只补星差，连胜不变
 * - 非升星重打：0 糖，连胜不变
 * 返回本次实发（供双倍广告）
 */
export function saveWin(levelId: number, stars: number): number {
  const data = loadProgress();
  const key = String(levelId);
  const prev = data.stars[key] ?? 0;
  const next = Math.max(prev, Math.min(3, Math.max(0, stars)));
  const firstClear = prev <= 0 && next > 0;
  let gain = 0;
  if (firstClear) {
    data.winStreak = (data.winStreak || 0) + 1;
    gain = calcFirstClearCandy(levelId, next, data.winStreak);
  } else if (next > prev) {
    gain = calcStarImproveCandy(prev, next);
  }
  data.stars[key] = next;
  if (gain > 0) data.candy = (data.candy || 0) + gain;
  save(data);
  return gain;
}

export function getStars(levelId: number): 0 | 1 | 2 | 3 {
  const v = loadProgress().stars[String(levelId)] ?? 0;
  return Math.min(3, Math.max(0, v)) as 0 | 1 | 2 | 3;
}

/** 已通关的最大关卡 id；0 表示尚未通关 */
export function getMaxCleared(): number {
  const data = loadProgress();
  let max = 0;
  for (const k of Object.keys(data.stars)) {
    const id = Number(k);
    const s = data.stars[k] ?? 0;
    if (s > 0 && id > max) max = id;
  }
  return max;
}

/** 可进入的最大关卡：1 或 maxCleared+1 */
export function getMaxUnlocked(): number {
  return Math.max(1, getMaxCleared() + 1);
}

/**
 * 调试：把 1～through 标为至少 1 星（已有更高星保留），从而可进 through+1。
 * 不发糖、不改连胜。
 */
export function debugUnlockThrough(through: number): number {
  const n = Math.max(0, Math.floor(through));
  const data = loadProgress();
  for (let i = 1; i <= n; i++) {
    const key = String(i);
    data.stars[key] = Math.max(data.stars[key] ?? 0, 1);
  }
  save(data);
  return getMaxUnlocked();
}

export function canShowInterstitial(levelId: number, nowMs = Date.now()): boolean {
  if (levelId <= GameConfig.INTERSTITIAL_SKIP_FIRST_LEVELS) return false;
  const data = loadProgress();
  const elapsed = (nowMs - (data.lastInterstitialAt || 0)) / 1000;
  return elapsed >= GameConfig.INTERSTITIAL_COOLDOWN_SEC;
}

export function markInterstitialShown(nowMs = Date.now()): void {
  const data = loadProgress();
  data.lastInterstitialAt = nowMs;
  save(data);
}

const DRAG_TUT_KEY = 'xinghe_drag_tut_v1';

/** 第1关拖拽教程是否已看过（本机一次） */
export function hasDragTutorialDone(): boolean {
  return storage.getItem(DRAG_TUT_KEY) === '1';
}

export function setDragTutorialDone(): void {
  storage.setItem(DRAG_TUT_KEY, '1');
}

export function isAlbumUnlocked(level: PetLevel): boolean {
  return !!loadProgress().album[String(level)];
}

export function countAlbumUnlocked(): number {
  const album = loadProgress().album;
  let n = 0;
  for (let lv = 1; lv <= GameConfig.MAX_PET_LEVEL; lv++) {
    if (album[String(lv)]) n++;
  }
  return n;
}

export function listMissingAlbum(): PetLevel[] {
  const album = loadProgress().album;
  const miss: PetLevel[] = [];
  for (let lv = 1; lv <= GameConfig.MAX_PET_LEVEL; lv++) {
    if (!album[String(lv)]) miss.push(lv as PetLevel);
  }
  return miss;
}

/** 仅合成收录图鉴；新收录返回 true */
export function unlockAlbumPet(level: PetLevel): boolean {
  const key = String(level);
  const data = loadProgress();
  if (data.album[key]) return false;
  data.album[key] = true;
  save(data);
  return true;
}

/** 花糖解锁一只最低缺失等级 */
export function unlockAlbumWithCandy(): { ok: boolean; level?: PetLevel; reason?: string } {
  const miss = listMissingAlbum();
  if (!miss.length) return { ok: false, reason: 'complete' };
  if (!spendCandy(GameConfig.ALBUM_UNLOCK_COST)) return { ok: false, reason: 'short' };
  const level = miss[0];
  unlockAlbumPet(level);
  return { ok: true, level };
}

/** 广告解锁一只随机缺失（调用方已验证广告完成） */
export function unlockAlbumWithAd(rng: () => number = Math.random): {
  ok: boolean;
  level?: PetLevel;
  reason?: string;
} {
  const miss = listMissingAlbum();
  if (!miss.length) return { ok: false, reason: 'complete' };
  const level = miss[Math.floor(rng() * miss.length)]!;
  unlockAlbumPet(level);
  return { ok: true, level };
}

/** 集齐 8 阶领一次奖励 */
export function claimAlbumCompleteBonus(): { ok: boolean; gain: number } {
  if (countAlbumUnlocked() < GameConfig.MAX_PET_LEVEL) return { ok: false, gain: 0 };
  const data = loadProgress();
  if (data.albumCompleteClaimed) return { ok: false, gain: 0 };
  data.albumCompleteClaimed = true;
  data.candy = (data.candy || 0) + GameConfig.ALBUM_COMPLETE_BONUS;
  save(data);
  return { ok: true, gain: GameConfig.ALBUM_COMPLETE_BONUS };
}

export function isAlbumCompleteClaimed(): boolean {
  return loadProgress().albumCompleteClaimed;
}

export type DailyChallengeInfo = {
  date: string;
  /** 展示用编号（非主线关 id） */
  dayCode: number;
  cleared: boolean;
  adClaimed: boolean;
};

/** 按日期刷新每日挑战状态（关卡内容由 DailyLevel 按日期生成） */
export function ensureDailyChallenge(now = new Date()): DailyChallengeInfo {
  const data = loadProgress();
  const date = todayKey(now);
  const dayCode = (hashStr(date) % 900) + 100;
  if (data.dailyDate === date) {
    return {
      date,
      dayCode,
      cleared: !!data.dailyCleared,
      adClaimed: !!data.dailyAdClaimed,
    };
  }
  data.dailyDate = date;
  data.dailyLevelId = dayCode;
  data.dailyCleared = false;
  data.dailyAdClaimed = false;
  save(data);
  return { date, dayCode, cleared: false, adClaimed: false };
}

export function getDailyChallenge(): DailyChallengeInfo {
  return ensureDailyChallenge();
}

/** 每日挑战首次通关领奖 */
export function claimDailyClearReward(now = new Date()): {
  ok: boolean;
  gain: number;
  reason?: string;
} {
  const info = ensureDailyChallenge(now);
  if (info.cleared) return { ok: false, gain: 0, reason: 'done' };
  const data = loadProgress();
  data.dailyCleared = true;
  const gain = GameConfig.DAILY_CLEAR_CANDY;
  data.candy = (data.candy || 0) + gain;
  save(data);
  return { ok: true, gain };
}

/** 每日挑战广告再领（须已通关） */
export function claimDailyAdReward(now = new Date()): {
  ok: boolean;
  gain: number;
  reason?: string;
} {
  const info = ensureDailyChallenge(now);
  if (!info.cleared) return { ok: false, gain: 0, reason: 'need_clear' };
  if (info.adClaimed) return { ok: false, gain: 0, reason: 'done' };
  const data = loadProgress();
  data.dailyAdClaimed = true;
  const gain = GameConfig.DAILY_AD_CANDY;
  data.candy = (data.candy || 0) + gain;
  save(data);
  return { ok: true, gain };
}
