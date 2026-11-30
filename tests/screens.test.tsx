import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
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
import { t } from '@/i18n';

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
    await fireEvent.press(screen.getByTestId('answer-1'));
    await waitFor(() => expect(mockedApi.pickWinner).toHaveBeenCalledWith('room1', 's2'));
  });

  it('reveal shows the winner and the submitters, Next round for boss', async () => {
    mockedApi.nextRound.mockResolvedValue(undefined);
    const subs = [
      { id: 's1', room_id: 'room1', card_text: 'First', shuffle_order: 0, player_id: 'p2' },
      { id: 's2', room_id: 'room1', card_text: 'Second', shuffle_order: 1, player_id: 'p3' },
    ];
    setRoom({ room: { ...playing, boss_id: 'p1', phase: 'judging' }, submissions: subs.map((s) => ({ ...s, player_id: null })) });
    const { rerender } = await render(<Round />);
    setRoom({
      room: { ...playing, boss_id: 'p1', phase: 'reveal' },
      players: [P1, P2, mkPlayer('p3', 'Carla', 2, 1)],
      submissions: subs,
    });
    await rerender(<Round />);
    expect(screen.getByText('Bobby')).toBeTruthy();
    expect(screen.getByText('Carla')).toBeTruthy();
    expect(screen.getByText(t('results.winner', { name: 'Carla' }))).toBeTruthy();
    await fireEvent.press(screen.getByTestId('next-round-button'));
    await waitFor(() => expect(mockedApi.nextRound).toHaveBeenCalledWith('room1'));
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

describe('Greek text (Review Focus 6)', () => {
  const greekQuestion =
    'Ποιος είναι ο πιο ανεκδιήγητος λόγος για να αργήσεις στη δουλειά ενώ έχεις υποσχεθεί σε όλους ότι θα είσαι εγκαίρως;;;;;;;;;;;;;;;;;;;;'.slice(0, 120);
  const greekName = 'Αλεξανδρούπολιτισσοπούλου Μαρίαα'.slice(0, 30);

  it('fixtures have the required lengths', async () => {
    expect(greekQuestion).toHaveLength(120);
    expect(greekName).toHaveLength(30);
  });

  it('Card clamps lines, shrinks text and has flexible height', async () => {
    await render(<Card variant="question" text={greekQuestion} testID="q" caption={greekName} />);
    const text = screen.getByTestId('q-text');
    expect(text.props.numberOfLines).toBeGreaterThan(0);
    expect(text.props.adjustsFontSizeToFit).toBe(true);
    expect(text.props.minimumFontScale).toBeGreaterThan(0);
    expect(text.props.minimumFontScale).toBeLessThan(1);
    const caption = screen.getByTestId('q-caption');
    expect(caption.props.numberOfLines).toBe(1);
    expect(caption.props.adjustsFontSizeToFit).toBe(true);

    const flat = (n: any) => Object.assign({}, ...[n.props.style].flat(Infinity).filter(Boolean));
    let node = text.parent as any;
    let style: any = {};
    while (node && style.minHeight === undefined) {
      style = flat(node);
      node = node.parent;
    }
    expect(style.height).toBeUndefined();
    expect(style.minHeight).toBeGreaterThan(0);
    expect(style.maxHeight).toBeGreaterThan(style.minHeight);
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
