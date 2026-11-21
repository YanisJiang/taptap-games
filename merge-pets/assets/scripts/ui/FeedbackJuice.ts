import {
  Color,
  Graphics,
  Label,
  Node,
  Tween,
  UIOpacity,
  UITransform,
  Vec3,
  tween,
} from 'cc';
import { AudioBus } from '../core/AudioBus';

export type MergeJuiceInput = {
  cellNode: Node;
  scoreGain: number;
  combo: number;
  newLevel: number;
  pathNodes?: Node[];
  boardLayer?: Node | null;
};

export type WinSettleInput = {
  stars: 1 | 2 | 3;
  titleNode: Node;
  starsLabel: Label;
  scoreLabel: Label;
  candyLabel: Label;
  score: number;
  candyText: string;
};

/** 局内/结算轻量反馈层：挂在 GameRoot 下，clearRoot 时随子节点销毁 */
export const FeedbackJuice = {
  _host: null as Node | null,
  _overlay: null as Node | null,

  attach(host: Node): void {
    this._host = host;
    const existing = host.getChildByName('JuiceOverlay');
    if (existing?.isValid) {
      this._overlay = existing;
      this.bringToFront();
      return;
    }
    const overlay = new Node('JuiceOverlay');
    overlay.layer = host.layer;
    const ui = overlay.addComponent(UITransform);
    ui.setContentSize(720, 1280);
    // 不抢触控，按钮/棋盘事件照常落到下层
    ui.hitTest = () => false;
    host.addChild(overlay);
    this._overlay = overlay;
  },

  bringToFront(): void {
    if (!this._overlay?.isValid || !this._host?.isValid) return;
    this._overlay.setSiblingIndex(this._host.children.length - 1);
  },

  onMerge(input: MergeJuiceInput): void {
    this.bringToFront();
    const { cellNode, scoreGain, combo, newLevel, pathNodes, boardLayer } = input;
    if (cellNode?.isValid) {
      this.punchCell(cellNode, newLevel >= 5 || combo >= 4 ? 1.3 : 1.22);
      this.sparkRing(cellNode, newLevel >= 5 || combo >= 4);
    }
    if (pathNodes?.length) this.flashPath(pathNodes);
    if (scoreGain > 0 && cellNode?.isValid) {
      this.floatScore(cellNode, scoreGain, combo);
    }
    if ((newLevel >= 5 || combo >= 3) && boardLayer?.isValid) {
      this.boardNudge(boardLayer);
    }
  },

  onCombo(combo: number): void {
    if (combo < 2 || !this._overlay?.isValid) return;
    this.bringToFront();
    const big = combo >= 4;
    const n = new Node('ComboBanner');
    n.layer = this._overlay.layer;
    const bannerUi = n.addComponent(UITransform);
    bannerUi.setContentSize(400, 80);
    bannerUi.hitTest = () => false;
    const label = n.addComponent(Label);
    label.string = `连击 x${combo}`;
    label.fontSize = big ? 52 : 40;
    label.color = big ? new Color(255, 120, 80) : new Color(255, 220, 100);
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    let op = n.getComponent(UIOpacity);
    if (!op) op = n.addComponent(UIOpacity);
    op.opacity = 0;
    n.setPosition(0, 180, 0);
    n.setScale(0.6, 0.6, 1);
    this._overlay.addChild(n);

    const hold = big ? 0.55 : 0.38;
    Tween.stopAllByTarget(n);
    Tween.stopAllByTarget(op);
    tween(op).to(0.1, { opacity: 255 }, { easing: 'sineOut' }).start();
    tween(n)
      .to(0.12, { scale: new Vec3(1.08, 1.08, 1) }, { easing: 'backOut' })
      .to(0.08, { scale: new Vec3(1, 1, 1) }, { easing: 'sineOut' })
      .delay(hold)
      .to(0.18, { scale: new Vec3(1.05, 1.05, 1), position: new Vec3(0, 220, 0) }, { easing: 'sineIn' })
      .call(() => {
        if (n.isValid) n.destroy();
      })
      .start();
    tween(op)
      .delay(0.2 + hold)
      .to(0.18, { opacity: 0 }, { easing: 'sineIn' })
      .start();
  },

  onSpawn(cellNode: Node): void {
    if (!cellNode?.isValid) return;
    Tween.stopAllByTarget(cellNode);
    const op = cellNode.getComponent(UIOpacity);
    if (op) op.opacity = 0;
    cellNode.setScale(0.2, 0.2, 1);
    tween(cellNode)
      .to(0.14, { scale: new Vec3(1.08, 1.08, 1) }, { easing: 'backOut' })
      .to(0.06, { scale: new Vec3(1, 1, 1) }, { easing: 'sineOut' })
      .start();
    if (op) {
      Tween.stopAllByTarget(op);
      tween(op).to(0.12, { opacity: 255 }, { easing: 'sineOut' }).start();
    }
  },

  onWinSettle(input: WinSettleInput): void {
    this.bringToFront();
    const { stars, titleNode, starsLabel, scoreLabel, candyLabel, score, candyText } = input;
    if (titleNode?.isValid) {
      titleNode.setScale(0.4, 0.4, 1);
      Tween.stopAllByTarget(titleNode);
      tween(titleNode)
        .to(0.16, { scale: new Vec3(1.08, 1.08, 1) }, { easing: 'backOut' })
        .to(0.08, { scale: new Vec3(1, 1, 1) }, { easing: 'sineOut' })
        .start();
    }

    starsLabel.string = '';
    this.fadeInLabel(starsLabel, 0);
    let delay = 0.18;
    for (let i = 1; i <= stars; i++) {
      const count = i;
      tween(starsLabel.node)
        .delay(delay)
        .call(() => {
          if (!starsLabel.node?.isValid) return;
          starsLabel.string = '★'.repeat(count);
          AudioBus.play('star', 0.7 + count * 0.1);
          const n = starsLabel.node;
          Tween.stopAllByTarget(n);
          n.setScale(0.7, 0.7, 1);
          tween(n)
            .to(0.1, { scale: new Vec3(1.15, 1.15, 1) }, { easing: 'backOut' })
            .to(0.08, { scale: new Vec3(1, 1, 1) }, { easing: 'sineOut' })
            .start();
        })
        .start();
      delay += 0.16;
    }
    if (stars >= 3) {
      tween(starsLabel.node)
        .delay(delay)
        .call(() => AudioBus.play('mergeBig', 0.55))
        .start();
    }

    scoreLabel.string = `本关得分 0`;
    this.fadeInLabel(scoreLabel, delay);
    this.countUpScore(scoreLabel, score, delay + 0.05);

    candyLabel.string = candyText;
    this.fadeInLabel(candyLabel, delay + 0.28);
  },

  onFail(titleNode: Node): void {
    this.bringToFront();
    if (!titleNode?.isValid) return;
    Tween.stopAllByTarget(titleNode);
    titleNode.setScale(1, 1, 1);
    tween(titleNode)
      .to(0.08, { scale: new Vec3(0.92, 0.92, 1) }, { easing: 'sineIn' })
      .to(0.12, { scale: new Vec3(1.04, 1.04, 1) }, { easing: 'backOut' })
      .to(0.08, { scale: new Vec3(1, 1, 1) }, { easing: 'sineOut' })
      .start();

    if (!this._overlay?.isValid) return;
    const flash = new Node('FailFlash');
    flash.layer = this._overlay.layer;
    const flashUi = flash.addComponent(UITransform);
    flashUi.setContentSize(720, 1280);
    flashUi.hitTest = () => false;
    const gfx = flash.addComponent(Graphics);
    gfx.fillColor = new Color(40, 10, 10, 90);
    gfx.rect(-360, -640, 720, 1280);
    gfx.fill();
    let op = flash.getComponent(UIOpacity);
    if (!op) op = flash.addComponent(UIOpacity);
    op.opacity = 0;
    this._overlay.addChild(flash);
    tween(op)
      .to(0.08, { opacity: 180 }, { easing: 'sineOut' })
      .to(0.28, { opacity: 0 }, { easing: 'sineIn' })
      .call(() => {
        if (flash.isValid) flash.destroy();
      })
      .start();
  },

  boardNudge(boardLayer: Node): void {
    if (!boardLayer?.isValid) return;
    const base = boardLayer.position.clone();
    Tween.stopAllByTarget(boardLayer);
    tween(boardLayer)
      .to(0.04, { position: new Vec3(base.x + 4, base.y - 2, base.z) }, { easing: 'sineOut' })
      .to(0.04, { position: new Vec3(base.x - 3, base.y + 2, base.z) }, { easing: 'sineInOut' })
      .to(0.06, { position: base }, { easing: 'sineOut' })
      .start();
  },

  punchCell(cellNode: Node, scaleTo: number): void {
    Tween.stopAllByTarget(cellNode);
    cellNode.setScale(1, 1, 1);
    tween(cellNode)
      .to(0.1, { scale: new Vec3(scaleTo, scaleTo, 1) }, { easing: 'backOut' })
      .to(0.08, { scale: new Vec3(1, 1, 1) }, { easing: 'sineOut' })
      .start();
  },

  sparkRing(cellNode: Node, strong: boolean): void {
    if (!this._overlay?.isValid || !this._host?.isValid) return;
    const overlay = this._overlay;
    const ui = overlay.getComponent(UITransform);
    if (!ui) return;
    const world = cellNode.worldPosition;
    const local = ui.convertToNodeSpaceAR(new Vec3(world.x, world.y, world.z));
    const ring = new Node('SparkRing');
    ring.layer = overlay.layer;
    const side = strong ? 110 : 90;
    ring.addComponent(UITransform).setContentSize(side, side);
    const gfx = ring.addComponent(Graphics);
    const color = strong ? new Color(255, 180, 80, 220) : new Color(255, 245, 120, 200);
    gfx.strokeColor = color;
    gfx.lineWidth = strong ? 5 : 3;
    gfx.circle(0, 0, side * 0.28);
    gfx.stroke();
    let op = ring.getComponent(UIOpacity);
    if (!op) op = ring.addComponent(UIOpacity);
    op.opacity = 255;
    ring.setPosition(local.x, local.y, 0);
    ring.setScale(0.55, 0.55, 1);
    overlay.addChild(ring);
    tween(ring)
      .to(0.2, { scale: new Vec3(1.35, 1.35, 1) }, { easing: 'sineOut' })
      .call(() => {
        if (ring.isValid) ring.destroy();
      })
      .start();
    tween(op).to(0.2, { opacity: 0 }, { easing: 'sineIn' }).start();
  },

  flashPath(pathNodes: Node[]): void {
    for (const n of pathNodes) {
      if (!n?.isValid) continue;
      const op = n.getComponent(UIOpacity);
      if (!op) continue;
      const prev = op.opacity;
      Tween.stopAllByTarget(op);
      op.opacity = 255;
      tween(op)
        .to(0.06, { opacity: 160 }, { easing: 'sineOut' })
        .to(0.12, { opacity: prev }, { easing: 'sineIn' })
        .start();
    }
  },

  floatScore(cellNode: Node, gain: number, combo: number): void {
    if (!this._overlay?.isValid) return;
    const overlay = this._overlay;
    const ui = overlay.getComponent(UITransform);
    if (!ui) return;
    const world = cellNode.worldPosition;
    const local = ui.convertToNodeSpaceAR(new Vec3(world.x, world.y, world.z));
    const n = new Node('FloatScore');
    n.layer = overlay.layer;
    const floatUi = n.addComponent(UITransform);
    floatUi.setContentSize(160, 48);
    floatUi.hitTest = () => false;
    const label = n.addComponent(Label);
    label.string = `+${gain}`;
    label.fontSize = combo >= 4 ? 36 : combo >= 2 ? 30 : 26;
    label.color =
      combo >= 4
        ? new Color(255, 140, 90)
        : combo >= 2
          ? new Color(255, 220, 100)
          : new Color(255, 245, 180);
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    let op = n.getComponent(UIOpacity);
    if (!op) op = n.addComponent(UIOpacity);
    op.opacity = 255;
    n.setPosition(local.x, local.y + 10, 0);
    n.setScale(0.7, 0.7, 1);
    overlay.addChild(n);
    tween(n)
      .to(0.1, { scale: new Vec3(1.1, 1.1, 1) }, { easing: 'backOut' })
      .to(0.45, { position: new Vec3(local.x, local.y + 90, 0) }, { easing: 'sineOut' })
      .call(() => {
        if (n.isValid) n.destroy();
      })
      .start();
    tween(op)
      .delay(0.25)
      .to(0.3, { opacity: 0 }, { easing: 'sineIn' })
      .start();
  },

  fadeInLabel(label: Label, delaySec: number): void {
    const n = label.node;
    if (!n?.isValid) return;
    let op = n.getComponent(UIOpacity);
    if (!op) op = n.addComponent(UIOpacity);
    op.opacity = 0;
    Tween.stopAllByTarget(op);
    tween(op)
      .delay(delaySec)
      .to(0.2, { opacity: 255 }, { easing: 'sineOut' })
      .start();
  },

  countUpScore(label: Label, target: number, delaySec: number): void {
    const n = label.node;
    if (!n?.isValid) return;
    const steps = Math.min(12, Math.max(4, Math.ceil(target / 15)));
    const stepTime = 0.04;
    for (let i = 1; i <= steps; i++) {
      const value = Math.round((target * i) / steps);
      tween(n)
        .delay(delaySec + (i - 1) * stepTime)
        .call(() => {
          if (label.node?.isValid) label.string = `本关得分 ${value}`;
        })
        .start();
    }
  },
};
