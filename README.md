# Sea Battle — One Pan Family Games

A two-player naval guessing game that runs entirely in the browser: hide five ships on
a 10 × 10 sea, take turns calling squares, sink the other fleet first. One player's
browser hosts; the other joins by QR code, link or room code. No backend, no database,
no accounts.

It is an original take on the classic pencil-and-paper sea-battle game, with its own
name, fleet and artwork. It is the second game on the platform that also runs
[Who Is Who](../who-is-who).

Production URL (after deployment): https://games.onepanfamily.com/sea-battle/

## Commands

```bash
npm install
npm run dev              # http://localhost:5174/sea-battle/
npm run dev:https        # HTTPS on your LAN, for testing with a phone
npm run check            # lint + typecheck + unit and component tests
npm run test:e2e         # Playwright, deterministic local transport
npm run test:e2e:webrtc  # Playwright, real PeerJS/WebRTC (needs internet)
npm run build
npm run deploy           # asks before uploading; needs .env (see .env.example)
```

### Artwork

The ships, shot markers, water and cover illustration were generated with the OpenAI
Images API and are shipped as plain WebP files in `public/art/`. The game itself makes
no AI calls. If an image fails to load, ships fall back to a simple drawn hull.

```bash
node --env-file=../who-is-who/.env scripts/generate-art.mjs --all   # originals -> art/raw/ (costs money)
node --env-file=../who-is-who/.env scripts/generate-art.mjs sub --force --reference art/raw/flagship.png
node scripts/optimize-art.mjs                                        # art/raw/ -> public/art/
```

To play against yourself, open `http://localhost:5174/sea-battle/?transport=local` in
two tabs (dev builds only).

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
```

| Decision | Rationale |
|---|---|
| Fleets never leave the browser | Each browser judges the shots fired at its own fleet and reports miss, hit or sunk. The host coordinates turns without knowing where the guest's ships are. |
| Commit, then reveal | Before the first shot each player publishes `SHA-256([roundId, fleet, nonce])`. At the end both reveal, and each browser replays every shot against the revealed fleet. A moved ship or a false "miss" fails the fair-play check. |
| One shot per turn | Simple and quick to explain. A sunk ship is announced with its name and squares. |
| Start from a random legal fleet | A young player can press "Ready" at once; others tap a ship and tap the water to move it, rotate, or shuffle. |
| Phones show one sea at a time | The view follows the action (enemy waters on your turn, your fleet on theirs) after a one-second pause so you see where a shot landed. Wider screens show both seas. |
| Platform code is copied, not linked | Each game builds and deploys on its own. If a third game arrives, extract `src/platform` into a shared package. |

Rules, recovery (reconnect with backoff, refresh restores from `sessionStorage`),
languages (English, Traditional Chinese, Dutch, Spanish) and the transport abstraction
are the same as in Who Is Who; see its README for the details.

## Known limits

- Signaling depends on the free public PeerJS service, and there is **no relay server**:
  two devices that cannot reach each other directly (seen once on a shared Wi-Fi) will
  fail to connect and are told to try another network.
- Two players only.
- Not yet tried on two physical devices.
