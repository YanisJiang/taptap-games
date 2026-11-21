import { ImageAsset, SpriteFrame, Texture2D, resources } from 'cc';
import type { PetLevel } from './Types';

const frames: Partial<Record<PetLevel, SpriteFrame>> = {};

function frameFromImage(img: ImageAsset): SpriteFrame {
  const tex = new Texture2D();
  tex.image = img;
  const sf = new SpriteFrame();
  sf.texture = tex;
  return sf;
}

function loadLevel(level: PetLevel, done: () => void): void {
  resources.load(`textures/pets/lv${level}/spriteFrame`, SpriteFrame, (err, sf) => {
    if (!err && sf) {
      frames[level] = sf;
      done();
      return;
    }
    resources.load(`textures/pets/lv${level}`, ImageAsset, (e2, img) => {
      if (!e2 && img) frames[level] = frameFromImage(img);
      done();
    });
  });
}

/** Kenney Animal Pack Round：lv1～8 贴图缓存 */
export const PetAssets = {
  preload(done: () => void): void {
    let left = 8;
    for (let lv = 1; lv <= 8; lv++) {
      loadLevel(lv as PetLevel, () => {
        left -= 1;
        if (left <= 0) done();
      });
    }
  },

  get(level: PetLevel): SpriteFrame | null {
    return frames[level] ?? null;
  },

  readyCount(): number {
    return Object.keys(frames).length;
  },
};
