import {
  CELL_COUNT,
  cellsOf,
  colOf,
  GRID,
  rowOf,
  shipSize,
  type Placement,
  type ShipId,
} from '../engine/fleet';
import styles from '../styles/game.module.css';

export type Mark = 'miss' | 'hit' | 'sunk';

/** URL of a file in public/art/, resolved under the game's base path. */
export const artUrl = (file: string) => `${import.meta.env.BASE_URL}art/${file}`;

const MARK_ART: Record<Mark, string> = { hit: 'explosion.webp', miss: 'splash.webp', sunk: 'wreck.webp' };

/** A ship to draw: either a placement, or just the cells of a ship that was sunk. */
export interface DrawnShip {
  id: ShipId;
  cells: number[];
  sunk?: boolean;
}

export function shipsFromFleet(fleet: readonly Placement[], sunkIds: readonly ShipId[] = []): DrawnShip[] {
  return fleet.flatMap((placement) => {
    const cells = cellsOf(placement);
    return cells ? [{ id: placement.id, cells, sunk: sunkIds.includes(placement.id) }] : [];
  });
}

interface BoardProps {
  ships?: readonly DrawnShip[];
  marks?: ReadonlyMap<number, Mark>;
  lastCell?: number | null;
  selectedShip?: ShipId | null;
  /** Accessible name of a square, e.g. "B7, hit". */
  cellLabel: (cell: number) => string;
  /** When given, squares are buttons. Return false from `canPress` to disable one. */
  onCell?: (cell: number) => void;
  canPress?: (cell: number) => boolean;
  /** Expose which squares hold the viewer's own ships (their own board only). */
  showOwnShips?: boolean;
}

const COLUMNS = Array.from({ length: GRID }, (_, i) => String.fromCharCode(65 + i));

/**
 * One 10 × 10 sea. Squares, ships and shot markers are three layers of the same CSS
 * grid, so a ship is simply a grid item spanning the squares it covers.
 */
export function Board({
  ships = [],
  marks,
  lastCell,
  selectedShip,
  cellLabel,
  onCell,
  canPress,
  showOwnShips,
}: BoardProps) {
  const shipAt = new Map<number, ShipId>();
  for (const ship of ships) for (const cell of ship.cells) shipAt.set(cell, ship.id);

  return (
    <div className={styles.sea}>
      <span />
      <div
        className={styles.water}
        aria-hidden="true"
        style={{ backgroundImage: `url(${artUrl('water.webp')})` }}
      />
      {COLUMNS.map((letter) => (
        <span key={letter} className={styles.axis} aria-hidden="true">
          {letter}
        </span>
      ))}
      {Array.from({ length: GRID }, (_, row) => (
        <span key={row} className={styles.axis} style={{ gridRow: row + 2, gridColumn: 1 }} aria-hidden="true">
          {row + 1}
        </span>
      ))}

      {Array.from({ length: CELL_COUNT }, (_, cell) => {
        const mark = marks?.get(cell);
        const common = {
          className: `${styles.cell} ${mark ? styles.cellSpent : ''}`,
          style: { gridRow: rowOf(cell) + 2, gridColumn: colOf(cell) + 2 },
          'data-cell': cell,
          'data-mark': mark,
          'data-ship': showOwnShips ? shipAt.get(cell) : undefined,
          'aria-label': cellLabel(cell),
        };
        return onCell ? (
          <button
            key={cell}
            type="button"
            {...common}
            disabled={canPress ? !canPress(cell) : false}
            onClick={() => onCell(cell)}
          />
        ) : (
          <div key={cell} role="img" {...common} />
        );
      })}

      {ships.map((ship) => {
        const first = Math.min(...ship.cells);
        const horizontal = ship.cells.length < 2 || ship.cells[1]! - ship.cells[0]! === 1;
        const size = shipSize(ship.id);
        const classes = [
          styles.ship,
          !horizontal && styles.shipVertical,
          ship.sunk && styles.shipSunk,
          selectedShip === ship.id && styles.shipSelected,
        ]
          .filter(Boolean)
          .join(' ');
        return (
          <div
            key={ship.id}
            className={classes}
            data-ship={ship.id}
            aria-hidden="true"
            style={{
              gridRow: `${rowOf(first) + 2} / span ${horizontal ? 1 : size}`,
              gridColumn: `${colOf(first) + 2} / span ${horizontal ? size : 1}`,
            }}
          >
            <img
              src={artUrl(`ships/${ship.id}-${horizontal ? 'h' : 'v'}.webp`)}
              alt=""
              draggable={false}
              // If the artwork cannot load, fall back to the plain drawn hull.
              onError={(event) => event.currentTarget.parentElement?.setAttribute('data-fallback', '')}
            />
            {Array.from({ length: size }, (_, i) => (
              <i key={i} />
            ))}
          </div>
        );
      })}

      {[...(marks ?? [])].map(([cell, mark]) => (
        <span
          key={cell}
          aria-hidden="true"
          data-mark={mark}
          className={[styles.mark, cell === lastCell && styles.markLast]
            .filter(Boolean)
            .join(' ')}
          style={{ gridRow: rowOf(cell) + 2, gridColumn: colOf(cell) + 2 }}
        >
          <img src={artUrl(MARK_ART[mark])} alt="" draggable={false} />
        </span>
      ))}
    </div>
  );
}
