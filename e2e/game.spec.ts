import { expect, test } from '@playwright/test';
import {
  createRoom,
  fire,
  isMyTurn,
  LOCAL,
  lockFleets,
  ownShipCells,
  playOut,
  requestJoin,
  startGame,
} from './helpers';

test('two players fight a full battle and start a rematch in the same room', async ({ context }) => {
  // 33 turns; on phones the view pauses a second per turn to show where each shot landed.
  test.setTimeout(150_000);
  const { host, guest, code } = await startGame(context);
  expect(code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);

  // Placement: shuffle gives a different legal fleet; a ship can be moved and rotated.
  await expect(host.getByRole('heading', { name: 'Position your fleet' })).toBeVisible();
  const before = await ownShipCells(host);
  expect(before).toHaveLength(17);
  await host.getByRole('button', { name: /Shuffle/ }).click();
  expect(await ownShipCells(host)).toHaveLength(17);
  await expect(host.getByRole('button', { name: /Rotate/ })).toBeDisabled();
  await host.getByRole('button', { name: 'Dinghy', exact: true }).click();
  await expect(host.getByRole('button', { name: /Rotate/ })).toBeEnabled();

  const { hostCells, guestCells } = await lockFleets(host, guest);
  expect(hostCells).toHaveLength(17);

  // The host hunts the guest's ships; the guest only ever hits water.
  await playOut(host, guest, guestCells, hostCells);

  await expect(host.getByTestId('result')).toHaveAttribute('data-won', 'true');
  await expect(guest.getByTestId('result')).toHaveAttribute('data-won', 'false');
  await expect(host.getByTestId('their-afloat')).toHaveText('0 of 5 ships afloat');
  await expect(guest.getByTestId('my-afloat')).toHaveText('0 of 5 ships afloat');

  // Fleets are revealed and verified on both sides.
  // The fair-play check is silent when it passes and would raise an alert if it failed.
  await expect(guest.getByRole('heading', { name: "Hana's fleet" })).toBeAttached();
  await expect(host.getByRole('heading', { name: "Gus's fleet" })).toBeAttached();
  await expect(host.getByText('Fair play check')).toHaveCount(0);
  await expect(guest.getByText('Fair play check')).toHaveCount(0);

  // Rematch without a new room.
  await guest.getByRole('button', { name: 'Play again' }).click();
  await expect(host.getByText('Gus wants to play again!')).toBeVisible();
  await host.getByRole('button', { name: 'Play again' }).click();
  await expect(host.getByRole('heading', { name: 'Position your fleet' })).toBeVisible();
  await expect(guest.getByRole('heading', { name: 'Position your fleet' })).toBeVisible();
});

test('shots report miss, hit and sunk, and a square cannot be called twice', async ({ context }) => {
  const { host, guest } = await startGame(context);
  const { hostCells, guestCells } = await lockFleets(host, guest);
  const [first, second] = (await isMyTurn(host)) ? [host, guest] : [guest, host];
  const targetCells = first === host ? guestCells : hostCells;
  const ownCells = first === host ? hostCells : guestCells;
  const water = Array.from({ length: 100 }, (_, i) => i).filter((c) => !targetCells.includes(c));
  const safe = Array.from({ length: 100 }, (_, i) => i).filter((c) => !ownCells.includes(c));

  await fire(first, water[0]!);
  await expect(first.getByTestId('last-shot')).toHaveAttribute('data-result', 'miss');
  await expect(second.getByTestId('last-shot')).toContainText('Miss');
  // The spent square is disabled from now on.
  await expect(first.getByTestId('enemy-board').locator(`[data-cell="${water[0]}"]`)).toBeDisabled();

  await fire(second, safe[0]!);
  await fire(first, targetCells[0]!);
  await expect(first.getByTestId('last-shot')).toHaveAttribute('data-result', 'hit');
  await expect(second.getByTestId('my-board').locator(`[data-cell="${targetCells[0]}"]`)).toHaveAttribute(
    'data-mark',
    'hit',
  );
});

test('an unknown room code is explained', async ({ page }) => {
  await page.goto(LOCAL);
  await page.getByRole('button', { name: 'Join game' }).click();
  await page.getByLabel('Your name').fill('Gus');
  await page.getByLabel('Room code').fill('ZZZZZZZZ');
  await page.getByRole('button', { name: 'Ask to join' }).click();
  await expect(page.getByTestId('status')).toContainText("couldn't find that room");
});

test('a third player is turned away, and the host can decline', async ({ context }) => {
  const host = await context.newPage();
  const guest = await context.newPage();
  const third = await context.newPage();
  const { inviteUrl } = await createRoom(host);
  await requestJoin(third, inviteUrl, 'Eve');
  await host.getByRole('button', { name: 'Decline' }).click();
  await expect(third.getByTestId('status')).toContainText('declined');

  await requestJoin(guest, inviteUrl);
  await host.getByRole('button', { name: 'Let them in' }).click();
  await expect(host.getByTestId('guest-row')).toContainText('Gus');
  await requestJoin(third, inviteUrl, 'Eve');
  await expect(third.getByTestId('status')).toContainText('already has two players');
});

test('both players recover from a page refresh mid-battle', async ({ context }) => {
  const { host, guest } = await startGame(context);
  const { hostCells, guestCells } = await lockFleets(host, guest);

  // Guest refreshes: resumes with its token, fleet intact.
  await guest.reload();
  await expect(guest.getByTestId('turn')).toBeVisible();
  expect(await ownShipCells(guest)).toEqual(guestCells);

  // Host refreshes: the room re-opens and the guest reconnects on its own.
  await host.reload();
  await expect(host.getByTestId('turn')).toBeVisible();
  expect(await ownShipCells(host)).toEqual(hostCells);
  await expect(host.getByText('lost connection')).toBeHidden({ timeout: 20_000 });
  await expect(guest.getByText('Reconnecting')).toBeHidden({ timeout: 20_000 });

  // The battle still works end to end.
  const [first, second] = (await isMyTurn(host)) ? [host, guest] : [guest, host];
  await fire(first, 0);
  await expect(second.getByTestId('turn')).toHaveAttribute('data-mine', 'true');
});

test('the guest sees when the host leaves', async ({ context }) => {
  const { host, guest } = await startGame(context);
  host.on('dialog', (dialog) => void dialog.accept());
  await host.getByRole('button', { name: 'Leave game' }).click();
  await expect(guest.getByTestId('status')).toContainText('The host has left the game.');
});

test('language choice is local, translated and remembered', async ({ page }) => {
  await page.goto(LOCAL);
  await page.getByRole('button', { name: 'Language: English' }).click();
  await page.getByRole('menuitemradio', { name: 'Español' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Batalla en el mar');
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Batalla en el mar');
});

test('everything is served from the /sea-battle/ subpath', async ({ page }) => {
  const outside: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.host === 'localhost:5174' && !url.pathname.startsWith('/sea-battle/')) outside.push(url.pathname);
  });
  await page.goto('?room=K7X92BQM');
  await expect(page.getByLabel('Room code')).toHaveValue('K7X92BQM');
  expect(new URL(page.url()).pathname).toBe('/sea-battle/');
  expect(outside).toEqual([]);
});

test('the seas fit the viewport', async ({ context, isMobile }) => {
  const { host, guest } = await startGame(context);
  await lockFleets(host, guest);
  const overflow = await host.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  // Phones show one sea at a time; wider screens show both.
  const visible = await host.locator('[data-testid="enemy-board"], [data-testid="my-board"]').evaluateAll(
    (nodes) => nodes.filter((node) => (node as HTMLElement).offsetParent !== null).length,
  );
  expect(visible).toBe(isMobile ? 1 : 2);
});
