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
import { GameConfig } from '../config/GameConfig';
import { BODY as ALBUM_TINT } from './PetDraw';

export type MergeJuiceInput = {
  cellNode: Node;
  scoreGain: number;
  combo: number;
  newLevel: number;
  pathNodes?: Node[];
  boardLayer?: Node | null;
  hudNode?: Node | null;
};

export type WinSettleInput = {
  stars: 1 | 2 | 3;
  titleNode: Node;
  starsLabel: Label;
  scoreLabel: Label;
  candyLabel: Label;
  score: number;
  candyText: string;
  /** 本关实发糖果；>0 时结算行 count-up + punch */
  candyGain?: number;
};

export type CandyGainInput = {
  candyLabel: Label;
  gain: number;
  finalText: string;
  delaySec?: number;
};

export type AlbumUnlockInput = {
  level: number;
  delaySec?: number;
};

/** 局内/结算轻量反馈层：挂在 GameRoot 下，clearRoot 时随子节点销毁 */
export const FeedbackJuice = {
  _host: null as Node | null,
  _overlay: null as Node | null,
  _dragTut: null as Node | null,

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
    const { cellNode, scoreGain, combo, newLevel, pathNodes, boardLayer, hudNode } = input;
    const hot = newLevel >= 5 || combo >= 4;
    if (cellNode?.isValid) {
      this.punchCell(cellNode, hot ? 1.45 : 1.32);
      this.sparkRing(cellNode, hot);
      if (hot) this.sparkRing(cellNode, true, 1.22);
    }
    if (pathNodes?.length) this.flashPath(pathNodes);
    if (scoreGain > 0 && cellNode?.isValid) {
      this.floatScore(cellNode, scoreGain, combo);
    }
    if (boardLayer?.isValid) {
      this.boardNudge(boardLayer, hot ? 2 : 1);
    }
    if (combo >= 2 && hudNode?.isValid) {
      this.punchHud(hudNode);
    }
  },

  onCombo(combo: number): void {
    if (combo < 2 || !this._overlay?.isValid) return;
    this.bringToFront();
    const tier = combo >= 8 ? 3 : combo >= 4 ? 2 : 1;
    const n = new Node('ComboBanner');
    n.layer = this._overlay.layer;
    const bannerUi = n.addComponent(UITransform);
    bannerUi.setContentSize(440, 90);
    bannerUi.hitTest = () => false;
    const label = n.addComponent(Label);
    label.string = `连击 x${combo}`;
    label.fontSize = tier === 3 ? 64 : tier === 2 ? 52 : 42;
    label.color =
      tier === 3
        ? new Color(255, 90, 50)
        : tier === 2
          ? new Color(255, 140, 70)
          : new Color(255, 220, 100);
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    let op = n.getComponent(UIOpacity);
    if (!op) op = n.addComponent(UIOpacity);
    op.opacity = 0;
    const tipY = GameConfig.BATTLE_COMBO_Y;
    n.setPosition(0, tipY, 0);
    n.setScale(0.55, 0.55, 1);
    this._overlay.addChild(n);

    const hold = tier === 3 ? 0.75 : tier === 2 ? 0.58 : 0.42;
    const pop = tier === 3 ? 1.18 : 1.1;
    Tween.stopAllByTarget(n);
    Tween.stopAllByTarget(op);
    tween(op).to(0.1, { opacity: 255 }, { easing: 'sineOut' }).start();
    tween(n)
      .to(0.12, { scale: new Vec3(pop, pop, 1) }, { easing: 'backOut' })
      .to(0.08, { scale: new Vec3(1, 1, 1) }, { easing: 'sineOut' })
      .delay(hold)
      .to(0.2, { scale: new Vec3(1.06, 1.06, 1), position: new Vec3(0, tipY + 40, 0) }, { easing: 'sineIn' })
      .call(() => {
        if (n.isValid) n.destroy();
      })
      .start();
    tween(op)
      .delay(0.2 + hold)
      .to(0.2, { opacity: 0 }, { easing: 'sineIn' })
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

  /** 每日挑战进局横幅；结束后调 onDone（接目标 intro） */
  onDailyIntro(input: { title: string; blurb: string; onDone?: () => void }): void {
    const { title, blurb, onDone } = input;
    const finish = () => {
      if (onDone) onDone();
    };
    if (!this._overlay?.isValid) {
      finish();
      return;
    }
    this.bringToFront();
    const card = new Node('DailyIntro');
    card.layer = this._overlay.layer;
    const cardUi = card.addComponent(UITransform);
    cardUi.setContentSize(520, 140);
    cardUi.hitTest = () => false;

    const gfx = card.addComponent(Graphics);
    gfx.fillColor = new Color(24, 48, 78, 235);
    gfx.roundRect(-260, -70, 520, 140, 16);
    gfx.fill();
    gfx.strokeColor = new Color(120, 190, 255, 220);
    gfx.lineWidth = 3;
    gfx.roundRect(-260, -70, 520, 140, 16);
    gfx.stroke();

    const titleN = new Node('DailyTitle');
    titleN.layer = card.layer;
    const titleUi = titleN.addComponent(UITransform);
    titleUi.setContentSize(480, 48);
    titleUi.hitTest = () => false;
    const titleLb = titleN.addComponent(Label);
    titleLb.string = title;
    titleLb.fontSize = 34;
    titleLb.color = new Color(160, 220, 255);
    titleLb.horizontalAlign = Label.HorizontalAlign.CENTER;
    titleN.setPosition(0, 22, 0);
    card.addChild(titleN);

    const blurbN = new Node('DailyBlurb');
    blurbN.layer = card.layer;
    const blurbUi = blurbN.addComponent(UITransform);
    blurbUi.setContentSize(480, 40);
    blurbUi.hitTest = () => false;
    const blurbLb = blurbN.addComponent(Label);
    blurbLb.string = blurb;
    blurbLb.fontSize = 22;
    blurbLb.color = new Color(200, 220, 240);
    blurbLb.horizontalAlign = Label.HorizontalAlign.CENTER;
    blurbN.setPosition(0, -28, 0);
    card.addChild(blurbN);

    let op = card.getComponent(UIOpacity);
    if (!op) op = card.addComponent(UIOpacity);
    op.opacity = 0;
    const tipY = GameConfig.BATTLE_TIP_Y;
    card.setPosition(0, tipY, 0);
    card.setScale(0.85, 0.85, 1);
    this._overlay.addChild(card);

    AudioBus.play('switch', 0.75, 1.05);
    const hold = 0.9;
    tween(op).to(0.12, { opacity: 255 }, { easing: 'sineOut' }).start();
    tween(card)
      .to(0.14, { scale: new Vec3(1.06, 1.06, 1) }, { easing: 'backOut' })
      .to(0.08, { scale: new Vec3(1, 1, 1) }, { easing: 'sineOut' })
      .delay(hold)
      .to(0.18, { scale: new Vec3(0.96, 0.96, 1), position: new Vec3(0, tipY - 40, 0) }, { easing: 'sineIn' })
      .call(() => {
        if (card.isValid) card.destroy();
        finish();
      })
      .start();
    tween(op)
      .delay(0.34 + hold)
      .to(0.18, { opacity: 0 }, { easing: 'sineIn' })
      .start();
  },

  /** 每日通关轻脉冲（不叠第二套 win fanfare） */
  onDailyClear(input: { titleNode?: Node | null; candyLabel?: Label | null }): void {
    this.bringToFront();
    const { titleNode, candyLabel } = input;
    if (titleNode?.isValid) {
      Tween.stopAllByTarget(titleNode);
      titleNode.setScale(1, 1, 1);
      tween(titleNode)
        .to(0.1, { scale: new Vec3(1.12, 1.12, 1) }, { easing: 'backOut' })
        .to(0.1, { scale: new Vec3(1, 1, 1) }, { easing: 'sineOut' })
        .start();
    }
    if (candyLabel?.node?.isValid) {
      tween(candyLabel.node)
        .delay(0.35)
        .call(() => {
          if (candyLabel.node?.isValid) this.punchHud(candyLabel.node);
        })
        .start();
    }
    if (!this._overlay?.isValid) return;
    const ring = new Node('DailyClearRing');
    ring.layer = this._overlay.layer;
    const ringUi = ring.addComponent(UITransform);
    ringUi.setContentSize(200, 200);
    ringUi.hitTest = () => false;
    const gfx = ring.addComponent(Graphics);
    gfx.strokeColor = new Color(100, 190, 255, 200);
    gfx.lineWidth = 5;
    gfx.circle(0, 0, 50);
    gfx.stroke();
    let op = ring.getComponent(UIOpacity);
    if (!op) op = ring.addComponent(UIOpacity);
    op.opacity = 220;
    ring.setPosition(0, 320, 0);
    ring.setScale(0.5, 0.5, 1);
    this._overlay.addChild(ring);
    tween(ring)
      .to(0.35, { scale: new Vec3(1.6, 1.6, 1) }, { easing: 'sineOut' })
      .call(() => {
        if (ring.isValid) ring.destroy();
      })
      .start();
    tween(op).to(0.35, { opacity: 0 }, { easing: 'sineIn' }).start();
  },

  /** @returns 星级序列结束时刻（秒），供结算后续成长演出对齐 */
  onWinSettle(input: WinSettleInput): number {
    this.bringToFront();
    const { stars, titleNode, starsLabel, scoreLabel, candyLabel, score, candyText, candyGain } =
      input;
    // 通关 fanfare：主句 + 短尾拉长（delay 挂 overlay，避免被标题 tween stop 掉）
    AudioBus.play('win', 1);
    if (this._overlay?.isValid) {
      tween(this._overlay)
        .delay(0.45)
        .call(() => AudioBus.play('winTail', 0.7))
        .start();
    }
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
    // 单链依次亮星：禁止在回调里 stopAllByTarget，否则会掐掉后续星
    const starNode = starsLabel.node;
    Tween.stopAllByTarget(starNode);
    starNode.setScale(1, 1, 1);
    let starSeq = tween(starNode).delay(0.18);
    for (let i = 1; i <= stars; i++) {
      const count = i;
      starSeq = starSeq
        .call(() => {
          if (!starsLabel.node?.isValid) return;
          starsLabel.string = '★'.repeat(count);
          AudioBus.play('star', 0.7 + count * 0.1, 1 + (count - 1) * 0.06);
          starsLabel.node.setScale(0.7, 0.7, 1);
        })
        .to(0.1, { scale: new Vec3(1.15, 1.15, 1) }, { easing: 'backOut' })
        .to(0.08, { scale: new Vec3(1, 1, 1) }, { easing: 'sineOut' });
      if (i < stars) starSeq = starSeq.delay(0.06);
    }
    if (stars >= 3) {
      starSeq = starSeq.call(() => AudioBus.play('mergeBig', 0.55));
    }
    starSeq.start();
    // 0.18 + stars*(0.1+0.08) + (stars-1)*0.06
    const starDone = 0.18 + stars * 0.18 + Math.max(0, stars - 1) * 0.06;

    scoreLabel.string = `本关得分 0`;
    this.fadeInLabel(scoreLabel, starDone);
    this.countUpScore(scoreLabel, score, starDone + 0.05);

    const gain = candyGain ?? 0;
    if (gain > 0) {
      candyLabel.string = `糖果 +0`;
      this.fadeInLabel(candyLabel, starDone + 0.28);
      this.onCandyGain({
        candyLabel,
        gain,
        finalText: candyText,
        delaySec: starDone + 0.35,
      });
    } else {
      candyLabel.string = candyText;
      this.fadeInLabel(candyLabel, starDone + 0.28);
    }
    return starDone;
  },

  /** 结算糖果行：count-up → 定稿文案 → punch */
  onCandyGain(input: CandyGainInput): void {
    const { candyLabel, gain, finalText, delaySec = 0 } = input;
    if (gain <= 0 || !candyLabel?.node?.isValid) return;
    const n = candyLabel.node;
    const steps = Math.min(10, Math.max(4, Math.ceil(gain / 2)));
    const stepTime = 0.045;
    for (let i = 1; i <= steps; i++) {
      const value = Math.round((gain * i) / steps);
      tween(n)
        .delay(delaySec + (i - 1) * stepTime)
        .call(() => {
          if (candyLabel.node?.isValid) candyLabel.string = `糖果 +${value}`;
        })
        .start();
    }
    const doneAt = delaySec + steps * stepTime;
    tween(n)
      .delay(doneAt)
      .call(() => {
        if (!candyLabel.node?.isValid) return;
        candyLabel.string = finalText;
        AudioBus.play('star', 0.85, 1.08);
        this.punchHud(candyLabel.node);
        this.spawnCandyFlecks(candyLabel.node);
      })
      .start();
  },

  /** 图鉴新收录短卡（不挡触控）；可 delay 用于结算回放 */
  onAlbumUnlock(input: AlbumUnlockInput): void {
    if (!this._overlay?.isValid) return;
    const { level, delaySec = 0 } = input;
    const run = () => {
      if (!this._overlay?.isValid) return;
      this.bringToFront();
      const card = new Node('AlbumUnlockCard');
      card.layer = this._overlay.layer;
      const cardUi = card.addComponent(UITransform);
      cardUi.setContentSize(360, 160);
      cardUi.hitTest = () => false;

      const gfx = card.addComponent(Graphics);
      gfx.fillColor = new Color(28, 34, 52, 230);
      gfx.roundRect(-180, -80, 360, 160, 18);
      gfx.fill();
      gfx.strokeColor = new Color(255, 230, 140, 200);
      gfx.lineWidth = 3;
      gfx.roundRect(-180, -80, 360, 160, 18);
      gfx.stroke();

      const tint = ALBUM_TINT[level] ?? new Color(200, 200, 200);
      gfx.fillColor = tint;
      gfx.circle(-110, 0, 36);
      gfx.fill();
      gfx.strokeColor = new Color(230, 240, 255, 200);
      gfx.lineWidth = 2;
      gfx.circle(-110, 0, 36);
      gfx.stroke();
      gfx.fillColor = new Color(28, 34, 48);
      gfx.circle(-110, 0, 8);
      gfx.fill();

      const title = new Node('AlbumTitle');
      title.layer = card.layer;
      const titleUi = title.addComponent(UITransform);
      titleUi.setContentSize(200, 40);
      titleUi.hitTest = () => false;
      const titleLb = title.addComponent(Label);
      titleLb.string = '新收录';
      titleLb.fontSize = 28;
      titleLb.color = new Color(255, 240, 160);
      titleLb.horizontalAlign = Label.HorizontalAlign.LEFT;
      title.setPosition(20, 28, 0);
      card.addChild(title);

      const sub = new Node('AlbumLv');
      sub.layer = card.layer;
      const subUi = sub.addComponent(UITransform);
      subUi.setContentSize(200, 40);
      subUi.hitTest = () => false;
      const subLb = sub.addComponent(Label);
      subLb.string = `形 Lv${level}`;
      subLb.fontSize = 36;
      subLb.color = tint;
      subLb.horizontalAlign = Label.HorizontalAlign.LEFT;
      sub.setPosition(20, -22, 0);
      card.addChild(sub);

      let op = card.getComponent(UIOpacity);
      if (!op) op = card.addComponent(UIOpacity);
      op.opacity = 0;
      const tipY = GameConfig.BATTLE_TIP_Y;
      card.setPosition(0, tipY, 0);
      card.setScale(0.7, 0.7, 1);
      this._overlay.addChild(card);

      AudioBus.play('mergeBig', 0.7, 1.05);
      Tween.stopAllByTarget(card);
      Tween.stopAllByTarget(op);
      tween(op).to(0.12, { opacity: 255 }, { easing: 'sineOut' }).start();
      tween(card)
        .to(0.14, { scale: new Vec3(1.08, 1.08, 1) }, { easing: 'backOut' })
        .to(0.08, { scale: new Vec3(1, 1, 1) }, { easing: 'sineOut' })
        .delay(0.85)
        .to(0.2, { scale: new Vec3(0.95, 0.95, 1), position: new Vec3(0, tipY - 40, 0) }, { easing: 'sineIn' })
        .call(() => {
          if (card.isValid) card.destroy();
        })
        .start();
      tween(op)
        .delay(1.07)
        .to(0.2, { opacity: 0 }, { easing: 'sineIn' })
        .start();
    };
    if (delaySec <= 0) {
      run();
      return;
    }
    if (this._overlay?.isValid) {
      tween(this._overlay)
        .delay(delaySec)
        .call(run)
        .start();
    }
  },

  /** 几粒糖点飞向糖果行（轻量 Graphics，无粒子系统） */
  spawnCandyFlecks(target: Node): void {
    if (!this._overlay?.isValid || !target?.isValid) return;
    const overlay = this._overlay;
    const ui = overlay.getComponent(UITransform);
    if (!ui) return;
    const world = target.worldPosition;
    const local = ui.convertToNodeSpaceAR(new Vec3(world.x, world.y, world.z));
    for (let i = 0; i < 3; i++) {
      const fleck = new Node(`CandyFleck${i}`);
      fleck.layer = overlay.layer;
      const fUi = fleck.addComponent(UITransform);
      fUi.setContentSize(24, 24);
      fUi.hitTest = () => false;
      const gfx = fleck.addComponent(Graphics);
      gfx.fillColor = new Color(255, 190, 90, 230);
      gfx.circle(0, 0, 8);
      gfx.fill();
      let op = fleck.getComponent(UIOpacity);
      if (!op) op = fleck.addComponent(UIOpacity);
      op.opacity = 255;
      const ox = (i - 1) * 48;
      fleck.setPosition(local.x + ox, local.y - 70, 0);
      overlay.addChild(fleck);
      tween(fleck)
        .to(0.28, { position: new Vec3(local.x, local.y, 0) }, { easing: 'sineIn' })
        .call(() => {
          if (fleck.isValid) fleck.destroy();
        })
        .start();
      tween(op).delay(0.18).to(0.12, { opacity: 0 }, { easing: 'sineIn' }).start();
    }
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

  boardNudge(boardLayer: Node, intensity = 1): void {
    if (!boardLayer?.isValid) return;
    const amp = Math.max(1, intensity);
    const base = boardLayer.position.clone();
    Tween.stopAllByTarget(boardLayer);
    tween(boardLayer)
      .to(0.04, { position: new Vec3(base.x + 5 * amp, base.y - 3 * amp, base.z) }, { easing: 'sineOut' })
      .to(0.04, { position: new Vec3(base.x - 4 * amp, base.y + 3 * amp, base.z) }, { easing: 'sineInOut' })
      .to(0.07, { position: base }, { easing: 'sineOut' })
      .start();
  },

  punchHud(hudNode: Node): void {
    if (!hudNode?.isValid) return;
    Tween.stopAllByTarget(hudNode);
    hudNode.setScale(1, 1, 1);
    tween(hudNode)
      .to(0.08, { scale: new Vec3(1.14, 1.14, 1) }, { easing: 'backOut' })
      .to(0.1, { scale: new Vec3(1, 1, 1) }, { easing: 'sineOut' })
      .start();
  },

  punchCell(cellNode: Node, scaleTo: number): void {
    Tween.stopAllByTarget(cellNode);
    cellNode.setScale(1, 1, 1);
    tween(cellNode)
      .to(0.09, { scale: new Vec3(scaleTo, scaleTo, 1) }, { easing: 'backOut' })
      .to(0.09, { scale: new Vec3(1, 1, 1) }, { easing: 'sineOut' })
      .start();
  },

  sparkRing(cellNode: Node, strong: boolean, expand = 1): void {
    if (!this._overlay?.isValid || !this._host?.isValid) return;
    const overlay = this._overlay;
    const ui = overlay.getComponent(UITransform);
    if (!ui) return;
    const world = cellNode.worldPosition;
    const local = ui.convertToNodeSpaceAR(new Vec3(world.x, world.y, world.z));
    const ring = new Node('SparkRing');
    ring.layer = overlay.layer;
    const side = (strong ? 120 : 96) * expand;
    const ringUi = ring.addComponent(UITransform);
    ringUi.setContentSize(side, side);
    ringUi.hitTest = () => false;
    const gfx = ring.addComponent(Graphics);
    const color = strong ? new Color(255, 170, 70, 230) : new Color(255, 245, 120, 210);
    gfx.strokeColor = color;
    gfx.lineWidth = strong ? 6 : 3.5;
    gfx.circle(0, 0, side * 0.28);
    gfx.stroke();
    let op = ring.getComponent(UIOpacity);
    if (!op) op = ring.addComponent(UIOpacity);
    op.opacity = 255;
    ring.setPosition(local.x, local.y, 0);
    ring.setScale(0.5, 0.5, 1);
    overlay.addChild(ring);
    const endScale = 1.45 * expand;
    tween(ring)
      .to(0.22, { scale: new Vec3(endScale, endScale, 1) }, { easing: 'sineOut' })
      .call(() => {
        if (ring.isValid) ring.destroy();
      })
      .start();
    tween(op).to(0.22, { opacity: 0 }, { easing: 'sineIn' }).start();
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
    label.fontSize = combo >= 8 ? 48 : combo >= 4 ? 40 : combo >= 2 ? 34 : 32;
    label.color =
      combo >= 8
        ? new Color(255, 100, 55)
        : combo >= 4
          ? new Color(255, 150, 80)
          : combo >= 2
            ? new Color(255, 220, 100)
            : new Color(255, 245, 180);
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    let op = n.getComponent(UIOpacity);
    if (!op) op = n.addComponent(UIOpacity);
    op.opacity = 255;
    const rise = combo >= 8 ? 140 : combo >= 4 ? 120 : 105;
    n.setPosition(local.x, local.y + 12, 0);
    n.setScale(0.65, 0.65, 1);
    overlay.addChild(n);
    tween(n)
      .to(0.1, { scale: new Vec3(1.18, 1.18, 1) }, { easing: 'backOut' })
      .to(0.5, { position: new Vec3(local.x, local.y + rise, 0) }, { easing: 'sineOut' })
      .call(() => {
        if (n.isValid) n.destroy();
      })
      .start();
    tween(op)
      .delay(0.28)
      .to(0.32, { opacity: 0 }, { easing: 'sineIn' })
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

  /** 停掉第1关拖拽教程循环 */
  stopDragTutorial(): void {
    const n = this._dragTut;
    this._dragTut = null;
    if (n?.isValid) {
      Tween.stopAllByTarget(n);
      for (const ch of n.children) {
        if (ch?.isValid) Tween.stopAllByTarget(ch);
      }
      n.destroy();
    }
  },

  /**
   * 第1关拖拽演示：幽灵棋 + 圆点手指 from→to 循环。
   * 层 hitTest 穿透，不挡真实拖拽；调用 stopDragTutorial / 返回的 stop 结束。
   */
  onDragTutorial(input: { from: Vec3; to: Vec3; cellSize?: number }): { stop: () => void } {
    this.stopDragTutorial();
    if (!this._overlay?.isValid) {
      return { stop: () => undefined };
    }
    this.bringToFront();
    const side = Math.max(48, (input.cellSize ?? 96) - 12);
    const root = new Node('DragTutorial');
    root.layer = this._overlay.layer;
    const rootUi = root.addComponent(UITransform);
    rootUi.setContentSize(720, 1280);
    rootUi.hitTest = () => false;

    const tip = new Node('Tip');
    tip.layer = root.layer;
    const tipUi = tip.addComponent(UITransform);
    tipUi.setContentSize(400, 36);
    tipUi.hitTest = () => false;
    const tipLb = tip.addComponent(Label);
    tipLb.string = '拖到一起合成';
    tipLb.fontSize = 24;
    tipLb.color = new Color(255, 235, 160);
    tipLb.horizontalAlign = Label.HorizontalAlign.CENTER;
    tip.setPosition(0, GameConfig.BATTLE_TIP_Y, 0);
    root.addChild(tip);

    const ghost = new Node('GhostPet');
    ghost.layer = root.layer;
    const ghostUi = ghost.addComponent(UITransform);
    ghostUi.setContentSize(side, side);
    ghostUi.hitTest = () => false;
    const ghostGfx = ghost.addComponent(Graphics);
    ghostGfx.fillColor = new Color(255, 170, 90, 200);
    ghostGfx.circle(0, 0, side * 0.36);
    ghostGfx.fill();
    ghostGfx.strokeColor = new Color(255, 220, 140, 230);
    ghostGfx.lineWidth = 3;
    ghostGfx.circle(0, 0, side * 0.36);
    ghostGfx.stroke();
    let ghostOp = ghost.getComponent(UIOpacity);
    if (!ghostOp) ghostOp = ghost.addComponent(UIOpacity);
    ghostOp.opacity = 210;
    ghost.setPosition(input.from.x, input.from.y, 0);
    root.addChild(ghost);

    const finger = new Node('Finger');
    finger.layer = root.layer;
    const fingerUi = finger.addComponent(UITransform);
    fingerUi.setContentSize(36, 36);
    fingerUi.hitTest = () => false;
    const fingerGfx = finger.addComponent(Graphics);
    fingerGfx.fillColor = new Color(255, 255, 255, 230);
    fingerGfx.circle(0, 0, 14);
    fingerGfx.fill();
    fingerGfx.fillColor = new Color(80, 140, 255, 220);
    fingerGfx.circle(0, 0, 7);
    fingerGfx.fill();
    finger.setPosition(input.from.x + 18, input.from.y - 22, 0);
    root.addChild(finger);

    this._overlay.addChild(root);
    this._dragTut = root;

    const dur = 1.15;
    const pause = 0.35;
    const loop = () => {
      if (!root.isValid || this._dragTut !== root) return;
      ghost.setPosition(input.from.x, input.from.y, 0);
      finger.setPosition(input.from.x + 18, input.from.y - 22, 0);
      Tween.stopAllByTarget(ghost);
      Tween.stopAllByTarget(finger);
      tween(ghost)
        .to(dur, { position: new Vec3(input.to.x, input.to.y, 0) }, { easing: 'sineInOut' })
        .delay(pause)
        .call(() => loop())
        .start();
      tween(finger)
        .to(
          dur,
          { position: new Vec3(input.to.x + 18, input.to.y - 22, 0) },
          { easing: 'sineInOut' },
        )
        .delay(pause)
        .start();
    };
    loop();

    return { stop: () => this.stopDragTutorial() };
  },
};
