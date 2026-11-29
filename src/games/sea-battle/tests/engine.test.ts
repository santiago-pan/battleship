import { describe, expect, it } from 'vitest';
import { createCommitment, randomHex, verifyPlayer } from '../engine/commitment';
import {
  canPlace,
  cellName,
  cellsOf,
  encodeFleet,
  FLEET_CELLS,
  fleetProblem,
  randomFleet,
  resolveShot,
} from '../engine/fleet';
import { createInitialState, reduce, sunkBy } from '../engine/reducer';
import type { Action, PublicState } from '../engine/types';
import { CELLS_A, CELLS_B, FLEET_A, FLEET_B, testEnv } from './harness';

const HASH_A = 'a'.repeat(64);
const HASH_B = 'b'.repeat(64);

function play(state: PublicState, actions: Action[], env = testEnv()): PublicState {
  return actions.reduce((current, action) => {
    const result = reduce(current, action, env);
    if (!result.ok) throw new Error(`${action.type} rejected: ${result.error}`);
    return result.state;
  }, state);
}

function playing(env = testEnv()): PublicState {
  return play(
    createInitialState('ROOM2345', 'Hana'),
    [
      { type: 'GUEST_JOINED', name: 'Gus' },
      { type: 'START_GAME', by: 'host' },
      { type: 'FLEET_COMMITMENT', by: 'host', commitment: HASH_A },
      { type: 'FLEET_COMMITMENT', by: 'guest', commitment: HASH_B },
    ],
    env,
  );
}

/** Host fires at `cell`; the guest (holding FLEET_B) reports the true outcome. */
function hostShot(state: PublicState, cell: number, env = testEnv()): PublicState {
  const hits = state.round!.shots.filter((s) => s.by === 'host' && s.result !== 'miss').map((s) => s.cell);
  return play(
    state,
    [
      { type: 'FIRE', by: 'host', cell },
      { type: 'SHOT_RESULT', by: 'guest', ...resolveShot(FLEET_B, hits, cell) },
    ],
    env,
  );
}
const guestMiss = (state: PublicState, cell: number): PublicState =>
  play(state, [
    { type: 'FIRE', by: 'guest', cell },
    { type: 'SHOT_RESULT', by: 'host', result: 'miss' },
  ]);

describe('fleet rules', () => {
  it('names squares by column letter and row number', () => {
    expect([0, 9, 10, 99].map(cellName)).toEqual(['A1', 'J1', 'A2', 'J10']);
  });

  it('computes ship squares and rejects ships that leave the grid', () => {
    expect(cellsOf({ id: 'cutter', origin: 20, horizontal: true })).toEqual([20, 21, 22]);
    expect(cellsOf({ id: 'cutter', origin: 7, horizontal: false })).toEqual([7, 17, 27]);
    expect(cellsOf({ id: 'flagship', origin: 6, horizontal: true })).toBeNull();
    expect(cellsOf({ id: 'flagship', origin: 60, horizontal: false })).toBeNull();
  });

  it('accepts a legal fleet and explains an illegal one', () => {
    expect(fleetProblem(FLEET_A)).toBeNull();
    expect(fleetProblem(FLEET_A.slice(1))).toMatch(/wrong number/);
    const overlapping = FLEET_A.map((p) => (p.id === 'dinghy' ? { ...p, origin: 0 } : p));
    expect(fleetProblem(overlapping)).toMatch(/overlaps/);
    const duplicate = FLEET_A.map((p) => (p.id === 'dinghy' ? { ...p, id: 'sub' as const } : p));
    expect(fleetProblem(duplicate)).toMatch(/exactly once/);
  });

  it('checks a move against the other ships but not the ship being moved', () => {
    expect(canPlace(FLEET_A, { id: 'dinghy', origin: 41, horizontal: true })).toBe(true);
    expect(canPlace(FLEET_A, { id: 'dinghy', origin: 31, horizontal: true })).toBe(false);
    expect(canPlace(FLEET_A, { id: 'dinghy', origin: 99, horizontal: true })).toBe(false);
  });

  it('generates random fleets that are always legal', () => {
    let seed = 7;
    const random = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
    for (let i = 0; i < 200; i++) {
      const fleet = randomFleet(random);
      expect(fleetProblem(fleet)).toBeNull();
      expect(new Set(fleet.flatMap((p) => cellsOf(p)!)).size).toBe(FLEET_CELLS);
    }
  });

  it('encodes a fleet the same way whatever order the ships are in', () => {
    expect(encodeFleet([...FLEET_A].reverse())).toBe(encodeFleet(FLEET_A));
    expect(encodeFleet(FLEET_A)).not.toBe(encodeFleet(FLEET_B));
  });

  it('resolves misses, hits and the shot that sinks a ship', () => {
    expect(resolveShot(FLEET_A, [], 99)).toEqual({ result: 'miss' });
    expect(resolveShot(FLEET_A, [], 40)).toEqual({ result: 'hit' });
    expect(resolveShot(FLEET_A, [40], 41)).toEqual({ result: 'sunk', shipId: 'dinghy', cells: [40, 41] });
    // Hits on other ships do not sink this one.
    expect(resolveShot(FLEET_A, [0, 1, 2], 41)).toEqual({ result: 'hit' });
  });
});

describe('game reducer', () => {
  it('walks lobby → placement → playing', () => {
    const state = playing();
    expect(state.phase).toBe('PLAYING');
    expect(state.revision).toBe(4);
    expect(state.round).toMatchObject({ number: 1, turn: 'host', turnPhase: 'AWAITING_SHOT', shots: [] });
  });

  it('enforces turns, and one result per shot', () => {
    const state = playing();
    const env = testEnv();
    expect(reduce(state, { type: 'FIRE', by: 'guest', cell: 0 }, env)).toEqual({ ok: false, error: 'not_your_turn' });
    expect(reduce(state, { type: 'SHOT_RESULT', by: 'guest', result: 'miss' }, env)).toEqual({ ok: false, error: 'wrong_phase' });
    const fired = play(state, [{ type: 'FIRE', by: 'host', cell: 0 }]);
    // The shooter cannot judge their own shot, and cannot fire again before the result.
    expect(reduce(fired, { type: 'SHOT_RESULT', by: 'host', result: 'hit' }, env)).toEqual({ ok: false, error: 'not_your_turn' });
    expect(reduce(fired, { type: 'FIRE', by: 'host', cell: 1 }, env)).toEqual({ ok: false, error: 'wrong_phase' });
  });

  it('passes the turn after every shot and refuses a square called twice', () => {
    let state = hostShot(playing(), 0);
    expect(state.round).toMatchObject({ turn: 'guest', turnPhase: 'AWAITING_SHOT', pendingShot: null });
    expect(state.round?.shots).toEqual([{ by: 'host', cell: 0, result: 'miss' }]);
    state = guestMiss(state, 0); // the guest may call the same square on the other sea
    expect(reduce(state, { type: 'FIRE', by: 'host', cell: 0 }, testEnv())).toEqual({ ok: false, error: 'not_allowed' });
    expect(reduce(state, { type: 'FIRE', by: 'host', cell: 100 }, testEnv())).toEqual({ ok: false, error: 'invalid_payload' });
  });

  it('records a sinking with its ship and squares, and rejects implausible ones', () => {
    let state = hostShot(playing(), 5);
    expect(state.round?.shots.at(-1)).toMatchObject({ result: 'hit' });
    state = guestMiss(state, 99);
    const sunk = hostShot(state, 15);
    expect(sunk.round?.shots.at(-1)).toEqual({ by: 'host', cell: 15, result: 'sunk', shipId: 'dinghy', cells: [5, 15] });
    expect(sunkBy(sunk.round!, 'host')).toBe(1);

    const fired = play(state, [{ type: 'FIRE', by: 'host', cell: 15 }]);
    const claim = (shipId: 'dinghy' | 'cutter', cells: number[]): Action => ({ type: 'SHOT_RESULT', by: 'guest', result: 'sunk', shipId, cells });
    // Wrong size, squares that were never hit, and squares that are not in a line.
    expect(reduce(fired, claim('cutter', [5, 15]), testEnv()).ok).toBe(false);
    expect(reduce(fired, claim('dinghy', [15, 25]), testEnv()).ok).toBe(false);
    expect(reduce(fired, claim('dinghy', [15, 6]), testEnv()).ok).toBe(false);
  });

  it('ends the round when the last ship goes down', () => {
    const waters = Array.from({ length: 100 }, (_, i) => i).filter((c) => !CELLS_A.includes(c));
    let state = playing();
    for (const [i, cell] of CELLS_B.entries()) {
      state = hostShot(state, cell);
      if (i < CELLS_B.length - 1) state = guestMiss(state, waters[i]!);
    }
    expect(state.phase).toBe('ROUND_FINISHED');
    expect(state.round?.result).toEqual({ winner: 'host' });
    expect(sunkBy(state.round!, 'host')).toBe(5);
    expect(reduce(state, { type: 'FIRE', by: 'guest', cell: 50 }, testEnv())).toEqual({ ok: false, error: 'wrong_phase' });
  });

  it('accepts one commitment per player and starts a rematch in the same room', () => {
    const env = testEnv();
    const placing = play(createInitialState('ROOM2345', 'Hana'), [
      { type: 'GUEST_JOINED', name: 'Gus' },
      { type: 'START_GAME', by: 'host' },
      { type: 'FLEET_COMMITMENT', by: 'host', commitment: HASH_A },
    ], env);
    expect(reduce(placing, { type: 'FLEET_COMMITMENT', by: 'host', commitment: HASH_B }, env)).toEqual({ ok: false, error: 'not_allowed' });
    expect(reduce(placing, { type: 'FLEET_COMMITMENT', by: 'guest', commitment: 'nope' }, env)).toEqual({ ok: false, error: 'invalid_payload' });

    const finished: PublicState = { ...playing(env), phase: 'ROUND_FINISHED' };
    const next = play(finished, [{ type: 'REQUEST_REMATCH', by: 'guest' }, { type: 'REQUEST_REMATCH', by: 'host' }], env);
    expect(next.phase).toBe('PLACEMENT');
    expect(next.roomId).toBe('ROOM2345');
    expect(next.round).toMatchObject({ number: 2, shots: [], commitments: {} });
    expect(next.round?.id).not.toBe(finished.round?.id);
  });

  it('refuses to reveal an illegal fleet', () => {
    const finished: PublicState = { ...playing(), phase: 'ROUND_FINISHED' };
    const nonce = 'c'.repeat(32);
    const bad = FLEET_A.map((p) => (p.id === 'dinghy' ? { ...p, origin: 0 } : p));
    expect(reduce(finished, { type: 'REVEAL_FLEET', by: 'host', fleet: bad, nonce }, testEnv())).toEqual({ ok: false, error: 'invalid_payload' });
    expect(reduce(finished, { type: 'REVEAL_FLEET', by: 'host', fleet: FLEET_A, nonce }, testEnv()).ok).toBe(true);
  });
});

describe('commitments and verification', () => {
  it('ties a commitment to the round, the fleet and the nonce', async () => {
    const nonce = randomHex(16);
    const commitment = await createCommitment('round-1', FLEET_A, nonce);
    expect(commitment).toMatch(/^[0-9a-f]{64}$/);
    expect(await createCommitment('round-1', [...FLEET_A].reverse(), nonce)).toBe(commitment);
    expect(await createCommitment('round-2', FLEET_A, nonce)).not.toBe(commitment);
    expect(await createCommitment('round-1', FLEET_B, nonce)).not.toBe(commitment);
    expect(await createCommitment('round-1', FLEET_A, randomHex(16))).not.toBe(commitment);
  });

  it('catches a player who lies about a shot or reveals a different fleet', async () => {
    const nonce = randomHex(16);
    let state = hostShot(playing(), 5);
    state = guestMiss(state, 99);
    state = hostShot(state, 15);
    const round = {
      ...state.round!,
      commitments: { ...state.round!.commitments, guest: await createCommitment(state.round!.id, FLEET_B, nonce) },
      reveals: { guest: { fleet: FLEET_B, nonce } },
    };
    expect(await verifyPlayer(round, 'guest')).toEqual({ commitment: true, answers: true });
    expect(await verifyPlayer(round, 'host')).toBeNull();

    const lied = { ...round, shots: round.shots.map((s) => (s.cell === 5 ? { ...s, result: 'miss' as const } : s)) };
    expect(await verifyPlayer(lied, 'guest')).toEqual({ commitment: true, answers: false });

    const moved = { ...round, reveals: { guest: { fleet: FLEET_A, nonce } } };
    expect((await verifyPlayer(moved, 'guest'))?.commitment).toBe(false);
  });
});
