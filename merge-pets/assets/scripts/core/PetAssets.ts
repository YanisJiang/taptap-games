import type { PetLevel } from './Types';
import type { SpriteFrame } from 'cc';

/**
 * 几何视觉轮：弃用 Kenney 萌宠贴图，棋子/图鉴走 PetDraw 矢量。
 * preload 仍立即回调，避免卡住启动链。
 */
export const PetAssets = {
  preload(done: () => void): void {
    done();
  },

  get(_level: PetLevel): SpriteFrame | null {
    return null;
  },

  readyCount(): number {
    return 0;
  },
};
