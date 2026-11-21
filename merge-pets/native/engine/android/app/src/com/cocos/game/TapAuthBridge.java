package com.cocos.game;

import android.app.Activity;
import android.util.Log;

import androidx.annotation.NonNull;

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
 * TapTap 登录 + 合规实名桥。由 TS TapAuth 调用；结果字符串见 startAuth。
 */
public final class TapAuthBridge {
    private static final String TAG = "TapAuthBridge";
    private static volatile boolean sSdkInited = false;
    private static volatile boolean sAuthOk = false;

    private TapAuthBridge() {}

    private static Activity activity() {
        return AppActivity.getActivity();
    }

    /** @return ok | cancelled | restricted | failed | no_activity */
    public static String startAuth(String clientId, String clientToken) {
        if (sAuthOk) return "ok";
        Activity act = activity();
        if (act == null) return "no_activity";
        if (clientId == null || clientId.isEmpty() || clientToken == null || clientToken.isEmpty()) {
            return "failed";
        }

        AtomicReference<String> result = new AtomicReference<>("failed");
        CountDownLatch done = new CountDownLatch(1);

        act.runOnUiThread(() -> {
            try {
                ensureSdk(act, clientId, clientToken, (initOk, initErr) -> {
                    if (!initOk) {
                        Log.e(TAG, "init fail: " + initErr);
                        result.set("failed");
                        done.countDown();
                        return;
                    }
                    loginThenCompliance(act, result, done);
                });
            } catch (Throwable t) {
                Log.e(TAG, "startAuth", t);
                result.set("failed");
                done.countDown();
            }
        });

        try {
            if (!done.await(180, TimeUnit.SECONDS)) {
                return "failed";
            }
        } catch (InterruptedException e) {
            return "failed";
        }
        String r = result.get();
        if ("ok".equals(r)) sAuthOk = true;
        return r;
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
        return "ok";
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
                new TapTapComplianceOptions(false /* showSwitchAccount */, false /* useAgeRange silent */);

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
        }).start();
    }

    private static void loginThenCompliance(
            Activity act, AtomicReference<String> result, CountDownLatch done) {
        TapTapAccount cached = TapTapLogin.getCurrentTapAccount();
        if (cached != null && cached.getOpenId() != null && !cached.getOpenId().isEmpty()) {
            runCompliance(act, cached.getOpenId(), result, done);
            return;
        }

        String[] scopes = new String[] {Scopes.SCOPE_BASIC_INFO};
        TapTapLogin.loginWithScopes(
                act,
                scopes,
                new TapTapCallback<TapTapAccount>() {
                    @Override
                    public void onSuccess(TapTapAccount account) {
                        String openId = account != null ? account.getOpenId() : null;
                        if (openId == null || openId.isEmpty()) {
                            result.set("failed");
                            done.countDown();
                            return;
                        }
                        runCompliance(act, openId, result, done);
                    }

                    @Override
                    public void onCancel() {
                        result.set("cancelled");
                        done.countDown();
                    }

                    @Override
                    public void onFail(@NonNull TapTapException exception) {
                        Log.e(TAG, "login fail", exception);
                        result.set("failed");
                        done.countDown();
                    }
                });
    }

    private static void runCompliance(
            Activity act, String openId, AtomicReference<String> result, CountDownLatch done) {
        TapTapCompliance.registerComplianceCallback(new TapTapComplianceCallback() {
            @Override
            public void onComplianceResult(int code, Map<String, ?> extras) {
                Log.i(TAG, "compliance code=" + code);
                switch (code) {
                    case 500:
                        result.set("ok");
                        break;
                    case 1000:
                    case 1001:
                    case 9002:
                        result.set("cancelled");
                        break;
                    case 1030:
                    case 1050:
                    case 1100:
                        result.set("restricted");
                        break;
                    case 1200:
                    default:
                        result.set("failed");
                        break;
                }
                done.countDown();
            }
        });
        TapTapCompliance.startup(act, openId);
    }
}
