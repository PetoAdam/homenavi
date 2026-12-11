// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/authService', () => ({
  login: vi.fn(), finish2FA: vi.fn(), signup: vi.fn(), refreshToken: vi.fn(),
  logout: vi.fn(), getMe: vi.fn(), request2FAEmail: vi.fn(),
}));
vi.mock('../services/httpClient', () => ({ setAccessToken: vi.fn() }));

import { refreshToken, getMe } from '../services/authService';
import { AuthProvider, useAuth } from './AuthContext';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root;
let container;

function State() {
  const { bootstrapping, accessToken } = useAuth();
  return <div>{bootstrapping ? 'loading' : accessToken || 'signed out'}</div>;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});

describe('session bootstrap', () => {
  it('retries transient errors and restores the session', async () => {
    refreshToken.mockResolvedValueOnce({ success: false }).mockResolvedValueOnce({ success: true });
    getMe.mockResolvedValue({ success: true, user: { id: '1' } });
    await act(async () => root.render(<AuthProvider><State /></AuthProvider>));
    expect(container.textContent).toBe('loading');
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(container.textContent).toBe('cookie-session');
    expect(refreshToken).toHaveBeenCalledTimes(2);
  });

  it('ends bootstrap for a rejected session without retrying', async () => {
    refreshToken.mockResolvedValue({ success: false, status: 401 });
    await act(async () => root.render(<AuthProvider><State /></AuthProvider>));
    expect(container.textContent).toBe('signed out');
    await act(async () => { await vi.advanceTimersByTimeAsync(10000); });
    expect(refreshToken).toHaveBeenCalledTimes(1);
  });

  it('refreshes an active session when a suspended tab becomes visible', async () => {
    refreshToken.mockResolvedValue({ success: true });
    getMe.mockResolvedValue({ success: true, user: { id: '1' } });
    await act(async () => root.render(<AuthProvider><State /></AuthProvider>));
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    act(() => document.dispatchEvent(new Event('visibilitychange')));
    await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    await act(async () => document.dispatchEvent(new Event('visibilitychange')));
    expect(refreshToken).toHaveBeenCalledTimes(2);
  });
});