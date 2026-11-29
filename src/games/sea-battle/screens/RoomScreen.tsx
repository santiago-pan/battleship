import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../platform/components/Button';
import ui from '../../../platform/components/ui.module.css';
import { playSound } from '../../../platform/settings/sound';
import { Board, shipsFromFleet, type DrawnShip, type Mark } from '../components/Board';
import { InvitePanel } from '../components/InvitePanel';
import {
  canPlace,
  cellName,
  colOf,
  GRID,
  randomFleet,
  rowOf,
  shipSize,
  SHIPS,
  type Fleet,
  type Placement,
  type ShipId,
} from '../engine/fleet';
import { opponentOf, sunkBy } from '../engine/reducer';
import type { PublicState, Round, Seat } from '../engine/types';
import { useGame } from '../hooks/game-store';
import type { ConnectionStatus } from '../networking/messages';
import styles from '../styles/game.module.css';

const STATUS_KEYS: Partial<Record<ConnectionStatus, string>> = {
  connecting: 'status.connecting',
  'awaiting-approval': 'status.awaitingApproval',
  reconnecting: 'status.reconnecting',
  'room-not-found': 'status.roomNotFound',
  'rejected-full': 'status.rejectedFull',
  'rejected-declined': 'status.rejectedDeclined',
  'session-expired': 'status.sessionExpired',
  'host-left': 'status.hostLeft',
  failed: 'status.failed',
};
const WAITING: ConnectionStatus[] = ['connecting', 'awaiting-approval', 'reconnecting'];

interface RoomProps {
  state: PublicState;
  seat: Seat;
  myName: string;
  theirName: string;
}

const secureRandomInt = (n: number) =>
  Math.floor(((crypto.getRandomValues(new Uint32Array(1))[0] ?? 0) / 2 ** 32) * n);

/** Everything that happens inside a room, chosen by connection status and game phase. */
export function RoomScreen() {
  const { t } = useTranslation();
  const { publicState: state, seat, status, leave, retry } = useGame();

  const blocking =
    !state ||
    (status && status !== 'connected' && status !== 'signaling-lost' && status !== 'reconnecting');
  if (!seat || blocking) {
    const waiting = !status || WAITING.includes(status);
    return (
      <main className={`${styles.page} ${styles.center}`} aria-live="polite">
        {waiting && <div className={styles.spinner} aria-hidden="true" />}
        <p className={styles.screenTitle} style={{ fontSize: '1.3rem' }} data-testid="status">
          {t((status && STATUS_KEYS[status]) ?? 'status.connecting')}
        </p>
        <div className={styles.row}>
          {status === 'failed' && (
            <Button variant="primary" onClick={retry}>
              {t('common.retry')}
            </Button>
          )}
          <Button onClick={leave}>{waiting ? t('common.cancel') : t('common.home')}</Button>
        </div>
      </main>
    );
  }

  const other = state.players[opponentOf(seat)];
  const props: RoomProps = {
    state,
    seat,
    myName: state.players[seat]?.name ?? '',
    theirName: other?.name ?? '',
  };

  let banner: string | null = null;
  if (status === 'reconnecting') banner = t('status.reconnecting');
  else if (other && !other.connected) banner = t('status.opponentDisconnected', { name: other.name });
  else if (status === 'signaling-lost') banner = t('status.signalingLost');

  return (
    <main className={`${styles.page} ${styles.pageWide}`}>
      {banner && (
        <p className={styles.banner} role="status">
          {banner}
        </p>
      )}
      {state.phase !== 'LOBBY' && <VsBar {...props} />}
      {state.phase === 'LOBBY' && <Lobby {...props} />}
      {/* Keyed by round so a rematch starts from a fresh arrangement. */}
      {state.phase === 'PLACEMENT' && <PlacementScreen key={state.round?.id} {...props} />}
      {state.phase === 'PLAYING' && <Battle {...props} />}
      {state.phase === 'ROUND_FINISHED' && <Finished {...props} />}
      {state.phase !== 'LOBBY' && <LeaveButton />}
    </main>
  );
}

function PlayerDot({ connected }: { connected: boolean }) {
  const { t } = useTranslation();
  return (
    <span
      className={`${styles.dot} ${connected ? '' : styles.dotOff}`}
      role="img"
      aria-label={connected ? t('status.online') : t('status.offline')}
    />
  );
}

function LeaveButton() {
  const { t } = useTranslation();
  const leave = useGame((s) => s.leave);
  return (
    <Button
      variant="ghost"
      onClick={() => {
        if (window.confirm(t('common.leaveConfirm'))) leave();
      }}
    >
      {t('common.leave')}
    </Button>
  );
}

function FleetPips({ lost }: { lost: number }) {
  return (
    <span className={styles.fleetPips} aria-hidden="true">
      {SHIPS.map((ship, index) => (
        <i key={ship.id} data-lost={index >= SHIPS.length - lost} />
      ))}
    </span>
  );
}

/** Both captains side by side, with ships still afloat and whose turn it is. */
function VsBar({ state, seat, myName, theirName }: RoomProps) {
  const { t } = useTranslation();
  const round = state.round;
  const other = opponentOf(seat);
  const opponent = state.players[other];
  const playing = state.phase === 'PLAYING';
  const myLost = round ? sunkBy(round, other) : 0;
  const theirLost = round ? sunkBy(round, seat) : 0;
  const afloat = (lost: number) => t('battle.afloat', { n: SHIPS.length - lost, total: SHIPS.length });

  return (
    <div className={styles.vs}>
      <div className={`${styles.vsPlayer} ${playing && round?.turn === seat ? styles.vsActive : ''}`}>
        <span className={styles.badge} aria-hidden="true">
          {myName.slice(0, 1).toUpperCase()}
        </span>
        <div className={styles.vsText}>
          <span className={styles.vsName}>{myName}</span>
          <FleetPips lost={myLost} />
          <span className="visually-hidden" data-testid="my-afloat">
            {afloat(myLost)}
          </span>
        </div>
      </div>
      <div className={styles.vsMid}>
        <span className={styles.vsMark} aria-hidden="true">
          VS
        </span>
        {round && <span className={styles.vsRound}>{t('battle.round', { n: round.number })}</span>}
      </div>
      <div
        className={`${styles.vsPlayer} ${styles.vsThem} ${playing && round?.turn === other ? styles.vsActive : ''}`}
      >
        <span className={`${styles.badge} ${styles.badgeThem}`} aria-hidden="true">
          {theirName.slice(0, 1).toUpperCase()}
        </span>
        <div className={styles.vsText}>
          <span className={styles.vsName}>
            <PlayerDot connected={Boolean(opponent?.connected)} />
            {theirName}
          </span>
          <FleetPips lost={theirLost} />
          <span className="visually-hidden" data-testid="their-afloat">
            {afloat(theirLost)}
          </span>
        </div>
      </div>
    </div>
  );
}

function Lobby({ state, seat, theirName }: RoomProps) {
  const { t } = useTranslation();
  const { joinRequest, approveJoin, declineJoin, startGame, roomCode } = useGame();
  const { host, guest } = state.players;
  const isHost = seat === 'host';

  return (
    <>
      <h1 className={styles.screenTitle}>{t('lobby.title')}</h1>
      {isHost && joinRequest && (
        <section className={`${ui.card} ${styles.stack} ${styles.request}`} role="alert">
          <h2>{t('lobby.joinRequest', { name: joinRequest })}</h2>
          <div className={styles.row}>
            <Button variant="primary" onClick={approveJoin}>
              {t('lobby.approve')}
            </Button>
            <Button onClick={declineJoin}>{t('lobby.decline')}</Button>
          </div>
        </section>
      )}
      <div className={styles.lobbyGrid}>
        {isHost && roomCode && <InvitePanel roomCode={roomCode} />}
        <div className={styles.stack}>
          <section className={`${styles.panel} ${styles.stack}`}>
            <h2>{t('lobby.players')}</h2>
            <ul className={styles.playerList}>
              <li className={styles.playerRow}>
                <span className={styles.seat} aria-hidden="true">
                  1
                </span>
                <PlayerDot connected={host.connected} />
                {host.name}
                <span className={styles.tag}>{t('lobby.host')}</span>
              </li>
              {guest ? (
                <li className={styles.playerRow} data-testid="guest-row">
                  <span className={`${styles.seat} ${styles.seatTwo}`} aria-hidden="true">
                    2
                  </span>
                  <PlayerDot connected={guest.connected} />
                  {guest.name}
                </li>
              ) : (
                <li className={`${styles.playerRow} ${styles.playerRowEmpty}`}>
                  {t('lobby.waitingPlayer')}
                </li>
              )}
            </ul>
            {isHost ? (
              <>
                <Button
                  variant="primary"
                  size="large"
                  block
                  disabled={!guest?.connected}
                  onClick={startGame}
                >
                  {t('lobby.start')}
                </Button>
                {!guest && <p className={ui.hint}>{t('lobby.startHint')}</p>}
              </>
            ) : (
              <p className={styles.banner}>{t('lobby.waitingHost', { name: theirName })}</p>
            )}
          </section>
          <LeaveButton />
        </div>
      </div>
    </>
  );
}

/** Moves a ship so it stays on the grid after a rotation or a tap near the edge. */
function clampToGrid(placement: Placement): Placement {
  const size = shipSize(placement.id);
  const row = Math.min(rowOf(placement.origin), placement.horizontal ? GRID - 1 : GRID - size);
  const col = Math.min(colOf(placement.origin), placement.horizontal ? GRID - size : GRID - 1);
  return { ...placement, origin: row * GRID + col };
}

function PlacementScreen({ state, seat, theirName }: RoomProps) {
  const { t } = useTranslation();
  const { privateState, commitFleet, error } = useGame();
  // Start from a random legal fleet: a child can press "Ready" straight away.
  const [draft, setDraft] = useState<Fleet>(() => randomFleet(secureRandomInt));
  const [selected, setSelected] = useState<ShipId | null>(null);
  const [problem, setProblem] = useState(false);

  const locked = privateState.fleet;
  const fleet = locked ?? draft;
  const ships = useMemo(() => shipsFromFleet(fleet), [fleet]);
  const shipAt = (cell: number) => ships.find((ship) => ship.cells.includes(cell))?.id ?? null;
  const committed = Boolean(state.round?.commitments[seat]);

  const tryPlace = (placement: Placement) => {
    const fitted = clampToGrid(placement);
    if (!canPlace(draft, fitted)) {
      setProblem(true);
      playSound('no');
      return;
    }
    setProblem(false);
    playSound('place');
    setDraft(draft.map((p) => (p.id === fitted.id ? fitted : p)));
  };

  const onCell = (cell: number) => {
    const hit = shipAt(cell);
    if (hit) {
      setProblem(false);
      setSelected(hit === selected ? null : hit);
      return;
    }
    const moving = draft.find((p) => p.id === selected);
    if (moving) tryPlace({ ...moving, origin: cell });
  };

  const rotate = () => {
    const moving = draft.find((p) => p.id === selected);
    if (moving) tryPlace({ ...moving, horizontal: !moving.horizontal });
  };

  const label = (cell: number) => {
    const ship = shipAt(cell);
    return ship
      ? t('battle.cellShip', { cell: cellName(cell), ship: t(`ship.${ship}`) })
      : t('battle.cellWater', { cell: cellName(cell) });
  };

  return (
    <>
      <div className={styles.stack}>
        <h1 className={styles.screenTitle}>{locked ? t('place.locked') : t('place.title')}</h1>
        <p className={styles.muted} role="status">
          {locked ? t('place.waiting', { name: theirName }) : t('place.hint')}
        </p>
        {(problem || error) && (
          <p className={ui.errorText} role="alert">
            {error ? t(error) : t('place.cantPlace')}
          </p>
        )}
      </div>
      <div className={styles.playLayout}>
        <section className={styles.board} data-testid="placement-board">
          <Board
            ships={ships}
            selectedShip={locked ? null : selected}
            cellLabel={label}
            onCell={locked ? undefined : onCell}
            showOwnShips
          />
        </section>
        <aside className={styles.side}>
          {locked ? (
            committed && <div className={styles.spinner} aria-hidden="true" />
          ) : (
            <>
              <ul className={styles.tray}>
                {SHIPS.map((ship) => (
                  <li key={ship.id}>
                    <button
                      type="button"
                      className={styles.trayShip}
                      aria-pressed={selected === ship.id}
                      onClick={() => setSelected(selected === ship.id ? null : ship.id)}
                    >
                      {t(`ship.${ship.id}`)}
                      <span className={styles.pips} aria-hidden="true">
                        {Array.from({ length: ship.size }, (_, i) => (
                          <i key={i} />
                        ))}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <div className={styles.row}>
                <Button disabled={!selected} onClick={rotate}>
                  ⟳ {t('place.rotate')}
                </Button>
                <Button
                  onClick={() => {
                    playSound('place');
                    setProblem(false);
                    setSelected(null);
                    setDraft(randomFleet(secureRandomInt));
                  }}
                >
                  🎲 {t('place.shuffle')}
                </Button>
              </div>
            </>
          )}
        </aside>
      </div>
      {!locked && (
        <div className={styles.actions}>
          <Button variant="primary" size="large" onClick={() => void commitFleet(draft)}>
            {t('place.ready')}
          </Button>
        </div>
      )}
    </>
  );
}

/** Marks and sunk ships for the shots `attacker` has fired. */
function shotsBy(round: Round, attacker: Seat) {
  const marks = new Map<number, Mark>();
  const sunkShips: DrawnShip[] = [];
  for (const shot of round.shots) {
    if (shot.by !== attacker) continue;
    marks.set(shot.cell, shot.result === 'miss' ? 'miss' : 'hit');
    if (shot.result === 'sunk' && shot.shipId && shot.cells) {
      sunkShips.push({ id: shot.shipId, cells: shot.cells, sunk: true });
    }
  }
  for (const ship of sunkShips) for (const cell of ship.cells) marks.set(cell, 'sunk');
  return { marks, sunkShips };
}

function TurnCard({ round, seat, theirName }: { round: Round; seat: Seat; theirName: string }) {
  const { t } = useTranslation();
  const mine = round.turn === seat;
  const last = round.shots.at(-1);
  const waitingResult = round.turnPhase === 'AWAITING_RESULT';

  let lastLine: string | null = null;
  if (last) {
    const cell = cellName(last.cell);
    const ship = last.shipId ? t(`ship.${last.shipId}`) : '';
    const kind = last.result === 'sunk' ? 'Sunk' : last.result === 'hit' ? 'Hit' : 'Miss';
    lastLine = t(`battle.${last.by === seat ? 'you' : 'they'}${kind}`, { cell, ship, name: theirName });
  }

  return (
    <section
      key={`${round.turn}-${round.shots.length}`}
      className={`${styles.turn} ${mine ? styles.turnMine : ''}`}
      role="status"
      data-testid="turn"
      data-mine={mine}
    >
      <span className={styles.turnLabel}>
        {mine ? t('battle.yourTurn') : t('battle.theirTurn', { name: theirName })}
      </span>
      {last && lastLine && (
        <span className={styles.asked} data-testid="last-shot" data-result={last.result}>
          {lastLine}
          <span className={styles.outcome} data-result={last.result}>
            {t(`battle.${last.result}`)}
          </span>
        </span>
      )}
      <span>
        {mine
          ? waitingResult
            ? t('battle.waitingResult')
            : t('battle.aim')
          : t('battle.theyAim', { name: theirName })}
      </span>
    </section>
  );
}

type View = 'enemy' | 'mine';

/** The two seas. `theirFleet` is only known once the round is over. */
function Seas({
  round,
  seat,
  theirName,
  myFleet,
  theirFleet,
  onFire,
  view,
  onView,
}: {
  round: Round;
  seat: Seat;
  theirName: string;
  myFleet: Fleet;
  theirFleet?: Fleet;
  onFire?: (cell: number) => void;
  view: View;
  onView: (view: View) => void;
}) {
  const { t } = useTranslation();
  const other = opponentOf(seat);
  const mine = useMemo(() => shotsBy(round, other), [round, other]);
  const theirs = useMemo(() => shotsBy(round, seat), [round, seat]);
  const last = round.shots.at(-1);

  const mySunkIds = mine.sunkShips.map((ship) => ship.id);
  const myShips = shipsFromFleet(myFleet, mySunkIds);
  const theirSunkIds = theirs.sunkShips.map((ship) => ship.id);
  const enemyShips = theirFleet ? shipsFromFleet(theirFleet, theirSunkIds) : theirs.sunkShips;
  const canFire = Boolean(onFire) && round.turn === seat && round.turnPhase === 'AWAITING_SHOT';

  const markLabel = (marks: ReadonlyMap<number, Mark>, cell: number, fallback: string) => {
    const mark = marks.get(cell);
    const key = mark === 'sunk' ? 'cellSunk' : mark === 'hit' ? 'cellHit' : mark === 'miss' ? 'cellMiss' : null;
    return key ? t(`battle.${key}`, { cell: cellName(cell) }) : fallback;
  };

  return (
    <>
      <div className={styles.tabs}>
        {(['enemy', 'mine'] as const).map((v) => (
          <button
            key={v}
            type="button"
            className={styles.tab}
            aria-pressed={view === v}
            onClick={() => onView(v)}
          >
            {v === 'enemy' ? t('battle.enemyWaters') : t('battle.yourFleet')}
          </button>
        ))}
      </div>
      <div className={styles.boards} data-view={view}>
        <section className={`${styles.board} ${styles.enemy}`} data-testid="enemy-board">
          <div className={styles.boardTitle}>
            <h2>{theirFleet ? t('finished.theirFleet', { name: theirName }) : t('battle.enemyWaters')}</h2>
          </div>
          <Board
            ships={enemyShips}
            marks={theirs.marks}
            lastCell={last?.by === seat ? last.cell : null}
            cellLabel={(cell) =>
              markLabel(theirs.marks, cell, t('battle.cellUntried', { cell: cellName(cell) }))
            }
            onCell={onFire}
            canPress={(cell) => canFire && !theirs.marks.has(cell)}
          />
        </section>
        <section className={`${styles.board} ${styles.mine}`} data-testid="my-board">
          <div className={styles.boardTitle}>
            <h2>{t('battle.yourFleet')}</h2>
          </div>
          <Board
            ships={myShips}
            marks={mine.marks}
            lastCell={last?.by === other ? last.cell : null}
            showOwnShips
            cellLabel={(cell) => {
              const ship = myShips.find((s) => s.cells.includes(cell));
              const fallback = ship
                ? t('battle.cellShip', { cell: cellName(cell), ship: t(`ship.${ship.id}`) })
                : t('battle.cellWater', { cell: cellName(cell) });
              return markLabel(mine.marks, cell, fallback);
            }}
          />
        </section>
      </div>
    </>
  );
}

function Battle({ state, seat, theirName }: RoomProps) {
  const { privateState, fire } = useGame();
  const round = state.round;
  const myTurn = round?.turn === seat;
  const [view, setView] = useState<View>(myTurn ? 'enemy' : 'mine');

  // On phones, follow the action: aim at enemy waters on your turn, watch your own
  // fleet on theirs. The short delay lets you see where your shot landed first.
  useEffect(() => {
    const timer = setTimeout(() => setView(myTurn ? 'enemy' : 'mine'), 1000);
    return () => clearTimeout(timer);
  }, [myTurn]);

  if (!round || !privateState.fleet) return null;

  return (
    <div className={styles.stack}>
      <TurnCard round={round} seat={seat} theirName={theirName} />
      <Seas
        round={round}
        seat={seat}
        theirName={theirName}
        myFleet={privateState.fleet}
        onFire={fire}
        view={view}
        onView={setView}
      />
    </div>
  );
}

const CONFETTI_COLORS = ['#ffc531', '#ff6b4a', '#19c2a8', '#2274d8', '#ffffff', '#ff8fd0'];

function Confetti() {
  return (
    <div className={styles.confetti} aria-hidden="true">
      {Array.from({ length: 22 }, (_, i) => (
        <i
          key={i}
          style={{
            left: `${(i * 37) % 100}%`,
            background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
            animationDelay: `${(i % 7) * 110}ms`,
          }}
        />
      ))}
    </div>
  );
}

function Finished({ state, seat, theirName }: RoomProps) {
  const { t } = useTranslation();
  const { privateState, verification, rematch } = useGame();
  const [view, setView] = useState<View>('enemy');
  const round = state.round;
  if (!round?.result) return null;

  const other = opponentOf(seat);
  const won = round.result.winner === seat;
  const theirReveal = round.reveals[other];
  const fair =
    verification && verification.roundId === round.id
      ? verification.commitment && verification.answers
      : null;

  return (
    <div className={styles.stack}>
      <div className={styles.result}>
        {won && <Confetti />}
        <span className={styles.resultEmoji} aria-hidden="true">
          {won ? '🏆' : '🌊'}
        </span>
        <h1
          className={`${styles.resultTitle} ${won ? styles.resultWon : ''}`}
          data-testid="result"
          data-won={won}
        >
          {won ? t('finished.youWin') : t('finished.youLose', { name: theirName })}
        </h1>
        <p>{t(won ? 'finished.winText' : 'finished.loseText', { name: theirName })}</p>
        {fair === true && (
          <span className={styles.fair}>
            <span aria-hidden="true">✓</span> {t('finished.verified')}
          </span>
        )}
        {fair === false && (
          <p className={`${styles.fair} ${styles.unfair}`} role="alert">
            {t('finished.notVerified', { name: theirName })}
          </p>
        )}
      </div>

      {round.rematch[other] && !round.rematch[seat] && (
        <p className={styles.banner} role="status">
          {t('finished.rematchOffered', { name: theirName })}
        </p>
      )}
      <div className={styles.actions}>
        <Button variant="primary" size="large" disabled={round.rematch[seat]} onClick={rematch}>
          {round.rematch[seat] ? t('finished.rematchWaiting', { name: theirName }) : t('finished.rematch')}
        </Button>
      </div>

      {privateState.fleet && (
        <Seas
          round={round}
          seat={seat}
          theirName={theirName}
          myFleet={privateState.fleet}
          theirFleet={theirReveal?.fleet}
          view={view}
          onView={setView}
        />
      )}
    </div>
  );
}
