package com.cocos.game;

import android.app.Activity;
import android.util.Log;

import com.taptap.sdk.compliance.TapTapCompliance;
import com.taptap.sdk.compliance.TapTapComplianceCallback;
import com.taptap.sdk.compliance.option.TapTapComplianceOptions;
import com.taptap.sdk.core.TapTapRegion;
import com.taptap.sdk.core.TapTapSdk;
import com.taptap.sdk.core.TapTapSdkOptions;
import com.taptap.sdk.initializer.api.TapInitCallback;
import com.taptap.sdk.initializer.api.model.ScreenOrientation;
import com.taptap.sdk.kit.internal.callback.TapTapCallback;
import com.taptap.sdk.kit.internal.exception.TapTapException;
import com.taptap.sdk.login.Scopes;
import com.taptap.sdk.login.TapTapAccount;
import com.taptap.sdk.login.TapTapLogin;

import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Tap 登录 + 合规。startAuth 立即返回，勿在 JS 线程阻塞；用 pollAuthResult 取结果。
 */
public final class TapAuthBridge {
    private static final String TAG = "TapAuthBridge";
    private static volatile boolean sSdkInited = false;
    private static volatile boolean sAuthOk = false;
    /** idle | pending | ok | cancelled | restricted | failed | no_activity */
    private static final AtomicReference<String> sStatus = new AtomicReference<>("idle");

    private TapAuthBridge() {}

    private static Activity activity() {
        return AppActivity.getActivity();
    }

    /** 立即返回：ok | started | failed | no_activity */
    public static String startAuth(String clientId, String clientToken) {
        if (sAuthOk) {
            sStatus.set("ok");
            return "ok";
        }
        if ("pending".equals(sStatus.get())) return "started";

        Activity act = activity();
        if (act == null) {
            sStatus.set("no_activity");
            return "no_activity";
        }
        if (clientId == null || clientId.isEmpty() || clientToken == null || clientToken.isEmpty()) {
            sStatus.set("failed");
            return "failed";
        }

        sStatus.set("pending");
        act.runOnUiThread(() -> {
            try {
                ensureSdk(act, clientId, clientToken, (initOk, initErr) -> {
                    if (!initOk) {
                        Log.e(TAG, "init fail: " + initErr);
                        finish("failed");
                        return;
                    }
                    loginThenCompliance(act);
                });
            } catch (Throwable t) {
                Log.e(TAG, "startAuth", t);
                finish("failed");
            }
        });
        return "started";
    }

    /** idle | pending | ok | cancelled | restricted | failed | no_activity */
    public static String pollAuthResult() {
        return sStatus.get();
    }

    public static String isAuthOk() {
        return sAuthOk ? "ok" : "no";
    }

    public static String logout() {
        try {
            TapTapLogin.logout();
            TapTapCompliance.exit();
        } catch (Throwable t) {
            Log.w(TAG, "logout", t);
        }
        sAuthOk = false;
        sStatus.set("idle");
        return "ok";
    }

    private static void finish(String result) {
        if ("ok".equals(result)) sAuthOk = true;
        sStatus.set(result);
        Log.i(TAG, "auth finished: " + result);
    }

    private interface InitDone {
        void onDone(boolean ok, String err);
    }

    private static void ensureSdk(Activity act, String clientId, String clientToken, InitDone cb) {
        if (sSdkInited) {
            cb.onDone(true, null);
            return;
        }
        TapTapSdkOptions options = new TapTapSdkOptions(clientId, clientToken, TapTapRegion.CN);
        options.setScreenOrientation(ScreenOrientation.PORTRAIT);
        options.setEnableLog(true);
        TapTapComplianceOptions compliance =
                new TapTapComplianceOptions(false, false);

        CountDownLatch initLatch = new CountDownLatch(1);
        AtomicReference<String> initErr = new AtomicReference<>(null);

        TapTapSdk.addInitCallback(new TapInitCallback() {
            @Override
            public void onInitSuccess() {
                sSdkInited = true;
                initLatch.countDown();
            }

            @Override
            public void onInitFail(int errorCode, String errorMsg) {
                Log.e(TAG, "onInitFail " + errorCode + " " + errorMsg);
                initErr.set(errorCode + ":" + errorMsg);
                initLatch.countDown();
            }
        });

        TapTapSdk.init(act.getApplicationContext(), options, compliance);

        new Thread(() -> {
            try {
                initLatch.await(30, TimeUnit.SECONDS);
            } catch (InterruptedException ignored) {
            }
            act.runOnUiThread(() -> {
                if (sSdkInited) cb.onDone(true, null);
                else cb.onDone(false, initErr.get() != null ? initErr.get() : "timeout");
            });
        }, "TapAuth-InitWait").start();
    }

    private static void loginThenCompliance(Activity act) {
        TapTapAccount cached = TapTapLogin.getCurrentTapAccount();
        if (cached != null && cached.getOpenId() != null && !cached.getOpenId().isEmpty()) {
            Log.i(TAG, "reuse cached account");
            runCompliance(act, cached.getOpenId());
            return;
        }

        String[] scopes = new String[] {Scopes.SCOPE_BASIC_INFO};
        Log.i(TAG, "loginWithScopes…");
        TapTapLogin.loginWithScopes(
                act,
                scopes,
                new TapTapCallback<TapTapAccount>() {
                    @Override
                    public void onSuccess(TapTapAccount account) {
                        String openId = account != null ? account.getOpenId() : null;
                        if (openId == null || openId.isEmpty()) {
                            finish("failed");
                            return;
                        }
                        runCompliance(act, openId);
                    }

                    @Override
                    public void onCancel() {
                        finish("cancelled");
                    }

                    @Override
                    public void onFail(TapTapException exception) {
                        Log.e(TAG, "login fail", exception);
                        finish("failed");
                    }
                });
    }

    private static void runCompliance(Activity act, String openId) {
        Log.i(TAG, "compliance startup openIdLen=" + openId.length());
        TapTapCompliance.registerComplianceCallback(new TapTapComplianceCallback() {
            @Override
            public void onComplianceResult(int code, Map<String, ?> extras) {
                Log.i(TAG, "compliance code=" + code);
                switch (code) {
                    case 500:
                        finish("ok");
                        break;
                    case 1000:
                    case 1001:
                    case 9002:
                        finish("cancelled");
                        break;
                    case 1030:
                    case 1050:
                    case 1100:
                        finish("restricted");
                        break;
                    case 1200:
                    default:
                        finish("failed");
                        break;
                }
            }
        });
        TapTapCompliance.startup(act, openId);
    }
}
