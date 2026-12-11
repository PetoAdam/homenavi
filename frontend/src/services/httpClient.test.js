import { afterEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import { refreshSession } from './httpClient';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('refreshSession', () => {
  it('shares an in-flight refresh and uses a browser-wide lock', async () => {
    let finish;
    const post = vi.spyOn(axios, 'post').mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const request = vi.fn((_name, callback) => callback());
    vi.stubGlobal('navigator', { locks: { request } });

    const first = refreshSession();
    const second = refreshSession();
    expect(first).toBe(second);
    expect(request).toHaveBeenCalledWith('homenavi-session-refresh', expect.any(Function));
    expect(post).toHaveBeenCalledTimes(1);
    finish({ status: 200 });
    await Promise.all([first, second]);
  });

  it('allows another refresh after a failure without Web Locks', async () => {
    vi.stubGlobal('navigator', {});
    const post = vi.spyOn(axios, 'post').mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ status: 200 });
    await expect(refreshSession()).rejects.toThrow('offline');
    await expect(refreshSession()).resolves.toEqual({ status: 200 });
    expect(post).toHaveBeenCalledTimes(2);
  });
});