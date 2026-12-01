import {
  BALL_RADIUS,
  CUP_RADIUS,
  MiniGolfHole,
  MovingGate,
  Point2D,
  RectZone,
} from '../data/miniGolfCourses';

export const MAX_PUTT_SPEED = 740; // px/sec
export const STOP_SPEED = 7.5; // px/sec
export const CUP_CAPTURE_SPEED = 245; // Fast putts lip out naturally

export interface BallPhysicsState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  startX: number;
  startY: number;
  moving: boolean;
  sunk: boolean;
  waterHazard: boolean;
}

export interface StepEvents {
  bounced: boolean;
  bounceIntensity: number;
  sunk: boolean;
  water: boolean;
  settled: boolean;
}

export function getMovingGateRect(gate: MovingGate, timeSec: number): RectZone {
  const t = 0.5 + 0.5 * Math.sin(timeSec * gate.speed + gate.phase);
  const y = gate.minY + (gate.maxY - gate.minY) * t;
  return { x: gate.x, y, w: gate.w, h: gate.h };
}

function pointInRect(x: number, y: number, r: RectZone): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

function collideWithRect(ball: BallPhysicsState, rect: RectZone): number {
  const closestX = Math.max(rect.x, Math.min(ball.x, rect.x + rect.w));
  const closestY = Math.max(rect.y, Math.min(ball.y, rect.y + rect.h));
  const dx = ball.x - closestX;
  const dy = ball.y - closestY;
  const distSq = dx * dx + dy * dy;

  if (distSq >= BALL_RADIUS * BALL_RADIUS) return 0;

  let nx = 0;
  let ny = 0;
  let penetration = 0;

  if (distSq < 1e-6) {
    // Ball center inside rect — push out to nearest edge
    const left = Math.abs(ball.x - rect.x);
    const right = Math.abs(rect.x + rect.w - ball.x);
    const top = Math.abs(ball.y - rect.y);
    const bottom = Math.abs(rect.y + rect.h - ball.y);
    const minEdge = Math.min(left, right, top, bottom);
    if (minEdge === left) {
      nx = -1;
      penetration = left + BALL_RADIUS;
    } else if (minEdge === right) {
      nx = 1;
      penetration = right + BALL_RADIUS;
    } else if (minEdge === top) {
      ny = -1;
      penetration = top + BALL_RADIUS;
    } else {
      ny = 1;
      penetration = bottom + BALL_RADIUS;
    }
  } else {
    const dist = Math.sqrt(distSq);
    nx = dx / dist;
    ny = dy / dist;
    penetration = BALL_RADIUS - dist;
  }

  ball.x += nx * penetration;
  ball.y += ny * penetration;

  const dot = ball.vx * nx + ball.vy * ny;
  if (dot < 0) {
    const restitution = 0.78;
    ball.vx -= (1 + restitution) * dot * nx;
    ball.vy -= (1 + restitution) * dot * ny;
    return Math.min(1, Math.abs(dot) / 360);
  }
  return 0;
}

function collideWithCircle(ball: BallPhysicsState, cx: number, cy: number, radius: number): number {
  const dx = ball.x - cx;
  const dy = ball.y - cy;
  const minDist = BALL_RADIUS + radius;
  const distSq = dx * dx + dy * dy;
  if (distSq >= minDist * minDist || distSq < 1e-6) return 0;

  const dist = Math.sqrt(distSq);
  const nx = dx / dist;
  const ny = dy / dist;
  const overlap = minDist - dist;
  ball.x += nx * overlap;
  ball.y += ny * overlap;

  const dot = ball.vx * nx + ball.vy * ny;
  if (dot < 0) {
    const restitution = 0.86;
    ball.vx -= (1 + restitution) * dot * nx;
    ball.vy -= (1 + restitution) * dot * ny;
    return Math.min(1, Math.abs(dot) / 340);
  }
  return 0;
}

function collideWithSegment(
  ball: BallPhysicsState,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const sx = x2 - x1;
  const sy = y2 - y1;
  const lenSq = sx * sx + sy * sy;
  if (lenSq < 1e-6) return 0;
  const t = Math.max(0, Math.min(1, ((ball.x - x1) * sx + (ball.y - y1) * sy) / lenSq));
  const closestX = x1 + t * sx;
  const closestY = y1 + t * sy;
  const dx = ball.x - closestX;
  const dy = ball.y - closestY;
  const distSq = dx * dx + dy * dy;

  const wallThickness = 5;
  const minDist = BALL_RADIUS + wallThickness;
  if (distSq >= minDist * minDist || distSq < 1e-6) return 0;

  const dist = Math.sqrt(distSq);
  const nx = dx / dist;
  const ny = dy / dist;
  ball.x += nx * (minDist - dist);
  ball.y += ny * (minDist - dist);

  const dot = ball.vx * nx + ball.vy * ny;
  if (dot < 0) {
    const restitution = 0.84;
    ball.vx -= (1 + restitution) * dot * nx;
    ball.vy -= (1 + restitution) * dot * ny;
    return Math.min(1, Math.abs(dot) / 350);
  }
  return 0;
}

export function stepBallPhysics(
  ball: BallPhysicsState,
  hole: MiniGolfHole,
  dt: number,
  courseTimeSec: number
): StepEvents {
  const events: StepEvents = {
    bounced: false,
    bounceIntensity: 0,
    sunk: false,
    water: false,
    settled: false,
  };

  if (!ball.moving || ball.sunk) return events;

  // Substep to prevent tunneling at max putt velocity
  const substeps = 4;
  const subDt = dt / substeps;
  const b = hole.bounds;

  for (let step = 0; step < substeps; step++) {
    ball.x += ball.vx * subDt;
    ball.y += ball.vy * subDt;

    // Outer bounds collision
    if (ball.x - BALL_RADIUS < b.x) {
      ball.x = b.x + BALL_RADIUS;
      if (ball.vx < 0) {
        const intensity = Math.min(1, Math.abs(ball.vx) / 380);
        ball.vx = -ball.vx * 0.78;
        events.bounced = true;
        events.bounceIntensity = Math.max(events.bounceIntensity, intensity);
      }
    } else if (ball.x + BALL_RADIUS > b.x + b.w) {
      ball.x = b.x + b.w - BALL_RADIUS;
      if (ball.vx > 0) {
        const intensity = Math.min(1, Math.abs(ball.vx) / 380);
        ball.vx = -ball.vx * 0.78;
        events.bounced = true;
        events.bounceIntensity = Math.max(events.bounceIntensity, intensity);
      }
    }

    if (ball.y - BALL_RADIUS < b.y) {
      ball.y = b.y + BALL_RADIUS;
      if (ball.vy < 0) {
        const intensity = Math.min(1, Math.abs(ball.vy) / 380);
        ball.vy = -ball.vy * 0.78;
        events.bounced = true;
        events.bounceIntensity = Math.max(events.bounceIntensity, intensity);
      }
    } else if (ball.y + BALL_RADIUS > b.y + b.h) {
      ball.y = b.y + b.h - BALL_RADIUS;
      if (ball.vy > 0) {
        const intensity = Math.min(1, Math.abs(ball.vy) / 380);
        ball.vy = -ball.vy * 0.78;
        events.bounced = true;
        events.bounceIntensity = Math.max(events.bounceIntensity, intensity);
      }
    }

    // Internal rectangular walls
    for (const wall of hole.walls) {
      const hit = collideWithRect(ball, wall);
      if (hit > 0) {
        events.bounced = true;
        events.bounceIntensity = Math.max(events.bounceIntensity, hit);
      }
    }

    // Moving gates
    for (const gate of hole.movingGates) {
      const rect = getMovingGateRect(gate, courseTimeSec);
      const hit = collideWithRect(ball, rect);
      if (hit > 0) {
        events.bounced = true;
        events.bounceIntensity = Math.max(events.bounceIntensity, hit);
      }
    }

    // Angled bank segments
    for (const seg of hole.segments) {
      const hit = collideWithSegment(ball, seg.x1, seg.y1, seg.x2, seg.y2);
      if (hit > 0) {
        events.bounced = true;
        events.bounceIntensity = Math.max(events.bounceIntensity, hit);
      }
    }

    // Round cedar bumpers
    for (const bumper of hole.bumpers) {
      const hit = collideWithCircle(ball, bumper.x, bumper.y, bumper.r);
      if (hit > 0) {
        events.bounced = true;
        events.bounceIntensity = Math.max(events.bounceIntensity, hit);
      }
    }

    // Water hazard check
    for (const water of hole.water) {
      if (pointInRect(ball.x, ball.y, water)) {
        ball.x = ball.startX;
        ball.y = ball.startY;
        ball.vx = 0;
        ball.vy = 0;
        ball.moving = false;
        ball.waterHazard = true;
        events.water = true;
        events.settled = true;
        return events;
      }
    }

    // Cup check
    const dxCup = hole.cup.x - ball.x;
    const dyCup = hole.cup.y - ball.y;
    const distCup = Math.hypot(dxCup, dyCup);
    const speed = Math.hypot(ball.vx, ball.vy);

    if (distCup < CUP_RADIUS + 2) {
      if (speed < CUP_CAPTURE_SPEED && distCup < CUP_RADIUS - 1) {
        ball.x = hole.cup.x;
        ball.y = hole.cup.y;
        ball.vx = 0;
        ball.vy = 0;
        ball.moving = false;
        ball.sunk = true;
        events.sunk = true;
        events.settled = true;
        return events;
      } else if (speed < CUP_CAPTURE_SPEED * 1.15 && distCup > 1) {
        // Gentle cup lip gravity pull
        ball.vx += (dxCup / distCup) * 380 * subDt;
        ball.vy += (dyCup / distCup) * 380 * subDt;
      }
    }

    // Rolling friction (heavier drag in sand bunkers)
    const inSand = hole.sand.some((s) => pointInRect(ball.x, ball.y, s));
    const dampingRate = inSand ? 3.9 : 0.92;
    const factor = Math.exp(-dampingRate * subDt);
    ball.vx *= factor;
    ball.vy *= factor;
  }

  const finalSpeed = Math.hypot(ball.vx, ball.vy);
  if (finalSpeed < STOP_SPEED) {
    ball.vx = 0;
    ball.vy = 0;
    ball.moving = false;
    events.settled = true;
  }

  return events;
}

export function computeCpuPuttVector(
  ballPos: Point2D,
  hole: MiniGolfHole
): { vx: number; vy: number } {
  // Choose closest upcoming waypoint or direct cup
  let target: Point2D = hole.cup;
  const distToCup = Math.hypot(hole.cup.x - ballPos.x, hole.cup.y - ballPos.y);

  // Use waypoints if we haven't passed them yet and cup is far
  if (hole.aiWaypoints.length > 0 && distToCup > 130) {
    for (const wp of hole.aiWaypoints) {
      const distToWp = Math.hypot(wp.x - ballPos.x, wp.y - ballPos.y);
      const wpToCup = Math.hypot(hole.cup.x - wp.x, hole.cup.y - wp.y);
      if (distToWp > 42 && wpToCup < distToCup - 15) {
        target = wp;
        break;
      }
    }
  }

  const dx = target.x - ballPos.x;
  const dy = target.y - ballPos.y;
  const dist = Math.max(1, Math.hypot(dx, dy));

  // Analytical distance-to-velocity estimate for dampingRate ~0.92: v ≈ dist * 1.05 + slight margin
  const baseSpeed = Math.min(MAX_PUTT_SPEED * 0.92, Math.max(125, dist * 1.12 + 38));
  // Subtle natural human-like angular variance (+/- 3.5 deg) & speed variance (+/- 5%)
  const angleNoise = (Math.random() - 0.5) * 0.11;
  const speedNoise = 0.96 + Math.random() * 0.08;
  const angle = Math.atan2(dy, dx) + angleNoise;
  const speed = Math.min(MAX_PUTT_SPEED, baseSpeed * speedNoise);

  return {
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
  };
}

export function formatParDelta(strokes: number, par: number): string {
  const diff = strokes - par;
  if (diff === 0) return 'E';
  return diff > 0 ? `+${diff}` : `${diff}`;
}
