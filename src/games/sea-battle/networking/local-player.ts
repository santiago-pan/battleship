import { createCommitment, randomHex } from '../engine/commitment';
import { fleetProblem, resolveShot, type Fleet } from '../engine/fleet';
import type { PlayerCommand, PublicState, Seat } from '../engine/types';

/**
 * Private state: lives only in this browser (and its sessionStorage). The fleet and
 * nonce are never sent to the opponent until the round is over.
 */
export interface PrivateState {
  roundId: string | null;
  fleet: Fleet | null;
  nonce: string | null;
  commitment: string | null;
}

export const EMPTY_PRIVATE: PrivateState = {
  roundId: null,
  fleet: null,
  nonce: null,
  commitment: null,
};

interface LocalPlayerOptions {
  seat: Seat;
  send: (command: PlayerCommand) => void;
  onChange: (state: PrivateState) => void;
  initial?: PrivateState;
}

/**
 * The local player's half of the protocol. Holds the fleet and performs the duties only
 * this browser can perform: judging the shots fired at it and revealing at the end.
 */
export class LocalPlayer {
  private state: PrivateState;
  /** Duties already performed, so a repeated state update does not repeat them. */
  private done = new Set<string>();

  constructor(private readonly options: LocalPlayerOptions) {
    this.state = options.initial ?? EMPTY_PRIVATE;
  }

  get private(): PrivateState {
    return this.state;
  }

  /** After a reconnect, earlier sends may have been lost: allow every duty to run again. */
  resetDuties(): void {
    this.done.clear();
  }

  /** Locks in a fleet for the round and publishes only its commitment. */
  async commitFleet(roundId: string, fleet: Fleet): Promise<void> {
    if (this.state.roundId !== roundId || this.state.fleet) return;
    if (fleetProblem(fleet)) return;
    const nonce = randomHex(16);
    const commitment = await createCommitment(roundId, fleet, nonce);
    if (this.state.roundId !== roundId || this.state.fleet) return;
    this.update({ fleet, nonce, commitment });
    this.once(`commit:${roundId}`, { type: 'FLEET_COMMITMENT', commitment });
  }

  /** React to a new public state from the host. */
  onState(state: PublicState): void {
    const round = state.round;
    const { seat } = this.options;

    if ((round?.id ?? null) !== this.state.roundId) {
      this.done.clear();
      this.state = { ...EMPTY_PRIVATE, roundId: round?.id ?? null };
      this.options.onChange(this.state);
    }
    if (!round) return;

    const { fleet, nonce, commitment } = this.state;

    if (state.phase === 'PLACEMENT' && commitment && !round.commitments[seat]) {
      this.once(`commit:${round.id}`, { type: 'FLEET_COMMITMENT', commitment });
    }

    const pending = round.pendingShot;
    if (
      state.phase === 'PLAYING' &&
      round.turnPhase === 'AWAITING_RESULT' &&
      pending &&
      pending.by !== seat &&
      fleet
    ) {
      const alreadyHit = round.shots
        .filter((shot) => shot.by !== seat && shot.result !== 'miss')
        .map((shot) => shot.cell);
      const outcome = resolveShot(fleet, alreadyHit, pending.cell);
      this.once(`judge:${round.id}:${round.shots.length}`, { type: 'SHOT_RESULT', ...outcome });
    }

    if (state.phase === 'ROUND_FINISHED' && fleet && nonce && !round.reveals[seat]) {
      this.once(`reveal:${round.id}`, { type: 'REVEAL_FLEET', fleet, nonce });
    }
  }

  private once(key: string, command: PlayerCommand): void {
    if (this.done.has(key)) return;
    this.done.add(key);
    this.options.send(command);
  }

  private update(patch: Partial<PrivateState>): void {
    this.state = { ...this.state, ...patch };
    this.options.onChange(this.state);
  }
}
