import { JsonAsset, native, resources, sys } from 'cc';
import { GameConfig } from '../config/GameConfig';
import { canShowInterstitial, markInterstitialShown } from './ProgressStore';

export type RewardedResult = 'completed' | 'skipped' | 'failed';
export type InterstitialResult = 'shown' | 'skipped';

export interface IAdGate {
  showRewarded(): Promise<RewardedResult>;
  showInterstitial(levelId: number): Promise<InterstitialResult>;
}

const BRIDGE = 'com/cocos/game/TapAdBridge';
const PRIVACY_KEY = 'xinghe_privacy_ok_v1';
const INIT_POLL_MS = 200;
const INIT_POLL_MAX_MS = 20000;
const AD_POLL_MS = 250;
const REWARD_POLL_MAX_MS = 130000;
const INTERSTITIAL_POLL_MAX_MS = 90000;

/** 最近一次激励失败原因（供 UI toast） */
let lastAdError = '';

export function getLastAdError(): string {
  return lastAdError;
}

function setAdError(msg: string): void {
  lastAdError = msg;
  console.warn('[AdGate]', msg);
}

/** 开发用：不播真广告，激励默认 completed（仅 ADS_ENABLED=false） */
export class FakeAdGate implements IAdGate {
  constructor(private rewardedResult: RewardedResult = 'completed') {}

  async showRewarded(): Promise<RewardedResult> {
    return this.rewardedResult;
  }

  async showInterstitial(levelId: number): Promise<InterstitialResult> {
    if (!canShowInterstitial(levelId)) return 'skipped';
    markInterstitialShown();
    return 'shown';
  }
}

type AdSecrets = { mediaKey?: string };

let cachedKey: string | null | undefined;

function loadMediaKey(done: (key: string | null) => void): void {
  if (cachedKey !== undefined) {
    done(cachedKey);
    return;
  }
  resources.load('config/ad-secrets', JsonAsset, (err, asset) => {
    if (err || !asset) {
      cachedKey = null;
      done(null);
      return;
    }
    const data = asset.json as AdSecrets;
    cachedKey =
      typeof data?.mediaKey === 'string' && data.mediaKey.length > 8 ? data.mediaKey : null;
    done(cachedKey);
  });
}

function callBridge(method: string, signature: string, ...args: unknown[]): string {
  if (!sys.isNative || sys.os !== sys.OS.ANDROID) return 'unsupported';
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ref = (native as any)?.reflection?.callStaticMethod;
    if (typeof ref !== 'function') return 'unsupported';
    const r = ref(BRIDGE, method, signature, ...args);
    return typeof r === 'string' ? r : String(r ?? 'failed');
  } catch (e) {
    setAdError(`桥调用异常:${String(e)}`);
    return 'failed';
  }
}

/** 真机：Dirichlet 经 TapAdBridge；激励失败不再静默 Fake */
export class NativeAdGate implements IAdGate {
  private ready = false;

  ensureInit(done: (ok: boolean) => void): void {
    if (this.ready) {
      done(true);
      return;
    }
    if (!sys.isNative || sys.os !== sys.OS.ANDROID) {
      setAdError('非 Android 真机');
      done(false);
      return;
    }
    if (!hasPrivacyConsent()) {
      setAdError('未同意隐私');
      done(false);
      return;
    }
    loadMediaKey((key) => {
      if (!key) {
        setAdError('缺少 mediaKey（ad-secrets）');
        done(false);
        return;
      }
      const start = callBridge(
        'initSdk',
        '(Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;',
        String(GameConfig.TAPAD_MEDIA_ID),
        GameConfig.TAPAD_MEDIA_NAME,
        key,
      );
      console.log('[AdGate] initSdk =>', start);
      if (start === 'ok') {
        this.ready = true;
        done(true);
        return;
      }
      if (start === 'no_sdk' || start === 'no_activity' || start === 'failed' || start === 'unsupported') {
        const detail = callBridge('lastError', '()Ljava/lang/String;');
        setAdError(`广告初始化失败:${start}${detail ? ` (${detail})` : ''}`);
        done(false);
        return;
      }
      // pending / started → 轮询
      const t0 = Date.now();
      const tick = () => {
        const st = callBridge('pollInit', '()Ljava/lang/String;');
        console.log('[AdGate] pollInit =>', st);
        if (st === 'ok') {
          this.ready = true;
          done(true);
          return;
        }
        if (st === 'failed' || st === 'no_sdk' || st === 'no_activity') {
          const detail = callBridge('lastError', '()Ljava/lang/String;');
          setAdError(`广告初始化失败:${st}${detail ? ` (${detail})` : ''}`);
          done(false);
          return;
        }
        if (Date.now() - t0 > INIT_POLL_MAX_MS) {
          setAdError('广告初始化超时');
          done(false);
          return;
        }
        setTimeout(tick, INIT_POLL_MS);
      };
      setTimeout(tick, INIT_POLL_MS);
    });
  }

  showRewarded(): Promise<RewardedResult> {
    return new Promise((resolve) => {
      this.ensureInit((ok) => {
        if (!ok) {
          if (!lastAdError) setAdError('广告未就绪');
          resolve('failed');
          return;
        }
        const start = callBridge(
          'showRewarded',
          '(I)Ljava/lang/String;',
          GameConfig.TAPAD_REWARDED_SPACE_ID,
        );
        console.log('[AdGate] showRewarded =>', start);
        if (start === 'failed') {
          const detail = callBridge('lastError', '()Ljava/lang/String;');
          setAdError(`激励失败:failed${detail ? ` (${detail})` : ''}`);
          resolve('failed');
          return;
        }
        // pending（或其它）→ 轮询，避免同步 await 主线程 ANR
        const t0 = Date.now();
        const tick = () => {
          const st = callBridge('pollRewarded', '()Ljava/lang/String;');
          if (st === 'completed' || st === 'skipped' || st === 'failed') {
            console.log('[AdGate] pollRewarded =>', st);
            if (st !== 'completed') {
              const detail = callBridge('lastError', '()Ljava/lang/String;');
              setAdError(
                st === 'skipped'
                  ? '广告未看完'
                  : `激励失败:${st}${detail ? ` (${detail})` : ''}`,
              );
            }
            resolve(st);
            return;
          }
          if (Date.now() - t0 > REWARD_POLL_MAX_MS) {
            setAdError('激励超时');
            resolve('failed');
            return;
          }
          setTimeout(tick, AD_POLL_MS);
        };
        setTimeout(tick, AD_POLL_MS);
      });
    });
  }

  showInterstitial(levelId: number): Promise<InterstitialResult> {
    if (!canShowInterstitial(levelId)) return Promise.resolve('skipped');
    return new Promise((resolve) => {
      this.ensureInit((ok) => {
        if (!ok) {
          resolve('skipped');
          return;
        }
        const start = callBridge(
          'showInterstitial',
          '(I)Ljava/lang/String;',
          GameConfig.TAPAD_INTERSTITIAL_SPACE_ID,
        );
        if (start === 'shown') {
          markInterstitialShown();
          resolve('shown');
          return;
        }
        if (start === 'skipped') {
          resolve('skipped');
          return;
        }
        const t0 = Date.now();
        const tick = () => {
          const st = callBridge('pollInterstitial', '()Ljava/lang/String;');
          if (st === 'shown') {
            markInterstitialShown();
            resolve('shown');
            return;
          }
          if (st === 'skipped') {
            resolve('skipped');
            return;
          }
          if (Date.now() - t0 > INTERSTITIAL_POLL_MAX_MS) {
            resolve('skipped');
            return;
          }
          setTimeout(tick, AD_POLL_MS);
        };
        setTimeout(tick, AD_POLL_MS);
      });
    });
  }
}

/** 仅「已同意」为 true；旧版写入的拒绝 `0` 视为未决定，可再问 */
export function hasPrivacyConsent(): boolean {
  try {
    const v = sys.localStorage.getItem(PRIVACY_KEY);
    if (v === '0') {
      sys.localStorage.removeItem(PRIVACY_KEY);
      return false;
    }
    return v === '1';
  } catch {
    return false;
  }
}

/** ok=true 永久同意；ok=false 仅延后（不永久关广告） */
export function setPrivacyConsent(ok: boolean): void {
  try {
    if (ok) sys.localStorage.setItem(PRIVACY_KEY, '1');
    else sys.localStorage.removeItem(PRIVACY_KEY);
  } catch {
    /* ignore */
  }
}

/** 点激励前：未同意则需先同意；返回是否可播广告 */
export function ensurePrivacyForAds(): boolean {
  return hasPrivacyConsent();
}

export function createAdGate(): IAdGate {
  return GameConfig.ADS_ENABLED ? new NativeAdGate() : new FakeAdGate();
}
