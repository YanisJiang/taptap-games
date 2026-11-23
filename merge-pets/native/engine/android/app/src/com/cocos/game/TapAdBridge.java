package com.cocos.game;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.Process;
import android.util.DisplayMetrics;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;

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
    /** idle | pending | shown | failed | hidden */
    private static volatile String sBannerStatus = "idle";
    private static Object sBannerAd;
    private static View sBannerView;
    private static int sBannerSpaceId = -1;

    /** idle | pending | ok | denied | no_activity */
    private static volatile String sPermStatus = "idle";
    private static volatile long sPermProbeAtMs = 0L;
    private static final long PERM_PENDING_MAX_MS = 25000L;

    private TapAdBridge() {}

    private static Activity activity() {
        return AppActivity.getActivity();
    }

    private static boolean hasRuntimePerm(Context ctx, String perm) {
        if (Build.VERSION.SDK_INT < 23) return true;
        return ctx.checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED;
    }

    /** 启动门硬门槛：电话状态 + 粗定位均已授权才算 ok */
    private static boolean adRuntimePermsOk(Context ctx) {
        return hasRuntimePerm(ctx, Manifest.permission.READ_PHONE_STATE)
                && hasRuntimePerm(ctx, Manifest.permission.ACCESS_COARSE_LOCATION);
    }

    /**
     * TapPlay / 沙箱启发式检测。返回 "1" | "0"。
     * 沙箱内系统权限弹窗常不可用，启动硬权限门须跳过。
     */
    public static String isTapPlayEnv() {
        Activity act = activity();
        if (act == null) {
            return "0";
        }
        try {
            return looksLikeTapPlay(act) ? "1" : "0";
        } catch (Throwable t) {
            Log.w(TAG, "isTapPlayEnv", t);
            return "0";
        }
    }

    private static boolean pathLooksTapPlay(String path) {
        if (path == null || path.isEmpty()) return false;
        String low = path.toLowerCase();
        // 普通安装路径多为 /data/app/.../com.yanisjiang.mergepets-...；沙箱常带 taptap/virtual/sandbox
        return low.contains("tapplay")
                || low.contains("tap_play")
                || low.contains("tapsandbox")
                || low.contains("tap_sandbox")
                || low.contains("/sandbox/")
                || low.contains("/virtual/")
                || low.contains("cloudgame")
                || low.contains("cloud_game")
                || low.contains("taptap")
                || low.contains("com.taptap");
    }

    private static boolean looksLikeTapPlay(Context ctx) {
        ApplicationInfo ai = ctx.getApplicationInfo();
        String filesPath = null;
        String codePath = null;
        try {
            filesPath = ctx.getFilesDir() != null ? ctx.getFilesDir().getAbsolutePath() : null;
        } catch (Throwable ignore) {
            /* ignore */
        }
        try {
            codePath = ctx.getPackageCodePath();
        } catch (Throwable ignore) {
            /* ignore */
        }
        if (pathLooksTapPlay(ai.sourceDir)
                || pathLooksTapPlay(ai.publicSourceDir)
                || pathLooksTapPlay(ai.dataDir)
                || pathLooksTapPlay(ai.nativeLibraryDir)
                || pathLooksTapPlay(filesPath)
                || pathLooksTapPlay(codePath)) {
            Log.i(TAG, "isTapPlayEnv=1 via path src=" + ai.sourceDir
                    + " data=" + ai.dataDir + " files=" + filesPath);
            return true;
        }
        try {
            String cl = String.valueOf(TapAdBridge.class.getClassLoader());
            if (pathLooksTapPlay(cl)) {
                Log.i(TAG, "isTapPlayEnv=1 via classloader");
                return true;
            }
        } catch (Throwable ignore) {
            /* ignore */
        }
        String[] probeClasses = new String[] {
                "com.taptap.sandbox.SandboxApplication",
                "com.taptap.android.sandbox.SandBox",
                "com.tapsdk.tapplay.TapPlaySdk",
                "com.taptap.game.cloud.TapPlay",
                "com.taptap.sandbox.core.Sandbox",
                "com.taptap.tapplay.TapPlay",
                "com.taptap.android.tapplay.TapPlayManager",
        };
        for (String name : probeClasses) {
            try {
                Class.forName(name);
                Log.i(TAG, "isTapPlayEnv=1 via class " + name);
                return true;
            } catch (Throwable ignore) {
                /* next */
            }
        }
        try {
            PackageManager pm = ctx.getPackageManager();
            String[] pkgs = pm.getPackagesForUid(Process.myUid());
            if (pkgs != null) {
                for (String p : pkgs) {
                    if (p == null) continue;
                    String low = p.toLowerCase();
                    if (low.contains("taptap") || low.contains("tapplay")) {
                        Log.i(TAG, "isTapPlayEnv=1 via uid pkg " + p);
                        return true;
                    }
                }
            }
            // 注意：商店正常下载的 installer 也可能是 taptap，不能单凭 installer 判定 TapPlay
        } catch (Throwable ignore) {
            /* ignore */
        }
        try {
            String proc = currentProcessName();
            if (proc != null) {
                String low = proc.toLowerCase();
                if ((low.contains("taptap") || low.contains("tapplay"))
                        && !low.equals(ctx.getPackageName().toLowerCase())) {
                    Log.i(TAG, "isTapPlayEnv=1 via process " + proc);
                    return true;
                }
            }
        } catch (Throwable ignore) {
            /* ignore */
        }
        Log.i(TAG, "isTapPlayEnv=0 src=" + ai.sourceDir + " data=" + ai.dataDir
                + " files=" + filesPath);
        return false;
    }

    /** API 28+ Application.getProcessName；低版本反射。 */
    private static String currentProcessName() {
        if (Build.VERSION.SDK_INT >= 28) {
            return android.app.Application.getProcessName();
        }
        try {
            Method m = Class.forName("android.app.ActivityThread")
                    .getDeclaredMethod("currentProcessName");
            m.setAccessible(true);
            Object n = m.invoke(null);
            return n != null ? String.valueOf(n) : null;
        } catch (Throwable t) {
            return null;
        }
    }

    /** 触发 SDK 权限申请 + 读安装列表（OEM 应用列表弹窗） */
    private static void requestAdPermsOnUi(Activity act) {
        try {
            Class<?> managerClz = Class.forName("com.tapsdk.tapad.TapAdManager");
            Object manager = managerClz.getMethod("get").invoke(null);
            try {
                Method req2 = managerClz.getMethod(
                        "requestPermissionIfNecessary", Context.class, boolean.class);
                req2.invoke(manager, act, true);
            } catch (NoSuchMethodException e) {
                Method req1 = managerClz.getMethod("requestPermissionIfNecessary", Context.class);
                req1.invoke(manager, act);
            }
        } catch (Throwable t) {
            Log.w(TAG, "requestPermissionIfNecessary", t);
        }
        try {
            act.getPackageManager().getInstalledApplications(0);
        } catch (Throwable t) {
            Log.w(TAG, "getInstalledApplications", t);
        }
    }

    /**
     * 启动时主动申请广告相关权限；立即 pending/ok；用 {@link #pollAdPermissions()} 取结果。
     */
    public static String probeAdPermissions() {
        Activity act = activity();
        if (act == null) {
            sPermStatus = "no_activity";
            return "no_activity";
        }
        // TapPlay：不弹系统权限 / 不扫安装列表，避免卡死
        if (looksLikeTapPlay(act)) {
            sPermStatus = "ok";
            return "ok";
        }
        if (adRuntimePermsOk(act)) {
            sPermStatus = "ok";
            return "ok";
        }
        sPermStatus = "pending";
        sPermProbeAtMs = System.currentTimeMillis();
        act.runOnUiThread(() -> {
            try {
                requestAdPermsOnUi(act);
            } catch (Throwable t) {
                Log.e(TAG, "probeAdPermissions", t);
                sPermStatus = "denied";
            }
        });
        return "pending";
    }

    /** ok | denied | pending | timeout | no_activity */
    public static String pollAdPermissions() {
        Activity act = activity();
        if (act == null) {
            sPermStatus = "no_activity";
            return "no_activity";
        }
        if (looksLikeTapPlay(act) || adRuntimePermsOk(act)) {
            sPermStatus = "ok";
            return "ok";
        }
        if ("pending".equals(sPermStatus)) {
            if (System.currentTimeMillis() - sPermProbeAtMs > PERM_PENDING_MAX_MS) {
                // 与「用户点拒绝」区分：挂满超时多半是沙箱弹不出框（检测漏网保险）
                sPermStatus = "timeout";
                return "timeout";
            }
            return "pending";
        }
        if ("ok".equals(sPermStatus)) {
            // 曾 ok 但运行时已撤销
            sPermStatus = "denied";
        }
        return sPermStatus == null || "idle".equals(sPermStatus) ? "denied" : sPermStatus;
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
            // 发行包关闭广告 SDK debug 日志
            builder = cfgBuilderClz.getMethod("enableDebug", boolean.class).invoke(builder, false);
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
                        requestAdPermsOnUi(act);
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

    /** 对局底栏 Banner：立即 pending；成功后 shown */
    public static String showBanner(int spaceId) {
        if (!sInited || sTapAdNative == null) {
            sBannerStatus = "failed";
            return "failed";
        }
        Activity act = activity();
        if (act == null) {
            sBannerStatus = "failed";
            return "failed";
        }
        if ("shown".equals(sBannerStatus) && sBannerSpaceId == spaceId && sBannerView != null) {
            return "shown";
        }
        if ("pending".equals(sBannerStatus)) {
            return "pending";
        }
        sBannerStatus = "pending";
        sBannerSpaceId = spaceId;
        act.runOnUiThread(() -> {
            try {
                detachBannerView(act);
                loadAndShowBanner(act, spaceId);
            } catch (Throwable t) {
                Log.e(TAG, "showBanner", t);
                sLastError = t.getClass().getSimpleName() + ":" + String.valueOf(t.getMessage());
                sBannerStatus = "failed";
            }
        });
        return "pending";
    }

    public static String pollBanner() {
        String st = sBannerStatus;
        return st == null ? "idle" : st;
    }

    public static String hideBanner() {
        Activity act = activity();
        if (act == null) {
            sBannerStatus = "hidden";
            return "hidden";
        }
        act.runOnUiThread(() -> {
            try {
                detachBannerView(act);
            } catch (Throwable t) {
                Log.e(TAG, "hideBanner", t);
            }
            sBannerStatus = "hidden";
        });
        return "hidden";
    }

    private static void detachBannerView(Activity act) {
        if (sBannerView != null) {
            try {
                ViewGroup parent = (ViewGroup) sBannerView.getParent();
                if (parent != null) parent.removeView(sBannerView);
            } catch (Throwable ignored) {
                /* ignore */
            }
            sBannerView = null;
        }
        if (sBannerAd != null) {
            try {
                sBannerAd.getClass().getMethod("dispose").invoke(sBannerAd);
            } catch (Throwable ignored) {
                /* ignore */
            }
            sBannerAd = null;
        }
    }

    private static void loadAndShowBanner(Activity act, int spaceId) throws Exception {
        Class<?> reqBuilderClz = Class.forName("com.tapsdk.tapad.AdRequest$Builder");
        Object reqBuilder = reqBuilderClz.getDeclaredConstructor().newInstance();
        reqBuilder = reqBuilderClz.getMethod("withSpaceId", long.class).invoke(reqBuilder, (long) spaceId);
        DisplayMetrics dm = act.getResources().getDisplayMetrics();
        int wDp = Math.max(320, Math.round(dm.widthPixels / dm.density));
        int hDp = 50;
        try {
            reqBuilder = reqBuilderClz
                    .getMethod("withExpressViewAcceptedSize", int.class, int.class)
                    .invoke(reqBuilder, wDp, hDp);
        } catch (Throwable ignored) {
            /* optional */
        }
        Object request = reqBuilderClz.getMethod("build").invoke(reqBuilder);

        Class<?> listenerClz = Class.forName("com.tapsdk.tapad.TapAdNative$BannerAdListener");
        Object listener = Proxy.newProxyInstance(
                listenerClz.getClassLoader(),
                new Class<?>[] {listenerClz},
                (proxy, method, args) -> {
                    String name = method.getName();
                    if ("onError".equals(name)) {
                        Object code = args != null && args.length > 0 ? args[0] : "?";
                        Object msg = args != null && args.length > 1 ? args[1] : "";
                        Log.w(TAG, "banner onError code=" + code + " msg=" + msg);
                        sLastError = "banner:" + code + ":" + msg;
                        sBannerStatus = "failed";
                    } else if ("onBannerAdLoad".equals(name)) {
                        Object ad = args != null && args.length > 0 ? args[0] : null;
                        if (ad == null) {
                            sBannerStatus = "failed";
                            return defaultValue(method.getReturnType());
                        }
                        try {
                            attachBannerAd(act, ad);
                            sBannerAd = ad;
                            sBannerStatus = "shown";
                            Log.i(TAG, "banner shown spaceId=" + spaceId);
                        } catch (Throwable t) {
                            Log.e(TAG, "attach banner", t);
                            sLastError = t.getClass().getSimpleName() + ":" + String.valueOf(t.getMessage());
                            sBannerStatus = "failed";
                        }
                    }
                    return defaultValue(method.getReturnType());
                });

        Method load = sTapAdNative.getClass().getMethod(
                "loadBannerAd",
                Class.forName("com.tapsdk.tapad.AdRequest"),
                listenerClz);
        load.invoke(sTapAdNative, request, listener);

        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            if ("pending".equals(sBannerStatus)) {
                Log.w(TAG, "banner load timeout");
                sLastError = "banner_timeout";
                sBannerStatus = "failed";
            }
        }, 15000);
    }

    private static void attachBannerAd(Activity act, Object ad) throws Exception {
        Class<?> iClz = Class.forName("com.tapsdk.tapad.TapBannerAd$BannerInteractionListener");
        Object iListener = Proxy.newProxyInstance(
                iClz.getClassLoader(),
                new Class<?>[] {iClz},
                (proxy, method, args) -> {
                    String name = method.getName();
                    if ("onAdClose".equals(name)) {
                        act.runOnUiThread(() -> {
                            detachBannerView(act);
                            sBannerStatus = "hidden";
                        });
                    }
                    return defaultValue(method.getReturnType());
                });
        ad.getClass()
                .getMethod("setBannerInteractionListener", iClz)
                .invoke(ad, iListener);

        Object viewObj = ad.getClass().getMethod("getBannerView").invoke(ad);
        if (!(viewObj instanceof View)) {
            throw new IllegalStateException("getBannerView null");
        }
        View bannerView = (View) viewObj;
        ViewGroup content = act.findViewById(android.R.id.content);
        if (content == null) {
            throw new IllegalStateException("no content view");
        }
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
        if (bannerView.getParent() instanceof ViewGroup) {
            ((ViewGroup) bannerView.getParent()).removeView(bannerView);
        }
        content.addView(bannerView, lp);
        sBannerView = bannerView;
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
