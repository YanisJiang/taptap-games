import {
  _decorator,
  Color,
  Component,
  EventTouch,
  Graphics,
  JsonAsset,
  Label,
  Node,
  resources,
  Sprite,
  Tween,
  tween,
  UITransform,
  Vec3,
  Widget,
  director,
  UIOpacity,
  sys,
  game,
  SpriteFrame,
  native,
} from 'cc';
import { AudioBus } from '../core/AudioBus';
import { Board } from '../core/Board';
import {
  createAdGate,
  getLastAdError,
  hasAdPermGateDone,
  hasPrivacyConsent,
  IAdGate,
  isTapPlayEnvironment,
  setAdPermGateDone,
  setPrivacyConsent,
} from '../core/AdGate';
import { ensureTapAuth, type AuthResult } from '../core/TapAuth';
import { buildDailyLevel, describeDaily } from '../core/DailyLevel';
import { buildEndlessLevel, calcEndlessCandy } from '../core/EndlessLevel';
import { getCuratedCount, getLevel, setLevels, validateLevels } from '../core/LevelLoader';
import { PetAssets } from '../core/PetAssets';
import { calcStars } from '../core/StarCalc';
import {
  addCandy,
  breakWinStreak,
  claimAlbumCompleteBonus,
  claimDailyAdReward,
  claimDailyClearReward,
  countAlbumUnlocked,
  ensureDailyChallenge,
  getCandy,
  getDailyChallenge,
  debugUnlockThrough,
  getMaxUnlocked,
  getStars,
  getWinStreak,
  hasDragTutorialDone,
  isAlbumCompleteClaimed,
  isAlbumUnlocked,
  listMissingAlbum,
  saveWin,
  setDragTutorialDone,
  spendCandy,
  unlockAlbumPet,
  unlockAlbumWithAd,
  unlockAlbumWithCandy,
} from '../core/ProgressStore';
import type { Cell, LevelDef, PetLevel } from '../core/Types';
import { GameConfig } from '../config/GameConfig';
import { FeedbackJuice } from './FeedbackJuice';
import { UI_PALETTE, drawCellBase, drawCellPet, drawPetGlyph } from './PetDraw';

const { ccclass } = _decorator;

type Screen = 'menu' | 'select' | 'album' | 'battle' | 'settle' | 'fail';
type CellView = Node & {
  _gfx?: Graphics;
  _side?: number;
  _badge?: Label;
  _petSprite?: Sprite;
};

/** 子节点不抢触控，事件落到 BoardLayer 上整段拖完 */
function passThroughHit(ui: UITransform) {
  ui.hitTest = () => false;
}

const BOARD_BG = new Color(36, 42, 58);

@ccclass('GameApp')
export class GameApp extends Component {
  private root!: Node;
  private boardLayer: Node | null = null;
  private board: Board | null = null;
  private level: LevelDef | null = null;
  private adGate: IAdGate = createAdGate();
  private cellNodes: CellView[][] = [];
  private hudLabel: Label | null = null;
  private scoreLabel: Label | null = null;
  private dragFrom: { r: number; c: number } | null = null;
  private dragGhost: Node | null = null;
  private dragBusy = false;
  /** 开局目标 intro 期间禁止拖棋 */
  private introLock = false;
  /** 第1关拖拽教程正在循环 */
  private dragTutActive = false;
  private ghostTarget = new Vec3();
  private screen: Screen = 'menu';
  /** 选关分页（每页 25）；进入选关时对齐到当前解锁关 */
  private selectPage = 0;
  private lastStars: 1 | 2 | 3 = 1;
  private lastWinCandy = 0;
  private settleBoosted = false;
  /** 是否正在打每日挑战 */
  private dailyMode = false;
  private lastDailyClearGain = 0;
  /** 无尽模式 */
  private endlessMode = false;
  private lastEndlessCandy = 0;
  /** 本关新收录的萌宠等级（结算回放短卡） */
  private runAlbumUnlocks: PetLevel[] = [];
  private cellSize = 96;
  private boardOriginX = 0;
  private boardOriginY = 0;

  start() {
    this.buildRoot();
    AudioBus.attach(this.node);
    this.loadLevelsThen(() => {
      PetAssets.preload(() => {
        AudioBus.preload(() => this.bootAfterPrivacy());
      });
    });
  }

  /**
   * 首次：隐私 + 广告一并同意（同一页）。
   * 不同意则退出，不可进入游戏。
   */
  private bootAfterPrivacy() {
    if (hasPrivacyConsent()) {
      this.bootAdPermGate();
      return;
    }
    this.screen = 'menu';
    this.clearRoot();
    this.makeLabel(GameConfig.APP_DISPLAY_NAME, 0, 320, 44, Color.WHITE);
    this.makeLabel('用户协议与隐私 / 广告说明', 0, 240, 26, new Color(200, 220, 255));
    this.makeWrapLabel(
      '为提供游戏服务、账号登录/实名及广告（激励/插屏/横幅），需联网并处理相关设备与广告标识信息；同意后将进入权限申请（含应用列表等）。\n点击「同意并继续」即表示你已阅读并同意隐私政策，并同意我们向你展示广告。\n若不同意，将无法进入游戏。',
      0,
      80,
      18,
      new Color(200, 200, 210),
      600,
      240,
    );
    this.makeButton(
      '查看隐私政策',
      0,
      -80,
      () => this.openPrivacyPolicy(),
      UI_PALETTE.album,
      260,
      52,
    );
    this.makeButton(
      '同意并继续',
      0,
      -160,
      () => {
        setPrivacyConsent(true);
        this.bootAdPermGate();
      },
      UI_PALETTE.primary,
      260,
      64,
    );
    this.makeButton(
      '不同意并退出',
      0,
      -240,
      () => this.exitApp(),
      UI_PALETTE.muted,
      260,
      56,
    );
  }

  /**
   * 广告权限门：必须同意并完成系统权限才能进游戏；拒绝则退出或留在本页。
   */
  private bootAdPermGate() {
    if (hasAdPermGateDone()) {
      this.bootAfterAuth();
      return;
    }
    // TapPlay：沙箱内系统权限弹窗不可用，硬门会卡在「正在申请权限…」
    if (isTapPlayEnvironment()) {
      console.log('[GameApp] skip ad perm gate (TapPlay)');
      setAdPermGateDone(true);
      this.bootAfterAuth();
      return;
    }
    this.screen = 'menu';
    this.clearRoot();
    this.makeLabel(GameConfig.APP_DISPLAY_NAME, 0, 300, 40, Color.WHITE);
    this.makeLabel('广告相关权限', 0, 220, 28, new Color(200, 220, 255));
    this.makeWrapLabel(
      '为展示广告，需申请电话状态、大致位置，并可能读取应用列表。\n请在接下来的系统弹窗中选择「允许」。\n若拒绝，将无法进入游戏。',
      0,
      60,
      20,
      new Color(200, 200, 210),
      600,
      200,
    );
    this.makeButton(
      '同意并申请',
      0,
      -140,
      () => this.requestAdPermsAndContinue(),
      UI_PALETTE.primary,
      280,
      64,
    );
    this.makeButton(
      '不同意并退出',
      0,
      -230,
      () => this.exitApp(),
      UI_PALETTE.muted,
      280,
      56,
    );
  }

  private requestAdPermsAndContinue() {
    if (isTapPlayEnvironment()) {
      console.log('[GameApp] requestAdPerms skip (TapPlay)');
      setAdPermGateDone(true);
      this.bootAfterAuth();
      return;
    }
    this.toast('正在申请权限…', new Color(200, 220, 255));
    let settled = false;
    const finish = (ok: boolean, reason: string) => {
      if (settled) return;
      settled = true;
      console.log('[GameApp] ad perm gate finish', ok, reason);
      if (!ok) {
        this.toast('需允许权限才能进入游戏', new Color(255, 180, 120));
        this.bootAdPermGate();
        return;
      }
      setAdPermGateDone(true);
      this.bootAfterAuth();
    };
    // 总保险：检测漏网 / JS 回调丢失时，约 12s 仍放行，避免永久卡在 toast
    setTimeout(() => finish(true, 'overall-soft-timeout'), 12000);
    this.adGate.warmUp((ok) => finish(!!ok, ok ? 'warmUp-ok' : 'warmUp-fail'));
  }

  private exitApp() {
    try {
      game.end();
    } catch {
      /* ignore */
    }
    if (sys.isNative && sys.os === sys.OS.ANDROID) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const ref = (native as any)?.reflection?.callStaticMethod;
        if (typeof ref === 'function') {
          ref('com/cocos/game/AppActivity', 'exitApp', '()V');
        }
      } catch {
        /* ignore */
      }
    }
  }

  private openPrivacyPolicy() {
    const url = (GameConfig.PRIVACY_POLICY_URL || '').trim();
    if (!url) {
      this.toast('隐私政策链接待配置（GameConfig.PRIVACY_POLICY_URL）');
      return;
    }
    try {
      sys.openURL(url);
    } catch {
      this.toast('无法打开链接');
    }
  }

  /** Tap 登录 + 合规 → 健康忠告 → 主菜单（权限门已通过；此处仅确保 SDK 就绪） */
  private bootAfterAuth() {
    this.adGate.warmUp();
    this.screen = 'menu';
    this.clearRoot();
    this.makeLabel(GameConfig.APP_DISPLAY_NAME, 0, 120, 40, Color.WHITE);
    this.makeLabel('正在进行实名认证…', 0, 40, 24, new Color(200, 220, 255));
    this.makeLabel('请完成 Tap 登录 / 实名弹窗', 0, -10, 20, new Color(160, 180, 200));
    ensureTapAuth((r) => {
      if (r === 'ok' || r === 'skipped') {
        this.bootHealthTip();
        return;
      }
      this.showAuthGate(r);
    });
  }

  /** 健康游戏忠告 + CADPA 适龄图（角标小图，每次冷启动进主菜单前） */
  private bootHealthTip() {
    this.screen = 'menu';
    this.clearRoot();
    // 右上角小适龄标
    const ageNode = new Node('AgeRating');
    ageNode.layer = this.root.layer;
    ageNode.addComponent(UITransform).setContentSize(72, 90);
    ageNode.setPosition(280, 520, 0);
    const spr = ageNode.addComponent(Sprite);
    spr.sizeMode = Sprite.SizeMode.CUSTOM;
    this.root.addChild(ageNode);
    resources.load('ui/age_rating_8/spriteFrame', SpriteFrame, (err, sf) => {
      if (!err && sf && ageNode.isValid) {
        spr.spriteFrame = sf;
        const ui = ageNode.getComponent(UITransform)!;
        const tw = 72;
        const th = Math.round((sf.height / Math.max(1, sf.width)) * tw);
        ui.setContentSize(tw, th);
      }
    });

    this.makeLabel('健康游戏忠告', 0, 220, 34, Color.WHITE);
    this.makeWrapLabel(
      '抵制不良游戏，拒绝盗版游戏。\n注意自我保护，谨防受骗上当。\n适度游戏益脑，沉迷游戏伤身。\n合理安排时间，享受健康生活。',
      0,
      40,
      22,
      new Color(210, 215, 230),
      560,
      220,
    );
    this.makeButton(
      '知道了',
      0,
      -200,
      () => this.showMenu(),
      UI_PALETTE.primary,
      260,
      64,
    );
  }

  private showAuthGate(reason: AuthResult) {
    this.screen = 'menu';
    this.clearRoot();
    this.makeLabel(GameConfig.APP_DISPLAY_NAME, 0, 220, 40, Color.WHITE);
    const tip =
      reason === 'cancelled'
        ? '需完成 Tap 登录与实名才能进入'
        : reason === 'restricted'
          ? '当前账号受防沉迷限制，暂不可玩'
          : '实名认证失败，请检查网络或后台配置后重试';
    this.makeLabel(tip, 0, 80, 22, new Color(255, 200, 160));
    this.makeButton(
      '重新认证',
      0,
      -40,
      () => this.bootAfterAuth(),
      UI_PALETTE.primary,
      260,
      64,
    );
  }

  /** 激励广告前确保隐私同意；未同意则弹短窗 */
  private requestRewardedAd(): Promise<'completed' | 'skipped' | 'failed'> {
    if (hasPrivacyConsent()) return this.adGate.showRewarded();
    return new Promise((resolve) => {
      const layer = new Node('PrivacyAdPrompt');
      layer.layer = this.root.layer;
      this.root.addChild(layer);
      const bg = layer.addComponent(Graphics);
      bg.fillColor = new Color(18, 24, 36, 236);
      bg.rect(-360, -640, 720, 1280);
      bg.fill();
      const mk = (text: string, y: number, size: number, color: Color) => {
        const n = new Node('t');
        n.layer = layer.layer;
        layer.addChild(n);
        n.setPosition(0, y, 0);
        const lab = n.addComponent(Label);
        lab.string = text;
        lab.fontSize = size;
        lab.color = color;
        lab.horizontalAlign = Label.HorizontalAlign.CENTER;
        lab.overflow = Label.Overflow.RESIZE_HEIGHT;
        n.addComponent(UITransform).setContentSize(600, size * 3);
      };
      mk('需先同意隐私政策与广告说明才能看广告', 80, 24, Color.WHITE);
      mk('不同意则无法领取广告奖励', 20, 18, new Color(180, 190, 210));
      const addBtn = (title: string, y: number, color: Color, fn: () => void) => {
        const n = new Node(title);
        n.layer = layer.layer;
        layer.addChild(n);
        n.setPosition(0, y, 0);
        const ui = n.addComponent(UITransform);
        ui.setContentSize(260, 56);
        const g = n.addComponent(Graphics);
        g.fillColor = color;
        g.roundRect(-130, -28, 260, 56, 12);
        g.fill();
        const labN = new Node('l');
        labN.layer = layer.layer;
        n.addChild(labN);
        const lab = labN.addComponent(Label);
        lab.string = title;
        lab.fontSize = 22;
        lab.color = Color.WHITE;
        lab.horizontalAlign = Label.HorizontalAlign.CENTER;
        labN.addComponent(UITransform).setContentSize(240, 40);
        n.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
          e.propagationStopped = true;
          AudioBus.play('click');
          layer.destroy();
          fn();
        });
      };
      addBtn('同意并看广告', -60, UI_PALETTE.primary, () => {
        setPrivacyConsent(true);
        void this.adGate.showRewarded().then(resolve);
      });
      addBtn('取消', -140, UI_PALETTE.muted, () => resolve('skipped'));
    });
  }

  private buildRoot() {
    const scene = director.getScene();
    const canvas =
      scene?.getChildByName('Canvas') ??
      this.node.scene?.getChildByName('Canvas') ??
      this.node;
    const canvasUi = canvas.getComponent(UITransform);
    if (canvasUi) {
      canvasUi.setContentSize(GameConfig.DESIGN_WIDTH, GameConfig.DESIGN_HEIGHT);
    }
    for (const child of [...canvas.children]) {
      if (child.name === 'Camera' || child.name === 'GameRoot') continue;
      child.active = false;
    }
    const existing = canvas.getChildByName('GameRoot');
    if (existing) existing.destroy();
    this.root = new Node('GameRoot');
    this.root.layer = canvas.layer;
    this.root
      .addComponent(UITransform)
      .setContentSize(GameConfig.DESIGN_WIDTH, GameConfig.DESIGN_HEIGHT);
    const w = this.root.addComponent(Widget);
    w.isAlignTop = w.isAlignBottom = w.isAlignLeft = w.isAlignRight = true;
    w.top = w.bottom = w.left = w.right = 0;
    canvas.addChild(this.root);
    this.paintScreenBg();
    FeedbackJuice.attach(this.root);
  }

  /** 全屏深青灰底（菜单/合规/局内统一，避免纯黑） */
  private paintScreenBg() {
    let bg = this.root.getChildByName('ScreenBg');
    if (!bg || !bg.isValid) {
      bg = new Node('ScreenBg');
      bg.layer = this.root.layer;
      bg.addComponent(UITransform).setContentSize(
        GameConfig.DESIGN_WIDTH,
        GameConfig.DESIGN_HEIGHT,
      );
      bg.setPosition(0, 0, 0);
      bg.addComponent(Graphics);
      this.root.insertChild(bg, 0);
    }
    const gfx = bg.getComponent(Graphics)!;
    gfx.clear();
    const w = GameConfig.DESIGN_WIDTH;
    const h = GameConfig.DESIGN_HEIGHT;
    gfx.fillColor = UI_PALETTE.screenBg;
    gfx.rect(-w / 2, -h / 2, w, h);
    gfx.fill();
    // 轻径向感：中心略亮一圈（贴近棋盘区）
    gfx.fillColor = new Color(32, 40, 58, 90);
    gfx.circle(0, 40, 280);
    gfx.fill();
  }

  private clearRoot() {
    this.unscheduleAllCallbacks();
    this.clearDragGhost();
    this.dragTutActive = false;
    FeedbackJuice.stopDragTutorial();
    for (const row of this.cellNodes) {
      for (const n of row) {
        if (n?.isValid) Tween.stopAllByTarget(n);
      }
    }
    this.root.removeAllChildren();
    this.cellNodes = [];
    this.hudLabel = null;
    this.scoreLabel = null;
    this.dragFrom = null;
    this.boardLayer = null;
    this.dragBusy = false;
    this.introLock = false;
    this.paintScreenBg();
    FeedbackJuice.attach(this.root);
  }

  private loadLevelsThen(done: () => void) {
    resources.load('levels/levels', JsonAsset, (err, asset) => {
      if (err || !asset) {
        this.showError('关卡加载失败: ' + (err?.message ?? 'unknown'));
        return;
      }
      const data = asset.json as { levels: LevelDef[] };
      const errors = validateLevels(data.levels);
      if (errors.length) {
        this.showError('关卡校验失败: ' + errors[0]);
        return;
      }
      setLevels(data.levels);
      done();
    });
  }

  private showError(msg: string) {
    this.clearRoot();
    this.makeLabel(msg, 0, 0, 28, new Color(255, 80, 80));
  }

  private showMenu() {
    this.endlessMode = false;
    this.dailyMode = false;
    this.screen = 'menu';
    this.clearRoot();
    const daily = ensureDailyChallenge();
    const meta = describeDaily(daily.date);
    this.makeLabel('形合', 0, 300, 56, Color.WHITE);
    this.makeLabel(
      `糖果 ${getCandy()}  ·  连胜 ${getWinStreak()}  ·  图鉴 ${countAlbumUnlocked()}/8`,
      0,
      230,
      20,
      UI_PALETTE.candy,
    );
    this.makeLabel(
      daily.cleared ? `${meta.title} · 已通` : `${meta.title}`,
      0,
      185,
      22,
      UI_PALETTE.accent,
    );
    this.makeLabel(meta.blurb, 0, 150, 18, new Color(180, 200, 220));
    this.makeButton('开始', 0, 80, () => this.openSelect(), UI_PALETTE.primary, 240, 64);
    this.makeButton('无尽', 0, 0, () => this.startEndless(), new Color(90, 70, 160), 240, 64);
    this.makeButton(
      daily.cleared ? '再打今日挑战' : '每日挑战',
      0,
      -80,
      () => this.startDailyChallenge(),
      UI_PALETTE.daily,
      240,
      64,
    );
    this.makeButton('图鉴', 0, -160, () => this.showAlbum(), UI_PALETTE.album, 240, 64);
    if (GameConfig.DEV_CHEATS) {
      const through = GameConfig.DEV_UNLOCK_THROUGH;
      this.makeButton(
        `调试·解锁到${through}`,
        0,
        -240,
        () => {
          const unlocked = debugUnlockThrough(through);
          this.toast(`已解锁到第 ${unlocked} 关`, new Color(120, 255, 160));
          this.showMenu();
        },
        new Color(90, 70, 50),
        280,
        56,
      );
    }
    this.adGate.showBanner();
  }

  private startDailyChallenge() {
    const daily = ensureDailyChallenge();
    this.dailyMode = true;
    this.endlessMode = false;
    this.runAlbumUnlocks = [];
    this.level = buildDailyLevel(daily.date);
    this.board = new Board(this.level);
    this.screen = 'battle';
    this.clearRoot();
    this.mountBattleChrome();
    this.buildBoardUi();
    this.refreshHud();
    const meta = describeDaily(daily.date);
    this.introLock = true;
    FeedbackJuice.onDailyIntro({
      title: meta.title,
      blurb: meta.blurb,
      onDone: () => this.showGoalIntro(),
    });
    this.checkEnd();
    this.adGate.showBanner();
  }

  private startEndless() {
    this.dailyMode = false;
    this.endlessMode = true;
    this.runAlbumUnlocks = [];
    this.lastEndlessCandy = 0;
    this.level = buildEndlessLevel();
    this.board = new Board(this.level);
    this.screen = 'battle';
    this.clearRoot();
    this.mountBattleChrome();
    this.buildBoardUi();
    this.refreshHud();
    this.introLock = false;
    this.toast('无尽：8+8 消散得分；空位不够刷子即结束', new Color(200, 180, 255));
    this.checkEnd();
    this.adGate.showBanner();
  }

  private showAlbum() {
    this.hideBannerSafe();
    this.screen = 'album';
    this.clearRoot();
    this.makeLabel('形鉴', 0, 560, 40, Color.WHITE);
    this.makeLabel(
      `已收录 ${countAlbumUnlocked()}/8  ·  糖果 ${getCandy()}`,
      0,
      510,
      22,
      new Color(255, 200, 120),
    );
    this.makeButton('返回', 0, 450, () => this.showMenu(), UI_PALETTE.muted, 200, 56);
    const cols = 4;
    const cellW = 148;
    const cellH = 128;
    const gapX = 14;
    const gapY = 16;
    const startX = -((cols - 1) * (cellW + gapX)) / 2;
    const startY = 320;
    for (let lv = 1; lv <= 8; lv++) {
      const col = (lv - 1) % cols;
      const row = Math.floor((lv - 1) / cols);
      const x = startX + col * (cellW + gapX);
      const y = startY - row * (cellH + gapY);
      const unlocked = isAlbumUnlocked(lv as PetLevel);
      // 空文案底板：避免 Lv 大字与几何图标抢中心
      this.makeButton(
        '',
        x,
        y,
        () => undefined,
        unlocked ? new Color(40, 52, 72) : new Color(48, 52, 62),
        cellW,
        cellH,
      );
      const icon = new Node(`album_pet_${lv}`);
      icon.layer = this.root.layer;
      const iui = icon.addComponent(UITransform);
      iui.setContentSize(80, 80);
      passThroughHit(iui);
      const gfx = icon.addComponent(Graphics);
      if (unlocked) {
        drawPetGlyph(gfx, 56, lv as PetLevel);
      } else {
        gfx.strokeColor = new Color(120, 130, 150, 160);
        gfx.lineWidth = 2;
        gfx.circle(0, 0, 20);
        gfx.stroke();
      }
      icon.setPosition(x, y + 18, 0);
      this.root.addChild(icon);
      this.makeLabel(
        unlocked ? `Lv${lv}` : '?',
        x,
        y - 42,
        20,
        unlocked ? new Color(220, 230, 245) : new Color(140, 150, 170),
      );
    }
    const actionY = 40;
    const miss = listMissingAlbum();
    if (miss.length) {
      this.makeButton(
        `花糖解锁(${GameConfig.ALBUM_UNLOCK_COST})`,
        -130,
        actionY,
        () => {
          const r = unlockAlbumWithCandy();
          if (!r.ok) {
            this.toast(
              r.reason === 'short'
                ? `糖果不足（需${GameConfig.ALBUM_UNLOCK_COST}）`
                : '图鉴已齐',
            );
            return;
          }
          this.toast(`收录 Lv${r.level}（剩${getCandy()}）`, new Color(120, 255, 160));
          this.showAlbum();
        },
        UI_PALETTE.album,
        220,
        56,
      );
      this.makeButton(
        '广告解锁一只',
        130,
        actionY,
        () => {
          void this.onAlbumAdUnlock();
        },
        new Color(180, 100, 40),
        220,
        56,
      );
    } else if (!isAlbumCompleteClaimed()) {
      this.makeButton(
        `领取集齐奖励(+${GameConfig.ALBUM_COMPLETE_BONUS})`,
        0,
        actionY,
        () => {
          const r = claimAlbumCompleteBonus();
          if (!r.ok) {
            this.toast('已领取或未集齐');
            return;
          }
          this.toast(`集齐奖励 +${r.gain}（总${getCandy()}）`, new Color(120, 255, 160));
          this.showAlbum();
        },
        new Color(50, 160, 90),
        320,
        56,
      );
    } else {
      this.makeLabel('图鉴已集齐，奖励已领', 0, actionY, 22, new Color(160, 220, 160));
    }
  }

  private async onAlbumAdUnlock() {
    const rAd = await this.requestRewardedAd();
    if (rAd !== 'completed') {
      this.toast('未看完，无解锁');
      return;
    }
    const r = unlockAlbumWithAd();
    if (!r.ok) {
      this.toast('图鉴已齐');
      return;
    }
    this.toast(`广告收录 Lv${r.level}`, new Color(120, 255, 160));
    this.showAlbum();
  }

  /** 从菜单/结算进入：页码对齐到当前解锁关 */
  private openSelect() {
    const pageSize = 25;
    const unlocked = getMaxUnlocked();
    this.selectPage = Math.floor((Math.max(1, unlocked) - 1) / pageSize);
    this.showSelect();
  }

  private showSelect() {
    this.hideBannerSafe();
    this.screen = 'select';
    this.clearRoot();
    const pageSize = 25;
    const unlocked = getMaxUnlocked();
    const maxPage = Math.max(0, Math.floor((Math.max(unlocked, getCuratedCount()) - 1) / pageSize));
    this.selectPage = Math.max(0, Math.min(this.selectPage, maxPage));
    const page = this.selectPage;

    this.makeLabel('选关', 0, 560, 40, Color.WHITE);
    this.makeLabel(`糖果 ${getCandy()}  ·  连胜 ${getWinStreak()}`, 0, 510, 22, new Color(255, 200, 120));
    this.makeLabel(`第 ${page + 1}/${maxPage + 1} 页`, 0, 470, 20, new Color(180, 190, 210));
    this.makeButton('返回', -200, 420, () => this.showMenu(), UI_PALETTE.muted, 160, 52);
    this.makeButton(
      '上一页',
      0,
      420,
      () => {
        if (this.selectPage > 0) {
          this.selectPage -= 1;
          this.showSelect();
        }
      },
      this.selectPage > 0 ? new Color(70, 100, 140) : new Color(55, 58, 68),
      160,
      52,
    );
    this.makeButton(
      '下一页',
      200,
      420,
      () => {
        if (this.selectPage < maxPage) {
          this.selectPage += 1;
          this.showSelect();
        }
      },
      this.selectPage < maxPage ? new Color(70, 100, 140) : new Color(55, 58, 68),
      160,
      52,
    );

    const cellW = 112;
    const cellH = 72;
    const gapX = 8;
    const gapY = 10;
    const cols = 5;
    const startX = -((cols - 1) * (cellW + gapX)) / 2;
    const startY = 340;
    const startId = page * pageSize + 1;
    for (let i = 0; i < pageSize; i++) {
      const id = startId + i;
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = startX + col * (cellW + gapX);
      const y = startY - row * (cellH + gapY);
      const locked = id > unlocked;
      const stars = getStars(id);
      let boss = false;
      try {
        boss = !!getLevel(id).boss;
      } catch {
        boss = id % 5 === 0;
      }
      const starTxt = locked ? '' : '*'.repeat(stars);
      const title = locked ? `${id}` : `${id} ${starTxt}`.trim();
      this.makeButton(
        title,
        x,
        y,
        () => {
          if (!locked) {
            this.dailyMode = false;
            this.startBattle(id);
          }
        },
        locked ? UI_PALETTE.muted : boss ? new Color(170, 75, 70) : UI_PALETTE.primary,
        cellW,
        cellH,
      );
    }
  }

  private startBattle(levelId: number) {
    this.dailyMode = false;
    this.endlessMode = false;
    this.runAlbumUnlocks = [];
    this.dragTutActive = false;
    FeedbackJuice.stopDragTutorial();
    this.level = getLevel(levelId);
    this.board = new Board(this.level);
    this.screen = 'battle';
    this.clearRoot();
    this.mountBattleChrome();
    this.buildBoardUi();
    this.refreshHud();
    this.showGoalIntro();
    this.checkEnd();
    this.adGate.showBanner();
  }

  private hideBannerSafe() {
    try {
      this.adGate.hideBanner();
    } catch {
      /* ignore */
    }
  }

  private mountBattleChrome() {
    this.makeButton(
      '放弃',
      250,
      560,
      () => {
        if (this.endlessMode) {
          this.settleEndless('abandon');
          return;
        }
        breakWinStreak();
        if (this.dailyMode) {
          this.dailyMode = false;
          this.showMenu();
          return;
        }
        this.showSelect();
      },
      UI_PALETTE.primary,
      140,
      56,
    );
    if (!this.endlessMode) {
      this.makeButton(
        this.board && this.board.getHelpUsed() > 0
          ? '已广告求助'
          : `广告+${GameConfig.HELP_AD_MOVES}步`,
        -250,
        560,
        () => {
          void this.onHelpAd();
        },
        new Color(180, 100, 40),
        168,
        56,
      );
      this.makeButton(
        `糖+${GameConfig.CANDY_BUY_MOVES}步(${GameConfig.CANDY_COST_MOVES})`,
        -250,
        490,
        () => this.onCandyBuyMoves(),
        new Color(160, 90, 160),
        168,
        52,
      );
      this.makeButton(
        `糖清杂(${GameConfig.CANDY_COST_CLEAR})`,
        250,
        490,
        () => this.onCandyClear(),
        new Color(160, 90, 160),
        168,
        52,
      );
    }
    this.hudLabel = this.makeLabel('', 0, 430, 22, Color.WHITE);
    this.scoreLabel = this.makeLabel('', 0, 395, 24, new Color(255, 230, 120));
  }

  private toast(msg: string, color = new Color(255, 180, 80)) {
    this.makeLabel(msg, 0, GameConfig.BATTLE_TIP_Y, 22, color);
  }

  private async onHelpAd() {
    if (this.introLock || !this.board || this.screen !== 'battle') return;
    if (this.board.getHelpUsed() > 0) {
      this.toast('本关广告求助已用');
      return;
    }
    const r = await this.requestRewardedAd();
    if (r !== 'completed') {
      const why = getLastAdError();
      this.toast(
        why ||
          (r === 'skipped' ? '需同意隐私后才能看广告' : '未看完，无加步'),
      );
      return;
    }
    if (!this.board.applyHelpMoves(GameConfig.HELP_AD_MOVES).ok) return;
    this.refreshHud();
    this.toast(`广告 +${GameConfig.HELP_AD_MOVES} 步（连胜保留）`, new Color(120, 255, 120));
  }

  private onCandyBuyMoves() {
    if (this.introLock || !this.board || this.screen !== 'battle') return;
    if (!spendCandy(GameConfig.CANDY_COST_MOVES)) {
      this.toast(`糖果不足（需${GameConfig.CANDY_COST_MOVES}，现有${getCandy()}）`);
      return;
    }
    this.board.addMoves(GameConfig.CANDY_BUY_MOVES);
    this.refreshHud();
    this.toast(
      `花糖 +${GameConfig.CANDY_BUY_MOVES} 步（剩${getCandy()}）`,
      new Color(200, 255, 160),
    );
  }

  private onCandyClear() {
    if (this.introLock || !this.board || this.screen !== 'battle') return;
    if (getCandy() < GameConfig.CANDY_COST_CLEAR) {
      this.toast(`糖果不足（需${GameConfig.CANDY_COST_CLEAR}，现有${getCandy()}）`);
      return;
    }
    const result = this.board.clearLowestPets(GameConfig.CANDY_CLEAR_COUNT);
    if (!result.ok || result.cleared <= 0) {
      this.toast('没有可清的棋子');
      return;
    }
    spendCandy(GameConfig.CANDY_COST_CLEAR);
    this.paintBoard();
    this.refreshHud();
    this.toast(`清掉${result.cleared}只低阶（剩${getCandy()}）`, new Color(200, 255, 160));
  }

  private formatGoals(): string {
    if (!this.level) return '';
    return this.level.goals
      .map((goal) => {
        if (goal.type === 'reachLevel') return `合成Lv${goal.level}x${goal.count}`;
        if (goal.type === 'score') return `得分${goal.count}`;
        return `清障x${goal.count}`;
      })
      .join(' ');
  }

  private showGoalIntro() {
    const goals = this.formatGoals();
    if (!goals) {
      this.introLock = false;
      this.maybeStartDragTutorial();
      return;
    }
    this.introLock = true;
    const tipY = GameConfig.BATTLE_TIP_Y;
    const label = this.makeLabel(`目标 ${goals}`, 0, tipY, 36, new Color(255, 240, 160));
    const n = label.node;
    let op = n.getComponent(UIOpacity);
    if (!op) op = n.addComponent(UIOpacity);
    op.opacity = 0;
    n.setScale(0.94, 0.94, 1);
    Tween.stopAllByTarget(n);
    Tween.stopAllByTarget(op);
    // 盘下淡入停稳 → 略下移淡出（不穿棋盘）
    tween(op).to(0.28, { opacity: 255 }, { easing: 'sineOut' }).start();
    tween(n)
      .to(0.28, { scale: new Vec3(1, 1, 1) }, { easing: 'sineOut' })
      .delay(0.85)
      .to(0.7, { position: new Vec3(0, tipY - 36, 0) }, { easing: 'sineInOut' })
      .call(() => {
        if (n.isValid) n.destroy();
        this.introLock = false;
        this.maybeStartDragTutorial();
      })
      .start();
    tween(op)
      .delay(1.13)
      .to(0.7, { opacity: 0 }, { easing: 'sineIn' })
      .start();
  }

  /** 第1关本机首次：目标 intro 后循环演示 (2,2)→(2,3) */
  private maybeStartDragTutorial() {
    if (this.dailyMode || !this.level || this.level.id !== 1) return;
    if (hasDragTutorialDone() || !this.boardLayer) return;
    const from = this.cellPosInRoot(2, 2);
    const to = this.cellPosInRoot(2, 3);
    this.dragTutActive = true;
    FeedbackJuice.onDragTutorial({ from, to, cellSize: this.cellSize });
  }

  private cellPosInRoot(r: number, c: number): Vec3 {
    const cx = this.boardOriginX + c * this.cellSize;
    const cy = this.boardOriginY - r * this.cellSize;
    const bx = this.boardLayer?.position.x ?? 0;
    const by = this.boardLayer?.position.y ?? -40;
    return new Vec3(bx + cx, by + cy, 0);
  }

  /** 玩家一触摸棋盘：停教程并记住已看过 */
  private dismissDragTutorial() {
    if (!this.dragTutActive) return;
    this.dragTutActive = false;
    FeedbackJuice.stopDragTutorial();
    setDragTutorialDone();
  }

  private refreshHud() {
    if (!this.board || !this.level || !this.hudLabel) return;
    if (this.endlessMode) {
      this.hudLabel.string = `无尽  行动${this.board.getMovesUsed()}  刷×${this.board.getSpawnPerPlay()}`;
    } else {
      const head = this.dailyMode
        ? describeDaily(ensureDailyChallenge().date).title
        : `第${this.level.id}关`;
      this.hudLabel.string = `${head}  步${this.board.getMovesLeft()}  ${this.formatGoals()}`;
    }
    if (this.scoreLabel) {
      const combo = this.board.getCombo();
      const gain = this.board.lastScoreGain;
      const comboTxt = combo > 1 ? `  连击x${combo}` : '';
      const gainTxt = gain > 0 ? `  +${gain}` : '';
      this.scoreLabel.string = `分${this.board.getScore()}${comboTxt}${gainTxt}  糖${getCandy()}  胜${getWinStreak()}`;
    }
  }

  private buildBoardUi() {
    if (!this.board) return;
    const size = GameConfig.BOARD_SIZE;
    this.cellSize = 96;
    this.boardOriginX = -((size - 1) * this.cellSize) / 2;
    this.boardOriginY = ((size - 1) * this.cellSize) / 2;

    this.boardLayer = new Node('BoardLayer');
    this.boardLayer.layer = this.root.layer;
    const boardW = size * this.cellSize + 28;
    const boardH = size * this.cellSize + 28;
    this.boardLayer.addComponent(UITransform).setContentSize(boardW, boardH);
    const boardGfx = this.boardLayer.addComponent(Graphics);
    this.fillRoundRect(boardGfx, boardW, boardH, BOARD_BG, new Color(100, 110, 140), 16);
    this.boardLayer.setPosition(0, -40, 0);
    // 整段触控都在棋盘层：子格穿透，不会拖出格就 CANCEL
    this.boardLayer.on(Node.EventType.TOUCH_START, this.onBoardTouchStart, this);
    this.boardLayer.on(Node.EventType.TOUCH_MOVE, this.onBoardTouchMove, this);
    this.boardLayer.on(Node.EventType.TOUCH_END, this.onBoardTouchEnd, this);
    this.boardLayer.on(Node.EventType.TOUCH_CANCEL, this.onBoardTouchEnd, this);
    this.root.addChild(this.boardLayer);

    for (let r = 0; r < size; r++) {
      this.cellNodes[r] = [];
      for (let c = 0; c < size; c++) {
        const n = this.makeCellNode(
          r,
          c,
          this.boardOriginX + c * this.cellSize,
          this.boardOriginY - r * this.cellSize,
          this.cellSize - 12,
        );
        this.cellNodes[r][c] = n;
      }
    }
    this.paintBoard();
  }

  private fillRoundRect(
    gfx: Graphics,
    w: number,
    h: number,
    fill: Color,
    stroke: Color,
    radius: number,
  ) {
    gfx.clear();
    gfx.fillColor = fill;
    gfx.strokeColor = stroke;
    gfx.lineWidth = 3;
    gfx.roundRect(-w / 2, -h / 2, w, h, radius);
    gfx.fill();
    gfx.stroke();
  }

  private makeCellNode(r: number, c: number, x: number, y: number, side: number): CellView {
    const n = new Node(`c_${r}_${c}`) as CellView;
    n.layer = this.root.layer;
    const ui = n.addComponent(UITransform);
    ui.setContentSize(side, side);
    passThroughHit(ui);
    n.setPosition(x, y, 0);
    n.addComponent(UIOpacity).opacity = 255;
    n._gfx = n.addComponent(Graphics);
    n._side = side;
    const petNode = new Node('Pet');
    petNode.layer = n.layer;
    const petUi = petNode.addComponent(UITransform);
    petUi.setContentSize(side * 0.78, side * 0.78);
    passThroughHit(petUi);
    const spr = petNode.addComponent(Sprite);
    spr.sizeMode = Sprite.SizeMode.CUSTOM;
    petNode.active = false;
    n.addChild(petNode);
    n._petSprite = spr;
    n._badge = this.makeCenteredLabel(n, '', 18, Color.WHITE, side * 0.35, side * 0.28, true);
    n._badge.node.setPosition(side * 0.28, -side * 0.32, 0);
    this.boardLayer!.addChild(n);
    return n;
  }

  private applyPetSprite(
    spr: Sprite | undefined,
    cell: Cell,
    side: number,
    dim?: boolean,
  ): boolean {
    if (!spr) return false;
    if (!cell || !('level' in cell)) {
      spr.node.active = false;
      spr.spriteFrame = null;
      return false;
    }
    const frame = PetAssets.get(cell.level);
    if (!frame) {
      spr.node.active = false;
      spr.spriteFrame = null;
      return false;
    }
    spr.spriteFrame = frame;
    spr.color = dim ? new Color(255, 255, 255, 120) : Color.WHITE;
    const ui = spr.node.getComponent(UITransform);
    if (ui) ui.setContentSize(side * 0.78, side * 0.78);
    spr.node.active = true;
    return true;
  }

  private onBoardTouchStart(e: EventTouch) {
    this.dismissDragTutorial();
    if (this.introLock || this.dragBusy || this.dragFrom || !this.board) return;
    const hit = this.hitCellAtUI(e.getUILocation());
    if (!hit) return;
    const cell = this.board.getCell(hit.r, hit.c);
    if (cell === null || 'obstacle' in cell) return;
    this.dragFrom = { r: hit.r, c: hit.c };
    const src = this.cellNodes[hit.r][hit.c];
    const op = src.getComponent(UIOpacity);
    if (op) op.opacity = 90;
    this.spawnDragGhost(cell, e);
  }

  private onBoardTouchMove(e: EventTouch) {
    if (!this.dragFrom || this.dragBusy) return;
    this.moveDragGhost(e);
  }

  private onBoardTouchEnd(e: EventTouch) {
    if (!this.dragFrom || this.dragBusy) return;
    this.finishDrag(e);
  }

  private spawnDragGhost(cell: Cell, e: EventTouch) {
    this.clearDragGhost();
    const side = this.cellSize - 12;
    const ghost = new Node('DragGhost');
    ghost.layer = this.root.layer;
    const ui = ghost.addComponent(UITransform);
    ui.setContentSize(side, side);
    passThroughHit(ui);
    const gfx = ghost.addComponent(Graphics);
    const wantSprite = drawCellBase(gfx, side, cell, { highlight: true });
    if (wantSprite && cell && 'level' in cell) {
      const petNode = new Node('Pet');
      petNode.layer = ghost.layer;
      const petUi = petNode.addComponent(UITransform);
      petUi.setContentSize(side * 0.78, side * 0.78);
      passThroughHit(petUi);
      const spr = petNode.addComponent(Sprite);
      spr.sizeMode = Sprite.SizeMode.CUSTOM;
      ghost.addChild(petNode);
      if (!this.applyPetSprite(spr, cell, side)) {
        drawCellPet(gfx, side, cell, { highlight: true });
        petNode.active = false;
      }
    } else {
      drawCellPet(gfx, side, cell, { highlight: true });
    }
    ghost.setScale(1.08, 1.08, 1);
    this.root.addChild(ghost);
    this.dragGhost = ghost;
    this.moveDragGhost(e);
    ghost.setPosition(this.ghostTarget);
    Tween.stopAllByTarget(ghost);
    tween(ghost)
      .to(0.08, { scale: new Vec3(1.16, 1.16, 1) }, { easing: 'backOut' })
      .start();
  }

  private moveDragGhost(e: EventTouch) {
    if (!this.dragGhost) return;
    const ui = this.root.getComponent(UITransform);
    if (!ui) return;
    const loc = e.getUILocation();
    const local = ui.convertToNodeSpaceAR(new Vec3(loc.x, loc.y, 0));
    this.ghostTarget.set(local.x, local.y, 0);
  }

  update(dt: number) {
    if (!this.dragGhost || !this.dragGhost.isValid) return;
    const p = this.dragGhost.position;
    // 跟手插值，避免鬼影瞬移发涩
    const k = 1 - Math.exp(-26 * dt);
    this.dragGhost.setPosition(
      p.x + (this.ghostTarget.x - p.x) * k,
      p.y + (this.ghostTarget.y - p.y) * k,
      0,
    );
  }

  private clearDragGhost() {
    if (this.dragGhost && this.dragGhost.isValid) {
      Tween.stopAllByTarget(this.dragGhost);
      this.dragGhost.destroy();
    }
    this.dragGhost = null;
  }

  private finishDrag(e: EventTouch) {
    if (!this.dragFrom || !this.board) {
      this.clearDragGhost();
      this.dragFrom = null;
      this.paintBoard();
      return;
    }
    const target = this.hitCellAtUI(e.getUILocation());
    const from = this.dragFrom;
    this.dragFrom = null;
    const src = this.cellNodes[from.r]?.[from.c];
    if (src) {
      const op = src.getComponent(UIOpacity);
      if (op) op.opacity = 255;
    }
    if (!target || (from.r === target.r && from.c === target.c)) {
      this.clearDragGhost();
      this.paintBoard();
      return;
    }

    const path =
      this.board.findMergePath(from.r, from.c, target.r, target.c) ??
      this.board.findPathToEmpty(from.r, from.c, target.r, target.c);
    if (!path || path.length < 2) {
      this.clearDragGhost();
      this.paintBoard();
      return;
    }

    const result = this.board.tryPlay(from.r, from.c, target.r, target.c);
    this.clearDragGhost();
    this.paintBoard();
    if (!result.ok) return;
    if (result.kind === 'merge') {
      const combo = this.board.getCombo();
      const gain = this.board.lastScoreGain;
      const big = result.burst || result.newLevel >= 5 || combo >= 4;
      AudioBus.playMergeLayered({ big, combo });
      const pathNodes =
        result.path?.map((p) => this.cellNodes[p.r]?.[p.c]).filter((n): n is CellView => !!n) ??
        [];
      const juiceCell = this.cellNodes[target.r]?.[target.c] ?? pathNodes[pathNodes.length - 1];
      if (juiceCell) {
        FeedbackJuice.onMerge({
          cellNode: juiceCell,
          scoreGain: gain,
          combo,
          newLevel: result.newLevel,
          pathNodes,
          boardLayer: this.boardLayer,
          hudNode: this.scoreLabel?.node ?? null,
        });
      }
      if (combo >= 2) FeedbackJuice.onCombo(combo);
      if (!result.burst && unlockAlbumPet(result.newLevel)) {
        this.runAlbumUnlocks.push(result.newLevel);
        FeedbackJuice.onAlbumUnlock({ level: result.newLevel });
      }
    }
    if (this.board.lastSpawn) {
      const sp = this.board.lastSpawn;
      const spawned = this.board.getCell(sp.r, sp.c);
      // 仅真刷子播出生特效；无尽 -1 清格也会写 lastSpawn，跳过
      if (spawned && 'level' in spawned) {
        AudioBus.play('spawn', 0.7);
        const sn = this.cellNodes[sp.r]?.[sp.c];
        if (sn) FeedbackJuice.onSpawn(sn);
      }
    }
    this.refreshHud();
    this.checkEnd();
  }

  private hitCellAtUI(uiPos: { x: number; y: number }): { r: number; c: number } | null {
    if (!this.boardLayer) return null;
    const ui = this.boardLayer.getComponent(UITransform);
    if (!ui) return null;
    const local = ui.convertToNodeSpaceAR(new Vec3(uiPos.x, uiPos.y, 0));
    const size = GameConfig.BOARD_SIZE;
    const half = (this.cellSize - 12) / 2;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const cx = this.boardOriginX + c * this.cellSize;
        const cy = this.boardOriginY - r * this.cellSize;
        if (
          local.x >= cx - half &&
          local.x <= cx + half &&
          local.y >= cy - half &&
          local.y <= cy + half
        ) {
          return { r, c };
        }
      }
    }
    return null;
  }

  private paintBoard() {
    if (!this.board) return;
    const size = GameConfig.BOARD_SIZE;
    const spawn = this.board.lastSpawn;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const cell = this.board.getCell(r, c);
        const n = this.cellNodes[r][c];
        const dragging = this.dragFrom?.r === r && this.dragFrom?.c === c;
        const justSpawned = !!(spawn && spawn.r === r && spawn.c === c);
        const op = n.getComponent(UIOpacity);
        if (op) op.opacity = dragging ? 100 : 255;
        const side = n._side ?? this.cellSize - 12;
        if (n._gfx) {
          const wantSprite = drawCellBase(n._gfx, side, cell, {
            highlight: justSpawned,
            dim: dragging,
          });
          if (wantSprite) {
            if (!this.applyPetSprite(n._petSprite, cell, side, dragging)) {
              drawCellPet(n._gfx, side, cell, { highlight: justSpawned, dim: dragging });
            }
          } else if (n._petSprite) {
            n._petSprite.node.active = false;
          }
        }
        if (n._badge) {
          if (cell && 'level' in cell) {
            n._badge.string = `${cell.level}`;
            n._badge.color = Color.WHITE;
          } else if (cell && 'obstacle' in cell) {
            n._badge.string = '';
          } else {
            n._badge.string = '';
          }
        }
      }
    }
  }

  private checkEnd() {
    if (!this.board || !this.level) return;
    if (this.endlessMode) {
      if (this.board.isLost()) {
        AudioBus.play('fail');
        this.settleEndless(this.board.isSpawnBlocked() ? 'stuck' : 'stuck');
      }
      return;
    }
    if (this.board.isWon()) {
      this.lastStars = calcStars(this.board.getMovesLeft(), this.board.getMovesTotal());
      this.settleBoosted = false;
      this.lastDailyClearGain = 0;
      if (this.dailyMode) {
        // 每日关不进主线星级/首通糖
        this.lastWinCandy = 0;
        const d = claimDailyClearReward();
        if (d.ok) this.lastDailyClearGain = d.gain;
      } else {
        this.lastWinCandy = saveWin(this.level.id, this.lastStars);
      }
      this.showSettle();
      return;
    }
    if (this.board.isLost()) {
      AudioBus.play('fail');
      this.showFail();
    }
  }

  /** 无尽结束：堵死或放弃都按积分+行动步发糖 */
  private settleEndless(reason: 'stuck' | 'abandon') {
    if (!this.board) return;
    const score = this.board.getScore();
    const moves = this.board.getMovesUsed();
    const gain = calcEndlessCandy(score, moves);
    this.lastEndlessCandy = gain;
    if (gain > 0) addCandy(gain);
    this.hideBannerSafe();
    this.screen = 'settle';
    this.clearRoot();
    const title =
      reason === 'abandon' ? '无尽结束（放弃）' : '无尽结束（堵死）';
    this.makeLabel(title, 0, 280, 40, new Color(200, 180, 255));
    this.makeLabel(`积分 ${score}  ·  行动 ${moves}`, 0, 180, 26, new Color(255, 230, 140));
    const candyLine =
      moves < GameConfig.ENDLESS_CANDY_MIN_MOVES
        ? `行动不足${GameConfig.ENDLESS_CANDY_MIN_MOVES}，无糖果（总${getCandy()}）`
        : gain > 0
          ? `糖果 +${gain}（总${getCandy()}）`
          : `本局无糖果（总${getCandy()}）`;
    this.makeLabel(candyLine, 0, 110, 22, new Color(255, 200, 120));
    this.makeLabel(
      `公式：分/${GameConfig.ENDLESS_CANDY_SCORE_DIV} + (步-${GameConfig.ENDLESS_CANDY_MIN_MOVES})/${GameConfig.ENDLESS_CANDY_MOVE_STEP}`,
      0,
      60,
      16,
      new Color(160, 170, 190),
    );
    this.makeButton(
      '再来一局',
      0,
      -40,
      () => this.startEndless(),
      new Color(90, 70, 160),
      240,
      64,
    );
    this.makeButton(
      '回主界面',
      0,
      -120,
      () => {
        this.endlessMode = false;
        this.showMenu();
      },
      UI_PALETTE.muted,
      240,
      56,
    );
  }

  private showSettle() {
    this.hideBannerSafe();
    this.screen = 'settle';
    const levelId = this.level!.id;
    const settleScore = this.board?.getScore() ?? 0;
    this.clearRoot();
    const titleText = this.dailyMode ? '今日挑战完成!' : '进化成功!';
    const titleColor = this.dailyMode ? new Color(120, 200, 255) : new Color(255, 220, 80);
    const title = this.makeLabel(titleText, 0, 320, 48, titleColor);
    if (this.dailyMode) {
      this.makeLabel(
        describeDaily(ensureDailyChallenge().date).title,
        0,
        270,
        22,
        new Color(160, 210, 255),
      );
    }
    const starsLabel = this.makeLabel('', 0, 210, 40, new Color(255, 200, 0));
    const scoreLabel = this.makeLabel('本关得分 0', 0, 140, 24, new Color(255, 230, 140));
    const parts: string[] = [];
    if (this.lastWinCandy > 0) parts.push(`关卡+${this.lastWinCandy}`);
    if (this.lastDailyClearGain > 0) parts.push(`每日+${this.lastDailyClearGain}`);
    const candyLine =
      parts.length > 0
        ? `${parts.join(' ')}（总${getCandy()}） 连胜${getWinStreak()}`
        : `无新关卡糖 总${getCandy()} 连胜${getWinStreak()}`;
    const candyGain = this.lastWinCandy + this.lastDailyClearGain;
    const candyLabel = this.makeLabel(
      candyGain > 0 ? '糖果 +0' : candyLine,
      0,
      100,
      20,
      new Color(255, 200, 120),
    );
    const starDone = FeedbackJuice.onWinSettle({
      stars: this.lastStars,
      titleNode: title.node,
      starsLabel,
      scoreLabel,
      candyLabel,
      score: settleScore,
      candyText: candyLine,
      candyGain,
    });
    if (this.dailyMode) {
      FeedbackJuice.onDailyClear({ titleNode: title.node, candyLabel });
    }
    // 结算回放本关新收录（局内已播过，再短卡一次收口）
    let albumAt = starDone + 0.95;
    for (const lv of this.runAlbumUnlocks) {
      FeedbackJuice.onAlbumUnlock({ level: lv, delaySec: albumAt });
      albumAt += 1.05;
    }

    let btnY = 20;
    if (this.lastWinCandy > 0) {
      const extra = this.lastWinCandy * (GameConfig.SETTLE_AD_MULT - 1);
      this.makeButton(`广告${GameConfig.SETTLE_AD_MULT}倍关卡糖`, 0, btnY, async () => {
        if (this.settleBoosted) {
          this.toast('本关已加成');
          return;
        }
        const r = await this.requestRewardedAd();
        if (r !== 'completed') {
          this.toast(r === 'skipped' ? '需同意隐私后才能看广告' : '未看完，无加成');
          return;
        }
        addCandy(extra);
        this.settleBoosted = true;
        this.toast(`${GameConfig.SETTLE_AD_MULT}倍再+${extra}（总${getCandy()}）`, new Color(120, 255, 120));
      });
      btnY -= 90;
    }
    const daily = getDailyChallenge();
    if (this.dailyMode && daily.cleared && !daily.adClaimed) {
      this.makeButton(`广告再领每日(+${GameConfig.DAILY_AD_CANDY})`, 0, btnY, async () => {
        const r = await this.requestRewardedAd();
        if (r !== 'completed') {
          this.toast(r === 'skipped' ? '需同意隐私后才能看广告' : '未看完，无每日加成');
          return;
        }
        const claim = claimDailyAdReward();
        if (!claim.ok) {
          this.toast('今日广告奖已领');
          return;
        }
        this.toast(`每日广告+${claim.gain}（总${getCandy()}）`, new Color(120, 255, 120));
      });
      btnY -= 90;
    }

    if (this.dailyMode) {
      this.makeButton('回主界面', 0, -140, async () => {
        await this.adGate.showInterstitial(Math.max(1, getMaxUnlocked()));
        this.dailyMode = false;
        this.showMenu();
      });
    } else {
      this.makeButton('下一关', 0, -140, async () => {
        await this.adGate.showInterstitial(levelId);
        this.dailyMode = false;
        const next = levelId + 1;
        if (next <= getMaxUnlocked()) this.startBattle(next);
        else this.openSelect();
      });
      this.makeButton('选关', 0, -250, async () => {
        await this.adGate.showInterstitial(levelId);
        this.dailyMode = false;
        this.openSelect();
      });
    }
  }

  private showFail() {
    this.hideBannerSafe();
    this.screen = 'fail';
    const level = this.level!;
    const board = this.board!;
    this.clearRoot();
    const failTitle = this.makeLabel('失败', 0, 160, 48, new Color(255, 100, 100));
    FeedbackJuice.onFail(failTitle.node);
    this.makeLabel('步数紧或盘面堵死时可看广告', 0, 100, 22, new Color(255, 200, 160));
    const left = level.maxRevives - board.getReviveUsed();
    if (left > 0) {
      this.makeButton(`看广告复活(${left})`, 0, 40, async () => {
        const r = await this.requestRewardedAd();
        if (r !== 'completed') {
          this.makeLabel(
            r === 'skipped' ? '需同意隐私后才能看广告' : '未看完，无奖励',
            0,
            -200,
            22,
            new Color(255, 180, 80),
          );
          return;
        }
        if (!board.applyRevive().ok) return;
        this.board = board;
        this.level = level;
        this.screen = 'battle';
        this.clearRoot();
        this.mountBattleChrome();
        this.buildBoardUi();
        this.refreshHud();
        this.checkEnd();
      });
    }
    this.makeButton(this.dailyMode ? '回主界面' : '回选关', 0, -50, () => {
      breakWinStreak();
      if (this.dailyMode) {
        this.dailyMode = false;
        this.showMenu();
        return;
      }
      this.openSelect();
    });
  }

  /** 标题文字：独立节点，居中 */
  private makeLabel(text: string, x: number, y: number, size: number, color: Color): Label {
    const n = new Node('Label');
    n.layer = this.root.layer;
    n.addComponent(UITransform).setContentSize(640, size + 16);
    n.setPosition(new Vec3(x, y, 0));
    const label = this.makeCenteredLabel(n, text, size, color, 640, size + 16);
    this.root.addChild(n);
    return label;
  }

  /** 多行说明（居中换行） */
  private makeWrapLabel(
    text: string,
    x: number,
    y: number,
    size: number,
    color: Color,
    width: number,
    height: number,
  ): Label {
    const n = new Node('WrapLabel');
    n.layer = this.root.layer;
    n.addComponent(UITransform).setContentSize(width, height);
    n.setPosition(new Vec3(x, y, 0));
    const label = this.makeCenteredLabel(n, text, size, color, width, height);
    label.overflow = Label.Overflow.RESIZE_HEIGHT;
    label.lineHeight = size + 8;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    this.root.addChild(n);
    return label;
  }

  /**
   * 文字放在子节点，避免与同节点 Graphics 抢 UITransform 导致偏位/看不见。
   */
  private makeCenteredLabel(
    parent: Node,
    text: string,
    fontSize: number,
    color: Color,
    w: number,
    h: number,
    hitThrough = false,
  ): Label {
    const txt = new Node('txt');
    txt.layer = parent.layer;
    const ui = txt.addComponent(UITransform);
    ui.setContentSize(w, h);
    if (hitThrough) passThroughHit(ui);
    txt.setPosition(0, 0, 0);
    const label = txt.addComponent(Label);
    label.string = text;
    label.fontSize = fontSize;
    label.lineHeight = fontSize + 4;
    label.color = color;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.overflow = Label.Overflow.SHRINK;
    parent.addChild(txt);
    return label;
  }

  private makeButton(
    text: string,
    x: number,
    y: number,
    onClick: () => void,
    bg: Color = UI_PALETTE.primary,
    width = 220,
    height = 60,
  ) {
    const n = new Node('Btn');
    n.layer = this.root.layer;
    n.addComponent(UITransform).setContentSize(width, height);
    n.setPosition(x, y, 0);
    const gfx = n.addComponent(Graphics);
    this.fillRoundRect(gfx, width, height, bg, new Color(230, 240, 255), 14);
    this.makeCenteredLabel(n, text, 24, Color.WHITE, width - 12, height - 8);
    n.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
      e.propagationStopped = true;
      AudioBus.play('click');
      onClick();
    });
    this.root.addChild(n);
  }
}

export type { PetLevel };
