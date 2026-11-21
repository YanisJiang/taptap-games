import { JsonAsset, native, resources, sys } from 'cc';
import { GameConfig } from '../config/GameConfig';

export type AuthResult = 'ok' | 'cancelled' | 'restricted' | 'failed' | 'skipped' | 'no_sdk';

type TapSecrets = { tapClientId?: string; tapClientToken?: string };

const BRIDGE = 'com/cocos/game/TapAuthBridge';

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

/** 真机：Tap 登录 + 合规；编辑器/关开关 → skipped */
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
    const r = callBridge(
      'startAuth',
      '(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;',
      s.tapClientId,
      s.tapClientToken,
    );
    if (
      r === 'ok' ||
      r === 'cancelled' ||
      r === 'restricted' ||
      r === 'failed' ||
      r === 'skipped' ||
      r === 'no_sdk'
    ) {
      done(r);
    } else if (r === 'no_activity') {
      done('failed');
    } else {
      done('failed');
    }
  });
}
