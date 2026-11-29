import { describe, expect, it, vi } from 'vitest';
import { MemoryNetwork } from '../../../platform/networking/memory-transport';
import { ClientController } from '../networking/client-controller';
import { HostController } from '../networking/host-controller';
import { CELLS_A, CELLS_B, createSide, createTable, flush, testRandom } from './harness';

describe('host and guest sessions', () => {
  it('requires host approval, and turns a third player away', async () => {
    const table = await createTable();
    await table.guest.connect();
    await flush();
    expect(table.hostSide.joinRequest).toBe('Gus');
    expect(table.guestSide.statuses.at(-1)).toBe('awaiting-approval');
    table.host.approveJoin();
    await flush();
    expect(table.guestSide.state?.players.guest).toEqual({ name: 'Gus', connected: true });

    const side = createSide('guest', () => null);
    const third = new ClientController({
      transport: table.network.transport(),
      roomCode: table.host.roomCode,
      name: 'Eve',
      listener: side.listener,
    });
    await third.connect();
    await flush();
    expect(side.statuses.at(-1)).toBe('rejected-full');
  });

  it('plays a whole battle, keeps fleets private, verifies and rematches', async () => {
    const table = await createTable();
    await table.toBattle();
    expect(table.guestSide.state?.phase).toBe('PLAYING');
    const round1 = table.hostSide.state!.round!.id;

    // Host hunts FLEET_B square by square; the guest only finds water.
    const water = Array.from({ length: 100 }, (_, i) => i).filter((c) => !CELLS_A.includes(c));
    for (const [i, cell] of CELLS_B.entries()) {
      table.host.dispatch({ type: 'FIRE', cell });
      await flush();
      if (i === 0) {
        // Each browser judged the shot fired at its own fleet.
        expect(table.hostSide.state?.round?.shots.at(-1)).toMatchObject({ by: 'host', cell, result: 'hit' });
        // Nothing but hashes and outcomes has crossed the wire so far.
        const sent = table.wire.join('\n');
        expect(sent).not.toContain('"fleet"');
        expect(sent).not.toContain('"origin"');
        expect(sent).not.toContain(table.guestSide.player!.private.nonce!);
      }
      if (i < CELLS_B.length - 1) {
        table.guest.dispatch({ type: 'FIRE', cell: water[i]! });
        await flush();
      }
    }

    const finished = table.guestSide.state!;
    expect(finished.phase).toBe('ROUND_FINISHED');
    expect(finished.round?.result).toEqual({ winner: 'host' });
    expect(finished.round?.shots.filter((s) => s.result === 'sunk').map((s) => s.shipId)).toEqual([
      'flagship', 'frigate', 'cutter', 'sub', 'dinghy',
    ]);
    // Both fleets were revealed, and both ends hold identical state.
    expect(finished.round?.reveals.host?.fleet).toHaveLength(5);
    expect(finished.round?.reveals.guest?.fleet).toHaveLength(5);
    expect(table.hostSide.state).toEqual(finished);

    table.guest.dispatch({ type: 'REQUEST_REMATCH' });
    table.host.dispatch({ type: 'REQUEST_REMATCH' });
    await flush();
    expect(table.guestSide.state?.phase).toBe('PLACEMENT');
    expect(table.guestSide.state?.round?.id).not.toBe(round1);
    expect(table.guestSide.player!.private.fleet).toBeNull();
  });

  it('refuses out-of-turn shots from the guest and resynchronizes them', async () => {
    const table = await createTable();
    await table.toBattle();
    const before = table.hostSide.state;
    table.guest.dispatch({ type: 'FIRE', cell: 3 });
    await flush();
    expect(table.guestSide.errors).toContain('not_your_turn');
    expect(table.hostSide.state).toBe(before);
  });

  it('reconnects a dropped guest with its resume token and keeps the battle going', async () => {
    const table = await createTable();
    await table.toBattle();
    table.network.links.at(-1)!.host.close(); // the network drops
    await vi.waitFor(() => expect(table.guestSide.statuses).toContain('reconnecting'));
    await vi.waitFor(() => expect(table.guestSide.statuses.at(-1)).toBe('connected'));
    expect(table.hostSide.state?.players.guest?.connected).toBe(true);

    table.host.dispatch({ type: 'FIRE', cell: 9 });
    await flush();
    expect(table.guestSide.state?.round?.shots).toHaveLength(1);
  });

  it('restores the host after a page refresh, and rejects a wrong resume token', async () => {
    const table = await createTable();
    await table.toBattle();
    const snapshot = table.snapshots.at(-1)!;

    const network2 = new MemoryNetwork();
    const hostSide = createSide('host', () => restored as never);
    const restored: HostController = await HostController.restore({
      transport: network2.transport(),
      snapshot,
      listener: hostSide.listener,
      random: testRandom(),
    });
    expect(hostSide.state?.phase).toBe('PLAYING');
    expect(hostSide.state?.players.guest?.connected).toBe(false);

    const intruderSide = createSide('guest', () => null);
    const intruder = new ClientController({
      transport: network2.transport(),
      roomCode: restored.roomCode,
      name: 'Eve',
      resumeToken: 'f'.repeat(32),
      listener: intruderSide.listener,
    });
    await intruder.connect();
    await flush();
    expect(intruderSide.statuses.at(-1)).toBe('session-expired');

    const guestSide = createSide('guest', () => null);
    const guest = new ClientController({
      transport: network2.transport(),
      roomCode: restored.roomCode,
      name: 'Gus',
      resumeToken: snapshot.guestToken,
      listener: guestSide.listener,
    });
    await guest.connect();
    await flush();
    expect(guestSide.statuses.at(-1)).toBe('connected');
    expect(hostSide.state?.players.guest?.connected).toBe(true);
  });

  it('tells the guest when the host leaves', async () => {
    const table = await createTable();
    await table.toBattle();
    table.host.leave();
    await flush();
    expect(table.guestSide.statuses.at(-1)).toBe('host-left');
  });
});
