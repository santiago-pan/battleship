import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../../App';
import { initI18n } from '../../../platform/localization/i18n';
import nl from '../../../platform/localization/locales/nl.json';
import { MemoryNetwork } from '../../../platform/networking/memory-transport';
import { useSettings } from '../../../platform/settings/settings-store';
import { Board, shipsFromFleet, type Mark } from '../components/Board';
import { configureGameForTests } from '../hooks/game-store';
import { ClientController } from '../networking/client-controller';
import { CELLS_B, createSide, FLEET_A, FLEET_B } from './harness';

let network: MemoryNetwork;

beforeAll(() => {
  initI18n();
});

beforeEach(() => {
  network = new MemoryNetwork();
  configureGameForTests(async () => network.transport());
  useSettings.setState({ language: 'en', playerName: '', muted: true });
  window.history.replaceState(null, '', '/sea-battle/');
});

const ownCells = (container: HTMLElement) =>
  [...container.querySelectorAll('[data-cell][data-ship]')].map((n) => Number(n.getAttribute('data-cell')));

describe('home, language and join form', () => {
  it('shows the main actions and switches language', async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Sea Battle' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'How to play' }));
    expect(screen.getByRole('heading', { name: 'How to play' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    await user.click(screen.getByRole('button', { name: 'Language: English' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Nederlands' }));
    expect(await screen.findByRole('button', { name: nl.home.create })).toBeInTheDocument();
  });

  it('validates the join form and explains a missing room', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Join game' }));
    await user.click(screen.getByRole('button', { name: 'Ask to join' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Please enter your name.');
    await user.type(screen.getByLabelText('Your name'), 'Gus');
    await user.type(screen.getByLabelText(/Room code/), 'abc');
    await user.click(screen.getByRole('button', { name: 'Ask to join' }));
    expect(screen.getByRole('alert')).toHaveTextContent("doesn't look like a room code");
    await user.clear(screen.getByLabelText(/Room code/));
    await user.type(screen.getByLabelText(/Room code/), 'k7x9 2bqm');
    await user.click(screen.getByRole('button', { name: 'Ask to join' }));
    expect(await screen.findByText(/couldn't find that room/)).toBeInTheDocument();
  });
});

describe('board', () => {
  it('draws ships, names every square and marks shots with more than colour', async () => {
    const onCell = vi.fn();
    const user = userEvent.setup();
    const marks = new Map<number, Mark>([[0, 'hit'], [99, 'miss'], [40, 'sunk'], [41, 'sunk']]);
    const { container } = render(
      <Board
        ships={shipsFromFleet(FLEET_A, ['dinghy'])}
        marks={marks}
        cellLabel={(cell) => `square ${cell}`}
        onCell={onCell}
        canPress={(cell) => !marks.has(cell)}
        showOwnShips
      />,
    );
    expect(screen.getAllByRole('button')).toHaveLength(100);
    expect(ownCells(container)).toHaveLength(17);
    expect(container.querySelectorAll('[data-ship][aria-hidden]')).toHaveLength(5);
    expect(screen.getByRole('button', { name: 'square 0' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'square 0' })).toHaveAttribute('data-mark', 'hit');
    // Hit shows an explosion, miss a splash, sunk squares smoking wreckage.
    expect(container.querySelectorAll('img[src$="explosion.webp"]')).toHaveLength(1);
    expect(container.querySelectorAll('img[src$="splash.webp"]')).toHaveLength(1);
    expect(container.querySelectorAll('img[src$="wreck.webp"]')).toHaveLength(2);
    expect(container.querySelector('img[src$="ships/flagship-h.webp"]')).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'square 55' }));
    expect(onCell).toHaveBeenCalledWith(55);
  });
});

describe('a battle from the host’s screen', () => {
  it('creates a room, admits a guest, places a fleet and fires', async () => {
    const user = userEvent.setup();
    const { container } = render(<App />);

    await user.click(screen.getByRole('button', { name: 'Create game' }));
    await user.type(screen.getByLabelText('Your name'), 'Hana');
    await user.click(screen.getByRole('button', { name: 'Create room' }));
    const roomCode = (await screen.findByTestId('room-code')).textContent!;
    expect(screen.getByRole('button', { name: 'Start game' })).toBeDisabled();

    const guestSide = createSide('guest', () => guest as never);
    const guest = new ClientController({
      transport: network.transport(),
      roomCode,
      name: 'Gus',
      listener: guestSide.listener,
    });
    await guest.connect();
    await user.click(await screen.findByRole('button', { name: 'Let them in' }));
    await user.click(screen.getByRole('button', { name: 'Start game' }));

    // Placement: a legal fleet is already laid out; ships can be picked, rotated, shuffled.
    expect(await screen.findByRole('heading', { name: 'Position your fleet' })).toBeInTheDocument();
    expect(ownCells(container)).toHaveLength(17);
    const rotate = screen.getByRole('button', { name: /Rotate/ });
    expect(rotate).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Flagship' }));
    expect(screen.getByRole('button', { name: 'Flagship' })).toHaveAttribute('aria-pressed', 'true');
    expect(rotate).toBeEnabled();
    await user.click(rotate);
    expect(ownCells(container)).toHaveLength(17);
    await user.click(screen.getByRole('button', { name: /Shuffle/ }));
    expect(ownCells(container)).toHaveLength(17);
    const mine = ownCells(container);

    await user.click(screen.getByRole('button', { name: 'Ready for battle' }));
    expect(await screen.findByRole('heading', { name: 'Fleet locked in' })).toBeInTheDocument();
    expect(screen.getByText('Waiting for Gus to position their fleet…')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Shuffle/ })).toBeNull();
    await guestSide.player!.commitFleet(guestSide.state!.round!.id, FLEET_B);

    // The starting player is random: if the guest goes first, let them fire at water.
    const turn = await screen.findByTestId('turn');
    if (turn.dataset.mine === 'false') {
      const water = Array.from({ length: 100 }, (_, i) => i).find((c) => !mine.includes(c))!;
      guest.dispatch({ type: 'FIRE', cell: water });
    }
    await waitFor(() => expect(screen.getByTestId('turn').dataset.mine).toBe('true'));

    // Fire at a square that holds the guest's flagship (J1), then one that is open water.
    const enemy = within(screen.getByTestId('enemy-board'));
    await user.click(enemy.getByRole('button', { name: 'J1, not fired at yet' }));
    await waitFor(() => expect(enemy.getByRole('button', { name: 'J1, hit' })).toBeDisabled());
    expect(screen.getByTestId('last-shot')).toHaveTextContent('You fired at J1.');
    expect(screen.getByTestId('last-shot')).toHaveAttribute('data-result', 'hit');
    expect(screen.getByTestId('their-afloat')).toHaveTextContent('5 of 5 ships afloat');
    expect(CELLS_B).toContain(9);

    // Now it is the guest's turn: our squares cannot be pressed.
    await waitFor(() => expect(screen.getByTestId('turn').dataset.mine).toBe('false'));
    expect(enemy.getByRole('button', { name: 'A10, not fired at yet' })).toBeDisabled();
  });
});
