import { z } from 'zod';
import { cellSchema, fleetSchema, shipIdSchema } from '../engine/fleet';
import type { PlayerCommand, PublicState, RuleError } from '../engine/types';
import {
  commitmentSchema,
  displayNameSchema,
  nonceSchema,
  publicStateSchema,
} from '../engine/validation';

export const GAME_ID = 'sea-battle';

const resumeTokenSchema = z.string().regex(/^[0-9a-f]{32}$/);

/** In-game commands. A fleet only ever appears in REVEAL_FLEET, after the round is over. */
export const playerCommandSchema = z.union([
  z.strictObject({ type: z.literal('FLEET_COMMITMENT'), commitment: commitmentSchema }),
  z.strictObject({ type: z.literal('FIRE'), cell: cellSchema }),
  z.strictObject({ type: z.literal('SHOT_RESULT'), result: z.enum(['miss', 'hit']) }),
  z.strictObject({
    type: z.literal('SHOT_RESULT'),
    result: z.literal('sunk'),
    shipId: shipIdSchema,
    cells: z.array(cellSchema).min(2).max(5),
  }),
  z.strictObject({ type: z.literal('REVEAL_FLEET'), fleet: fleetSchema, nonce: nonceSchema }),
  z.strictObject({ type: z.literal('REQUEST_REMATCH') }),
]);

export const guestToHostSchema = z.union([
  z.strictObject({ type: z.literal('JOIN_REQUEST'), name: displayNameSchema }),
  z.strictObject({ type: z.literal('RESUME_SESSION'), resumeToken: resumeTokenSchema }),
  z.strictObject({ type: z.literal('STATE_SYNC_REQUEST') }),
  z.strictObject({ type: z.literal('LEAVE') }),
  ...playerCommandSchema.options,
]);

export const JOIN_REJECT_REASONS = ['full', 'declined', 'session-expired'] as const;
export type JoinRejectReason = (typeof JOIN_REJECT_REASONS)[number];

export const hostToGuestSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('JOIN_ACCEPTED'),
    resumeToken: resumeTokenSchema,
    state: publicStateSchema,
  }),
  z.strictObject({ type: z.literal('JOIN_REJECTED'), reason: z.enum(JOIN_REJECT_REASONS) }),
  z.strictObject({ type: z.literal('GAME_STATE_UPDATE'), state: publicStateSchema }),
  z.strictObject({ type: z.literal('ROOM_CLOSED') }),
  z.strictObject({ type: z.literal('ERROR'), code: z.string().max(40) }),
]);

export type GuestToHost = z.infer<typeof guestToHostSchema>;
export type HostToGuest = z.infer<typeof hostToGuestSchema>;

export type ConnectionStatus =
  | 'connecting'
  | 'awaiting-approval'
  | 'connected'
  | 'reconnecting'
  | 'signaling-lost'
  | 'room-not-found'
  | 'rejected-full'
  | 'rejected-declined'
  | 'session-expired'
  | 'host-left'
  | 'failed';

export interface SessionListener {
  onState(state: PublicState): void;
  onStatus(status: ConnectionStatus): void;
  /** Host only: a player is asking to join (null clears the request). */
  onJoinRequest?(name: string | null): void;
  onError?(code: RuleError | string): void;
}

/** What the UI needs from either side of the game, host or guest. */
export interface GameSession {
  readonly seat: 'host' | 'guest';
  readonly roomCode: string;
  dispatch(command: PlayerCommand): void;
  leave(): void;
}

export const HEARTBEAT = { intervalMs: 4000, timeoutMs: 14_000 };
