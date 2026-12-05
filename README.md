<div align="center">

<img src="public/art/cover.webp" alt="Sea Battle cover art: a carrier, a frigate and a rescue boat at sea" width="720">

# Sea Battle

**A two-player naval guessing game that runs entirely in the browser.**
Hide five ships, take turns calling squares, sink the other fleet first.

[**Play it**](https://games.onepanfamily.com/sea-battle/) · [How it works](#how-it-works) · [Run it locally](#run-it-locally)

![React 19](https://img.shields.io/badge/React-19-149eca)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6)
![Vite](https://img.shields.io/badge/Vite-8-9135ff)
![Cloudflare Workers](https://img.shields.io/badge/relay-Cloudflare%20Workers-f38020)
![No accounts](https://img.shields.io/badge/accounts-none-2f9e44)

</div>

One player's browser hosts the game; the other joins by QR code, link or room code.
The game runs in the host's browser, and a tiny relay passes messages between the two
players. There is no database and there are no accounts.

Sea Battle is an original take on the classic pencil-and-paper game, with its own name,
fleet and artwork. It is the second of the One Pan Family Games, after
[Who Is Who?](https://github.com/santiago-pan/who-is-who), and shares its architecture.

## Screenshots

| Place your fleet | Battle |
|---|---|
| ![Fleet placement screen](docs/placement.webp) | ![Battle screen with both seas](docs/battle.webp) |

## Features

- **Plays on any network.** A small Cloudflare Worker relays messages between the two
  browsers, so it works on any Wi-Fi or mobile data, including Wi-Fi that keeps devices
  apart. The relay only passes messages along; the game runs in the host's browser.
- **Fair play without a server.** Your fleet never leaves your browser during a round.
  Both players commit to their fleet by hash before the first shot, and each browser
  checks the other's at the end.
- **Quick to start.** You begin with a random legal fleet: press Ready, or tap a ship
  to move it, rotate it, or shuffle everything.
- **Made for phones.** Phones show one sea at a time and follow the action; wider
  screens show both seas.
- **Survives bad connections.** Dropped links reconnect with backoff (straight away when
  the device comes back online), the other player is told within about a minute, and a
  page refresh restores the game.
- **Four languages.** English, Traditional Chinese, Dutch and Spanish.

## How to play

1. One player creates a game and shares the QR code, link or room code.
2. The other asks to join, and the host lets them in.
3. Both place five ships on a 10 × 10 sea: a carrier (5 squares), a frigate (4), a
   patrol cutter (3), a submarine (3) and a rescue boat (2).
4. Take turns firing one shot. You are told miss, hit or sunk.
5. The first to sink the whole enemy fleet wins. Both fleets are then revealed.

## Run it locally

Requires Node.js 22 or newer.

```bash
npm install
```

```bash
npm run dev
```

Then open `http://localhost:5174/sea-battle/`. To play against yourself, open
`http://localhost:5174/sea-battle/?transport=local` in two tabs. That transport links
tabs directly and exists in dev builds only.

| Command | What it does |
|---|---|
| `npm run dev` | Dev server on port 5174 |
| `npm run dev:https` | HTTPS on your LAN, for testing with a phone |
| `npm run check` | Lint, typecheck, unit and component tests |
| `npm run test:e2e` | Playwright with the deterministic local transport |
| `npm run test:e2e:relay` | The same suite over the real relay, run locally from `../relay` |
| `npm run test:e2e:webrtc` | Playwright over real PeerJS/WebRTC (needs internet) |
| `npm run build` | Production build in `dist/` |
| `npm run deploy` | Uploads to S3 and invalidates CloudFront; asks first, needs `.env` |

First time only, for the end-to-end tests: `npx playwright install chromium`.

## How it works

```
src/
  platform/            Shared with Who Is Who (copied): transport, protocol, rooms,
                       reconnection, invitations, design system, i18n, settings
  games/sea-battle/
    engine/            fleet.ts (ships, placement, shot resolution), reducer.ts
                       (state machine), commitment.ts (commit–reveal, verification)
    networking/        Host controller, guest controller, local player, messages
    components/        Board (squares, ships and markers as CSS-grid layers)
    screens/ hooks/ styles/ tests/
e2e/                   Playwright tests
infrastructure/        AWS runbook, distribution helper, bucket policy
scripts/               Artwork generation and optimization, deploy
```

| Decision | Rationale |
|---|---|
| Host-authoritative reducer | The host validates every command against a state machine and publishes the full public state with a revision number. The guest mirrors it. |
| Fleets never leave the browser | Each browser judges the shots fired at its own fleet and reports miss, hit or sunk. The host coordinates turns without knowing where the guest's ships are. |
| Commit, then reveal | Before the first shot each player publishes `SHA-256([roundId, fleet, nonce])`. At the end both reveal, and each browser replays every shot against the revealed fleet. A moved ship or a false "miss" fails the check and the players are warned. |
| Transport behind an interface | The game only sees `Transport`/`Connection`. Production uses the relay (one WebSocket per player); unit tests use an in-memory transport and end-to-end tests use BroadcastChannel or a local relay. A direct PeerJS/WebRTC transport remains for builds without `VITE_RELAY_URL`. |
| A relay instead of direct connections | Direct WebRTC failed on Wi-Fi networks that keep devices apart, and a TURN relay needs a paid service. A Cloudflare Worker with one Durable Object per room ([relay/](https://github.com/santiago-pan/one-pan-games/tree/main/relay) in the one-pan-games repository) works everywhere on the free plan. It only ever sees what the players send each other; fleets stay in each browser until the reveal. |
| Validated protocol | Every message is checked with Zod. Envelopes carry version, room, round, message ID and sequence number; duplicates, stale rounds and malformed messages are rejected. |
| Platform code is copied, not linked | Each game builds and deploys on its own. A third game would be the moment to extract `src/platform` into a shared package. |

### Artwork

The ships, shot markers, water and cover illustration were generated once with the
OpenAI Images API and are shipped as plain WebP files in `public/art/`. The game makes
no AI calls. If an image fails to load, ships fall back to a simple drawn hull.

```bash
node --env-file=.env scripts/generate-art.mjs --all
```

```bash
node scripts/optimize-art.mjs
```

The first command needs `OPENAI_API_KEY` in a local `.env` and costs money on that
account; originals go to `art/raw/`. The second turns them into the files in
`public/art/`.

### Deployment

The game is a static site: an S3 bucket behind CloudFront, served under `/sea-battle/`.
[infrastructure/RUNBOOK.md](infrastructure/RUNBOOK.md) lists the AWS steps. Copy
`.env.example` to `.env` and fill in your own bucket and distribution before running
`npm run deploy`. `.env` is git-ignored.

## Known limits

- **Depends on the relay.** If the Cloudflare Worker is down, no one can start or join
  a game. It runs on the Workers free plan, whose daily limits are far above what
  family play needs. Its address is `VITE_RELAY_URL` in `.env.production`.
- Two players only.
- A browser game cannot be cheat-proof. The commit–reveal check detects a moved ship
  or a false answer after the round; it does not prevent them.

## Author

[santiago-pan](https://github.com/santiago-pan)
