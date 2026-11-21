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
type CellView = Node & { _lbl?: Label; _gfx?: Graphics; _side?: number };

const PET_COLORS: Record<number, Color> = {
  1: new Color(90, 200, 110),
  2: new Color(70, 170, 240),
  3: new Color(250, 200, 60),
  4: new Color(255, 130, 80),
  5: new Color(190, 110, 255),
  6: new Color(60, 220, 200),
  7: new Color(240, 90, 140),
  8: new Color(255, 210, 40),
};
const EMPTY_FILL = new Color(55, 62, 78);
const EMPTY_STROKE = new Color(120, 130, 150);
const OBSTACLE_FILL = new Color(40, 40, 48);
const BOARD_BG = new Color(30, 34, 48);

@ccclass('GameApp')
export class GameApp extends Component {
  private root!: Node;
  private boardLayer: Node | null = null;
  private board: Board | null = null;
  private level: LevelDef | null = null;
  private adGate: IAdGate = createAdGate();
  private cellNodes: CellView[][] = [];
  private hudLabel: Label | null = null;
  private dragFrom: { r: number; c: number } | null = null;
  private dragGhost: Node | null = null;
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
    this.clearDragGhost();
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
    const boardW = size * this.cellSize + 24;
    const boardH = size * this.cellSize + 24;
    this.boardLayer.addComponent(UITransform).setContentSize(boardW, boardH);
    const boardGfx = this.boardLayer.addComponent(Graphics);
    this.fillRoundRect(boardGfx, boardW, boardH, BOARD_BG, new Color(90, 100, 130), 12);
    this.root.addChild(this.boardLayer);

    for (let r = 0; r < size; r++) {
      this.cellNodes[r] = [];
      for (let c = 0; c < size; c++) {
        const n = this.makeCellNode(
          r,
          c,
          this.boardOriginX + c * this.cellSize,
          this.boardOriginY - r * this.cellSize,
          this.cellSize - 10,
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
    n.addComponent(UITransform).setContentSize(side, side);
    n.setPosition(x, y, 0);
    n.addComponent(UIOpacity).opacity = 255;
    n._gfx = n.addComponent(Graphics);
    n._side = side;
    n._lbl = this.attachLabel(n, '', 28, Color.WHITE);
    n.on(Node.EventType.TOUCH_START, (e: EventTouch) => {
      e.propagationStopped = true;
      this.beginDrag(r, c, e);
    });
    n.on(Node.EventType.TOUCH_MOVE, (e: EventTouch) => {
      e.propagationStopped = true;
      this.moveDragGhost(e);
    });
    const finish = (e: EventTouch) => {
      e.propagationStopped = true;
      this.finishDrag(e);
    };
    n.on(Node.EventType.TOUCH_END, finish);
    n.on(Node.EventType.TOUCH_CANCEL, finish);
    this.boardLayer!.addChild(n);
    return n;
  }

  private beginDrag(r: number, c: number, e: EventTouch) {
    if (!this.board) return;
    const cell = this.board.getCell(r, c);
    if (cell === null || 'obstacle' in cell) return;
    this.dragFrom = { r, c };
    const src = this.cellNodes[r][c];
    const op = src.getComponent(UIOpacity);
    if (op) op.opacity = 90;
    this.spawnDragGhost(cell, e);
  }

  private spawnDragGhost(cell: Cell, e: EventTouch) {
    this.clearDragGhost();
    const side = this.cellSize - 10;
    const ghost = new Node('DragGhost');
    ghost.layer = this.root.layer;
    ghost.addComponent(UITransform).setContentSize(side, side);
    const gfx = ghost.addComponent(Graphics);
    const fill = this.cellFill(cell);
    this.fillRoundRect(gfx, side, side, fill, Color.WHITE, 14);
    const lbl = this.attachLabel(ghost, this.cellText(cell), 30, Color.WHITE);
    lbl.color = Color.WHITE;
    ghost.setScale(1.12, 1.12, 1);
    this.root.addChild(ghost);
    this.dragGhost = ghost;
    this.moveDragGhost(e);
  }

  private moveDragGhost(e: EventTouch) {
    if (!this.dragGhost) return;
    const ui = this.root.getComponent(UITransform);
    if (!ui) return;
    const loc = e.getUILocation();
    const local = ui.convertToNodeSpaceAR(new Vec3(loc.x, loc.y, 0));
    this.dragGhost.setPosition(local.x, local.y, 0);
  }

  private clearDragGhost() {
    if (this.dragGhost && this.dragGhost.isValid) {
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
    this.clearDragGhost();
    const src = this.cellNodes[from.r]?.[from.c];
    if (src) {
      const op = src.getComponent(UIOpacity);
      if (op) op.opacity = 255;
    }
    if (!target) {
      this.paintBoard();
      return;
    }
    if (from.r === target.r && from.c === target.c) {
      this.paintBoard();
      return;
    }
    const result = this.board.tryMerge(from.r, from.c, target.r, target.c);
    this.paintBoard();
    if (!result.ok) return;
    this.refreshHud();
    this.checkEnd();
  }

  private hitCellAtUI(uiPos: { x: number; y: number }): { r: number; c: number } | null {
    if (!this.boardLayer) return null;
    const ui = this.boardLayer.getComponent(UITransform);
    if (!ui) return null;
    const local = ui.convertToNodeSpaceAR(new Vec3(uiPos.x, uiPos.y, 0));
    const size = GameConfig.BOARD_SIZE;
    const half = (this.cellSize - 10) / 2;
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
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const cell = this.board.getCell(r, c);
        const n = this.cellNodes[r][c];
        const dragging = this.dragFrom?.r === r && this.dragFrom?.c === c;
        const op = n.getComponent(UIOpacity);
        if (op) op.opacity = dragging ? 90 : 255;
        const side = n._side ?? this.cellSize - 10;
        if (n._gfx) {
          this.fillRoundRect(
            n._gfx,
            side,
            side,
            this.cellFill(cell),
            dragging ? new Color(255, 255, 255) : EMPTY_STROKE,
            12,
          );
        }
        const lbl = n._lbl!;
        lbl.string = this.cellText(cell);
        lbl.color = cell && 'level' in cell ? Color.WHITE : new Color(180, 190, 210);
      }
    }
  }

  private cellText(cell: Cell): string {
    if (cell === null) return '';
    if ('obstacle' in cell) return '障';
    return `L${cell.level}`;
  }

  private cellFill(cell: Cell): Color {
    if (cell === null) return EMPTY_FILL;
    if ('obstacle' in cell) return OBSTACLE_FILL;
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
    n.addComponent(UITransform).setContentSize(220, 60);
    n.setPosition(x, y, 0);
    const gfx = n.addComponent(Graphics);
    this.fillRoundRect(gfx, 220, 60, bg, new Color(255, 255, 255), 14);
    const label = this.attachLabel(n, text, 24, Color.WHITE);
    label.color = Color.WHITE;
    n.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
      e.propagationStopped = true;
      onClick();
    });
    this.root.addChild(n);
  }
}

export type { PetLevel };
