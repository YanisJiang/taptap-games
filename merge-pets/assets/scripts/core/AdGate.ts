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

/** 开发用：不播真广告，激励默认 completed */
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
  } catch {
    return 'failed';
  }
}

/** 真机：Dirichlet 经 TapAdBridge；无 SDK/密钥/隐私同意时回落 Fake */
export class NativeAdGate implements IAdGate {
  private fake = new FakeAdGate();
  private ready = false;
  private initTried = false;

  ensureInit(done: (ok: boolean) => void): void {
    if (this.ready) {
      done(true);
      return;
    }
    if (!sys.isNative || sys.os !== sys.OS.ANDROID) {
      done(false);
      return;
    }
    if (!hasPrivacyConsent()) {
      done(false);
      return;
    }
    loadMediaKey((key) => {
      if (!key) {
        done(false);
        return;
      }
      this.initTried = true;
      const r = callBridge(
        'initSdk',
        '(Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;',
        String(GameConfig.TAPAD_MEDIA_ID),
        GameConfig.TAPAD_MEDIA_NAME,
        key,
      );
      this.ready = r === 'ok';
      done(this.ready);
    });
  }

  showRewarded(): Promise<RewardedResult> {
    return new Promise((resolve) => {
      this.ensureInit((ok) => {
        if (!ok) {
          void this.fake.showRewarded().then(resolve);
          return;
        }
        const r = callBridge(
          'showRewarded',
          '(I)Ljava/lang/String;',
          GameConfig.TAPAD_REWARDED_SPACE_ID,
        );
        if (r === 'completed' || r === 'skipped' || r === 'failed') resolve(r);
        else resolve('failed');
      });
    });
  }

  showInterstitial(levelId: number): Promise<InterstitialResult> {
    if (!canShowInterstitial(levelId)) return Promise.resolve('skipped');
    return new Promise((resolve) => {
      this.ensureInit((ok) => {
        if (!ok) {
          markInterstitialShown();
          resolve('shown');
          return;
        }
        const r = callBridge(
          'showInterstitial',
          '(I)Ljava/lang/String;',
          GameConfig.TAPAD_INTERSTITIAL_SPACE_ID,
        );
        if (r === 'shown') {
          markInterstitialShown();
          resolve('shown');
        } else {
          resolve('skipped');
        }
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
