import { GameConfig } from '../config/GameConfig';
import { canShowInterstitial, markInterstitialShown } from './ProgressStore';

export type RewardedResult = 'completed' | 'skipped' | 'failed';
export type InterstitialResult = 'shown' | 'skipped';

export interface IAdGate {
  showRewarded(): Promise<RewardedResult>;
  showInterstitial(levelId: number): Promise<InterstitialResult>;
}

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

/** 真机占位：未接 SDK 时行为同 Fake；接 SDK 后只改此类 */
export class NativeAdGate implements IAdGate {
  private fake = new FakeAdGate();

  async showRewarded(): Promise<RewardedResult> {
    // TODO: 调用 Android 广告桥；无填充 → failed
    return this.fake.showRewarded();
  }

  async showInterstitial(levelId: number): Promise<InterstitialResult> {
    if (!canShowInterstitial(levelId)) return 'skipped';
    // TODO: 调用插屏；无填充静默 skipped
    markInterstitialShown();
    return 'shown';
  }
}

export function createAdGate(): IAdGate {
  return GameConfig.ADS_ENABLED ? new NativeAdGate() : new FakeAdGate();
}
