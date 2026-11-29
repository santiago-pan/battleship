import { z } from 'zod';

/** The sea is a GRID × GRID square. Cells are numbered row by row from the top-left. */
export const GRID = 10;
export const CELL_COUNT = GRID * GRID;

/** The fleet every player commands. Order is display order. */
export const SHIPS = [
  { id: 'flagship', size: 5 },
  { id: 'frigate', size: 4 },
  { id: 'cutter', size: 3 },
  { id: 'sub', size: 3 },
  { id: 'dinghy', size: 2 },
] as const;

export type ShipId = (typeof SHIPS)[number]['id'];
export const SHIP_IDS = SHIPS.map((ship) => ship.id) as [ShipId, ...ShipId[]];
export const FLEET_CELLS = SHIPS.reduce((total, ship) => total + ship.size, 0);

export const cellSchema = z.number().int().min(0).max(CELL_COUNT - 1);
export const shipIdSchema = z.enum(SHIP_IDS);

export const placementSchema = z.strictObject({
  id: shipIdSchema,
  /** Top-left cell of the ship. */
  origin: cellSchema,
  horizontal: z.boolean(),
});
export const fleetSchema = z.array(placementSchema).length(SHIPS.length);

export type Placement = z.infer<typeof placementSchema>;
export type Fleet = Placement[];

export function shipSize(id: ShipId): number {
  return SHIPS.find((ship) => ship.id === id)?.size ?? 0;
}

export const rowOf = (cell: number) => Math.floor(cell / GRID);
export const colOf = (cell: number) => cell % GRID;

/** "B7"-style name: column letter, row number. */
export function cellName(cell: number): string {
  return `${String.fromCharCode(65 + colOf(cell))}${rowOf(cell) + 1}`;
}

/** Cells a ship covers, or null when it would stick out of the grid. */
export function cellsOf(placement: Placement): number[] | null {
  const size = shipSize(placement.id);
  const row = rowOf(placement.origin);
  const col = colOf(placement.origin);
  if (placement.horizontal ? col + size > GRID : row + size > GRID) return null;
  return Array.from({ length: size }, (_, i) =>
    placement.horizontal ? placement.origin + i : placement.origin + i * GRID,
  );
}

/** Whether `placement` fits on the grid without overlapping the other ships of `fleet`. */
export function canPlace(fleet: readonly Placement[], placement: Placement): boolean {
  const cells = cellsOf(placement);
  if (!cells) return false;
  const taken = new Set(
    fleet.filter((other) => other.id !== placement.id).flatMap((other) => cellsOf(other) ?? []),
  );
  return cells.every((cell) => !taken.has(cell));
}

/** Returns why a fleet is not legal, or null when it is: every ship once, on the grid, no overlaps. */
export function fleetProblem(fleet: readonly Placement[]): string | null {
  if (fleet.length !== SHIPS.length) return 'wrong number of ships';
  const seen = new Set<number>();
  for (const ship of SHIPS) {
    const placements = fleet.filter((p) => p.id === ship.id);
    if (placements.length !== 1) return `ship ${ship.id} must appear exactly once`;
    const cells = cellsOf(placements[0]!);
    if (!cells) return `ship ${ship.id} is off the grid`;
    for (const cell of cells) {
      if (seen.has(cell)) return `ship ${ship.id} overlaps another ship`;
      seen.add(cell);
    }
  }
  return null;
}

/** Stable text form of a fleet, independent of the order ships were placed in. */
export function encodeFleet(fleet: readonly Placement[]): string {
  return SHIPS.map((ship) => {
    const placement = fleet.find((p) => p.id === ship.id);
    return placement ? `${ship.id}@${placement.origin}${placement.horizontal ? 'h' : 'v'}` : `${ship.id}@-`;
  }).join(',');
}

/** A random legal fleet. `randomInt(n)` must return an integer in [0, n). */
export function randomFleet(randomInt: (n: number) => number): Fleet {
  const fleet: Fleet = [];
  for (const ship of SHIPS) {
    for (;;) {
      const placement: Placement = {
        id: ship.id,
        origin: randomInt(CELL_COUNT),
        horizontal: randomInt(2) === 0,
      };
      if (canPlace(fleet, placement)) {
        fleet.push(placement);
        break;
      }
    }
  }
  return fleet;
}

export type ShotOutcome =
  | { result: 'miss' }
  | { result: 'hit' }
  | { result: 'sunk'; shipId: ShipId; cells: number[] };

/**
 * What a shot at `cell` does to `fleet`, given the cells already hit before it.
 * A ship is sunk by the shot that hits its last intact cell.
 */
export function resolveShot(
  fleet: readonly Placement[],
  alreadyHit: readonly number[],
  cell: number,
): ShotOutcome {
  for (const placement of fleet) {
    const cells = cellsOf(placement);
    if (!cells?.includes(cell)) continue;
    const sunk = cells.every((c) => c === cell || alreadyHit.includes(c));
    return sunk ? { result: 'sunk', shipId: placement.id, cells } : { result: 'hit' };
  }
  return { result: 'miss' };
}
