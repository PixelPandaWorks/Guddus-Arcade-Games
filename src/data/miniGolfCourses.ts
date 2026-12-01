export const COURSE_WIDTH = 800;
export const COURSE_HEIGHT = 480;
export const BALL_RADIUS = 10;
export const CUP_RADIUS = 17;
export const MAX_STROKES_PER_HOLE = 10;

export interface Point2D {
  x: number;
  y: number;
}

export interface RectZone {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CircleBumper {
  x: number;
  y: number;
  r: number;
}

export interface SegmentWall {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface MovingGate {
  x: number;
  w: number;
  h: number;
  minY: number;
  maxY: number;
  speed: number; // radians/sec
  phase: number;
}

export interface MiniGolfHole {
  number: number;
  name: string;
  par: number;
  tee: Point2D;
  cup: Point2D;
  bounds: RectZone; // Outer playable grass rectangle
  walls: RectZone[]; // Internal cedar wood walls
  segments: SegmentWall[]; // Angled cedar bank walls
  bumpers: CircleBumper[]; // Round cedar bumpers
  sand: RectZone[]; // High-friction sand bunkers
  water: RectZone[]; // Water hazard ponds
  movingGates: MovingGate[];
  aiWaypoints: Point2D[]; // Ordered waypoints CPU golfers aim through before the cup
}

export const PLAYER_BALL_PALETTE = [
  { name: 'Pearl White', fill: '#FFFFFF', stroke: '#334155', text: '#0F172A' },
  { name: 'Coral Red', fill: '#EF4444', stroke: '#991B1B', text: '#FFFFFF' },
  { name: 'Sky Blue', fill: '#2563EB', stroke: '#1E3A8A', text: '#FFFFFF' },
  { name: 'Sun Yellow', fill: '#FACC15', stroke: '#A16207', text: '#0F172A' },
];

export const MINI_GOLF_HOLES: MiniGolfHole[] = [
  // Hole 1: Sunny Straight (Par 2)
  {
    number: 1,
    name: 'Sunny Straight',
    par: 2,
    tee: { x: 145, y: 240 },
    cup: { x: 655, y: 240 },
    bounds: { x: 60, y: 125, w: 680, h: 230 },
    walls: [
      { x: 385, y: 125, w: 22, h: 52 },
      { x: 385, y: 303, w: 22, h: 52 },
    ],
    segments: [],
    bumpers: [],
    sand: [],
    water: [],
    movingGates: [],
    aiWaypoints: [],
  },

  // Hole 2: Corner Bank (Par 3)
  {
    number: 2,
    name: 'Corner Bank',
    par: 3,
    tee: { x: 140, y: 145 },
    cup: { x: 625, y: 360 },
    bounds: { x: 60, y: 65, w: 680, h: 355 },
    walls: [
      // Blocks lower-left region to form a crisp L-shaped course
      { x: 60, y: 225, w: 465, h: 195 },
    ],
    segments: [
      // 45-degree corner bank cushion in top-right corner
      { x1: 635, y1: 65, x2: 740, y2: 170 },
    ],
    bumpers: [],
    sand: [{ x: 540, y: 255, w: 42, h: 75 }],
    water: [],
    movingGates: [],
    aiWaypoints: [{ x: 630, y: 145 }],
  },

  // Hole 3: Twin Posts (Par 3)
  {
    number: 3,
    name: 'Twin Posts',
    par: 3,
    tee: { x: 135, y: 240 },
    cup: { x: 665, y: 240 },
    bounds: { x: 60, y: 80, w: 680, h: 320 },
    walls: [],
    segments: [],
    bumpers: [
      { x: 345, y: 185, r: 26 },
      { x: 345, y: 295, r: 26 },
      { x: 515, y: 240, r: 24 },
    ],
    sand: [
      { x: 430, y: 92, w: 110, h: 50 },
      { x: 430, y: 338, w: 110, h: 50 },
    ],
    water: [],
    movingGates: [],
    aiWaypoints: [{ x: 435, y: 175 }],
  },

  // Hole 4: Dune Curve (Par 3)
  {
    number: 4,
    name: 'Dune Curve',
    par: 3,
    tee: { x: 130, y: 350 },
    cup: { x: 670, y: 130 },
    bounds: { x: 60, y: 65, w: 680, h: 350 },
    walls: [
      { x: 275, y: 65, w: 24, h: 215 },
      { x: 495, y: 200, w: 24, h: 215 },
    ],
    segments: [
      { x1: 60, y1: 140, x2: 135, y2: 65 },
      { x1: 665, y1: 415, x2: 740, y2: 340 },
    ],
    bumpers: [],
    sand: [
      { x: 325, y: 330, w: 135, h: 65 },
      { x: 325, y: 85, w: 135, h: 60 },
    ],
    water: [],
    movingGates: [],
    aiWaypoints: [
      { x: 345, y: 335 },
      { x: 425, y: 145 },
    ],
  },

  // Hole 5: Pond Crossing (Par 3)
  {
    number: 5,
    name: 'Pond Crossing',
    par: 3,
    tee: { x: 135, y: 240 },
    cup: { x: 665, y: 240 },
    bounds: { x: 60, y: 75, w: 680, h: 330 },
    walls: [],
    segments: [
      { x1: 675, y1: 75, x2: 740, y2: 140 },
      { x1: 675, y1: 405, x2: 740, y2: 340 },
    ],
    bumpers: [{ x: 560, y: 240, r: 20 }],
    sand: [],
    water: [
      { x: 245, y: 75, w: 245, h: 112 },
      { x: 245, y: 293, w: 245, h: 112 },
    ],
    movingGates: [],
    aiWaypoints: [{ x: 485, y: 240 }],
  },

  // Hole 6: Diamond Ricochet (Par 3)
  {
    number: 6,
    name: 'Diamond Ricochet',
    par: 3,
    tee: { x: 130, y: 240 },
    cup: { x: 670, y: 240 },
    bounds: { x: 60, y: 70, w: 680, h: 340 },
    walls: [],
    segments: [
      // Central cedar diamond
      { x1: 400, y1: 152, x2: 488, y2: 240 },
      { x1: 488, y1: 240, x2: 400, y2: 328 },
      { x1: 400, y1: 328, x2: 312, y2: 240 },
      { x1: 312, y1: 240, x2: 400, y2: 152 },
      // Outer angled corners
      { x1: 60, y1: 135, x2: 125, y2: 70 },
      { x1: 675, y1: 70, x2: 740, y2: 135 },
      { x1: 60, y1: 345, x2: 125, y2: 410 },
      { x1: 675, y1: 410, x2: 740, y2: 345 },
    ],
    bumpers: [],
    sand: [],
    water: [],
    movingGates: [],
    aiWaypoints: [
      { x: 400, y: 115 },
      { x: 575, y: 165 },
    ],
  },

  // Hole 7: Moving Gate (Par 4)
  {
    number: 7,
    name: 'Moving Gate',
    par: 4,
    tee: { x: 130, y: 240 },
    cup: { x: 665, y: 240 },
    bounds: { x: 60, y: 75, w: 680, h: 330 },
    walls: [
      { x: 388, y: 75, w: 22, h: 72 },
      { x: 388, y: 333, w: 22, h: 72 },
    ],
    segments: [],
    bumpers: [
      { x: 255, y: 160, r: 20 },
      { x: 255, y: 320, r: 20 },
    ],
    sand: [{ x: 525, y: 195, w: 58, h: 90 }],
    water: [],
    movingGates: [
      {
        x: 390,
        w: 18,
        h: 74,
        minY: 152,
        maxY: 254,
        speed: 2.1,
        phase: 0,
      },
    ],
    aiWaypoints: [
      { x: 340, y: 240 },
      { x: 500, y: 145 },
    ],
  },

  // Hole 8: Cedar Corridor (Par 4)
  {
    number: 8,
    name: 'Cedar Corridor',
    par: 4,
    tee: { x: 125, y: 135 },
    cup: { x: 675, y: 345 },
    bounds: { x: 60, y: 65, w: 680, h: 350 },
    walls: [
      { x: 235, y: 65, w: 22, h: 240 },
      { x: 405, y: 175, w: 22, h: 240 },
      { x: 565, y: 65, w: 22, h: 230 },
    ],
    segments: [],
    bumpers: [],
    sand: [{ x: 290, y: 90, w: 85, h: 55 }],
    water: [],
    movingGates: [],
    aiWaypoints: [
      { x: 165, y: 355 },
      { x: 330, y: 355 },
      { x: 330, y: 125 },
      { x: 495, y: 125 },
      { x: 495, y: 350 },
    ],
  },

  // Hole 9: Island Finale (Par 4)
  {
    number: 9,
    name: 'Island Finale',
    par: 4,
    tee: { x: 125, y: 240 },
    cup: { x: 655, y: 240 },
    bounds: { x: 60, y: 65, w: 680, h: 350 },
    walls: [],
    segments: [
      { x1: 680, y1: 65, x2: 740, y2: 125 },
      { x1: 680, y1: 415, x2: 740, y2: 355 },
    ],
    bumpers: [
      { x: 550, y: 170, r: 22 },
      { x: 550, y: 310, r: 22 },
    ],
    sand: [{ x: 585, y: 80, w: 85, h: 48 }],
    water: [
      { x: 215, y: 65, w: 245, h: 125 },
      { x: 215, y: 290, w: 245, h: 125 },
    ],
    movingGates: [
      {
        x: 335,
        w: 16,
        h: 48,
        minY: 192,
        maxY: 240,
        speed: 1.8,
        phase: 1.1,
      },
    ],
    aiWaypoints: [
      { x: 340, y: 240 },
      { x: 480, y: 240 },
    ],
  },
];

export const TOTAL_COURSE_PAR = MINI_GOLF_HOLES.reduce((acc, h) => acc + h.par, 0);
