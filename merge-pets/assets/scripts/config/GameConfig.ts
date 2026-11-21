/** 全局可调开关与频控（玩法不直接读 SDK） */
export const GameConfig = {
  /** 展示名（与 Dirichlet 媒体名一致） */
  APP_DISPLAY_NAME: '形合',

  /** true 走 NativeAdGate（Dirichlet）；无 SDK/密钥时自动回落 */
  ADS_ENABLED: true,

  /** true：真机走 Tap 登录 + 合规实名；编辑器/非 Android 自动 skipped */
  TAP_AUTH_ENABLED: true,

  /**
   * 隐私政策 https 链接（与 Tap 商店「隐私政策链接」保持一致）。
   * 空字符串时「查看隐私政策」会提示待配置，不影响同意流程。
   */
  PRIVACY_POLICY_URL: 'https://docs.qq.com/doc/DWmFLdUFPQmRvRkt4',

  /** 适龄提示文案（健康忠告页） */
  AGE_RATING_TIP: '8+',

  /** Dirichlet 媒体（非密钥；密钥见 resources/config/ad-secrets.json，已 gitignore） */
  TAPAD_MEDIA_ID: 1116104,
  TAPAD_MEDIA_NAME: '形合',
  TAPAD_REWARDED_SPACE_ID: 1078096,
  TAPAD_INTERSTITIAL_SPACE_ID: 1078097,
  /** 对局底栏 Banner */
  TAPAD_BANNER_SPACE_ID: 1078108,

  /** 音效总开关（无 BGM） */
  SOUND_ENABLED: true,

  /** 主界面显示调试解锁（正式包请改 false） */
  DEV_CHEATS: false,

  /** 调试一键解锁到该关（含），下一关可进 = 该值+1 */
  DEV_UNLOCK_THROUGH: 100,

  /** 关尾插屏冷却（秒） */
  INTERSTITIAL_COOLDOWN_SEC: 90,

  /** 前 N 关不播插屏 */
  INTERSTITIAL_SKIP_FIRST_LEVELS: 3,

  /**
   * 无尽刷档留存（成功操作次数）。
   * 轮换：1→2→-1→0→1…；-1/0 用 HOLD_SPECIAL，1/2 用 HOLD_NORMAL。
   */
  ENDLESS_SPAWN_HOLD_NORMAL: 10,
  ENDLESS_SPAWN_HOLD_SPECIAL: 5,
  /** 无尽：步数低于此值结算糖果为 0 */
  ENDLESS_CANDY_MIN_MOVES: 50,
  /** 无尽：积分→糖 分母 */
  ENDLESS_CANDY_SCORE_DIV: 100,
  /** 无尽：超出基础步后，每多少步 +1 糖 */
  ENDLESS_CANDY_MOVE_STEP: 10,
  /** 无尽：8+8 消散基础分（再 × combo） */
  ENDLESS_BURST_SCORE: 80,

  /** Android 包名占位 */
  ANDROID_PACKAGE: 'com.taptapgames.mergepets',

  /** 手机竖屏设计分辨率 */
  DESIGN_WIDTH: 720,
  DESIGN_HEIGHT: 1280,

  /**
   * 局内文字提示 Y（根节点坐标）。
   * 棋盘中心约 -40、半高约 302，盘底约 -342；取更低避免压格子/挡 Banner 中线。
   */
  BATTLE_TIP_Y: -400,
  /** 连击横幅 Y：棋盘上方（盘顶约 +262） */
  BATTLE_COMBO_Y: 300,

  BOARD_SIZE: 6 as const,
  MAX_PET_LEVEL: 8 as const,

  /** 默认每次操作后刷子数量（关卡可覆盖） */
  DEFAULT_SPAWN_PER_PLAY: 1,
  /** 刷出 Lv2 的默认概率 */
  DEFAULT_SPAWN_LV2_CHANCE: 0.12,

  /** 过关糖果：收紧，推进会花光 */
  CANDY_BASE: 8,
  CANDY_PER_LEVEL: 1,
  /** 发糖按 min(levelId, CAP)，程序关不随关号暴涨 */
  CANDY_LEVEL_CAP: 40,
  CANDY_PER_STAR: 3,
  /** 连胜每层额外糖果（仅首次通关叠；封顶层数） */
  CANDY_STREAK_BONUS: 5,
  CANDY_STREAK_CAP: 5,

  /** 局内看广告加步（每关 1 次，免费） */
  HELP_AD_MOVES: 5,

  /** 花糖果：加步 / 清最低阶（高消耗） */
  CANDY_BUY_MOVES: 3,
  CANDY_COST_MOVES: 80,
  CANDY_CLEAR_COUNT: 3,
  CANDY_COST_CLEAR: 100,

  /** 图鉴：仅合成收录；花糖补缺价高 */
  ALBUM_UNLOCK_COST: 150,
  ALBUM_COMPLETE_BONUS: 80,

  /** 结算可选广告：实发糖果的总倍数（已发 1 份，广告再补倍数-1） */
  SETTLE_AD_MULT: 3,

  /** 每日挑战：当日首次通关 / 广告再领 */
  DAILY_CLEAR_CANDY: 45,
  DAILY_AD_CANDY: 35,
};
