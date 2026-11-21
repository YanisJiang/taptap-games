import { Color, Graphics } from 'cc';
import type { Cell, PetLevel } from '../core/Types';

const BODY: Record<number, Color> = {
  1: new Color(120, 210, 130),
  2: new Color(90, 180, 245),
  3: new Color(255, 210, 70),
  4: new Color(255, 145, 95),
  5: new Color(200, 130, 255),
  6: new Color(80, 230, 210),
  7: new Color(250, 110, 160),
  8: new Color(255, 220, 60),
};

const EMPTY = new Color(72, 80, 100);
const OBSTACLE = new Color(48, 48, 56);
const STROKE = new Color(255, 255, 255, 200);
const FACE = new Color(40, 40, 50);
const BLUSH = new Color(255, 150, 160, 160);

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
    gfx.strokeColor = new Color(130, 140, 160);
    gfx.lineWidth = 2;
    gfx.roundRect(-s / 2, -s / 2, s, s, 14);
    gfx.fill();
    gfx.stroke();
    return false;
  }

  if ('obstacle' in cell) {
    gfx.fillColor = OBSTACLE;
    gfx.strokeColor = new Color(90, 90, 100);
    gfx.lineWidth = 3;
    gfx.roundRect(-s / 2, -s / 2, s, s, 12);
    gfx.fill();
    gfx.stroke();
    gfx.strokeColor = new Color(70, 70, 80);
    gfx.lineWidth = 2;
    gfx.moveTo(-s * 0.2, -s * 0.1);
    gfx.lineTo(s * 0.15, s * 0.05);
    gfx.stroke();
    gfx.moveTo(-s * 0.05, s * 0.2);
    gfx.lineTo(s * 0.25, -s * 0.15);
    gfx.stroke();
    return false;
  }

  // 宠物格底板（贴图叠在上面）
  gfx.fillColor = new Color(40, 45, 58, dim ? 80 : 180);
  gfx.roundRect(-s / 2, -s / 2, s, s, 14);
  gfx.fill();
  if (hl) {
    gfx.strokeColor = new Color(255, 245, 120);
    gfx.lineWidth = 4;
    gfx.roundRect(-s / 2, -s / 2, s, s, 14);
    gfx.stroke();
  }
  return true;
}

/** 用 Graphics 画可辨等级的萌宠脸（无外部贴图也能有角色感） */
export function drawCellPet(
  gfx: Graphics,
  side: number,
  cell: Cell,
  opts?: { highlight?: boolean; dim?: boolean },
) {
  if (drawCellBase(gfx, side, cell, opts) === false) return;
  if (!cell || !('level' in cell)) return;

  const s = side;
  const hl = opts?.highlight;
  const dim = opts?.dim;
  const lv = cell.level as PetLevel;
  let body = BODY[lv] ?? BODY[1];
  if (dim) body = new Color(body.r, body.g, body.b, 120);

  const ear = s * (0.16 + lv * 0.008);
  gfx.fillColor = body;
  drawEar(gfx, -s * 0.28, s * 0.28, ear, lv);
  drawEar(gfx, s * 0.28, s * 0.28, ear, lv);

  gfx.fillColor = body;
  gfx.strokeColor = hl ? new Color(255, 245, 120) : STROKE;
  gfx.lineWidth = hl ? 4 : 2;
  gfx.circle(0, -s * 0.02, s * 0.32);
  gfx.fill();
  gfx.stroke();

  gfx.fillColor = BLUSH;
  gfx.circle(-s * 0.16, -s * 0.06, s * 0.06);
  gfx.fill();
  gfx.circle(s * 0.16, -s * 0.06, s * 0.06);
  gfx.fill();

  const eyeY = s * 0.04;
  const eyeX = s * 0.11;
  gfx.fillColor = Color.WHITE;
  gfx.circle(-eyeX, eyeY, s * 0.075);
  gfx.fill();
  gfx.circle(eyeX, eyeY, s * 0.075);
  gfx.fill();
  gfx.fillColor = FACE;
  gfx.circle(-eyeX + s * 0.015, eyeY - s * 0.01, s * 0.035);
  gfx.fill();
  gfx.circle(eyeX + s * 0.015, eyeY - s * 0.01, s * 0.035);
  gfx.fill();

  gfx.strokeColor = FACE;
  gfx.lineWidth = 2;
  gfx.arc(0, -s * 0.1, s * 0.08, Math.PI * 1.15, Math.PI * 1.85, false);
  gfx.stroke();
}

function drawEar(gfx: Graphics, x: number, y: number, size: number, lv: number) {
  gfx.moveTo(x, y - size);
  gfx.lineTo(x - size * 0.7, y + size * (0.3 + (lv % 3) * 0.05));
  gfx.lineTo(x + size * 0.7, y + size * 0.35);
  gfx.close();
  gfx.fill();
}

export function petBodyColor(level: PetLevel): Color {
  return BODY[level] ?? BODY[1];
}
