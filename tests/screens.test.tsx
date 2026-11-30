import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import '@/i18n';

jest.mock('react-native-safe-area-context', () =>
  require('react-native-safe-area-context/jest/mock').default,
);

const mockReplace = jest.fn();
const mockRouter = { replace: mockReplace, push: jest.fn(), back: jest.fn() };
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => ({ id: 'room1' }),
}));

jest.mock('@/lib/api', () => ({
  api: {
    createRoom: jest.fn(),
    joinRoom: jest.fn(),
    startGame: jest.fn(),
    submitCard: jest.fn(),
    pickWinner: jest.fn(),
    nextRound: jest.fn(),
    endGame: jest.fn(),
    leaveRoom: jest.fn(),
  },
}));
jest.mock('@/lib/useRoom', () => ({ useRoom: jest.fn() }));
jest.mock('@/lib/useQuestion', () => ({ useQuestion: jest.fn() }));

import { api } from '@/lib/api';
import { useRoom } from '@/lib/useRoom';
import { useQuestion } from '@/lib/useQuestion';
import Home from '../app/index';
import Lobby from '../app/room/[id]/lobby';
import Round from '../app/room/[id]/round';
import Results from '../app/room/[id]/results';
import { Card, PlayerRow } from '@/components/Card';
import i18n, { t } from '@/i18n';

const mockedApi = api as jest.Mocked<typeof api>;
const mockUseRoom = useRoom as jest.Mock;
const mockUseQuestion = useQuestion as jest.Mock;

const baseRoom = {
  id: 'room1',
  code: 'ABCD',
  language: 'en',
  host_id: 'p1',
  status: 'lobby',
  phase: null,
  round_no: 0,
  max_rounds: 10,
  boss_id: null,
  question_id: null,
  paused: false,
  submitted_count: 0,
  round_winner_id: null,
  last_activity: '',
  created_at: '',
};

const mkPlayer = (id: string, name: string, seat: number, score = 0) => ({
  id,
  room_id: 'room1',
  name,
  score,
  seat,
  last_seen: '',
  joined_at: '',
});

const P1 = mkPlayer('p1', 'Alice', 0);
const P2 = mkPlayer('p2', 'Bobby', 1);
const P3 = mkPlayer('p3', 'Carla', 2);

function setRoom(overrides: Record<string, unknown> = {}) {
  const state = {
    room: { ...baseRoom, ...(overrides.room as object) },
    players: [P1, P2, P3],
    hand: [] as { cardId: string; text: string }[],
    submissions: [] as unknown[],
    me: P1,
    loading: false,
    error: null,
    ...overrides,
  };
  state.room = { ...baseRoom, ...(overrides.room as object) };
  mockUseRoom.mockReturnValue(state);
  return state;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockUseQuestion.mockReturnValue('What is the best excuse for being late?');
});

describe('Home', () => {
  it('joins with the normalized code', async () => {
    mockedApi.joinRoom.mockResolvedValue({ roomId: 'r9' });
    await render(<Home />);
    await fireEvent.changeText(screen.getByPlaceholderText(t('home.name_placeholder')), 'Maria');
    await fireEvent.changeText(screen.getByPlaceholderText(t('home.code_placeholder')), ' ab cd ');
    await fireEvent.press(screen.getByTestId('join-button'));
    await waitFor(() => expect(mockedApi.joinRoom).toHaveBeenCalledWith('ABCD', 'Maria'));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/room/r9/lobby'));
  });

  it('creates a room with chosen language and round count (default 10)', async () => {
    mockedApi.createRoom.mockResolvedValue({ code: 'WXYZ', roomId: 'r2' });
    await render(<Home />);
    await fireEvent.changeText(screen.getByPlaceholderText(t('home.name_placeholder')), 'Maria');
    await fireEvent.press(screen.getByTestId('lang-el'));
    await fireEvent.press(screen.getByTestId('create-button'));
    await waitFor(() => expect(mockedApi.createRoom).toHaveBeenCalledWith('Maria', 'el', 10));
    await fireEvent.press(screen.getByTestId('lang-en'));
  });

  it.each([
    ['unknown_code', 'errors.unknown_code'],
    ['game_in_progress', 'errors.game_in_progress'],
    ['network_error', 'errors.network_error'],
  ])('shows readable error for %s', async (code, key) => {
    mockedApi.joinRoom.mockRejectedValue({ code });
    await render(<Home />);
    await fireEvent.changeText(screen.getByPlaceholderText(t('home.name_placeholder')), 'Maria');
    await fireEvent.changeText(screen.getByPlaceholderText(t('home.code_placeholder')), 'abcd');
    await fireEvent.press(screen.getByTestId('join-button'));
    expect(await screen.findByText(t(key))).toBeTruthy();
    expect(t(key)).not.toBe(key);
  });
});

describe('Lobby', () => {
  it('host: Start disabled with 2 players', async () => {
    setRoom({ players: [P1, P2] });
    await render(<Lobby />);
    const start = screen.getByTestId('start-button');
    expect(start.props.accessibilityState.disabled).toBe(true);
    await fireEvent.press(start);
    expect(mockedApi.startGame).not.toHaveBeenCalled();
  });

  it('host: Start enabled with 3 players and calls startGame', async () => {
    setRoom();
    await render(<Lobby />);
    const start = screen.getByTestId('start-button');
    expect(start.props.accessibilityState.disabled).toBe(false);
    await fireEvent.press(start);
    expect(mockedApi.startGame).toHaveBeenCalledWith('room1');
  });

  it('non-host has no Start button', async () => {
    setRoom({ me: P2 });
    await render(<Lobby />);
    expect(screen.queryByTestId('start-button')).toBeNull();
  });

  it('navigates to the round when the game starts', async () => {
    setRoom({ room: { status: 'playing', phase: 'submitting', round_no: 1 } });
    await render(<Lobby />);
    expect(mockReplace).toHaveBeenCalledWith('/room/room1/round');
  });

  it('Leave calls leaveRoom', async () => {
    mockedApi.leaveRoom.mockResolvedValue(undefined);
    setRoom();
    await render(<Lobby />);
    await fireEvent.press(screen.getByTestId('leave-button'));
    await waitFor(() => expect(mockedApi.leaveRoom).toHaveBeenCalledWith('room1'));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
  });
});

const hand8 = Array.from({ length: 8 }, (_, i) => ({ cardId: `c${i}`, text: `My own card ${i}` }));
const playing = { status: 'playing', phase: 'submitting', round_no: 1, boss_id: 'p2', question_id: 'q1' };

describe('Round', () => {
  it('player view shows exactly the own hand of 8 and submits on tap + submit', async () => {
    mockedApi.submitCard.mockResolvedValue(undefined);
    setRoom({ room: playing, hand: hand8 });
    await render(<Round />);
    expect(screen.getByText('What is the best excuse for being late?')).toBeTruthy();
    for (let i = 0; i < 8; i++) expect(screen.getByText(`My own card ${i}`)).toBeTruthy();
    expect(screen.getAllByTestId(/^hand-card-\d+$/)).toHaveLength(8);
    await fireEvent.press(screen.getByTestId('hand-card-3'));
    await fireEvent.press(screen.getByTestId('submit-button'));
    await waitFor(() => expect(mockedApi.submitCard).toHaveBeenCalledWith('room1', 'c3'));
    expect(await screen.findByText(t('round.submitted'))).toBeTruthy();
    expect(screen.queryByText('My own card 0')).toBeNull();
  });

  it('judging: player never sees submitter names or other players cards as owners', async () => {
    setRoom({
      room: { ...playing, phase: 'judging', submitted_count: 2 },
      hand: hand8,
      // even if the server leaked ids, the UI must not render names
      submissions: [
        { id: 's1', room_id: 'room1', card_text: 'Answer one', shuffle_order: 0, player_id: 'p1' },
        { id: 's2', room_id: 'room1', card_text: 'Answer two', shuffle_order: 1, player_id: 'p3' },
      ],
    });
    await render(<Round />);
    expect(screen.queryByText('Bobby')).toBeNull();
    expect(screen.queryByText('Carla')).toBeNull();
    expect(screen.queryByText('Alice')).toBeNull();
    expect(screen.queryByText('p3')).toBeNull();
    expect(screen.queryAllByTestId(/^hand-card-/)).toHaveLength(0);
    expect(screen.queryByText('My own card 0')).toBeNull();
    expect(screen.getByText(t('round.boss_picking'))).toBeTruthy();
  });

  it('boss view: waiting count while submitting, then anonymous answers to tap', async () => {
    mockedApi.pickWinner.mockResolvedValue(undefined);
    setRoom({ room: { ...playing, boss_id: 'p1', submitted_count: 1 }, hand: [] });
    const { rerender } = await render(<Round />);
    expect(screen.getByText(t('round.you_are_boss'))).toBeTruthy();
    expect(screen.getByText(t('round.waiting_count', { done: 1, total: 2 }))).toBeTruthy();

    setRoom({
      room: { ...playing, boss_id: 'p1', phase: 'judging', submitted_count: 2 },
      submissions: [
        { id: 's2', room_id: 'room1', card_text: 'Second', shuffle_order: 1, player_id: null },
        { id: 's1', room_id: 'room1', card_text: 'First', shuffle_order: 0, player_id: null },
      ],
    });
    await rerender(<Round />);
    const answers = screen.getAllByTestId(/^answer-\d+$/);
    expect(answers).toHaveLength(2);
    expect(screen.queryByText('Bobby')).toBeNull();
    expect(screen.queryByText('Carla')).toBeNull();
    expect(screen.getByTestId('confirm-pick-button').props.accessibilityState.disabled).toBe(true);
    await fireEvent.press(screen.getByTestId('answer-1'));
    expect(mockedApi.pickWinner).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('confirm-pick-button'));
    await waitFor(() => expect(mockedApi.pickWinner).toHaveBeenCalledWith('room1', 's2'));
  });

  it('reveal shows the winner and the submitters, Next round for boss', async () => {
    mockedApi.nextRound.mockResolvedValue(undefined);
    const subs = [
      { id: 's1', room_id: 'room1', card_text: 'First', shuffle_order: 0, player_id: 'p2' },
      { id: 's2', room_id: 'room1', card_text: 'Second', shuffle_order: 1, player_id: 'p3' },
    ];
    setRoom({
      room: { ...playing, boss_id: 'p1', phase: 'reveal', round_winner_id: 'p3' },
      players: [P1, P2, mkPlayer('p3', 'Carla', 2, 1)],
      submissions: subs,
    });
    await render(<Round />);
    expect(screen.getByText('Bobby')).toBeTruthy();
    expect(screen.getByText('Carla')).toBeTruthy();
    expect(screen.getByText(t('results.winner', { name: 'Carla' }))).toBeTruthy();
    await fireEvent.press(screen.getByTestId('next-round-button'));
    await waitFor(() => expect(mockedApi.nextRound).toHaveBeenCalledWith('room1'));
  });

  it('reveal with no round_winner_id shows names, no winner banner, no crash', async () => {
    setRoom({
      room: { ...playing, boss_id: 'p1', phase: 'reveal', round_winner_id: null },
      submissions: [
        { id: 's1', room_id: 'room1', card_text: 'First', shuffle_order: 0, player_id: 'p2' },
      ],
    });
    await render(<Round />);
    expect(screen.getByText('Bobby')).toBeTruthy();
    expect(screen.queryByTestId('winner-banner')).toBeNull();
  });

  it('highlights the winning submission at reveal', async () => {
    setRoom({
      room: { ...playing, boss_id: 'p1', phase: 'reveal', round_winner_id: 'p3' },
      submissions: [
        { id: 's1', room_id: 'room1', card_text: 'First', shuffle_order: 0, player_id: 'p2' },
        { id: 's2', room_id: 'room1', card_text: 'Second', shuffle_order: 1, player_id: 'p3' },
      ],
    });
    await render(<Round />);
    expect(screen.getByTestId('winner-banner')).toBeTruthy();
    const hl = (id: string) =>
      JSON.stringify(screen.getByTestId(`${id}-text`).parent?.props.style);
    expect(hl('answer-1')).toContain('"borderWidth":4');
    expect(hl('answer-0')).not.toContain('"borderWidth":4');
  });

  it('shows the Waiting for players banner when paused', async () => {
    setRoom({ room: { ...playing, paused: true }, hand: hand8 });
    await render(<Round />);
    expect(screen.getByText(t('round.waiting_players'))).toBeTruthy();
  });

  it('host sees End game; non-host does not', async () => {
    setRoom({ room: playing, hand: hand8 });
    const { unmount } = await render(<Round />);
    expect(screen.getByTestId('end-game-button')).toBeTruthy();
    await unmount();
    setRoom({ room: playing, hand: hand8, me: P3 });
    await render(<Round />);
    expect(screen.queryByTestId('end-game-button')).toBeNull();
  });

  it('navigates to results when the game has ended', async () => {
    setRoom({ room: { ...playing, status: 'ended', phase: null } });
    await render(<Round />);
    expect(mockReplace).toHaveBeenCalledWith('/room/room1/results');
  });
});

describe('Results', () => {
  it('lists scores and highlights all co-winners', async () => {
    setRoom({
      room: { ...playing, status: 'ended', phase: null },
      players: [mkPlayer('p1', 'Alice', 0, 3), mkPlayer('p2', 'Bobby', 1, 3), mkPlayer('p3', 'Carla', 2, 1)],
    });
    await render(<Results />);
    expect(screen.getAllByTestId(/^winner-badge-/)).toHaveLength(2);
    expect(screen.getByTestId('winner-badge-p1')).toBeTruthy();
    expect(screen.getByTestId('winner-badge-p2')).toBeTruthy();
    expect(screen.queryByTestId('winner-badge-p3')).toBeNull();
  });
});

describe('Room error states', () => {
  const failing = (error: string | null, extra: Record<string, unknown> = {}) =>
    mockUseRoom.mockReturnValue({ room: null, players: [], hand: [], submissions: [], me: null, loading: false, error, ...extra });

  it.each([
    ['Lobby', Lobby],
    ['Round', Round],
    ['Results', Results],
  ] as const)('%s shows a message and a Home button when the room is not found', async (_n, Comp) => {
    failing('not_found');
    await render(<Comp />);
    expect(screen.getByText(t('errors.room_not_found'))).toBeTruthy();
    await fireEvent.press(screen.getByTestId('home-button'));
    expect(mockReplace).toHaveBeenCalledWith('/');
  });

  it('shows load_failed message with a Home button', async () => {
    failing('load_failed');
    await render(<Lobby />);
    expect(screen.getByText(t('errors.load_failed'))).toBeTruthy();
    expect(screen.getByTestId('home-button')).toBeTruthy();
  });

  it('still shows loading while the first load is pending', async () => {
    failing(null, { loading: true });
    await render(<Round />);
    expect(screen.getByText(t('round.loading'))).toBeTruthy();
    expect(screen.queryByTestId('home-button')).toBeNull();
  });

  it('treats a non-member as an error instead of showing an empty player UI', async () => {
    setRoom({ room: playing, me: null, hand: [] });
    await render(<Round />);
    expect(screen.getByText(t('errors.not_member'))).toBeTruthy();
    expect(screen.queryByTestId('submit-button')).toBeNull();
  });
});

describe('API errors are surfaced', () => {
  it('Lobby: startGame rejection shows a readable message; double tap sends one call', async () => {
    let reject: (e: unknown) => void = () => {};
    mockedApi.startGame.mockImplementation(() => new Promise((_r, rej) => { reject = rej; }));
    setRoom();
    await render(<Lobby />);
    await fireEvent.press(screen.getByTestId('start-button'));
    await fireEvent.press(screen.getByTestId('start-button'));
    expect(mockedApi.startGame).toHaveBeenCalledTimes(1);
    reject({ code: 'deck_too_small' });
    expect(await screen.findByText(t('errors.deck_too_small'))).toBeTruthy();
  });

  it('unknown future codes fall back to the generic message', async () => {
    mockedApi.startGame.mockRejectedValue({ code: 'brand_new_code' });
    setRoom();
    await render(<Lobby />);
    await fireEvent.press(screen.getByTestId('start-button'));
    expect(await screen.findByText(t('errors.generic'))).toBeTruthy();
  });

  it('Lobby: endGame failure is shown (after confirm)', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    mockedApi.endGame.mockRejectedValue({ code: 'not_host' });
    setRoom();
    await render(<Lobby />);
    await fireEvent.press(screen.getByTestId('end-game-button'));
    expect(mockedApi.endGame).not.toHaveBeenCalled();
    const buttons = alert.mock.calls[0][2]!;
    await act(async () => {
      buttons.find((b) => b.style === 'destructive')!.onPress!();
    });
    expect(await screen.findByText(t('errors.not_host'))).toBeTruthy();
    alert.mockRestore();
  });

  it('Round: submitCard rejection shows the message and keeps the hand', async () => {
    mockedApi.submitCard.mockRejectedValue({ code: 'not_in_hand' });
    setRoom({ room: playing, hand: hand8 });
    await render(<Round />);
    await fireEvent.press(screen.getByTestId('hand-card-0'));
    await fireEvent.press(screen.getByTestId('submit-button'));
    expect(await screen.findByText(t('errors.not_in_hand'))).toBeTruthy();
    expect(screen.getByTestId('hand-card-0')).toBeTruthy();
  });

  it('Round: pickWinner rejection shows the message', async () => {
    mockedApi.pickWinner.mockRejectedValue({ code: 'wrong_phase' });
    setRoom({
      room: { ...playing, boss_id: 'p1', phase: 'judging' },
      submissions: [{ id: 's1', room_id: 'room1', card_text: 'A', shuffle_order: 0, player_id: null }],
    });
    await render(<Round />);
    await fireEvent.press(screen.getByTestId('answer-0'));
    await fireEvent.press(screen.getByTestId('confirm-pick-button'));
    expect(await screen.findByText(t('errors.wrong_phase'))).toBeTruthy();
  });

  it('Round: nextRound rejection shows the message', async () => {
    mockedApi.nextRound.mockRejectedValue({ code: 'network_error' });
    setRoom({ room: { ...playing, boss_id: 'p1', phase: 'reveal' }, submissions: [] });
    await render(<Round />);
    await fireEvent.press(screen.getByTestId('next-round-button'));
    expect(await screen.findByText(t('errors.network_error'))).toBeTruthy();
  });

  it('Round: End game asks for confirmation first, cancel does nothing', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    setRoom({ room: playing, hand: hand8 });
    await render(<Round />);
    await fireEvent.press(screen.getByTestId('end-game-button'));
    expect(alert).toHaveBeenCalled();
    expect(mockedApi.endGame).not.toHaveBeenCalled();
    const buttons = alert.mock.calls[0][2]!;
    expect(buttons.find((b) => b.style === 'cancel')).toBeTruthy();
    mockedApi.endGame.mockResolvedValue(undefined);
    await act(async () => {
      buttons.find((b) => b.style === 'destructive')!.onPress!();
    });
    expect(mockedApi.endGame).toHaveBeenCalledWith('room1');
    alert.mockRestore();
  });
});

describe('Greek text (Review Focus 6)', () => {
  const greekQuestion =
    'Ποιο είναι το πιο απίθανο ηλεκτροκαρδιογράφημα που θα έδειχνε ο γιατρός στον υπερβολικά αγχωμένο θείο σου αύριο το πρωί;';
  const greekName = 'Ευαγγελία Χατζηιωαννίδου-Άνθης';
  const flat = (n: any) => Object.assign({}, ...[n.props.style].flat(Infinity).filter(Boolean));

  it('fixtures have the required lengths', async () => {
    expect(greekQuestion).toHaveLength(120);
    expect(greekName).toHaveLength(30);
  });

  it('Card text is clamped/shrunk and no ancestor can clip it with a max height', async () => {
    await render(<Card variant="question" text={greekQuestion} testID="q" caption={greekName} />);
    const text = screen.getByTestId('q-text');
    expect(text.props.numberOfLines).toBeGreaterThan(0);
    expect(text.props.adjustsFontSizeToFit).toBe(true);
    expect(text.props.minimumFontScale).toBeGreaterThan(0);
    expect(text.props.minimumFontScale).toBeLessThan(1);
    const caption = screen.getByTestId('q-caption');
    expect(caption.props.numberOfLines).toBe(1);
    expect(caption.props.adjustsFontSizeToFit).toBe(true);

    let node = text.parent as any;
    let sawMin = false;
    while (node) {
      const style = flat(node);
      expect(style.height).toBeUndefined();
      expect(style.maxHeight).toBeUndefined();
      expect(style.overflow).not.toBe('hidden');
      if (style.minHeight > 0) sawMin = true;
      node = node.parent;
    }
    expect(sawMin).toBe(true);
  });

  it('PlayerRow keeps a 30-char Greek name on one shrinking line', async () => {
    await render(<PlayerRow name={greekName} testID="row" />);
    const name = screen.getByTestId('row-name');
    expect(name.props.children).toBe(greekName);
    expect(name.props.numberOfLines).toBe(1);
    expect(name.props.adjustsFontSizeToFit).toBe(true);
    expect(name.props.minimumFontScale).toBeGreaterThan(0);
  });

  it('Lobby and Round render Greek name and question through those components', async () => {
    mockUseQuestion.mockReturnValue(greekQuestion);
    setRoom({
      room: playing,
      players: [mkPlayer('p1', greekName, 0), P2, P3],
      hand: [{ cardId: 'c0', text: greekQuestion }],
    });
    const { unmount } = await render(<Lobby />);
    const row = screen.getByText(greekName);
    expect(row.props.numberOfLines).toBe(1);
    expect(row.props.adjustsFontSizeToFit).toBe(true);
    await unmount();
    await render(<Round />);
    const q = screen.getAllByText(greekQuestion);
    expect(q.length).toBe(2);
    for (const n of q) {
      expect(n.props.adjustsFontSizeToFit).toBe(true);
      expect(n.props.numberOfLines).toBeGreaterThan(0);
    }
  });
});

describe('Minor findings (M6/M7)', () => {
  const sub = (id: string, text: string, order: number, player: string | null = null) => ({
    id,
    room_id: 'room1',
    card_text: text,
    shuffle_order: order,
    player_id: player,
  });

  describe('RoomGate while leaving', () => {
    it('does not flash "not a member" when the players event removes me before navigation', async () => {
      let release: () => void = () => {};
      mockedApi.leaveRoom.mockImplementation(() => new Promise<void>((res) => { release = res; }));
      setRoom();
      const { rerender } = await render(<Lobby />);
      await fireEvent.press(screen.getByTestId('leave-button'));
      // the players realtime event arrives while leaveRoom is still in flight
      setRoom({ me: null, players: [P2, P3] });
      await rerender(<Lobby />);
      expect(screen.queryByText(t('errors.not_member'))).toBeNull();
      await act(async () => release());
    });

    it('still shows "not a member" when not leaving', async () => {
      setRoom({ me: null });
      await render(<Lobby />);
      expect(screen.getByText(t('errors.not_member'))).toBeTruthy();
    });

    it('Lobby Leave is guarded against double taps', async () => {
      let release: () => void = () => {};
      mockedApi.leaveRoom.mockImplementation(() => new Promise<void>((res) => { release = res; }));
      setRoom();
      await render(<Lobby />);
      await fireEvent.press(screen.getByTestId('leave-button'));
      await fireEvent.press(screen.getByTestId('leave-button'));
      expect(mockedApi.leaveRoom).toHaveBeenCalledTimes(1);
      await act(async () => release());
    });
  });

  describe('Round', () => {
    const judging = { ...playing, boss_id: 'p1', phase: 'judging', submitted_count: 2 };
    const confirmDisabled = () => screen.getByTestId('confirm-pick-button').props.accessibilityState.disabled;

    it('clears the picked answer when that submission disappears', async () => {
      setRoom({ room: judging, submissions: [sub('s1', 'A', 0), sub('s2', 'B', 1)] });
      const { rerender } = await render(<Round />);
      await fireEvent.press(screen.getByTestId('answer-0'));
      expect(confirmDisabled()).toBe(false);
      setRoom({ room: judging, submissions: [sub('s9', 'C', 0), sub('s2', 'B', 1)] });
      await rerender(<Round />);
      expect(confirmDisabled()).toBe(true);
      // and it does not come back if the old id reappears
      setRoom({ room: judging, submissions: [sub('s1', 'A', 0), sub('s2', 'B', 1)] });
      await rerender(<Round />);
      expect(confirmDisabled()).toBe(true);
    });

    it('clears the picked answer when the phase leaves judging', async () => {
      const subs = [sub('s1', 'A', 0), sub('s2', 'B', 1)];
      setRoom({ room: judging, submissions: subs });
      const { rerender } = await render(<Round />);
      await fireEvent.press(screen.getByTestId('answer-0'));
      setRoom({ room: { ...judging, phase: 'reveal', round_winner_id: null }, submissions: subs });
      await rerender(<Round />);
      setRoom({ room: judging, submissions: subs });
      await rerender(<Round />);
      expect(confirmDisabled()).toBe(true);
    });

    it('End game is disabled while an action is in flight', async () => {
      let release: () => void = () => {};
      mockedApi.pickWinner.mockImplementation(() => new Promise<void>((res) => { release = res; }));
      setRoom({ room: judging, submissions: [sub('s1', 'A', 0)] });
      await render(<Round />);
      expect(screen.getByTestId('end-game-button').props.accessibilityState.disabled).toBe(false);
      await fireEvent.press(screen.getByTestId('answer-0'));
      await fireEvent.press(screen.getByTestId('confirm-pick-button'));
      expect(screen.getByTestId('end-game-button').props.accessibilityState.disabled).toBe(true);
      await act(async () => release());
      await waitFor(() =>
        expect(screen.getByTestId('end-game-button').props.accessibilityState.disabled).toBe(false),
      );
    });

    it('non-Boss, non-host has no Next round button at reveal', async () => {
      setRoom({
        room: { ...playing, boss_id: 'p2', phase: 'reveal', round_winner_id: 'p3' },
        me: P3,
        submissions: [sub('s1', 'A', 0, 'p3')],
      });
      await render(<Round />);
      expect(screen.queryByTestId('next-round-button')).toBeNull();
    });

    it('the final round offers "See results" instead of "Next round"', async () => {
      const reveal = { ...playing, boss_id: 'p1', phase: 'reveal', round_winner_id: null, max_rounds: 10 };
      setRoom({ room: { ...reveal, round_no: 9 }, submissions: [] });
      const { rerender } = await render(<Round />);
      expect(screen.getByText(t('results.next_round'))).toBeTruthy();
      setRoom({ room: { ...reveal, round_no: 10 }, submissions: [] });
      await rerender(<Round />);
      expect(screen.getByText(t('results.finish_game'))).toBeTruthy();
      expect(screen.queryByText(t('results.next_round'))).toBeNull();
    });

    it('mounts at status ended without crashing and heads to results', async () => {
      setRoom({ room: { ...playing, status: 'ended', phase: null } });
      await render(<Round />);
      expect(screen.getByTestId('question-card')).toBeTruthy();
      expect(screen.queryByTestId('submit-button')).toBeNull();
      expect(screen.queryByTestId('next-round-button')).toBeNull();
      expect(mockReplace).toHaveBeenCalledWith('/room/room1/results');
    });

    it('Greek reveal fills the winning answer into the question, lowercased mid-sentence', async () => {
      mockUseQuestion.mockReturnValue('Η γιαγιά μου επιμένει ότι όλα θεραπεύονται με ____.');
      setRoom({
        room: { ...playing, language: 'el', boss_id: 'p1', phase: 'reveal', round_winner_id: 'p3' },
        submissions: [sub('s1', 'Άλλο', 0, 'p2'), sub('s2', 'Ένα ταψί', 1, 'p3')],
      });
      await render(<Round />);
      expect(screen.getByText('Η γιαγιά μου επιμένει ότι όλα θεραπεύονται με ένα ταψί.')).toBeTruthy();
    });

    it('error banners use the danger color', async () => {
      mockedApi.submitCard.mockRejectedValue({ code: 'not_in_hand' });
      setRoom({ room: playing, hand: hand8 });
      await render(<Round />);
      await fireEvent.press(screen.getByTestId('hand-card-0'));
      await fireEvent.press(screen.getByTestId('submit-button'));
      const text = await screen.findByText(t('errors.not_in_hand'));
      expect(JSON.stringify(text.parent?.props.style)).toContain('#ff6b6b');
    });
  });

  describe('Results', () => {
    it('shows a no-winner message and no winner badges when nobody scored', async () => {
      setRoom({ room: { ...playing, status: 'ended', phase: null } });
      await render(<Results />);
      expect(screen.getByText(t('results.no_winner'))).toBeTruthy();
      expect(screen.queryAllByTestId(/^winner-badge-/)).toHaveLength(0);
    });

    it('has no no-winner message when someone won, and mounting at ended does not redirect', async () => {
      setRoom({
        room: { ...playing, status: 'ended', phase: null },
        players: [mkPlayer('p1', 'Alice', 0, 2), P2, P3],
      });
      await render(<Results />);
      expect(screen.queryByText(t('results.no_winner'))).toBeNull();
      expect(screen.getByTestId('winner-badge-p1')).toBeTruthy();
      expect(mockReplace).not.toHaveBeenCalled();
    });
  });

  describe('Lobby', () => {
    it('End game: confirm required; cancel does nothing, confirm ends the game', async () => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      mockedApi.endGame.mockResolvedValue(undefined);
      setRoom();
      await render(<Lobby />);
      await fireEvent.press(screen.getByTestId('end-game-button'));
      expect(alert).toHaveBeenCalledTimes(1);
      expect(mockedApi.endGame).not.toHaveBeenCalled();
      const buttons = alert.mock.calls[0][2]!;
      buttons.find((b) => b.style === 'cancel')!.onPress?.();
      expect(mockedApi.endGame).not.toHaveBeenCalled();
      await act(async () => {
        buttons.find((b) => b.style === 'destructive')!.onPress!();
      });
      expect(mockedApi.endGame).toHaveBeenCalledWith('room1');
      alert.mockRestore();
    });

    it('interpolates the minimum player count in en and el', async () => {
      setRoom({ players: [P1, P2] });
      await render(<Lobby />);
      expect(screen.getByText(t('lobby.min_players', { count: 3 }))).toBeTruthy();
      expect(t('lobby.min_players', { count: 3 })).toContain('3');
      expect(t('lobby.min_players', { count: 3, lng: 'el' })).toContain('3');
      expect(t('lobby.min_players', { count: 3, lng: 'el' })).not.toContain('{{');
    });
  });

  describe('Home language controls', () => {
    afterEach(async () => {
      await i18n.changeLanguage('en');
    });

    it('the UI toggle switches the interface language but not the room language', async () => {
      mockedApi.createRoom.mockResolvedValue({ code: 'WXYZ', roomId: 'r2' });
      await render(<Home />);
      await fireEvent.press(screen.getByTestId('ui-lang-el'));
      expect(screen.getByText(t('home.create', { lng: 'el' }))).toBeTruthy();
      await fireEvent.changeText(screen.getByPlaceholderText(t('home.name_placeholder', { lng: 'el' })), 'Maria');
      await fireEvent.press(screen.getByTestId('create-button'));
      await waitFor(() => expect(mockedApi.createRoom).toHaveBeenCalledWith('Maria', 'en', 10));
    });

    it('choosing the room language does not change the interface language', async () => {
      await render(<Home />);
      await fireEvent.press(screen.getByTestId('lang-el'));
      expect(screen.getByText(t('home.create', { lng: 'en' }))).toBeTruthy();
    });

    it('auth_error from the API is shown with its own message', async () => {
      mockedApi.joinRoom.mockRejectedValue({ code: 'auth_error' });
      await render(<Home />);
      await fireEvent.changeText(screen.getByPlaceholderText(t('home.name_placeholder')), 'Maria');
      await fireEvent.changeText(screen.getByPlaceholderText(t('home.code_placeholder')), 'abcd');
      await fireEvent.press(screen.getByTestId('join-button'));
      expect(await screen.findByText(t('errors.auth_error'))).toBeTruthy();
    });
  });
});
