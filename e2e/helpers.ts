import { expect, type BrowserContext, type Page } from '@playwright/test';

/**
 * Selects the dev-only BroadcastChannel transport (two tabs of one browser context).
 * Under playwright.relay.config.ts the same tests run over the real relay instead.
 */
export const LOCAL = process.env.E2E_TRANSPORT === 'relay' ? '' : '?transport=local';

export async function createRoom(page: Page, name = 'Hana'): Promise<{ code: string; inviteUrl: string }> {
  await page.goto(LOCAL);
  await page.getByRole('button', { name: 'Create game' }).click();
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Create room' }).click();
  const code = (await page.getByTestId('room-code').textContent()) ?? '';
  const inviteUrl = await page.getByTestId('invite-url').inputValue();
  return { code, inviteUrl };
}

export async function requestJoin(page: Page, inviteUrl: string, name = 'Gus'): Promise<void> {
  await page.goto(inviteUrl);
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Ask to join' }).click();
}

/** Host creates, guest joins by invitation link, host approves and starts. */
export async function startGame(context: BrowserContext): Promise<{ host: Page; guest: Page; code: string }> {
  const host = await context.newPage();
  const guest = await context.newPage();
  const { code, inviteUrl } = await createRoom(host);
  await requestJoin(guest, inviteUrl);
  await host.getByRole('button', { name: 'Let them in' }).click();
  await expect(guest.getByText("You're in!")).toBeVisible();
  await host.getByRole('button', { name: 'Start game' }).click();
  return { host, guest, code };
}

/** Squares holding the page owner's own ships, read from their own board. */
export async function ownShipCells(page: Page): Promise<number[]> {
  const board = page.getByTestId('placement-board').or(page.getByTestId('my-board')).first();
  const cells = await board.locator('[data-cell][data-ship]').evaluateAll((nodes) =>
    nodes.map((node) => Number(node.getAttribute('data-cell'))),
  );
  return cells.sort((a, b) => a - b);
}

/** Both players accept their fleets. Returns each fleet's squares. */
export async function lockFleets(host: Page, guest: Page) {
  await expect(host.getByRole('button', { name: 'Ready for battle' })).toBeVisible();
  await expect(guest.getByRole('button', { name: 'Ready for battle' })).toBeVisible();
  const hostCells = await ownShipCells(host);
  const guestCells = await ownShipCells(guest);
  await host.getByRole('button', { name: 'Ready for battle' }).click();
  await guest.getByRole('button', { name: 'Ready for battle' }).click();
  await expect(host.getByTestId('turn')).toBeVisible();
  await expect(guest.getByTestId('turn')).toBeVisible();
  return { hostCells, guestCells };
}

export async function isMyTurn(page: Page): Promise<boolean> {
  return (await page.getByTestId('turn').getAttribute('data-mine')) === 'true';
}

/** Fires at one square of enemy waters and waits for the turn to pass (or the round to end). */
export async function fire(page: Page, cell: number): Promise<void> {
  await expect(page.getByTestId('turn')).toHaveAttribute('data-mine', 'true');
  const square = page.getByTestId('enemy-board').locator(`[data-cell="${cell}"]`);
  await square.click();
  await expect(square).toHaveAttribute('data-mark', /miss|hit|sunk/);
}

/**
 * Plays the round to the end: `winner` only ever fires at real ship squares, the other
 * player only ever fires at open water.
 */
export async function playOut(
  winner: Page,
  loser: Page,
  winnerTargets: number[],
  loserFleetOwnCells: number[],
): Promise<void> {
  const water = Array.from({ length: 100 }, (_, i) => i).filter((c) => !loserFleetOwnCells.includes(c));
  const targets = [...winnerTargets];
  while (targets.length) {
    if (await winner.getByTestId('result').isVisible()) break;
    if (await isMyTurn(winner)) {
      await fire(winner, targets.shift()!);
      if (targets.length) await expect(loser.getByTestId('turn')).toHaveAttribute('data-mine', 'true');
    } else {
      await fire(loser, water.shift()!);
      await expect(winner.getByTestId('turn')).toHaveAttribute('data-mine', 'true');
    }
  }
}
