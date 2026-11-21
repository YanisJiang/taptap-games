import {
  _decorator,
  Color,
  Component,
  EventTouch,
  Graphics,
  Input,
  input,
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
const EMPTY_FILL = new Color(70, 78, 98);
const EMPTY_STROKE = new Color(140, 150, 170);
const OBSTACLE_FILL = new Color(45, 45, 55);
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
  private dragFrom: { r: number; c: number } | null = null;
  private dragGhost: Node | null = null;
  /** 正在拖：用全局 input 跟手，避免拖出格子就 CANCEL 只落到邻格 */
  private dragTracking = false;
  private dragBusy = false;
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
    this.unbindDragInput();
    this.clearDragGhost();
    this.root.removeAllChildren();
    this.cellNodes = [];
    this.hudLabel = null;
    this.dragFrom = null;
    this.boardLayer = null;
    this.dragBusy = false;
  }

  onDestroy() {
    this.unbindDragInput();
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
    this.makeLabel('一笔拖到空格或同阶', 0, 140, 24, new Color(200, 200, 200));
    this.makeButton('开始', 0, 40, () => this.showSelect(), new Color(50, 140, 220), 240, 72);
  }

  private showSelect() {
    this.screen = 'select';
    this.clearRoot();
    this.makeLabel('选关', 0, 540, 40, Color.WHITE);
    this.makeButton('返回', 0, 470, () => this.showMenu(), new Color(80, 90, 110), 200, 56);
    const unlocked = getMaxUnlocked();
    const cellW = 112;
    const cellH = 72;
    const gapX = 8;
    const gapY = 10;
    const cols = 5;
    const startX = -((cols - 1) * (cellW + gapX)) / 2;
    const startY = 380;
    for (let id = 1; id <= 25; id++) {
      const col = (id - 1) % cols;
      const row = Math.floor((id - 1) / cols);
      const x = startX + col * (cellW + gapX);
      const y = startY - row * (cellH + gapY);
      const locked = id > unlocked;
      const stars = getStars(id);
      const title = locked ? `${id}` : `${id} ${'*'.repeat(stars)}`;
      this.makeButton(
        title,
        x,
        y,
        () => {
          if (!locked) this.startBattle(id);
        },
        locked ? new Color(70, 74, 86) : new Color(55, 130, 210),
        cellW,
        cellH,
      );
    }
  }

  private startBattle(levelId: number) {
    this.level = getLevel(levelId);
    this.board = new Board(this.level);
    this.screen = 'battle';
    this.clearRoot();
    this.makeButton('放弃', 250, 560, () => this.showSelect(), new Color(50, 140, 220), 140, 56);
    this.hudLabel = this.makeLabel('', 0, 480, 24, Color.WHITE);
    this.buildBoardUi();
    this.refreshHud();
    this.checkEnd();
  }

  private refreshHud() {
    if (!this.board || !this.level || !this.hudLabel) return;
    const g = this.level.goals
      .map((goal) =>
        goal.type === 'reachLevel'
          ? `合成Lv${goal.level}x${goal.count}`
          : `清障x${goal.count}`,
      )
      .join(' ');
    this.hudLabel.string = `第${this.level.id}关  步数${this.board.getMovesLeft()}  ${g}`;
  }

  private buildBoardUi() {
    if (!this.board) return;
    const size = GameConfig.BOARD_SIZE;
    this.cellSize = 96;
    // 格子中心对称分布在 BoardLayer 原点，与底图同中心，避免错位
    this.boardOriginX = -((size - 1) * this.cellSize) / 2;
    this.boardOriginY = ((size - 1) * this.cellSize) / 2;

    this.boardLayer = new Node('BoardLayer');
    this.boardLayer.layer = this.root.layer;
    const boardW = size * this.cellSize + 28;
    const boardH = size * this.cellSize + 28;
    this.boardLayer.addComponent(UITransform).setContentSize(boardW, boardH);
    const boardGfx = this.boardLayer.addComponent(Graphics);
    this.fillRoundRect(boardGfx, boardW, boardH, BOARD_BG, new Color(100, 110, 140), 16);
    // 棋盘放在竖屏中部偏下，底图与格子共用同一原点
    this.boardLayer.setPosition(0, -40, 0);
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
    n.addComponent(UITransform).setContentSize(side, side);
    n.setPosition(x, y, 0);
    n.addComponent(UIOpacity).opacity = 255;
    n._gfx = n.addComponent(Graphics);
    n._side = side;
    n._lbl = this.makeCenteredLabel(n, '', 28, Color.WHITE, side, side);
    // 只在格上起手；移动/松手改走全局 input，否则拖出格会 CANCEL 只能落到邻格
    n.on(Node.EventType.TOUCH_START, (e: EventTouch) => {
      e.propagationStopped = true;
      this.beginDrag(r, c, e);
    });
    this.boardLayer!.addChild(n);
    return n;
  }

  private bindDragInput() {
    if (this.dragTracking) return;
    this.dragTracking = true;
    input.on(Input.EventType.TOUCH_MOVE, this.onDragInputMove, this);
    input.on(Input.EventType.TOUCH_END, this.onDragInputEnd, this);
    input.on(Input.EventType.TOUCH_CANCEL, this.onDragInputEnd, this);
  }

  private unbindDragInput() {
    if (!this.dragTracking) return;
    this.dragTracking = false;
    input.off(Input.EventType.TOUCH_MOVE, this.onDragInputMove, this);
    input.off(Input.EventType.TOUCH_END, this.onDragInputEnd, this);
    input.off(Input.EventType.TOUCH_CANCEL, this.onDragInputEnd, this);
  }

  private onDragInputMove(e: EventTouch) {
    if (!this.dragFrom || this.dragBusy) return;
    this.moveDragGhost(e);
  }

  private onDragInputEnd(e: EventTouch) {
    if (!this.dragFrom || this.dragBusy) return;
    this.unbindDragInput();
    this.finishDrag(e);
  }

  private beginDrag(r: number, c: number, e: EventTouch) {
    if (!this.board || this.dragBusy || this.dragFrom) return;
    const cell = this.board.getCell(r, c);
    if (cell === null || 'obstacle' in cell) return;
    this.dragFrom = { r, c };
    const src = this.cellNodes[r][c];
    const op = src.getComponent(UIOpacity);
    if (op) op.opacity = 90;
    this.spawnDragGhost(cell, e);
    this.bindDragInput();
  }

  private spawnDragGhost(cell: Cell, e: EventTouch) {
    this.clearDragGhost();
    const side = this.cellSize - 12;
    const ghost = new Node('DragGhost');
    ghost.layer = this.root.layer;
    ghost.addComponent(UITransform).setContentSize(side, side);
    const gfx = ghost.addComponent(Graphics);
    this.fillRoundRect(gfx, side, side, this.cellFill(cell), Color.WHITE, 14);
    this.makeCenteredLabel(ghost, this.cellText(cell), 30, Color.WHITE, side, side);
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
    if (this.dragGhost && this.dragGhost.isValid) this.dragGhost.destroy();
    this.dragGhost = null;
  }

  private finishDrag(e: EventTouch) {
    if (!this.dragFrom || !this.board) {
      this.unbindDragInput();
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

    this.dragBusy = true;
    this.animateAlongPath(path, () => {
      this.dragBusy = false;
      if (!this.board) return;
      const result = this.board.tryPlay(from.r, from.c, target.r, target.c);
      this.clearDragGhost();
      this.paintBoard();
      if (!result.ok) return;
      this.refreshHud();
      this.checkEnd();
    });
  }

  private cellRootPos(r: number, c: number): Vec3 {
    const lp = this.boardLayer?.position ?? new Vec3();
    return new Vec3(
      lp.x + this.boardOriginX + c * this.cellSize,
      lp.y + this.boardOriginY - r * this.cellSize,
      0,
    );
  }

  private animateAlongPath(path: { r: number; c: number }[], done: () => void) {
    if (!this.dragGhost || path.length < 2) {
      done();
      return;
    }
    const ghost = this.dragGhost;
    let i = 0;
    ghost.setPosition(this.cellRootPos(path[0].r, path[0].c));
    const step = () => {
      i += 1;
      if (i >= path.length) {
        done();
        return;
      }
      ghost.setPosition(this.cellRootPos(path[i].r, path[i].c));
      this.scheduleOnce(step, 0.045);
    };
    this.scheduleOnce(step, 0.02);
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
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const cell = this.board.getCell(r, c);
        const n = this.cellNodes[r][c];
        const dragging = this.dragFrom?.r === r && this.dragFrom?.c === c;
        const op = n.getComponent(UIOpacity);
        if (op) op.opacity = dragging ? 90 : 255;
        const side = n._side ?? this.cellSize - 12;
        if (n._gfx) {
          this.fillRoundRect(
            n._gfx,
            side,
            side,
            this.cellFill(cell),
            dragging ? Color.WHITE : EMPTY_STROKE,
            12,
          );
        }
        const lbl = n._lbl!;
        lbl.string = this.cellText(cell);
        lbl.color = cell && 'level' in cell ? Color.WHITE : new Color(190, 200, 220);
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
    if (this.board.isLost()) this.showFail();
  }

  private showSettle() {
    this.screen = 'settle';
    const levelId = this.level!.id;
    this.clearRoot();
    this.makeLabel('过关!', 0, 200, 48, new Color(255, 220, 80));
    this.makeLabel(`${'*'.repeat(this.lastStars)}`, 0, 120, 40, new Color(255, 200, 0));
    this.makeButton('双倍奖励', 0, 40, async () => {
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
      this.makeButton(`看广告复活(${left})`, 0, 40, async () => {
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
        this.makeButton('放弃', 250, 560, () => this.showSelect(), new Color(50, 140, 220), 140, 56);
        this.hudLabel = this.makeLabel('', 0, 480, 24, Color.WHITE);
        this.buildBoardUi();
        this.refreshHud();
        this.checkEnd();
      });
    }
    this.makeButton('回选关', 0, -50, () => this.showSelect());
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
  ): Label {
    const txt = new Node('txt');
    txt.layer = parent.layer;
    txt.addComponent(UITransform).setContentSize(w, h);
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
    bg: Color = new Color(50, 140, 220),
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
      onClick();
    });
    this.root.addChild(n);
  }
}

export type { PetLevel };
