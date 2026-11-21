import { AudioClip, AudioSource, Node, resources } from 'cc';
import { GameConfig } from '../config/GameConfig';

export type SfxKey =
  | 'click'
  | 'switch'
  | 'merge'
  | 'mergeBig'
  | 'mergeBass'
  | 'combo'
  | 'star'
  | 'spawn'
  | 'win'
  | 'winTail'
  | 'fail';

/** Kenney Digital Audio（CC0）清脆电子叮；合成链路不再复用 UI click */
const PATHS: Record<SfxKey, string> = {
  click: 'audio/ui/click1',
  switch: 'audio/ui/switch1',
  merge: 'audio/sfx/merge',
  mergeBig: 'audio/sfx/mergeBig',
  mergeBass: 'audio/sfx/mergeBass',
  combo: 'audio/sfx/combo',
  star: 'audio/sfx/star',
  spawn: 'audio/sfx/spawn',
  win: 'audio/sfx/win',
  winTail: 'audio/sfx/winTail',
  fail: 'audio/sfx/fail',
};

const PITCH_MAX = 1.4;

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

  /**
   * @param pitch 相对音高，默认 1；会短暂写入 AudioSource.pitch，播完立刻写回 1
   */
  play(key: SfxKey, volume = 1, pitch = 1): void {
    if (!GameConfig.SOUND_ENABLED || !this._source) return;
    const clip = this._clips[key];
    if (!clip) return;
    const src = this._source;
    const p = Math.min(PITCH_MAX, Math.max(0.85, pitch));
    try {
      src.pitch = p;
      src.playOneShot(clip, volume);
    } catch {
      /* ignore */
    } finally {
      src.pitch = 1;
    }
  },

  /** 连击升高时的 pitch：1.0 起步，每层 +0.045，封顶 1.4 */
  pitchForCombo(combo: number): number {
    if (combo <= 1) return 1;
    return Math.min(PITCH_MAX, 1 + (combo - 1) * 0.045);
  },

  /** 合成分层：低音垫 + merge/mergeBig + 连击尖音 */
  playMergeLayered(opts: { big: boolean; combo: number }): void {
    const pitch = this.pitchForCombo(opts.combo);
    this.play('mergeBass', 0.45, Math.max(0.85, pitch * 0.85));
    this.play(opts.big ? 'mergeBig' : 'merge', opts.combo >= 2 ? 1 : 0.95, pitch);
    if (opts.combo >= 2) {
      this.play('combo', 0.9, Math.min(PITCH_MAX, pitch + 0.06));
    }
  },
};
