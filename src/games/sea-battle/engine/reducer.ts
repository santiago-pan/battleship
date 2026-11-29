import { cellsOf, fleetProblem, rowOf, colOf, shipSize, SHIPS } from './fleet';
import type {
  Action,
  Phase,
  PublicState,
  ReduceEnv,
  ReduceResult,
  Round,
  RuleError,
  Seat,
  TurnPhase,
} from './types';
import { commitmentSchema, displayNameSchema, nonceSchema } from './validation';

export function opponentOf(seat: Seat): Seat {
  return seat === 'host' ? 'guest' : 'host';
}

export function createInitialState(roomId: string, hostName: string): PublicState {
  return {
    roomId,
    revision: 0,
    phase: 'LOBBY',
    players: { host: { name: hostName, connected: true }, guest: null },
    round: null,
  };
}

function newRound(number: number, env: ReduceEnv): Round {
  return {
    id: env.newRoundId(),
    number,
    commitments: {},
    turn: env.pickFirstTurn(),
    turnPhase: 'AWAITING_SHOT',
    pendingShot: null,
    shots: [],
    result: null,
    reveals: {},
    rematch: { host: false, guest: false },
  };
}

/** Ships `seat` has sunk so far. */
export function sunkBy(round: Round, seat: Seat): number {
  return round.shots.filter((shot) => shot.by === seat && shot.result === 'sunk').length;
}

type Actor = 'active' | 'responder' | 'either' | 'host';
interface Rule {
  phase: Phase;
  turnPhase?: TurnPhase;
  actor: Actor;
}

/**
 * The state machine:
 *
 *   LOBBY → PLACEMENT → PLAYING → ROUND_FINISHED → (both ask for a rematch) PLACEMENT
 *
 * Within PLAYING, one shot per turn:
 *   AWAITING_SHOT → (FIRE) AWAITING_RESULT → (SHOT_RESULT) other player's AWAITING_SHOT
 */
const RULES: Partial<Record<Action['type'], Rule>> = {
  START_GAME: { phase: 'LOBBY', actor: 'host' },
  FLEET_COMMITMENT: { phase: 'PLACEMENT', actor: 'either' },
  FIRE: { phase: 'PLAYING', turnPhase: 'AWAITING_SHOT', actor: 'active' },
  SHOT_RESULT: { phase: 'PLAYING', turnPhase: 'AWAITING_RESULT', actor: 'responder' },
  REVEAL_FLEET: { phase: 'ROUND_FINISHED', actor: 'either' },
  REQUEST_REMATCH: { phase: 'ROUND_FINISHED', actor: 'either' },
};

export function guard(state: PublicState, type: Action['type'], seat: Seat): RuleError | null {
  const rule = RULES[type];
  if (!rule) return null;
  if (state.phase !== rule.phase) return 'wrong_phase';
  if (rule.actor === 'host') return seat === 'host' ? null : 'not_allowed';
  if (rule.phase !== 'PLAYING') return null;
  const round = state.round;
  if (!round) return 'wrong_phase';
  if (rule.turnPhase && round.turnPhase !== rule.turnPhase) return 'wrong_phase';
  if (rule.actor === 'active' && round.turn !== seat) return 'not_your_turn';
  if (rule.actor === 'responder' && round.turn === seat) return 'not_your_turn';
  return null;
}

/** A claimed sunk ship must at least be a straight run of the attacker's own hits. */
function plausibleSinking(round: Round, attacker: Seat, cell: number, cells: number[], size: number) {
  if (cells.length !== size || !cells.includes(cell) || new Set(cells).size !== size) return false;
  const sorted = [...cells].sort((a, b) => a - b);
  const sameRow = sorted.every((c) => rowOf(c) === rowOf(sorted[0]!));
  const sameCol = sorted.every((c) => colOf(c) === colOf(sorted[0]!));
  const step = sameRow ? 1 : sameCol ? 10 : 0;
  if (!step || !sorted.every((c, i) => i === 0 || c - sorted[i - 1]! === step)) return false;
  const hits = new Set(
    round.shots.filter((s) => s.by === attacker && s.result !== 'miss').map((s) => s.cell),
  );
  return cells.every((c) => c === cell || hits.has(c));
}

/**
 * Deterministic, authoritative reducer. Runs only on the host. It never sees a fleet
 * before the reveal: each browser judges the shots fired at its own fleet and reports
 * the outcome, and both players check those reports once the fleets are revealed.
 */
export function reduce(state: PublicState, action: Action, env: ReduceEnv): ReduceResult {
  const next = apply(state, action, env);
  if ('error' in next) return { ok: false, error: next.error };
  return { ok: true, state: { ...next, revision: state.revision + 1 } };
}

function apply(
  state: PublicState,
  action: Action,
  env: ReduceEnv,
): PublicState | { error: RuleError } {
  if ('by' in action) {
    const error = guard(state, action.type, action.by);
    if (error) return { error };
  }
  const round = state.round;
  const withRound = (patch: Partial<Round>, extra: Partial<PublicState> = {}): PublicState => ({
    ...state,
    ...extra,
    round: { ...(round as Round), ...patch },
  });

  switch (action.type) {
    case 'GUEST_JOINED': {
      if (state.players.guest && state.phase !== 'LOBBY') return { error: 'room_full' };
      const name = displayNameSchema.safeParse(action.name);
      if (!name.success) return { error: 'invalid_payload' };
      return {
        ...state,
        players: { ...state.players, guest: { name: name.data, connected: true } },
      };
    }

    case 'GUEST_REMOVED':
      return { ...state, phase: 'LOBBY', round: null, players: { ...state.players, guest: null } };

    case 'CONNECTION': {
      const player = state.players[action.seat];
      if (!player || player.connected === action.connected) return { error: 'not_allowed' };
      return {
        ...state,
        players: { ...state.players, [action.seat]: { ...player, connected: action.connected } },
      };
    }

    case 'START_GAME':
      if (!state.players.guest?.connected) return { error: 'not_ready' };
      return { ...state, phase: 'PLACEMENT', round: newRound(1, env) };

    case 'FLEET_COMMITMENT': {
      if (!round || round.commitments[action.by]) return { error: 'not_allowed' };
      if (!commitmentSchema.safeParse(action.commitment).success) {
        return { error: 'invalid_payload' };
      }
      const commitments = { ...round.commitments, [action.by]: action.commitment };
      const bothReady = Boolean(commitments.host && commitments.guest);
      return withRound({ commitments }, bothReady ? { phase: 'PLAYING' } : {});
    }

    case 'FIRE': {
      if (!round) return { error: 'wrong_phase' };
      if (!Number.isInteger(action.cell) || action.cell < 0 || action.cell > 99) {
        return { error: 'invalid_payload' };
      }
      // Each square can be called once per player.
      if (round.shots.some((s) => s.by === action.by && s.cell === action.cell)) {
        return { error: 'not_allowed' };
      }
      return withRound({
        turnPhase: 'AWAITING_RESULT',
        pendingShot: { by: action.by, cell: action.cell },
      });
    }

    case 'SHOT_RESULT': {
      const pending = round?.pendingShot;
      if (!round || !pending) return { error: 'wrong_phase' };
      const attacker = pending.by;
      let shot: Round['shots'][number] = { by: attacker, cell: pending.cell, result: action.result };

      if (action.result === 'sunk') {
        const alreadySunk = round.shots.some((s) => s.by === attacker && s.shipId === action.shipId);
        const size = shipSize(action.shipId);
        if (alreadySunk || !plausibleSinking(round, attacker, pending.cell, action.cells, size)) {
          return { error: 'invalid_payload' };
        }
        shot = { ...shot, shipId: action.shipId, cells: [...action.cells].sort((a, b) => a - b) };
      }

      const shots = [...round.shots, shot];
      const allSunk = shots.filter((s) => s.by === attacker && s.result === 'sunk').length === SHIPS.length;
      if (allSunk) {
        return withRound(
          { shots, pendingShot: null, result: { winner: attacker } },
          { phase: 'ROUND_FINISHED' },
        );
      }
      return withRound({
        shots,
        pendingShot: null,
        turn: opponentOf(attacker),
        turnPhase: 'AWAITING_SHOT',
      });
    }

    case 'REVEAL_FLEET': {
      if (!round || round.reveals[action.by]) return { error: 'not_allowed' };
      const legal =
        fleetProblem(action.fleet) === null &&
        action.fleet.every((p) => cellsOf(p) !== null) &&
        nonceSchema.safeParse(action.nonce).success;
      if (!legal) return { error: 'invalid_payload' };
      return withRound({
        reveals: { ...round.reveals, [action.by]: { fleet: action.fleet, nonce: action.nonce } },
      });
    }

    case 'REQUEST_REMATCH': {
      if (!round || round.rematch[action.by]) return { error: 'not_allowed' };
      const rematch = { ...round.rematch, [action.by]: true };
      if (rematch.host && rematch.guest) {
        return { ...state, phase: 'PLACEMENT', round: newRound(round.number + 1, env) };
      }
      return withRound({ rematch });
    }
  }
}
