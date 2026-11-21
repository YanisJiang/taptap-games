package com.cocos.game;

import android.app.Activity;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;

import java.lang.reflect.Method;
import java.lang.reflect.Proxy;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Dirichlet / TapADN 反射桥（SDK 5.3.x）：
 * 全部异步：init / 激励 / 插屏立即返回 pending，JS 侧 poll* 轮询。
 * 禁止在 callStaticMethod 线程上 await，否则会主线程死锁 ANR。
 */
public final class TapAdBridge {
    private static final String TAG = "TapAdBridge";
    private static volatile boolean sInited = false;
    /** idle | pending | ok | failed | no_sdk | no_activity */
    private static volatile String sInitStatus = "idle";
    private static volatile String sLastError = "";
    private static Object sTapAdNative;

    /** idle | pending | completed | skipped | failed */
    private static volatile String sRewardStatus = "idle";
    /** idle | pending | shown | skipped */
    private static volatile String sInterstitialStatus = "idle";

    private TapAdBridge() {}

    private static Activity activity() {
        return AppActivity.getActivity();
    }

    public static String initSdk(String mediaId, String mediaName, String mediaKey) {
        Log.i(TAG, "initSdk called mediaId=" + mediaId + " name=" + mediaName
                + " keyLen=" + (mediaKey == null ? 0 : mediaKey.length())
                + " status=" + sInitStatus);
        Activity act = activity();
        if (act == null) {
            sInitStatus = "no_activity";
            sLastError = "no_activity";
            return "no_activity";
        }
        if (sInited && sTapAdNative != null) {
            sInitStatus = "ok";
            return "ok";
        }
        if ("pending".equals(sInitStatus)) {
            return "pending";
        }
        try {
            Class<?> cfgBuilderClz = Class.forName("com.tapsdk.tapad.TapAdConfig$Builder");
            Object builder = cfgBuilderClz.getDeclaredConstructor().newInstance();
            long mid = Long.parseLong(mediaId);
            builder = cfgBuilderClz.getMethod("withMediaId", long.class).invoke(builder, mid);
            builder = cfgBuilderClz.getMethod("withMediaName", String.class).invoke(builder, mediaName);
            builder = cfgBuilderClz.getMethod("withMediaKey", String.class).invoke(builder, mediaKey);
            builder = cfgBuilderClz.getMethod("enableDebug", boolean.class).invoke(builder, true);
            Object config = cfgBuilderClz.getMethod("build").invoke(builder);

            Class<?> sdkClz = Class.forName("com.tapsdk.tapad.TapAdSdk");
            Method init = sdkClz.getMethod("init", Context.class, Class.forName("com.tapsdk.tapad.TapAdConfig"));
            Class<?> managerClz = Class.forName("com.tapsdk.tapad.TapAdManager");
            Method getManager = managerClz.getMethod("get");
            Method createNative = managerClz.getMethod("createAdNative", Context.class);

            sInitStatus = "pending";
            sLastError = "";
            act.runOnUiThread(() -> {
                try {
                    init.invoke(null, act.getApplicationContext(), config);
                    Object manager = getManager.invoke(null);
                    Object nativeAd = createNative.invoke(manager, act);
                    if (nativeAd == null) {
                        throw new IllegalStateException("createAdNative returned null");
                    }
                    try {
                        Method reqPerm = managerClz.getMethod("requestPermissionIfNecessary", Context.class);
                        reqPerm.invoke(manager, act);
                    } catch (Throwable ignored) {
                        /* optional */
                    }
                    sTapAdNative = nativeAd;
                    sInited = true;
                    sInitStatus = "ok";
                    Log.i(TAG, "initSdk ok via TapAdManager.createAdNative");
                } catch (Throwable t) {
                    Log.e(TAG, "init failed", t);
                    sLastError = t.getClass().getSimpleName() + ":" + String.valueOf(t.getMessage());
                    sInitStatus = "failed";
                }
            });
            return "pending";
        } catch (ClassNotFoundException e) {
            Log.w(TAG, "Dirichlet SDK not on classpath; place aar in app/libs", e);
            sInitStatus = "no_sdk";
            sLastError = "no_sdk";
            return "no_sdk";
        } catch (Throwable t) {
            Log.e(TAG, "initSdk error", t);
            sInitStatus = "failed";
            sLastError = t.getClass().getSimpleName() + ":" + String.valueOf(t.getMessage());
            return "failed";
        }
    }

    public static String pollInit() {
        if (sInited && sTapAdNative != null) {
            sInitStatus = "ok";
            return "ok";
        }
        String st = sInitStatus;
        if ("failed".equals(st) || "no_sdk".equals(st)) {
            Log.w(TAG, "pollInit => " + st + " err=" + sLastError);
        }
        return st == null ? "idle" : st;
    }

    public static String lastError() {
        return sLastError == null ? "" : sLastError;
    }

    /** 启动激励：立即返回 pending/failed；用 {@link #pollRewarded()} 取结果 */
    public static String showRewarded(int spaceId) {
        if (!sInited || sTapAdNative == null) {
            sRewardStatus = "failed";
            return "failed";
        }
        Activity act = activity();
        if (act == null) {
            sRewardStatus = "failed";
            return "failed";
        }
        if ("pending".equals(sRewardStatus)) {
            return "pending";
        }
        sRewardStatus = "pending";
        act.runOnUiThread(() -> {
            try {
                loadAndShowReward(act, spaceId);
            } catch (Throwable t) {
                Log.e(TAG, "showRewarded", t);
                sRewardStatus = "failed";
                sLastError = t.getClass().getSimpleName() + ":" + String.valueOf(t.getMessage());
            }
        });
        return "pending";
    }

    public static String pollRewarded() {
        String st = sRewardStatus;
        return st == null ? "idle" : st;
    }

    /** 启动插屏：立即 pending；用 {@link #pollInterstitial()} */
    public static String showInterstitial(int spaceId) {
        if (!sInited || sTapAdNative == null) {
            sInterstitialStatus = "skipped";
            return "skipped";
        }
        Activity act = activity();
        if (act == null) {
            sInterstitialStatus = "skipped";
            return "skipped";
        }
        if ("pending".equals(sInterstitialStatus)) {
            return "pending";
        }
        sInterstitialStatus = "pending";
        act.runOnUiThread(() -> {
            try {
                loadAndShowInterstitial(act, spaceId);
            } catch (Throwable t) {
                Log.e(TAG, "showInterstitial", t);
                sInterstitialStatus = "skipped";
            }
        });
        return "pending";
    }

    public static String pollInterstitial() {
        String st = sInterstitialStatus;
        return st == null ? "idle" : st;
    }

    private static void loadAndShowReward(Activity act, int spaceId) throws Exception {
        Class<?> reqBuilderClz = Class.forName("com.tapsdk.tapad.AdRequest$Builder");
        Object reqBuilder = reqBuilderClz.getDeclaredConstructor().newInstance();
        reqBuilder = reqBuilderClz.getMethod("withSpaceId", long.class).invoke(reqBuilder, (long) spaceId);
        Object request = reqBuilderClz.getMethod("build").invoke(reqBuilder);

        final AtomicBoolean shown = new AtomicBoolean(false);
        Class<?> listenerClz = Class.forName("com.tapsdk.tapad.TapAdNative$RewardVideoAdListener");
        Object listener = Proxy.newProxyInstance(
                listenerClz.getClassLoader(),
                new Class<?>[] {listenerClz},
                (proxy, method, args) -> {
                    String name = method.getName();
                    if ("onError".equals(name)) {
                        Object code = args != null && args.length > 0 ? args[0] : "?";
                        Object msg = args != null && args.length > 1 ? args[1] : "";
                        Log.w(TAG, "reward onError code=" + code + " msg=" + msg);
                        sLastError = "reward:" + code + ":" + msg;
                        sRewardStatus = "failed";
                    } else if ("onRewardVideoAdLoad".equals(name) || "onRewardVideoCached".equals(name)) {
                        Object ad = args != null && args.length > 0 ? args[0] : null;
                        if (ad == null) return defaultValue(method.getReturnType());
                        long delay = "onRewardVideoCached".equals(name) ? 0L : 900L;
                        new Handler(Looper.getMainLooper()).postDelayed(() -> {
                            if (!shown.compareAndSet(false, true)) return;
                            try {
                                wireRewardAd(ad);
                            } catch (Throwable t) {
                                Log.e(TAG, "show reward", t);
                                sLastError = t.getClass().getSimpleName() + ":" + String.valueOf(t.getMessage());
                                sRewardStatus = "failed";
                            }
                        }, delay);
                    }
                    return defaultValue(method.getReturnType());
                });

        Method load = sTapAdNative.getClass().getMethod(
                "loadRewardVideoAd",
                Class.forName("com.tapsdk.tapad.AdRequest"),
                listenerClz);
        load.invoke(sTapAdNative, request, listener);

        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            if ("pending".equals(sRewardStatus)) {
                Log.w(TAG, "reward load timeout");
                sLastError = "reward_timeout";
                sRewardStatus = "failed";
            }
        }, 25000);
    }

    private static void wireRewardAd(Object ad) throws Exception {
        if (!"pending".equals(sRewardStatus)) return;
        try {
            Object valid = ad.getClass().getMethod("isValid").invoke(ad);
            if (Boolean.FALSE.equals(valid)) {
                Log.w(TAG, "reward ad invalid");
            }
        } catch (Throwable ignored) {
            /* optional */
        }

        Class<?> interactionClz = Class.forName("com.tapsdk.tapad.TapRewardVideoAd$RewardAdInteractionListener");
        Object interaction = Proxy.newProxyInstance(
                interactionClz.getClassLoader(),
                new Class<?>[] {interactionClz},
                (proxy, method, args) -> {
                    String name = method.getName();
                    if ("onRewardVerify".equals(name)) {
                        sRewardStatus = "completed";
                    } else if ("onSkippedVideo".equals(name)) {
                        if (!"completed".equals(sRewardStatus)) sRewardStatus = "skipped";
                    } else if ("onAdClose".equals(name) || "onVideoComplete".equals(name)) {
                        if ("pending".equals(sRewardStatus)) sRewardStatus = "skipped";
                    } else if ("onVideoError".equals(name)) {
                        if (!"completed".equals(sRewardStatus)) sRewardStatus = "failed";
                    }
                    return defaultValue(method.getReturnType());
                });
        ad.getClass()
                .getMethod("setRewardAdInteractionListener", interactionClz)
                .invoke(ad, interaction);
        ad.getClass().getMethod("showRewardVideoAd", Activity.class).invoke(ad, activity());
        Log.i(TAG, "showRewardVideoAd called");
    }

    private static void loadAndShowInterstitial(Activity act, int spaceId) throws Exception {
        Class<?> reqBuilderClz = Class.forName("com.tapsdk.tapad.AdRequest$Builder");
        Object reqBuilder = reqBuilderClz.getDeclaredConstructor().newInstance();
        reqBuilder = reqBuilderClz.getMethod("withSpaceId", long.class).invoke(reqBuilder, (long) spaceId);
        Object request = reqBuilderClz.getMethod("build").invoke(reqBuilder);

        Class<?> listenerClz = Class.forName("com.tapsdk.tapad.TapAdNative$InterstitialAdListener");
        Object listener = Proxy.newProxyInstance(
                listenerClz.getClassLoader(),
                new Class<?>[] {listenerClz},
                (proxy, method, args) -> {
                    String name = method.getName();
                    if ("onError".equals(name)) {
                        Log.w(TAG, "interstitial onError");
                        sInterstitialStatus = "skipped";
                    } else if ("onInterstitialAdLoad".equals(name)) {
                        Object ad = args != null && args.length > 0 ? args[0] : null;
                        if (ad != null) {
                            try {
                                Class<?> iClz = Class.forName(
                                        "com.tapsdk.tapad.TapInterstitialAd$InterstitialAdInteractionListener");
                                Object iListener = Proxy.newProxyInstance(
                                        iClz.getClassLoader(),
                                        new Class<?>[] {iClz},
                                        (p2, m2, a2) -> {
                                            String n2 = m2.getName();
                                            if ("onAdClose".equals(n2) || (n2 != null && n2.contains("Close"))) {
                                                if ("pending".equals(sInterstitialStatus)) {
                                                    sInterstitialStatus = "shown";
                                                }
                                            } else if ("onAdError".equals(n2)) {
                                                sInterstitialStatus = "skipped";
                                            }
                                            return defaultValue(m2.getReturnType());
                                        });
                                ad.getClass()
                                        .getMethod("setInteractionListener", iClz)
                                        .invoke(ad, iListener);
                                ad.getClass().getMethod("show", Activity.class).invoke(ad, activity());
                                sInterstitialStatus = "shown";
                            } catch (Throwable t) {
                                Log.e(TAG, "show interstitial", t);
                                sInterstitialStatus = "skipped";
                            }
                        } else {
                            sInterstitialStatus = "skipped";
                        }
                    }
                    return defaultValue(method.getReturnType());
                });

        Method load = sTapAdNative.getClass().getMethod(
                "loadInterstitialAd",
                Class.forName("com.tapsdk.tapad.AdRequest"),
                listenerClz);
        load.invoke(sTapAdNative, request, listener);

        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            if ("pending".equals(sInterstitialStatus)) {
                sInterstitialStatus = "skipped";
            }
        }, 20000);
    }

    private static Object defaultValue(Class<?> type) {
        if (type == Void.TYPE) return null;
        if (type == boolean.class) return false;
        if (type == int.class) return 0;
        if (type == long.class) return 0L;
        if (type == float.class) return 0f;
        if (type == double.class) return 0d;
        return null;
    }
}
