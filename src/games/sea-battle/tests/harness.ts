import { MemoryNetwork } from '../../../platform/networking/memory-transport';
import type { Connection, Transport } from '../../../platform/networking/transport';
import type { Fleet } from '../engine/fleet';
import type { PublicState, ReduceEnv, Seat } from '../engine/types';
import { ClientController } from '../networking/client-controller';
import { HostController, type HostRandom, type HostSnapshot } from '../networking/host-controller';
import { LocalPlayer } from '../networking/local-player';
import type { ConnectionStatus, SessionListener } from '../networking/messages';

/** Two known fleets. FLEET_A hugs the top rows; FLEET_B stands in columns. */
export const FLEET_A: Fleet = [
  { id: 'flagship', origin: 0, horizontal: true }, // A1–E1
  { id: 'frigate', origin: 10, horizontal: true }, // A2–D2
  { id: 'cutter', origin: 20, horizontal: true }, // A3–C3
  { id: 'sub', origin: 30, horizontal: true }, // A4–C4
  { id: 'dinghy', origin: 40, horizontal: true }, // A5–B5
];
export const FLEET_B: Fleet = [
  { id: 'flagship', origin: 9, horizontal: false }, // J1–J5
  { id: 'frigate', origin: 8, horizontal: false }, // I1–I4
  { id: 'cutter', origin: 7, horizontal: false }, // H1–H3
  { id: 'sub', origin: 6, horizontal: false }, // G1–G3
  { id: 'dinghy', origin: 5, horizontal: false }, // F1–F2
];
export const CELLS_A = [0, 1, 2, 3, 4, 10, 11, 12, 13, 20, 21, 22, 30, 31, 32, 40, 41];
export const CELLS_B = [9, 19, 29, 39, 49, 8, 18, 28, 38, 7, 17, 27, 6, 16, 26, 5, 15];

export function testEnv(firstTurn: Seat = 'host'): ReduceEnv {
  let round = 0;
  return { newRoundId: () => `round-${++round}`, pickFirstTurn: () => firstTurn };
}

export function testRandom(): HostRandom {
  let round = 0;
  let token = 0;
  return {
    roundId: () => `round-${++round}`,
    coinFlip: () => true, // host always starts
    token: () => (++token).toString(16).padStart(32, '0'),
  };
}

/** Wraps a transport so every payload put on the wire is recorded as JSON text. */
export function recording(transport: Transport, wire: string[]): Transport {
  const wrap = (connection: Connection): Connection => ({
    send: (data) => {
      wire.push(JSON.stringify(data));
      connection.send(data);
    },
    close: () => connection.close(),
    isOpen: () => connection.isOpen(),
    onData: (handler) => connection.onData(handler),
    onClose: (handler) => connection.onClose(handler),
  });
  return {
    host: async (code) => {
      const endpoint = await transport.host(code);
      return { ...endpoint, onConnection: (handler) => endpoint.onConnection((c) => handler(wrap(c))) };
    },
    join: async (code) => wrap(await transport.join(code)),
  };
}

export interface Side {
  state: PublicState | null;
  statuses: ConnectionStatus[];
  errors: string[];
  joinRequest: string | null;
  player: LocalPlayer | null;
  listener: SessionListener;
}

type Dispatcher = { dispatch(command: unknown): void } | null;

/** A player's view: mirrors what the UI store does, minus React. */
export function createSide(seat: Seat, session: () => Dispatcher): Side {
  const side: Side = {
    state: null,
    statuses: [],
    errors: [],
    joinRequest: null,
    player: null,
    listener: {
      onState: (state) => {
        side.state = state;
        side.player ??= new LocalPlayer({
          seat,
          send: (command) => session()?.dispatch(command),
          onChange: () => {},
        });
        side.player.onState(state);
      },
      onStatus: (status) => {
        if (status === 'connected') side.player?.resetDuties();
        side.statuses.push(status);
      },
      onJoinRequest: (name) => {
        side.joinRequest = name;
      },
      onError: (code) => side.errors.push(code),
    },
  };
  return side;
}

export const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 5));

export async function createTable() {
  const network = new MemoryNetwork();
  const wire: string[] = [];
  const snapshots: HostSnapshot[] = [];
  const hostSide = createSide('host', () => host as Dispatcher);
  const guestSide = createSide('guest', () => guest as Dispatcher);

  const host: HostController = await HostController.create({
    transport: recording(network.transport(), wire),
    name: 'Hana',
    listener: hostSide.listener,
    onSnapshot: (s) => snapshots.push(s),
    random: testRandom(),
  });

  let resumeToken: string | null = null;
  const guest = new ClientController({
    transport: recording(network.transport(), wire),
    roomCode: host.roomCode,
    name: 'Gus',
    listener: guestSide.listener,
    onResumeToken: (t) => {
      resumeToken = t;
    },
    reconnect: { attempts: 3, baseMs: 1, maxMs: 2 },
  });

  return {
    network,
    wire,
    snapshots,
    host,
    guest,
    hostSide,
    guestSide,
    get resumeToken() {
      return resumeToken;
    },
    /** Guest joins, the host lets them in and starts; both lock their fleets. */
    async toBattle() {
      await guest.connect();
      await flush();
      host.approveJoin();
      await flush();
      host.startGame();
      await flush();
      const roundId = hostSide.state!.round!.id;
      await hostSide.player!.commitFleet(roundId, FLEET_A);
      await guestSide.player!.commitFleet(roundId, FLEET_B);
      for (let i = 0; i < 50 && guestSide.state?.phase !== 'PLAYING'; i++) await flush();
    },
  };
}
