import type { z } from 'zod';
import type { Fleet, ShipId } from './fleet';
import type { PHASES, publicStateSchema, revealSchema, shotSchema, TURN_PHASES } from './validation';

export type Seat = 'host' | 'guest';
export type Phase = (typeof PHASES)[number];
export type TurnPhase = (typeof TURN_PHASES)[number];

export type PublicState = z.infer<typeof publicStateSchema>;
export type Round = NonNullable<PublicState['round']>;
export type Shot = z.infer<typeof shotSchema>;
export type Reveal = z.infer<typeof revealSchema>;

/** Commands a player can issue. The acting seat is attached by the host from the connection. */
export type PlayerCommand =
  | { type: 'FLEET_COMMITMENT'; commitment: string }
  | { type: 'FIRE'; cell: number }
  | { type: 'SHOT_RESULT'; result: 'miss' | 'hit' }
  | { type: 'SHOT_RESULT'; result: 'sunk'; shipId: ShipId; cells: number[] }
  | { type: 'REVEAL_FLEET'; fleet: Fleet; nonce: string }
  | { type: 'REQUEST_REMATCH' };

export type Action =
  | (PlayerCommand & { by: Seat })
  | { type: 'START_GAME'; by: Seat }
  | { type: 'GUEST_JOINED'; name: string }
  | { type: 'GUEST_REMOVED' }
  | { type: 'CONNECTION'; seat: Seat; connected: boolean };

export type RuleError =
  | 'wrong_phase'
  | 'not_your_turn'
  | 'not_allowed'
  | 'invalid_payload'
  | 'not_ready'
  | 'room_full';

export type ReduceResult = { ok: true; state: PublicState } | { ok: false; error: RuleError };

/** Injected sources of non-determinism, so the reducer stays pure. */
export interface ReduceEnv {
  newRoundId(): string;
  pickFirstTurn(): Seat;
}
