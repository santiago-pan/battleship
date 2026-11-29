import { encodeFleet, fleetProblem, resolveShot, type Fleet } from './fleet';
import type { Round, Seat } from './types';

/**
 * Commit–reveal for fleets (Web Crypto).
 *
 *   commitment = SHA-256(JSON.stringify([roundId, encodeFleet(fleet), nonce]))
 *
 * Each player publishes the commitment before the first shot and keeps the fleet and
 * nonce private until the round is over. This discourages moving ships mid-game; it
 * does not make a browser game cheat-proof.
 */

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function randomHex(byteLength = 16): string {
  return toHex(crypto.getRandomValues(new Uint8Array(byteLength)));
}

export async function createCommitment(roundId: string, fleet: Fleet, nonce: string): Promise<string> {
  if (!crypto.subtle) {
    throw new Error('Web Crypto is unavailable. Open the game over HTTPS or on localhost.');
  }
  const encoded = new TextEncoder().encode(JSON.stringify([roundId, encodeFleet(fleet), nonce]));
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoded)));
}

export interface Verification {
  /** The revealed fleet and nonce hash to the commitment made before the first shot. */
  commitment: boolean;
  /** Every reported miss, hit and sinking agrees with the revealed fleet. */
  answers: boolean;
}

/**
 * Checks how `seat` judged the shots fired at them against the fleet they revealed.
 * Returns null while that player has not revealed yet.
 */
export async function verifyPlayer(round: Round, seat: Seat): Promise<Verification | null> {
  const reveal = round.reveals[seat];
  const commitment = round.commitments[seat];
  if (!reveal || !commitment) return null;
  if (fleetProblem(reveal.fleet)) return { commitment: false, answers: false };

  const hits: number[] = [];
  let answers = true;
  for (const shot of round.shots) {
    if (shot.by === seat) continue;
    const truth = resolveShot(reveal.fleet, hits, shot.cell);
    if (truth.result !== shot.result) answers = false;
    if (truth.result === 'sunk' && shot.shipId !== truth.shipId) answers = false;
    if (truth.result !== 'miss') hits.push(shot.cell);
  }

  return {
    commitment: (await createCommitment(round.id, reveal.fleet, reveal.nonce)) === commitment,
    answers,
  };
}
