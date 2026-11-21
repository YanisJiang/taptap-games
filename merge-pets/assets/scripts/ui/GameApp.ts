import {
  _decorator,
  Color,
  Component,
  EventTouch,
  JsonAsset,
  Label,
  Node,
  resources,
  UITransform,
  Vec3,
  Widget,
  director,
  UIOpacity,
} from 'cc';
import { Board } from '../core/Board';
import { createAdGate, IAdGate } from '../core/AdGate';
import { getLevel, setLevels, validateLevels } from '../core/LevelLoader';
import { calcStars } from '../core/StarCalc';
import { getMaxUnlocked, getStars, saveWin } from '../core/ProgressStore';
import type { Cell, LevelDef, PetLevel } from '../core/Types';
import { GameConfig } from '../config/GameConfig';

const { ccclass } = _decorator;

type Screen = 'menu' | 'select' | 'battle' | 'settle' | 'fail';

const PET_COLORS: Record<number, Color> = {
  1: new Color(120, 200, 120),
  2: new Color(100, 180, 220),
  3: new Color(240, 200, 80),
  4: new Color(240, 140, 100),
  5: new Color(200, 120, 220),
  6: new Color(100, 220, 200),
  7: new Color(220, 100, 140),
  8: new Color(255, 215, 0),
};

@ccclass('GameApp')
export class GameApp extends Component {
  private root!: Node;
  private boardLayer: Node | null = null;
  private board: Board | null = null;
  private level: LevelDef | null = null;
  private adGate: IAdGate = createAdGate();
  private cellNodes: Node[][] = [];
  private hudLabel: Label | null = null;
  private dragFrom: { r: number; c: number } | null = null;
  private screen: Screen = 'menu';
  private lastStars: 1 | 2 | 3 = 1;
  private cellSize = 96;
  private boardOriginX = 0;
  private boardOriginY = 0;

  start() {
    this.buildRoot();
    this.loadLevelsThen(() => this.showMenu());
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
  }

  private clearRoot() {
    this.root.removeAllChildren();
    this.cellNodes = [];
    this.hudLabel = null;
    this.dragFrom = null;
    this.boardLayer = null;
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
    this.screen = 'menu';
    this.clearRoot();
    this.makeLabel('合萌宠', 0, 220, 56, Color.WHITE);
    this.makeLabel('拖动相邻同阶合成', 0, 140, 24, new Color(200, 200, 200));
    this.makeButton('开始', 0, 40, () => this.showSelect());
  }

  private showSelect() {
    this.screen = 'select';
    this.clearRoot();
    this.makeLabel('选关', 0, 520, 40, Color.WHITE);
    this.makeButton('返回', -220, 520, () => this.showMenu());
    const unlocked = getMaxUnlocked();
    const startY = 420;
    for (let id = 1; id <= 25; id++) {
      const col = (id - 1) % 5;
      const row = Math.floor((id - 1) / 5);
      const x = -240 + col * 120;
      const y = startY - row * 90;
      const locked = id > unlocked;
      const stars = getStars(id);
      const title = locked ? `${id} 🔒` : `${id} ${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}`;
      this.makeButton(
        title,
        x,
        y,
        () => {
          if (!locked) this.startBattle(id);
        },
        locked ? new Color(90, 90, 90) : new Color(60, 120, 200),
      );
    }
  }

  private startBattle(levelId: number) {
    this.level = getLevel(levelId);
    this.board = new Board(this.level);
    this.screen = 'battle';
    this.clearRoot();
    this.hudLabel = this.makeLabel('', 0, 560, 24, Color.WHITE);
    this.makeButton('放弃', 240, 560, () => this.showSelect());
    this.buildBoardUi();
    this.refreshHud();
    this.checkEnd();
  }

  private refreshHud() {
    if (!this.board || !this.level || !this.hudLabel) return;
    const g = this.level.goals
      .map((goal) =>
        goal.type === 'reachLevel'
          ? `合成Lv${goal.level}×${goal.count}`
          : `清障×${goal.count}`,
      )
      .join(' / ');
    this.hudLabel.string = `关卡 ${this.level.id}  步数 ${this.board.getMovesLeft()}  ${g}`;
  }

  private buildBoardUi() {
    if (!this.board) return;
    const size = GameConfig.BOARD_SIZE;
    this.cellSize = 96;
    this.boardOriginX = -((size - 1) * this.cellSize) / 2;
    this.boardOriginY = 80;

    this.boardLayer = new Node('BoardLayer');
    this.boardLayer.layer = this.root.layer;
    this.boardLayer
      .addComponent(UITransform)
      .setContentSize(size * this.cellSize + 20, size * this.cellSize + 20);
    this.root.addChild(this.boardLayer);

    for (let r = 0; r < size; r++) {
      this.cellNodes[r] = [];
      for (let c = 0; c < size; c++) {
        const n = this.makeCellNode(
          r,
          c,
          this.boardOriginX + c * this.cellSize,
          this.boardOriginY - r * this.cellSize,
          this.cellSize - 8,
        );
        this.cellNodes[r][c] = n;
      }
    }
    this.paintBoard();
  }

  private makeCellNode(r: number, c: number, x: number, y: number, side: number): Node {
    const n = new Node(`c_${r}_${c}`);
    n.layer = this.root.layer;
    const ui = n.addComponent(UITransform);
    ui.setContentSize(side, side);
    n.setPosition(x, y, 0);
    n.addComponent(UIOpacity).opacity = 255;
    const label = this.attachLabel(n, '', 30, Color.BLACK);
    n.on(Node.EventType.TOUCH_START, (e: EventTouch) => {
      e.propagationStopped = true;
      this.dragFrom = { r, c };
    });
    // 抬起时用手指 UI 坐标命中目标格（不能用本节点 r,c，否则拖走永远合不成）
    const finish = (e: EventTouch) => {
      e.propagationStopped = true;
      this.finishDrag(e);
    };
    n.on(Node.EventType.TOUCH_END, finish);
    n.on(Node.EventType.TOUCH_CANCEL, finish);
    this.boardLayer!.addChild(n);
    (n as Node & { _lbl?: Label })._lbl = label;
    return n;
  }

  private finishDrag(e: EventTouch) {
    if (!this.dragFrom || !this.board) {
      this.dragFrom = null;
      return;
    }
    const target = this.hitCellAtUI(e.getUILocation());
    const from = this.dragFrom;
    this.dragFrom = null;
    if (!target) return;
    if (from.r === target.r && from.c === target.c) return;
    const result = this.board.tryMerge(from.r, from.c, target.r, target.c);
    if (!result.ok) return;
    this.paintBoard();
    this.refreshHud();
    this.checkEnd();
  }

  /** UI 坐标 → 棋盘格（相对 GameRoot / BoardLayer 本地） */
  private hitCellAtUI(uiPos: { x: number; y: number }): { r: number; c: number } | null {
    if (!this.boardLayer) return null;
    const ui = this.boardLayer.getComponent(UITransform);
    if (!ui) return null;
    const local = ui.convertToNodeSpaceAR(new Vec3(uiPos.x, uiPos.y, 0));
    const size = GameConfig.BOARD_SIZE;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const cx = this.boardOriginX + c * this.cellSize;
        const cy = this.boardOriginY - r * this.cellSize;
        const half = (this.cellSize - 8) / 2;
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
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const cell = this.board.getCell(r, c);
        const n = this.cellNodes[r][c] as Node & { _lbl?: Label };
        const lbl = n._lbl!;
        lbl.string = this.cellText(cell);
        lbl.color = this.cellColor(cell);
      }
    }
  }

  private cellText(cell: Cell): string {
    if (cell === null) return '·';
    if ('obstacle' in cell) return '▣';
    return `L${cell.level}`;
  }

  private cellColor(cell: Cell): Color {
    if (cell === null) return new Color(80, 80, 80);
    if ('obstacle' in cell) return new Color(60, 60, 60);
    return PET_COLORS[cell.level] ?? Color.WHITE;
  }

  private checkEnd() {
    if (!this.board || !this.level) return;
    if (this.board.isWon()) {
      this.lastStars = calcStars(this.board.getMovesLeft(), this.board.getMovesTotal());
      saveWin(this.level.id, this.lastStars);
      this.showSettle();
      return;
    }
    if (this.board.isLost()) {
      this.showFail();
    }
  }

  private showSettle() {
    this.screen = 'settle';
    const levelId = this.level!.id;
    this.clearRoot();
    this.makeLabel('过关!', 0, 200, 48, new Color(255, 220, 80));
    this.makeLabel(`${'★'.repeat(this.lastStars)}`, 0, 120, 40, new Color(255, 200, 0));
    this.makeButton('双倍奖励(广告)', 0, 40, async () => {
      const r = await this.adGate.showRewarded();
      if (r === 'completed') {
        this.makeLabel('已领双倍(演示)', 0, -200, 22, new Color(120, 255, 120));
      }
    });
    this.makeButton('下一关', 0, -40, async () => {
      await this.adGate.showInterstitial(levelId);
      const next = levelId + 1;
      if (next <= 25 && next <= getMaxUnlocked()) this.startBattle(next);
      else this.showSelect();
    });
    this.makeButton('选关', 0, -120, async () => {
      await this.adGate.showInterstitial(levelId);
      this.showSelect();
    });
  }

  private showFail() {
    this.screen = 'fail';
    const level = this.level!;
    const board = this.board!;
    this.clearRoot();
    this.makeLabel('失败', 0, 160, 48, new Color(255, 100, 100));
    const left = level.maxRevives - board.getReviveUsed();
    if (left > 0) {
      this.makeButton(`看广告复活(剩${left})`, 0, 40, async () => {
        const r = await this.adGate.showRewarded();
        if (r !== 'completed') {
          this.makeLabel('未看完，无奖励', 0, -200, 22, new Color(255, 180, 80));
          return;
        }
        if (!board.applyRevive().ok) return;
        this.board = board;
        this.level = level;
        this.screen = 'battle';
        this.clearRoot();
        this.hudLabel = this.makeLabel('', 0, 560, 24, Color.WHITE);
        this.makeButton('放弃', 240, 560, () => this.showSelect());
        this.buildBoardUi();
        this.refreshHud();
        this.checkEnd();
      });
    }
    this.makeButton('回选关', 0, -50, () => this.showSelect());
  }

  private makeLabel(text: string, x: number, y: number, size: number, color: Color): Label {
    const n = new Node('Label');
    n.layer = this.root.layer;
    n.addComponent(UITransform).setContentSize(640, size + 12);
    n.setPosition(new Vec3(x, y, 0));
    const label = this.attachLabel(n, text, size, color);
    this.root.addChild(n);
    return label;
  }

  private attachLabel(n: Node, text: string, size: number, color: Color): Label {
    const label = n.addComponent(Label);
    label.string = text;
    label.fontSize = size;
    label.color = color;
    label.overflow = Label.Overflow.NONE;
    return label;
  }

  private makeButton(
    text: string,
    x: number,
    y: number,
    onClick: () => void,
    bg: Color = new Color(50, 140, 220),
  ) {
    const n = new Node('Btn_' + text);
    n.layer = this.root.layer;
    const ui = n.addComponent(UITransform);
    ui.setContentSize(200, 56);
    n.setPosition(x, y, 0);
    const label = this.attachLabel(n, text, 24, Color.WHITE);
    label.color = bg.r + bg.g + bg.b < 200 ? new Color(220, 220, 220) : Color.WHITE;
    n.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
      e.propagationStopped = true;
      onClick();
    });
    this.root.addChild(n);
  }
}

export type { PetLevel };
