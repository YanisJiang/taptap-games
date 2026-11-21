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
  view,
  Widget,
  director,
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
  private board: Board | null = null;
  private level: LevelDef | null = null;
  private adGate: IAdGate = createAdGate();
  private cellNodes: Node[][] = [];
  private hudLabel: Label | null = null;
  private dragFrom: { r: number; c: number } | null = null;
  private screen: Screen = 'menu';
  private lastStars: 1 | 2 | 3 = 1;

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
    for (const child of [...canvas.children]) {
      if (child.name === 'Camera' || child.name === 'GameRoot') continue;
      child.active = false;
    }
    const existing = canvas.getChildByName('GameRoot');
    if (existing) existing.destroy();
    this.root = new Node('GameRoot');
    this.root.addComponent(UITransform).setContentSize(view.getVisibleSize());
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
    this.makeLabel('合萌宠', 0, 120, 48, Color.WHITE);
    this.makeLabel('合成相邻同阶萌宠过关', 0, 60, 22, new Color(200, 200, 200));
    this.makeButton('开始', 0, -40, () => this.showSelect());
  }

  private showSelect() {
    this.screen = 'select';
    this.clearRoot();
    this.makeLabel('选关', 0, 260, 36, Color.WHITE);
    this.makeButton('返回', -200, 260, () => this.showMenu());
    const unlocked = getMaxUnlocked();
    const startY = 180;
    for (let id = 1; id <= 25; id++) {
      const col = (id - 1) % 5;
      const row = Math.floor((id - 1) / 5);
      const x = -200 + col * 100;
      const y = startY - row * 70;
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
    this.hudLabel = this.makeLabel('', 0, 280, 22, Color.WHITE);
    this.makeButton('放弃', 220, 280, () => this.showSelect());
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
    const cell = 72;
    const originX = -((size - 1) * cell) / 2;
    const originY = 40;
    for (let r = 0; r < size; r++) {
      this.cellNodes[r] = [];
      for (let c = 0; c < size; c++) {
        const n = this.makeCellNode(r, c, originX + c * cell, originY - r * cell, cell - 6);
        this.cellNodes[r][c] = n;
      }
    }
    this.paintBoard();
  }

  private makeCellNode(r: number, c: number, x: number, y: number, side: number): Node {
    const n = new Node(`c_${r}_${c}`);
    const ui = n.addComponent(UITransform);
    ui.setContentSize(side, side);
    n.setPosition(x, y, 0);
    const label = this.attachLabel(n, '', 28, Color.BLACK);
    n.on(Node.EventType.TOUCH_START, (e: EventTouch) => {
      e.propagationStopped = true;
      this.dragFrom = { r, c };
    });
    n.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
      e.propagationStopped = true;
      this.onCellRelease(r, c);
    });
    n.on(Node.EventType.TOUCH_CANCEL, () => {
      this.dragFrom = null;
    });
    this.root.addChild(n);
    (n as Node & { _lbl?: Label })._lbl = label;
    return n;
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

  private onCellRelease(r: number, c: number) {
    if (!this.board || !this.dragFrom) return;
    const from = this.dragFrom;
    this.dragFrom = null;
    if (from.r === r && from.c === c) return;
    const result = this.board.tryMerge(from.r, from.c, r, c);
    if (!result.ok) return;
    this.paintBoard();
    this.refreshHud();
    this.checkEnd();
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
    this.makeLabel('过关!', 0, 120, 40, new Color(255, 220, 80));
    this.makeLabel(`${'★'.repeat(this.lastStars)}`, 0, 60, 36, new Color(255, 200, 0));
    this.makeButton('双倍奖励(广告)', 0, 0, async () => {
      const r = await this.adGate.showRewarded();
      if (r === 'completed') {
        this.makeLabel('已领双倍(演示)', 0, -160, 20, new Color(120, 255, 120));
      }
    });
    this.makeButton('下一关', 0, -70, async () => {
      await this.adGate.showInterstitial(levelId);
      const next = levelId + 1;
      if (next <= 25 && next <= getMaxUnlocked()) this.startBattle(next);
      else this.showSelect();
    });
    this.makeButton('选关', 0, -140, async () => {
      await this.adGate.showInterstitial(levelId);
      this.showSelect();
    });
  }

  private showFail() {
    this.screen = 'fail';
    const level = this.level!;
    const board = this.board!;
    this.clearRoot();
    this.makeLabel('失败', 0, 100, 40, new Color(255, 100, 100));
    const left = level.maxRevives - board.getReviveUsed();
    if (left > 0) {
      this.makeButton(`看广告复活(剩${left})`, 0, 0, async () => {
        const r = await this.adGate.showRewarded();
        if (r !== 'completed') {
          this.makeLabel('未看完，无奖励', 0, -160, 20, new Color(255, 180, 80));
          return;
        }
        if (!board.applyRevive().ok) return;
        this.board = board;
        this.level = level;
        this.screen = 'battle';
        this.clearRoot();
        this.hudLabel = this.makeLabel('', 0, 280, 22, Color.WHITE);
        this.makeButton('放弃', 220, 280, () => this.showSelect());
        this.buildBoardUi();
        this.refreshHud();
        this.checkEnd();
      });
    }
    this.makeButton('回选关', 0, -80, () => this.showSelect());
  }

  private makeLabel(text: string, x: number, y: number, size: number, color: Color): Label {
    const n = new Node('Label');
    n.addComponent(UITransform).setContentSize(600, size + 10);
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
    const ui = n.addComponent(UITransform);
    ui.setContentSize(180, 48);
    n.setPosition(x, y, 0);
    const label = this.attachLabel(n, text, 22, Color.WHITE);
    label.color = Color.WHITE;
    // 用颜色字符粗略区分；无 Sprite 材质时 Label 即可点
    n.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
      e.propagationStopped = true;
      onClick();
    });
    // 背景提示：改 label 颜色偏按钮感
    label.color = bg.r + bg.g + bg.b < 200 ? new Color(220, 220, 220) : Color.BLACK;
    if (bg.r + bg.g + bg.b >= 200) label.color = Color.WHITE;
    this.root.addChild(n);
  }
}

// 避免未使用告警（类型导出给扩展）
export type { PetLevel };
