/** 全局可调开关与频控（玩法不直接读 SDK） */
export const GameConfig = {
  /** 开发默认关广告，走 FakeAdGate */
  ADS_ENABLED: false,

  /** 关尾插屏冷却（秒） */
  INTERSTITIAL_COOLDOWN_SEC: 90,

  /** 前 N 关不播插屏 */
  INTERSTITIAL_SKIP_FIRST_LEVELS: 3,

  /** Android 包名占位 */
  ANDROID_PACKAGE: 'com.taptapgames.mergepets',

  /** 手机竖屏设计分辨率 */
  DESIGN_WIDTH: 720,
  DESIGN_HEIGHT: 1280,

  BOARD_SIZE: 6 as const,
  MAX_PET_LEVEL: 8 as const,

  /** 默认每次操作后刷子数量（关卡可覆盖） */
  DEFAULT_SPAWN_PER_PLAY: 1,
  /** 刷出 Lv2 的默认概率 */
  DEFAULT_SPAWN_LV2_CHANCE: 0.12,

  /** 过关糖果：基础 + 关号×系数 + 星×系数 */
  CANDY_BASE: 20,
  CANDY_PER_LEVEL: 3,
  CANDY_PER_STAR: 8,
  /** 连胜每层额外糖果（仅首次通关叠；封顶层数） */
  CANDY_STREAK_BONUS: 12,
  CANDY_STREAK_CAP: 5,

  /** 局内看广告加步（每关 1 次，免费） */
  HELP_AD_MOVES: 5,

  /** 花糖果：加步 / 清最低阶 */
  CANDY_BUY_MOVES: 3,
  CANDY_COST_MOVES: 35,
  CANDY_CLEAR_COUNT: 3,
  CANDY_COST_CLEAR: 45,

  /** 图鉴：花糖解锁一只缺失；集齐奖励 */
  ALBUM_UNLOCK_COST: 60,
  ALBUM_COMPLETE_BONUS: 120,

  /** 结算可选广告：实发糖果的总倍数（已发 1 份，广告再补倍数-1） */
  SETTLE_AD_MULT: 3,
};
