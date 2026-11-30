import { api, GameError } from '@/lib/api';
import { ensureSession } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({
  ensureSession: jest.fn(async () => 'tok123'),
  SUPABASE_URL: 'https://x.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
  supabase: {},
}));

const fetchMock = jest.fn();
beforeEach(() => {
  fetchMock.mockReset();
  (globalThis as any).fetch = fetchMock;
});

const res = (status: number, body: unknown) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

describe('api', () => {
  it('maps unknown_code 404 to GameError', async () => {
    fetchMock.mockResolvedValue(res(404, { error: 'unknown_code' }));
    const p = api.joinRoom('ABCD', 'Bob');
    await expect(p).rejects.toBeInstanceOf(GameError);
    await expect(p).rejects.toMatchObject({ code: 'unknown_code' });
  });

  it.each([
    'game_in_progress',
    'not_in_hand',
    'already_submitted',
    'not_boss',
    'not_host',
    'not_enough_players',
  ])('maps %s', async (code) => {
    fetchMock.mockResolvedValue(res(400, { error: code }));
    await expect(api.startGame('r1')).rejects.toMatchObject({ code });
  });

  it('unknown 4xx -> unknown_error', async () => {
    fetchMock.mockResolvedValue(res(400, { error: 'weird' }));
    await expect(api.startGame('r1')).rejects.toMatchObject({ code: 'unknown_error' });
    fetchMock.mockResolvedValue(res(500, null));
    await expect(api.startGame('r1')).rejects.toMatchObject({ code: 'unknown_error' });
  });

  it('returns parsed JSON on success', async () => {
    fetchMock.mockResolvedValue(res(200, { roomId: 'r9' }));
    await expect(api.joinRoom('ABCD', 'Bob')).resolves.toEqual({ roomId: 'r9' });
  });

  it('sends correct request', async () => {
    fetchMock.mockResolvedValue(res(200, { roomId: 'r9' }));
    await api.joinRoom('ABCD', 'Bob');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://x.supabase.co/functions/v1/game');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer tok123');
    expect(init.headers.apikey).toBe('anon-key');
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(init.body)).toEqual({ action: 'joinRoom', code: 'ABCD', name: 'Bob' });
  });

  it('normalizes join code', async () => {
    fetchMock.mockResolvedValue(res(200, { roomId: 'r9' }));
    await api.joinRoom(' ab cd ', 'Bob');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).code).toBe('ABCD');
  });

  it('network failure -> network_error', async () => {
    fetchMock.mockRejectedValue(new TypeError('Network request failed'));
    await expect(api.heartbeat('r1')).rejects.toMatchObject({ code: 'network_error' });
  });

  it('builds bodies for other actions', async () => {
    fetchMock.mockResolvedValue(res(200, {}));
    await api.createRoom('Al', 'el', 5);
    await api.submitCard('r', 'c');
    await api.pickWinner('r', 's');
    expect(fetchMock.mock.calls.map((c) => JSON.parse(c[1].body))).toEqual([
      { action: 'createRoom', name: 'Al', language: 'el', maxRounds: 5 },
      { action: 'submitCard', roomId: 'r', cardId: 'c' },
      { action: 'pickWinner', roomId: 'r', submissionId: 's' },
    ]);
  });

  it('ensureSession failure -> auth_error (not network_error) and no request is sent', async () => {
    (ensureSession as jest.Mock).mockRejectedValueOnce(new Error('refresh failed'));
    await expect(api.heartbeat('r1')).rejects.toMatchObject({ code: 'auth_error' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  describe('2xx with a non-JSON body', () => {
    const bad = () => ({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError('Unexpected token <');
      },
    });

    it.each([
      ['createRoom', () => api.createRoom('Al', 'en', 5)],
      ['joinRoom', () => api.joinRoom('ABCD', 'Bob')],
      ['endGame', () => api.endGame('r1')],
      ['nextRound', () => api.nextRound('r1')],
    ])('%s throws unknown_error', async (_n, fn) => {
      fetchMock.mockResolvedValue(bad());
      await expect(fn()).rejects.toMatchObject({ code: 'unknown_error' });
    });

    it('a JSON null body is rejected for data actions too', async () => {
      fetchMock.mockResolvedValue(res(200, null));
      await expect(api.joinRoom('ABCD', 'Bob')).rejects.toMatchObject({ code: 'unknown_error' });
    });

    it('void actions tolerate an empty 2xx body', async () => {
      fetchMock.mockResolvedValue(bad());
      await expect(api.startGame('r1')).resolves.toBeNull();
    });
  });
});
