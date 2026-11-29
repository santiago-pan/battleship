import { z } from 'zod';
import { cellSchema, fleetSchema, shipIdSchema } from './fleet';

export const seatSchema = z.enum(['host', 'guest']);
export const displayNameSchema = z.string().trim().min(1).max(20);
export const commitmentSchema = z.string().regex(/^[0-9a-f]{64}$/);
export const nonceSchema = z.string().regex(/^[0-9a-f]{32}$/);

export const PHASES = ['LOBBY', 'PLACEMENT', 'PLAYING', 'ROUND_FINISHED'] as const;
export const TURN_PHASES = ['AWAITING_SHOT', 'AWAITING_RESULT'] as const;
export const SHOT_RESULTS = ['miss', 'hit', 'sunk'] as const;

const playerSchema = z.strictObject({ name: displayNameSchema, connected: z.boolean() });

/** One shot and what it did. `shipId` and `cells` are present exactly when a ship was sunk. */
export const shotSchema = z.strictObject({
  by: seatSchema,
  cell: cellSchema,
  result: z.enum(SHOT_RESULTS),
  shipId: shipIdSchema.optional(),
  cells: z.array(cellSchema).min(2).max(5).optional(),
});

export const revealSchema = z.strictObject({ fleet: fleetSchema, nonce: nonceSchema });

const roundSchema = z.strictObject({
  id: z.string().min(1).max(40),
  number: z.number().int().positive(),
  commitments: z.strictObject({
    host: commitmentSchema.optional(),
    guest: commitmentSchema.optional(),
  }),
  turn: seatSchema,
  turnPhase: z.enum(TURN_PHASES),
  pendingShot: z.strictObject({ by: seatSchema, cell: cellSchema }).nullable(),
  shots: z.array(shotSchema).max(200),
  result: z.strictObject({ winner: seatSchema }).nullable(),
  reveals: z.strictObject({ host: revealSchema.optional(), guest: revealSchema.optional() }),
  rematch: z.strictObject({ host: z.boolean(), guest: z.boolean() }),
});

/** The only game state that ever crosses the network. It never contains a fleet before the reveal. */
export const publicStateSchema = z.strictObject({
  roomId: z.string().min(1).max(16),
  revision: z.number().int().nonnegative(),
  phase: z.enum(PHASES),
  players: z.strictObject({ host: playerSchema, guest: playerSchema.nullable() }),
  round: roundSchema.nullable(),
});
