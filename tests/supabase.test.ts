const mockAuth = {
  getSession: jest.fn(),
  signInAnonymously: jest.fn(),
};
jest.mock('@supabase/supabase-js', () => ({
  // lazy: the factory runs at import time, before `mockAuth` is initialised
  createClient: () => ({
    auth: {
      getSession: () => mockAuth.getSession(),
      signInAnonymously: () => mockAuth.signInAnonymously(),
    },
  }),
}));
jest.mock('@react-native-async-storage/async-storage', () => ({}));
jest.mock('react-native-url-polyfill/auto', () => ({}));

import { ensureSession, reportMissingConfig } from '@/lib/supabase';

beforeEach(() => {
  mockAuth.getSession.mockReset();
  mockAuth.signInAnonymously.mockReset();
});

describe('ensureSession', () => {
  it('returns the existing session token without signing in', async () => {
    mockAuth.getSession.mockResolvedValue({ data: { session: { access_token: 'tok' } }, error: null });
    await expect(ensureSession()).resolves.toBe('tok');
    expect(mockAuth.signInAnonymously).not.toHaveBeenCalled();
  });

  it('a getSession (refresh) error throws and never creates a new anonymous identity', async () => {
    mockAuth.getSession.mockResolvedValue({ data: { session: null }, error: new Error('refresh failed') });
    await expect(ensureSession()).rejects.toThrow('refresh failed');
    expect(mockAuth.signInAnonymously).not.toHaveBeenCalled();
  });

  it('no session and no error signs in anonymously once, even for concurrent callers', async () => {
    mockAuth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    mockAuth.signInAnonymously.mockResolvedValue({
      data: { session: { access_token: 'anon' } },
      error: null,
    });
    const results = await Promise.all([ensureSession(), ensureSession(), ensureSession()]);
    expect(results).toEqual(['anon', 'anon', 'anon']);
    expect(mockAuth.signInAnonymously).toHaveBeenCalledTimes(1);
    expect(mockAuth.getSession).toHaveBeenCalledTimes(1);
  });

  it('a failed sign-in is not cached: the next call retries', async () => {
    mockAuth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    mockAuth.signInAnonymously.mockResolvedValueOnce({ data: { session: null }, error: new Error('down') });
    await expect(ensureSession()).rejects.toThrow('down');
    mockAuth.signInAnonymously.mockResolvedValueOnce({ data: { session: { access_token: 'x' } }, error: null });
    await expect(ensureSession()).resolves.toBe('x');
  });
});

describe('reportMissingConfig', () => {
  let spy: jest.SpyInstance;
  beforeEach(() => {
    spy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => spy.mockRestore());

  it('is quiet under test', () => {
    expect(reportMissingConfig('', '')).toBe(false);
    expect(spy).not.toHaveBeenCalled();
  });

  it('logs loudly once when url or key is missing (outside tests)', () => {
    expect(reportMissingConfig('', 'k', false)).toBe(true);
    expect(reportMissingConfig('', '', false)).toBe(false); // already reported
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0]).toContain('EXPO_PUBLIC_SUPABASE_URL');
  });
});
