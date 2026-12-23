// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { DemoSpotifyPage, DemoSpotifyWidget } from './DemoSpotify';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

it('simulates Spotify playback, track selection and progress without audio', async () => {
  vi.useFakeTimers();
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<DemoSpotifyWidget />));
    expect(container.textContent).toContain('Aberystwyth');
    expect(container.textContent).toContain('no audio');
    expect(container.querySelector('img[alt="To Where You Are album cover"]')).not.toBeNull();
    await act(async () => vi.advanceTimersByTime(2000));
    expect(container.querySelector('[aria-label="Track position"]').value).toBe('86');
    await act(async () => container.querySelector('[aria-label="Pause"]').click());
    await act(async () => vi.advanceTimersByTime(2000));
    expect(container.querySelector('[aria-label="Track position"]').value).toBe('86');
    await act(async () => container.querySelector('[aria-label="Repeat"]').click());
    await act(async () => container.querySelector('[aria-label="Next track"]').click());
    expect(container.textContent).toContain('To Where You Are');
    expect(container.querySelector('[aria-label="Track position"]').value).toBe('0');
    expect(container.querySelector('audio')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.useRealTimers();
  }
});

it('searches and queues simulated tracks on the Spotify tab', async () => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<DemoSpotifyPage />));
    expect(container.textContent).toContain('Queue');
    const input = container.querySelector('input[aria-label="Search for a song, artist, or album"]');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Aberystwyth');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      container.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(container.textContent).toContain('Add to queue');
    await act(async () => [...container.querySelectorAll('button')].find((button) => button.textContent.includes('Add to queue')).click());
    expect(container.querySelector('.demo-spotify__queue').textContent).toContain('Aberystwyth');
    expect(container.querySelector('audio')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
