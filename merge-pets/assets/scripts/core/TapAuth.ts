import { JsonAsset, native, resources, sys } from 'cc';
import { GameConfig } from '../config/GameConfig';

export type AuthResult = 'ok' | 'cancelled' | 'restricted' | 'failed' | 'skipped' | 'no_sdk';

type TapSecrets = { tapClientId?: string; tapClientToken?: string };

const BRIDGE = 'com/cocos/game/TapAuthBridge';
const POLL_MS = 400;
const POLL_MAX_MS = 180000;

let cachedSecrets: TapSecrets | null | undefined;

function loadTapSecrets(done: (s: TapSecrets | null) => void): void {
  if (cachedSecrets !== undefined) {
    done(cachedSecrets);
    return;
  }
  resources.load('config/ad-secrets', JsonAsset, (err, asset) => {
    if (err || !asset) {
      cachedSecrets = null;
      done(null);
      return;
    }
    const data = asset.json as TapSecrets;
    const id = typeof data?.tapClientId === 'string' ? data.tapClientId.trim() : '';
    const token = typeof data?.tapClientToken === 'string' ? data.tapClientToken.trim() : '';
    cachedSecrets = id.length > 4 && token.length > 8 ? { tapClientId: id, tapClientToken: token } : null;
    done(cachedSecrets);
  });
}

function callBridge(method: string, signature: string, ...args: unknown[]): string {
  if (!sys.isNative || sys.os !== sys.OS.ANDROID) return 'skipped';
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ref = (native as any)?.reflection?.callStaticMethod;
    if (typeof ref !== 'function') return 'no_sdk';
    const r = ref(BRIDGE, method, signature, ...args);
    return typeof r === 'string' ? r : String(r ?? 'failed');
  } catch {
    return 'failed';
  }
}

function mapPoll(r: string): AuthResult | 'pending' {
  if (r === 'pending' || r === 'idle') return 'pending';
  if (
    r === 'ok' ||
    r === 'cancelled' ||
    r === 'restricted' ||
    r === 'failed' ||
    r === 'skipped' ||
    r === 'no_sdk'
  ) {
    return r;
  }
  if (r === 'no_activity') return 'failed';
  return 'failed';
}

/** 真机：异步 Tap 登录 + 合规（不阻塞 JS）；编辑器 / 关开关 → skipped */
export function ensureTapAuth(done: (r: AuthResult) => void): void {
  if (!GameConfig.TAP_AUTH_ENABLED) {
    done('skipped');
    return;
  }
  if (!sys.isNative || sys.os !== sys.OS.ANDROID) {
    done('skipped');
    return;
  }
  loadTapSecrets((s) => {
    if (!s?.tapClientId || !s?.tapClientToken) {
      done('failed');
      return;
    }
    const start = callBridge(
      'startAuth',
      '(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;',
      s.tapClientId,
      s.tapClientToken,
    );
    if (start === 'ok') {
      done('ok');
      return;
    }
    if (start === 'failed' || start === 'no_activity' || start === 'no_sdk') {
      done(start === 'no_sdk' ? 'no_sdk' : 'failed');
      return;
    }
    const t0 = Date.now();
    const tick = () => {
      const mapped = mapPoll(callBridge('pollAuthResult', '()Ljava/lang/String;'));
      if (mapped !== 'pending') {
        done(mapped);
        return;
      }
      if (Date.now() - t0 > POLL_MAX_MS) {
        done('failed');
        return;
      }
      setTimeout(tick, POLL_MS);
    };
    setTimeout(tick, POLL_MS);
  });
}
