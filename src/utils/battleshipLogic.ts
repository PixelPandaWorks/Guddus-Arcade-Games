export const BS_GRID_SIZE = 10;
export const BS_COL_LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];

export interface ShipTemplate {
  id: string;
  name: string;
  size: number;
}

export const FLEET_TEMPLATES: ShipTemplate[] = [
  { id: 'carrier', name: 'Carrier', size: 5 },
  { id: 'battleship', name: 'Battleship', size: 4 },
  { id: 'cruiser', name: 'Cruiser', size: 3 },
  { id: 'submarine', name: 'Submarine', size: 3 },
  { id: 'destroyer', name: 'Destroyer', size: 2 },
];

export type Orientation = 'H' | 'V';
export type ShotResult = 'hit' | 'miss';

export interface PlacedShip {
  id: string;
  name: string;
  size: number;
  cells: string[]; // "row,col"
}

export function cellKey(row: number, col: number): string {
  return `${row},${col}`;
}

export function parseCellKey(key: string): [number, number] {
  const [r, c] = key.split(',').map(Number);
  return [r, c];
}

export function formatCoordinate(row: number, col: number): string {
  return `${BS_COL_LABELS[col]}${row + 1}`;
}

export function getShipCells(
  row: number,
  col: number,
  size: number,
  orientation: Orientation
): string[] | null {
  const cells: string[] = [];
  for (let i = 0; i < size; i++) {
    const r = orientation === 'V' ? row + i : row;
    const c = orientation === 'H' ? col + i : col;
    if (r < 0 || r >= BS_GRID_SIZE || c < 0 || c >= BS_GRID_SIZE) return null;
    cells.push(cellKey(r, c));
  }
  return cells;
}

export function canPlaceShip(
  existingShips: PlacedShip[],
  shipId: string,
  row: number,
  col: number,
  size: number,
  orientation: Orientation
): string[] | null {
  const candidate = getShipCells(row, col, size, orientation);
  if (!candidate) return null;
  const occupied = new Set<string>();
  for (const ship of existingShips) {
    if (ship.id === shipId) continue;
    for (const c of ship.cells) occupied.add(c);
  }
  for (const c of candidate) {
    if (occupied.has(c)) return null;
  }
  return candidate;
}

export function generateRandomFleet(): PlacedShip[] {
  const placed: PlacedShip[] = [];
  for (const template of FLEET_TEMPLATES) {
    let success = false;
    for (let attempt = 0; attempt < 250; attempt++) {
      const orientation: Orientation = Math.random() < 0.5 ? 'H' : 'V';
      const row = Math.floor(Math.random() * BS_GRID_SIZE);
      const col = Math.floor(Math.random() * BS_GRID_SIZE);
      const cells = canPlaceShip(placed, template.id, row, col, template.size, orientation);
      if (cells) {
        placed.push({
          id: template.id,
          name: template.name,
          size: template.size,
          cells,
        });
        success = true;
        break;
      }
    }
    if (!success) {
      return generateRandomFleet();
    }
  }
  return placed;
}

export interface EvaluatedShot {
  result: ShotResult;
  sunkShip: PlacedShip | null;
  allSunk: boolean;
}

export function evaluateShotAgainstFleet(
  fleet: PlacedShip[],
  priorShots: Record<string, ShotResult>,
  row: number,
  col: number
): EvaluatedShot {
  const key = cellKey(row, col);
  const hitShip = fleet.find((ship) => ship.cells.includes(key)) || null;
  if (!hitShip) {
    return { result: 'miss', sunkShip: null, allSunk: false };
  }

  const nextShots = { ...priorShots, [key]: 'hit' as ShotResult };
  const isShipSunk = hitShip.cells.every((c) => nextShots[c] === 'hit');
  const allSunk = fleet.every((ship) => ship.cells.every((c) => nextShots[c] === 'hit'));
  return {
    result: 'hit',
    sunkShip: isShipSunk ? hitShip : null,
    allSunk,
  };
}

export function pickBattleshipAIMove(
  shots: Record<string, ShotResult>,
  sunkShips: PlacedShip[]
): [number, number] {
  const sunkCellSet = new Set<string>();
  for (const ship of sunkShips) {
    for (const c of ship.cells) sunkCellSet.add(c);
  }

  // Active unsunk hits
  const activeHits: [number, number][] = [];
  for (const [key, res] of Object.entries(shots)) {
    if (res === 'hit' && !sunkCellSet.has(key)) {
      activeHits.push(parseCellKey(key));
    }
  }

  const inBoundsUnshot = (r: number, c: number) =>
    r >= 0 && r < BS_GRID_SIZE && c >= 0 && c < BS_GRID_SIZE && !shots[cellKey(r, c)];

  // Target mode: prioritize collinear extensions if 2+ active hits align
  if (activeHits.length >= 2) {
    const lineCandidates: [number, number][] = [];
    for (let i = 0; i < activeHits.length; i++) {
      for (let j = i + 1; j < activeHits.length; j++) {
        const [r1, c1] = activeHits[i];
        const [r2, c2] = activeHits[j];
        if (r1 === r2 && Math.abs(c1 - c2) === 1) {
          const minC = Math.min(c1, c2) - 1;
          const maxC = Math.max(c1, c2) + 1;
          if (inBoundsUnshot(r1, minC)) lineCandidates.push([r1, minC]);
          if (inBoundsUnshot(r1, maxC)) lineCandidates.push([r1, maxC]);
        } else if (c1 === c2 && Math.abs(r1 - r2) === 1) {
          const minR = Math.min(r1, r2) - 1;
          const maxR = Math.max(r1, r2) + 1;
          if (inBoundsUnshot(minR, c1)) lineCandidates.push([minR, c1]);
          if (inBoundsUnshot(maxR, c1)) lineCandidates.push([maxR, c1]);
        }
      }
    }
    if (lineCandidates.length > 0) {
      return lineCandidates[Math.floor(Math.random() * lineCandidates.length)];
    }
  }

  // Adjacent orthogonal cells around any active hit
  if (activeHits.length > 0) {
    const adjCandidates: [number, number][] = [];
    const dirs = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ];
    for (const [r, c] of activeHits) {
      for (const [dr, dc] of dirs) {
        if (inBoundsUnshot(r + dr, c + dc)) {
          adjCandidates.push([r + dr, c + dc]);
        }
      }
    }
    if (adjCandidates.length > 0) {
      return adjCandidates[Math.floor(Math.random() * adjCandidates.length)];
    }
  }

  // Hunt mode: checkerboard parity first (guarantees finding even 2-length Destroyer efficiently)
  const parityCells: [number, number][] = [];
  const remainingCells: [number, number][] = [];
  for (let r = 0; r < BS_GRID_SIZE; r++) {
    for (let c = 0; c < BS_GRID_SIZE; c++) {
      if (!shots[cellKey(r, c)]) {
        if ((r + c) % 2 === 0) parityCells.push([r, c]);
        else remainingCells.push([r, c]);
      }
    }
  }

  const pool = parityCells.length > 0 ? parityCells : remainingCells;
  return pool[Math.floor(Math.random() * pool.length)] || [0, 0];
}
