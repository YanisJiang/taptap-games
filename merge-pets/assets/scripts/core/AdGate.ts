import { JsonAsset, native, resources, sys } from 'cc';
import { GameConfig } from '../config/GameConfig';
import { canShowInterstitial, markInterstitialShown } from './ProgressStore';

export type RewardedResult = 'completed' | 'skipped' | 'failed';
export type InterstitialResult = 'shown' | 'skipped';

export interface IAdGate {
  showRewarded(): Promise<RewardedResult>;
  showInterstitial(levelId: number): Promise<InterstitialResult>;
  /** 对局底栏 Banner；无隐私/失败时静默 */
  showBanner(): void;
  hideBanner(): void;
  /**
   * 启动预热：init + 申请广告权限。
   * done(true)=权限通过；done(false)=拒绝/失败（不可进游戏）。
   */
  warmUp(done?: (ok: boolean) => void): void;
}

const BRIDGE = 'com/cocos/game/TapAdBridge';
const PRIVACY_KEY = 'xinghe_privacy_ok_v1';
const AD_PERM_GATE_KEY = 'xinghe_ad_perm_gate_v1';
const INIT_POLL_MS = 200;
const INIT_POLL_MAX_MS = 20000;
const AD_POLL_MS = 250;
const PERM_POLL_MS = 350;
const PERM_POLL_MAX_MS = 28000;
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

  showBanner(): void {
    /* Fake：不展示 */
  }

  hideBanner(): void {
    /* Fake：无操作 */
  }

  warmUp(done?: (ok: boolean) => void): void {
    done?.(true);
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
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      done(ok);
    };
    // resources.load 在沙箱偶发不回调 → 必须有总超时，否则会卡死「正在申请权限…」
    setTimeout(() => {
      if (!settled) {
        setAdError('广告初始化超时(load)');
        finish(false);
      }
    }, INIT_POLL_MAX_MS + 3000);
    loadMediaKey((key) => {
      if (settled) return;
      if (!key) {
        setAdError('缺少 mediaKey（ad-secrets）');
        finish(false);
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
        finish(true);
        return;
      }
      if (start === 'no_sdk' || start === 'no_activity' || start === 'failed' || start === 'unsupported') {
        const detail = callBridge('lastError', '()Ljava/lang/String;');
        setAdError(`广告初始化失败:${start}${detail ? ` (${detail})` : ''}`);
        finish(false);
        return;
      }
      // pending / started → 轮询
      const t0 = Date.now();
      const tick = () => {
        if (settled) return;
        const st = callBridge('pollInit', '()Ljava/lang/String;');
        console.log('[AdGate] pollInit =>', st);
        if (st === 'ok') {
          this.ready = true;
          finish(true);
          return;
        }
        if (st === 'failed' || st === 'no_sdk' || st === 'no_activity') {
          const detail = callBridge('lastError', '()Ljava/lang/String;');
          setAdError(`广告初始化失败:${st}${detail ? ` (${detail})` : ''}`);
          finish(false);
          return;
        }
        if (Date.now() - t0 > INIT_POLL_MAX_MS) {
          setAdError('广告初始化超时');
          finish(false);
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

  showBanner(): void {
    if (!hasPrivacyConsent()) return;
    this.ensureInit((ok) => {
      if (!ok) return;
      const r = callBridge(
        'showBanner',
        '(I)Ljava/lang/String;',
        GameConfig.TAPAD_BANNER_SPACE_ID,
      );
      console.log('[AdGate] showBanner =>', r);
    });
  }

  hideBanner(): void {
    if (!sys.isNative || sys.os !== sys.OS.ANDROID) return;
    callBridge('hideBanner', '()Ljava/lang/String;');
  }

  warmUp(done?: (ok: boolean) => void): void {
    if (!hasPrivacyConsent()) {
      setAdError('未同意隐私');
      done?.(false);
      return;
    }
    // TapPlay：不卡权限；广告 init 尽力而为，不挡进游戏
    if (isTapPlayEnvironment()) {
      console.log('[AdGate] warmUp skip perms (TapPlay)');
      done?.(true);
      this.ensureInit(() => {});
      return;
    }
    // 权限门：先 probe，不先 ensureInit（避免 SDK/密钥加载挂死「正在申请权限…」）
    const finish = (ok: boolean) => {
      done?.(ok);
      if (ok) this.ensureInit(() => {});
    };
    const start = callBridge('probeAdPermissions', '()Ljava/lang/String;');
    console.log('[AdGate] probeAdPermissions =>', start);
    if (start === 'ok') {
      finish(true);
      return;
    }
    if (start === 'no_activity' || start === 'denied' || start === 'failed') {
      if (isTapPlayEnvironment()) {
        console.log('[AdGate] probe fail → TapPlay soft pass', start);
        finish(true);
        return;
      }
      finish(false);
      return;
    }
    const t0 = Date.now();
    const tick = () => {
      const st = callBridge('pollAdPermissions', '()Ljava/lang/String;');
      if (st === 'ok') {
        console.log('[AdGate] pollAdPermissions => ok');
        finish(true);
        return;
      }
      if (st === 'timeout') {
        // 挂满超时：多半沙箱弹不出框（检测漏网保险）
        console.log('[AdGate] pollAdPermissions timeout soft pass');
        finish(true);
        return;
      }
      if (st === 'denied' || st === 'no_activity') {
        if (isTapPlayEnvironment()) {
          console.log('[AdGate] poll denied → TapPlay soft pass', st);
          finish(true);
          return;
        }
        console.log('[AdGate] pollAdPermissions =>', st);
        finish(false);
        return;
      }
      if (Date.now() - t0 > PERM_POLL_MAX_MS) {
        console.log('[AdGate] pollAdPermissions TS timeout soft pass');
        finish(true);
        return;
      }
      setTimeout(tick, PERM_POLL_MS);
    };
    setTimeout(tick, PERM_POLL_MS);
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

/** TapPlay / 沙箱：系统权限门不可用，启动链应跳过硬等。 */
export function isTapPlayEnvironment(): boolean {
  if (!sys.isNative || sys.os !== sys.OS.ANDROID) return false;
  try {
    return callBridge('isTapPlayEnv', '()Ljava/lang/String;') === '1';
  } catch {
    return false;
  }
}

/** 非 Android 真机直接视为已过门（编辑器可进） */
export function hasAdPermGateDone(): boolean {
  if (!sys.isNative || sys.os !== sys.OS.ANDROID) return true;
  try {
    return sys.localStorage.getItem(AD_PERM_GATE_KEY) === '1';
  } catch {
    return false;
  }
}

/** 仅权限通过后写 true；拒绝不写 */
export function setAdPermGateDone(ok: boolean): void {
  try {
    if (ok) sys.localStorage.setItem(AD_PERM_GATE_KEY, '1');
    else sys.localStorage.removeItem(AD_PERM_GATE_KEY);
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
