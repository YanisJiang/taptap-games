/** 萌宠等级：1～8，8 为终阶 */
export type PetLevel = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

/** 棋盘格：萌宠 / 障碍 / 空 */
export type Cell =
  | { level: PetLevel }
  | { obstacle: true }
  | null;

export type Goal =
  | { type: 'reachLevel'; level: PetLevel; count: number }
  | { type: 'clearObstacles'; count: number }
  | { type: 'score'; count: number };

export type ReviveMode = 'addMoves' | 'clearCells';

export type LevelDef = {
  id: number;
  moves: number;
  maxRevives: number;
  reviveMode: ReviveMode;
  reviveValue: number;
  board: Cell[][];
  goals: Goal[];
  /** 每次成功操作后刷几只；0=不刷（教程） */
  spawnPerPlay?: number;
  /** 刷子时出现 Lv2 的概率 0～1 */
  spawnLv2Chance?: number;
  /** 章末门神关（每 5 关） */
  boss?: boolean;
  /** 无尽：8+8 消散、刷子可切换、空位不足即堵死 */
  endless?: boolean;
};

export type ProgressData = {
  /** levelId -> 最高星 1|2|3；未通关不在表内或为 0 */
  stars: Record<string, number>;
  /** 上次插屏展示时间戳 ms */
  lastInterstitialAt: number;
  /** 糖果货币；看广告三倍 / 过关获得 / 局内花费 / 图鉴 */
  candy: number;
  /** 连续通关数；放弃/回选关清零，广告复活与求助不打断 */
  winStreak: number;
  /** 图鉴：萌宠等级 "1"～"8" 是否已收录 */
  album: Record<string, boolean>;
  /** 图鉴集齐奖励是否已领 */
  albumCompleteClaimed: boolean;
  /** 每日挑战日期 YYYY-MM-DD */
  dailyDate: string;
  /** 当日挑战关卡 id */
  dailyLevelId: number;
  /** 当日挑战是否已通关领奖 */
  dailyCleared: boolean;
  /** 当日挑战广告加成是否已领 */
  dailyAdClaimed: boolean;
};
