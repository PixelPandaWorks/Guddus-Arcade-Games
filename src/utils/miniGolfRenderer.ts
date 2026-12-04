import {
  BALL_RADIUS,
  COURSE_HEIGHT,
  COURSE_WIDTH,
  CUP_RADIUS,
  MiniGolfHole,
  PLAYER_BALL_PALETTE,
} from '../data/miniGolfCourses';
import { BallPhysicsState, getMovingGateRect } from './miniGolfPhysics';

export interface RenderableGolfPlayer {
  id: string;
  name: string;
  colorIndex: number;
}

export interface RenderableStoredBall {
  x: number;
  y: number;
  sunk: boolean;
  strokes: number;
}

export interface DragAimState {
  active: boolean;
  anchorX: number;
  anchorY: number;
  currX: number;
  currY: number;
}

export interface MiniGolfRenderParams {
  ctx: CanvasRenderingContext2D;
  canvasWidth: number;
  canvasHeight: number;
  dpr: number;
  isPortrait: boolean;
  courseTimeSec: number;
  hole: MiniGolfHole;
  players: RenderableGolfPlayer[];
  balls: Record<string, RenderableStoredBall>;
  activeTurnId: string;
  isAnimatingShot: boolean;
  activeShotPlayerId: string | null;
  activeBallPhys: BallPhysicsState | null;
  drag: DragAimState;
  canAim: boolean;
}

export const MAX_DRAG_PULL_LOGICAL = 150;

/**
 * Renders the full 2D mini-golf course.
 * In landscape mode, logical 800x480 maps directly left-to-right.
 * In portrait mode (mobile), logical 800x480 is rotated 90° CCW to 480x800
 * so the tee sits near the bottom and players putt naturally upward toward the cup.
 */
export function renderMiniGolfCanvas({
  ctx,
  canvasWidth,
  canvasHeight,
  dpr,
  isPortrait,
  courseTimeSec,
  hole,
  players,
  balls,
  activeTurnId,
  isAnimatingShot,
  activeShotPlayerId,
  activeBallPhys,
  drag,
  canAim,
}: MiniGolfRenderParams): void {
  const dispW = isPortrait ? COURSE_HEIGHT : COURSE_WIDTH;
  const dispH = isPortrait ? COURSE_WIDTH : COURSE_HEIGHT;

  // Fill entire backing canvas with lush rough turf surround so there are never black gaps
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#0f3a23';
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  // Scale uniformly from logical display space (dispW x dispH) to full canvas pixels
  const scaleX = canvasWidth / dispW;
  const scaleY = canvasHeight / dispH;
  const scale = Math.min(scaleX, scaleY);
  const offsetX = (canvasWidth - dispW * scale) * 0.5;
  const offsetY = (canvasHeight - dispH * scale) * 0.5;

  ctx.translate(offsetX, offsetY);
  ctx.scale(scale, scale);

  // Rotate logical 800x480 into vertical 480x800 when in portrait mode
  if (isPortrait) {
    ctx.translate(0, COURSE_WIDTH);
    ctx.rotate(-Math.PI / 2);
  }

  // 1. Subtle diagonal mower pattern on surround
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  for (let x = -COURSE_HEIGHT; x < COURSE_WIDTH + COURSE_HEIGHT; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 24, 0);
    ctx.lineTo(x + 24 + COURSE_HEIGHT, COURSE_HEIGHT);
    ctx.lineTo(x + COURSE_HEIGHT, COURSE_HEIGHT);
    ctx.closePath();
    ctx.fill();
  }

  // 2. Outer cedar wooden border frame
  const b = hole.bounds;
  const framePad = 14;
  ctx.fillStyle = '#5c280b';
  ctx.beginPath();
  ctx.roundRect(b.x - framePad, b.y - framePad, b.w + framePad * 2, b.h + framePad * 2, 16);
  ctx.fill();

  ctx.fillStyle = '#92400E';
  ctx.beginPath();
  ctx.roundRect(b.x - 10, b.y - 10, b.w + 20, b.h + 20, 12);
  ctx.fill();

  // 3. Manicured fairway grass with alternating mower stripes
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(b.x, b.y, b.w, b.h, 6);
  ctx.clip();

  ctx.fillStyle = '#18803d';
  ctx.fillRect(b.x, b.y, b.w, b.h);

  const stripeW = 36;
  ctx.fillStyle = '#146b33';
  for (let sx = b.x; sx < b.x + b.w; sx += stripeW * 2) {
    ctx.fillRect(sx, b.y, stripeW, b.h);
  }

  // 4. Warm Sand Bunkers
  for (const s of hole.sand) {
    ctx.fillStyle = '#d4a94e';
    ctx.beginPath();
    ctx.roundRect(s.x, s.y, s.w, s.h, 14);
    ctx.fill();
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // 5. Water Hazards
  for (const w of hole.water) {
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(w.x, w.y, w.w, w.h);
    ctx.strokeStyle = '#0369a1';
    ctx.lineWidth = 3;
    ctx.strokeRect(w.x, w.y, w.w, w.h);
    ctx.strokeStyle = 'rgba(224,242,254,0.4)';
    ctx.lineWidth = 1.5;
    const waveShift = (courseTimeSec * 14) % 36;
    for (let wy = w.y + 18; wy < w.y + w.h - 10; wy += 24) {
      ctx.beginPath();
      ctx.moveTo(w.x + 12 + waveShift * 0.4, wy);
      ctx.lineTo(w.x + Math.min(w.w - 14, 56 + waveShift * 0.4), wy);
      ctx.stroke();
    }
  }

  // 6. Tee Mat
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  ctx.roundRect(hole.tee.x - 18, hole.tee.y - 24, 36, 48, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // 7. Internal Cedar Walls
  for (const wall of hole.walls) {
    ctx.fillStyle = '#78350F';
    ctx.beginPath();
    ctx.roundRect(wall.x, wall.y, wall.w, wall.h, 5);
    ctx.fill();
    ctx.fillStyle = '#B45309';
    ctx.beginPath();
    ctx.roundRect(wall.x + 2, wall.y + 2, wall.w - 4, wall.h - 4, 4);
    ctx.fill();
  }

  // 8. Moving Cedar Gates
  for (const gate of hole.movingGates) {
    const rect = getMovingGateRect(gate, courseTimeSec);
    ctx.strokeStyle = 'rgba(15,23,42,0.25)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(gate.x + gate.w / 2, gate.minY);
    ctx.lineTo(gate.x + gate.w / 2, gate.maxY + gate.h);
    ctx.stroke();

    ctx.fillStyle = '#92400E';
    ctx.beginPath();
    ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 5);
    ctx.fill();
    ctx.strokeStyle = '#FEF3C7';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // 9. Angled Bank Segments
  for (const seg of hole.segments) {
    ctx.strokeStyle = '#78350F';
    ctx.lineWidth = 12;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(seg.x1, seg.y1);
    ctx.lineTo(seg.x2, seg.y2);
    ctx.stroke();

    ctx.strokeStyle = '#D97706';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(seg.x1, seg.y1);
    ctx.lineTo(seg.x2, seg.y2);
    ctx.stroke();
  }

  // 10. Round Cedar Bumpers
  for (const bmp of hole.bumpers) {
    ctx.fillStyle = 'rgba(15,23,42,0.22)';
    ctx.beginPath();
    ctx.arc(bmp.x + 3, bmp.y + 4, bmp.r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#B45309';
    ctx.beginPath();
    ctx.arc(bmp.x, bmp.y, bmp.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#78350F';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.arc(bmp.x - bmp.r * 0.2, bmp.y - bmp.r * 0.2, bmp.r * 0.35, 0, Math.PI * 2);
    ctx.fill();
  }

  // 11. Cup & Upright Flagstick (keeps upright visually in both landscape & portrait)
  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.arc(hole.cup.x, hole.cup.y, CUP_RADIUS, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.save();
  ctx.translate(hole.cup.x, hole.cup.y);
  if (isPortrait) {
    // Counter-rotate so flagpole stands vertically upward on portrait screens
    ctx.rotate(Math.PI / 2);
  }
  ctx.strokeStyle = '#F8FAFC';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -38);
  ctx.stroke();

  ctx.fillStyle = '#DC2626';
  ctx.beginPath();
  ctx.moveTo(0, -38);
  ctx.lineTo(22, -30);
  ctx.lineTo(0, -22);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 12. Aiming Trajectory Line & Pull-back Guide
  if (drag.active && canAim) {
    const activeBall = balls[activeTurnId];
    if (activeBall && !activeBall.sunk) {
      const pullX = drag.anchorX - drag.currX;
      const pullY = drag.anchorY - drag.currY;
      const pullDist = Math.hypot(pullX, pullY);

      // Subtle touch anchor ring so player sees where their pull started
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(drag.anchorX, drag.anchorY, 10, 0, Math.PI * 2);
      ctx.stroke();

      if (pullDist > 8) {
        const clampedPull = Math.min(MAX_DRAG_PULL_LOGICAL, pullDist);
        const power = clampedPull / MAX_DRAG_PULL_LOGICAL;
        const ux = pullX / pullDist;
        const uy = pullY / pullDist;
        const aimColor = power > 0.78 ? '#EF4444' : power > 0.45 ? '#FACC15' : '#FFFFFF';

        // Forward aim dotted guide
        const aimLen = 45 + power * 200;
        ctx.save();
        ctx.setLineDash([8, 7]);
        ctx.strokeStyle = aimColor;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(activeBall.x, activeBall.y);
        ctx.lineTo(activeBall.x + ux * aimLen, activeBall.y + uy * aimLen);
        ctx.stroke();
        ctx.restore();

        // Aim tip arrow dot
        ctx.fillStyle = aimColor;
        ctx.beginPath();
        ctx.arc(activeBall.x + ux * aimLen, activeBall.y + uy * aimLen, 4, 0, Math.PI * 2);
        ctx.fill();

        // Pull-back tension line behind ball
        ctx.strokeStyle = 'rgba(255,255,255,0.6)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(activeBall.x, activeBall.y);
        ctx.lineTo(activeBall.x - ux * clampedPull * 0.55, activeBall.y - uy * clampedPull * 0.55);
        ctx.stroke();
      }
    }
  }

  // 13. Player Balls (draw active player's ball last so it always sits cleanly on top)
  const orderedPlayers = [...players].sort((a, bPlayer) => {
    if (a.id === activeTurnId) return 1;
    if (bPlayer.id === activeTurnId) return -1;
    return 0;
  });

  orderedPlayers.forEach((p) => {
    const stored = balls[p.id];
    const isMovingThis =
      isAnimatingShot && activeShotPlayerId === p.id && activeBallPhys !== null;

    if (!isMovingThis && (!stored || stored.sunk)) return;

    const bx = isMovingThis ? activeBallPhys.x : stored!.x;
    const by = isMovingThis ? activeBallPhys.y : stored!.y;
    const palette = PLAYER_BALL_PALETTE[p.colorIndex % PLAYER_BALL_PALETTE.length];
    const isCurrentTurn = p.id === activeTurnId;

    // Active turn crisp breathing ring when ready to putt
    if (isCurrentTurn && !isAnimatingShot) {
      const pulse = 0.5 + 0.5 * Math.sin(courseTimeSec * 4.5);
      ctx.strokeStyle = canAim ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(bx, by, BALL_RADIUS + 4.5 + pulse * 2.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Ground shadow
    ctx.fillStyle = 'rgba(15,23,42,0.32)';
    ctx.beginPath();
    ctx.arc(bx + 2, by + 3, BALL_RADIUS, 0, Math.PI * 2);
    ctx.fill();

    // Golf ball body
    ctx.fillStyle = palette.fill;
    ctx.beginPath();
    ctx.arc(bx, by, BALL_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = palette.stroke;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Specular highlight dot
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath();
    ctx.arc(bx - 3, by - 3, 2.6, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.restore(); // end fairway clip
  ctx.restore(); // end outer transform
  void dpr;
}
