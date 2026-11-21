import { AudioClip, AudioSource, Node, resources } from 'cc';
import { GameConfig } from '../config/GameConfig';

export type SfxKey =
  | 'click'
  | 'switch'
  | 'merge'
  | 'mergeBig'
  | 'combo'
  | 'star'
  | 'spawn'
  | 'win'
  | 'fail';

const PATHS: Record<SfxKey, string> = {
  click: 'audio/ui/click1',
  switch: 'audio/ui/switch1',
  merge: 'audio/sfx/merge',
  /** 高阶/高连击：复用已有未接线 UI 音 */
  mergeBig: 'audio/ui/switch3',
  combo: 'audio/ui/rollover1',
  star: 'audio/ui/click2',
  spawn: 'audio/sfx/spawn',
  win: 'audio/sfx/win',
  fail: 'audio/sfx/fail',
};

/** 轻量音效总线：失败静默，受 SOUND_ENABLED 开关控制 */
export const AudioBus = {
  _source: null as AudioSource | null,
  _clips: {} as Partial<Record<SfxKey, AudioClip>>,
  _ready: false,

  attach(host: Node): void {
    let src = host.getComponent(AudioSource);
    if (!src) src = host.addComponent(AudioSource);
    this._source = src;
  },

  preload(done: () => void): void {
    const keys = Object.keys(PATHS) as SfxKey[];
    const paths = keys.map((k) => PATHS[k]);
    let left = paths.length;
    if (left === 0) {
      this._ready = true;
      done();
      return;
    }
    keys.forEach((key, i) => {
      resources.load(paths[i], AudioClip, (err, clip) => {
        if (!err && clip) this._clips[key] = clip;
        left -= 1;
        if (left <= 0) {
          this._ready = true;
          done();
        }
      });
    });
  },

  play(key: SfxKey, volume = 1): void {
    if (!GameConfig.SOUND_ENABLED || !this._source) return;
    const clip = this._clips[key];
    if (!clip) return;
    try {
      this._source.playOneShot(clip, volume);
    } catch {
      /* ignore */
    }
  },
};
