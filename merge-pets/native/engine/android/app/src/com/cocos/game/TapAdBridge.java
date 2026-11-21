package com.cocos.game;

import android.app.Activity;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;

import java.lang.reflect.Constructor;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Dirichlet / TapADN 反射桥：无 AAR 时返回 failed/unsupported，不拖垮编译。
 * 将官方 dirichlet_ad_*.aar 放入 app/libs 后即可走真广告。
 */
public final class TapAdBridge {
    private static final String TAG = "TapAdBridge";
    private static volatile boolean sInited = false;
    private static Object sTapAdNative;

    private TapAdBridge() {}

    private static Activity activity() {
        return AppActivity.getActivity();
    }

    public static String initSdk(String mediaId, String mediaName, String mediaKey) {
        Activity act = activity();
        if (act == null) return "no_activity";
        if (sInited) return "ok";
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
            Method init = sdkClz.getMethod("init", android.content.Context.class, Class.forName("com.tapsdk.tapad.TapAdConfig"));
            CountDownLatch latch = new CountDownLatch(1);
            AtomicReference<String> err = new AtomicReference<>(null);
            act.runOnUiThread(() -> {
                try {
                    init.invoke(null, act.getApplicationContext(), config);
                    Object nativeAd = sdkClz.getMethod("getTapAdNative", Activity.class).invoke(null, act);
                    sTapAdNative = nativeAd;
                    sInited = true;
                } catch (Throwable t) {
                    Log.e(TAG, "init failed", t);
                    err.set(t.getMessage());
                } finally {
                    latch.countDown();
                }
            });
            latch.await(15, TimeUnit.SECONDS);
            if (err.get() != null) return "failed";
            return sInited ? "ok" : "failed";
        } catch (ClassNotFoundException e) {
            Log.w(TAG, "Dirichlet SDK not on classpath; place aar in app/libs");
            return "no_sdk";
        } catch (Throwable t) {
            Log.e(TAG, "initSdk error", t);
            return "failed";
        }
    }

    public static String showRewarded(int spaceId) {
        if (!sInited || sTapAdNative == null) return "failed";
        Activity act = activity();
        if (act == null) return "failed";
        AtomicReference<String> result = new AtomicReference<>("failed");
        CountDownLatch latch = new CountDownLatch(1);
        act.runOnUiThread(() -> {
            try {
                loadAndShowReward(act, spaceId, result, latch);
            } catch (Throwable t) {
                Log.e(TAG, "showRewarded", t);
                result.set("failed");
                latch.countDown();
            }
        });
        try {
            latch.await(130, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            return "failed";
        }
        return result.get();
    }

    public static String showInterstitial(int spaceId) {
        if (!sInited || sTapAdNative == null) return "skipped";
        Activity act = activity();
        if (act == null) return "skipped";
        AtomicReference<String> result = new AtomicReference<>("skipped");
        CountDownLatch latch = new CountDownLatch(1);
        act.runOnUiThread(() -> {
            try {
                loadAndShowInterstitial(act, spaceId, result, latch);
            } catch (Throwable t) {
                Log.e(TAG, "showInterstitial", t);
                result.set("skipped");
                latch.countDown();
            }
        });
        try {
            latch.await(90, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            return "skipped";
        }
        return result.get();
    }

    private static void loadAndShowReward(
            Activity act, int spaceId, AtomicReference<String> result, CountDownLatch latch)
            throws Exception {
        Class<?> reqBuilderClz = Class.forName("com.tapsdk.tapad.AdRequest$Builder");
        Object reqBuilder = reqBuilderClz.getDeclaredConstructor().newInstance();
        reqBuilder = reqBuilderClz.getMethod("withSpaceId", int.class).invoke(reqBuilder, spaceId);
        Object request = reqBuilderClz.getMethod("build").invoke(reqBuilder);

        Class<?> listenerClz = Class.forName("com.tapsdk.tapad.TapAdNative$RewardVideoAdListener");
        Object listener = Proxy.newProxyInstance(
                listenerClz.getClassLoader(),
                new Class<?>[] {listenerClz},
                (proxy, method, args) -> {
                    String name = method.getName();
                    if ("onError".equals(name)) {
                        result.set("failed");
                        latch.countDown();
                    } else if ("onRewardVideoAdLoad".equals(name) || "onRewardVideoCached".equals(name)) {
                        Object ad = args != null && args.length > 0 ? args[0] : null;
                        if (ad != null && "onRewardVideoAdLoad".equals(name)) {
                            wireRewardAd(ad, result, latch);
                        }
                    }
                    return null;
                });

        Method load = sTapAdNative.getClass().getMethod("loadRewardVideoAd",
                Class.forName("com.tapsdk.tapad.AdRequest"), listenerClz);
        load.invoke(sTapAdNative, request, listener);

        // 超时兜底
        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            if (latch.getCount() > 0) {
                result.compareAndSet("failed", "failed");
                while (latch.getCount() > 0) latch.countDown();
            }
        }, 25000);
    }

    private static void wireRewardAd(Object ad, AtomicReference<String> result, CountDownLatch latch)
            throws Exception {
        Class<?> interactionClz = Class.forName("com.tapsdk.tapad.TapAdNative$RewardVideoAdInteractionListener");
        Object interaction = Proxy.newProxyInstance(
                interactionClz.getClassLoader(),
                new Class<?>[] {interactionClz},
                (proxy, method, args) -> {
                    String name = method.getName();
                    if ("onRewardVerify".equals(name) || "onRewardArrived".equals(name)) {
                        result.set("completed");
                    } else if ("onSkippedVideo".equals(name)) {
                        result.set("skipped");
                        latch.countDown();
                    } else if ("onAdClose".equals(name) || "onVideoComplete".equals(name)) {
                        if (!"completed".equals(result.get()) && !"skipped".equals(result.get())) {
                            result.set("skipped");
                        }
                        latch.countDown();
                    } else if ("onAdShow".equals(name)) {
                        /* keep waiting */
                    }
                    return null;
                });
        ad.getClass().getMethod("setRewardVideoAdInteractionListener", interactionClz)
                .invoke(ad, interaction);
        ad.getClass().getMethod("showRewardVideoAd", Activity.class).invoke(ad, activity());
    }

    private static void loadAndShowInterstitial(
            Activity act, int spaceId, AtomicReference<String> result, CountDownLatch latch)
            throws Exception {
        Class<?> reqBuilderClz = Class.forName("com.tapsdk.tapad.AdRequest$Builder");
        Object reqBuilder = reqBuilderClz.getDeclaredConstructor().newInstance();
        reqBuilder = reqBuilderClz.getMethod("withSpaceId", int.class).invoke(reqBuilder, spaceId);
        Object request = reqBuilderClz.getMethod("build").invoke(reqBuilder);

        // 尝试 InterstitialFull / Interstitial 常见命名
        String[] listenerNames = {
            "com.tapsdk.tapad.TapAdNative$InterstitialAdListener",
            "com.tapsdk.tapad.TapAdNative$FullScreenVideoAdListener"
        };
        String[] loadNames = {"loadInterstitialAd", "loadFullScreenVideoAd"};
        String[] showNames = {"showInterstitialAd", "showFullScreenVideoAd"};

        Throwable last = null;
        for (int i = 0; i < listenerNames.length; i++) {
            try {
                Class<?> listenerClz = Class.forName(listenerNames[i]);
                final String showName = showNames[i];
                Object listener = Proxy.newProxyInstance(
                        listenerClz.getClassLoader(),
                        new Class<?>[] {listenerClz},
                        (proxy, method, args) -> {
                            String name = method.getName();
                            if (name != null && name.contains("Error")) {
                                result.set("skipped");
                                latch.countDown();
                            } else if (name != null && (name.contains("Load") || name.contains("Cached"))) {
                                Object ad = args != null && args.length > 0 ? args[0] : null;
                                if (ad != null && name.contains("Load")) {
                                    try {
                                        Method show = findMethod(ad.getClass(), showName);
                                        if (show == null) {
                                            show = findMethod(ad.getClass(), "show");
                                        }
                                        if (show != null) {
                                            if (show.getParameterTypes().length == 1) {
                                                show.invoke(ad, activity());
                                            } else {
                                                show.invoke(ad);
                                            }
                                            result.set("shown");
                                        } else {
                                            result.set("skipped");
                                        }
                                    } catch (Throwable t) {
                                        result.set("skipped");
                                    }
                                    latch.countDown();
                                }
                            } else if (name != null && name.contains("Close")) {
                                if (latch.getCount() > 0) {
                                    result.compareAndSet("skipped", "shown");
                                    latch.countDown();
                                }
                            }
                            return null;
                        });
                Method load = sTapAdNative.getClass().getMethod(loadNames[i],
                        Class.forName("com.tapsdk.tapad.AdRequest"), listenerClz);
                load.invoke(sTapAdNative, request, listener);
                new Handler(Looper.getMainLooper()).postDelayed(() -> {
                    if (latch.getCount() > 0) {
                        result.compareAndSet("skipped", "skipped");
                        while (latch.getCount() > 0) latch.countDown();
                    }
                }, 20000);
                return;
            } catch (Throwable t) {
                last = t;
            }
        }
        if (last != null) Log.e(TAG, "interstitial API mismatch", last);
        result.set("skipped");
        latch.countDown();
    }

    private static Method findMethod(Class<?> clz, String name) {
        for (Method m : clz.getMethods()) {
            if (m.getName().equals(name)) return m;
        }
        return null;
    }
}
