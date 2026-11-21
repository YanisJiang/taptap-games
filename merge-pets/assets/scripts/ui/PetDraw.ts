import { Color, Graphics } from 'cc';
import type { Cell, PetLevel } from '../core/Types';

/** 几何风色阶：冷清、高对比，Lv 一眼可辨 */
export const BODY: Record<number, Color> = {
  1: new Color(96, 200, 140),
  2: new Color(70, 160, 240),
  3: new Color(240, 200, 60),
  4: new Color(255, 130, 80),
  5: new Color(170, 110, 250),
  6: new Color(50, 210, 200),
  7: new Color(240, 90, 150),
  8: new Color(255, 215, 70),
};

const EMPTY = new Color(52, 60, 76);
const OBSTACLE = new Color(36, 40, 52);
const STROKE = new Color(230, 240, 255, 210);
const MARK = new Color(28, 34, 48);

/** UI 冷色调板（菜单/按钮） */
export const UI_PALETTE = {
  /** 全屏底：深青灰，贴近棋盘，避免纯黑调试感 */
  screenBg: new Color(22, 28, 42),
  primary: new Color(45, 125, 210),
  daily: new Color(35, 155, 165),
  album: new Color(95, 105, 185),
  muted: new Color(70, 80, 100),
  accent: new Color(120, 200, 230),
  candy: new Color(255, 200, 120),
  danger: new Color(200, 80, 90),
};

/** 贴图模式下只画底板/空格/障碍；返回是否应由 Sprite 画宠 */
export function drawCellBase(
  gfx: Graphics,
  side: number,
  cell: Cell,
  opts?: { highlight?: boolean; dim?: boolean },
): boolean {
  gfx.clear();
  const s = side;
  const hl = opts?.highlight;
  const dim = opts?.dim;

  if (cell === null) {
    gfx.fillColor = EMPTY;
    gfx.strokeColor = new Color(110, 125, 150);
    gfx.lineWidth = 2;
    gfx.roundRect(-s / 2, -s / 2, s, s, 10);
    gfx.fill();
    gfx.stroke();
    return false;
  }

  if ('obstacle' in cell) {
    gfx.fillColor = OBSTACLE;
    gfx.strokeColor = new Color(90, 100, 120);
    gfx.lineWidth = 3;
    gfx.roundRect(-s / 2, -s / 2, s, s, 8);
    gfx.fill();
    gfx.stroke();
    // 几何叉
    gfx.strokeColor = new Color(130, 140, 160);
    gfx.lineWidth = 3;
    const m = s * 0.22;
    gfx.moveTo(-m, -m);
    gfx.lineTo(m, m);
    gfx.stroke();
    gfx.moveTo(m, -m);
    gfx.lineTo(-m, m);
    gfx.stroke();
    return false;
  }

  gfx.fillColor = new Color(32, 38, 52, dim ? 70 : 160);
  gfx.roundRect(-s / 2, -s / 2, s, s, 10);
  gfx.fill();
  if (hl) {
    gfx.strokeColor = new Color(255, 245, 120);
    gfx.lineWidth = 4;
    gfx.roundRect(-s / 2, -s / 2, s, s, 10);
    gfx.stroke();
  }
  return true;
}

/** 棋盘宠：几何形体，无萌脸 */
export function drawCellPet(
  gfx: Graphics,
  side: number,
  cell: Cell,
  opts?: { highlight?: boolean; dim?: boolean },
) {
  if (drawCellBase(gfx, side, cell, opts) === false) return;
  if (!cell || !('level' in cell)) return;
  drawPetGlyph(gfx, side * 0.72, cell.level as PetLevel, opts);
}

/**
 * 纯几何字形（棋盘 / 图鉴共用）
 * Lv1 圆 · 2 圆角方 · 3 三角 · 4 菱 · 5 五边 · 6 六边 · 7 八角 · 8 双环星感
 */
export function drawPetGlyph(
  gfx: Graphics,
  size: number,
  level: PetLevel,
  opts?: { highlight?: boolean; dim?: boolean },
): void {
  const hl = opts?.highlight;
  const dim = opts?.dim;
  let body = BODY[level] ?? BODY[1];
  if (dim) body = new Color(body.r, body.g, body.b, 120);
  const r = size * 0.42;
  gfx.fillColor = body;
  gfx.strokeColor = hl ? new Color(255, 245, 120) : STROKE;
  gfx.lineWidth = hl ? 4 : 2.5;

  switch (level) {
    case 1:
      gfx.circle(0, 0, r);
      gfx.fill();
      gfx.stroke();
      break;
    case 2:
      gfx.roundRect(-r, -r, r * 2, r * 2, r * 0.28);
      gfx.fill();
      gfx.stroke();
      break;
    case 3:
      fillPolygon(gfx, regularPoly(3, r, -Math.PI / 2));
      break;
    case 4:
      fillPolygon(gfx, regularPoly(4, r, Math.PI / 4));
      break;
    case 5:
      fillPolygon(gfx, regularPoly(5, r, -Math.PI / 2));
      break;
    case 6:
      fillPolygon(gfx, regularPoly(6, r, 0));
      break;
    case 7:
      fillPolygon(gfx, starPoly(4, r, r * 0.45, -Math.PI / 2));
      break;
    case 8:
    default:
      fillPolygon(gfx, starPoly(5, r, r * 0.42, -Math.PI / 2));
      gfx.strokeColor = new Color(255, 255, 255, 180);
      gfx.lineWidth = 2;
      gfx.circle(0, 0, r * 0.28);
      gfx.stroke();
      break;
  }

  // 中心小标记，增强可辨度（非萌脸）
  gfx.fillColor = dim ? new Color(MARK.r, MARK.g, MARK.b, 100) : MARK;
  const mark = level >= 7 ? r * 0.1 : r * 0.14;
  gfx.circle(0, 0, mark);
  gfx.fill();
}

function regularPoly(n: number, radius: number, rot: number): { x: number; y: number }[] {
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < n; i++) {
    const a = rot + (i * Math.PI * 2) / n;
    pts.push({ x: Math.cos(a) * radius, y: Math.sin(a) * radius });
  }
  return pts;
}

function starPoly(
  points: number,
  outer: number,
  inner: number,
  rot: number,
): { x: number; y: number }[] {
  const pts: { x: number; y: number }[] = [];
  const total = points * 2;
  for (let i = 0; i < total; i++) {
    const a = rot + (i * Math.PI) / points;
    const rad = i % 2 === 0 ? outer : inner;
    pts.push({ x: Math.cos(a) * rad, y: Math.sin(a) * rad });
  }
  return pts;
}

function fillPolygon(gfx: Graphics, pts: { x: number; y: number }[]): void {
  if (pts.length < 3) return;
  gfx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) gfx.lineTo(pts[i].x, pts[i].y);
  gfx.close();
  gfx.fill();
  gfx.stroke();
}

export function petBodyColor(level: PetLevel): Color {
  return BODY[level] ?? BODY[1];
}
