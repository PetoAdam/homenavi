import { afterEach, expect, jest, test } from '@jest/globals';

import { connectInventoryRealtime } from './inventoryRealtime';

class FakeSocket {
  onopen: WebSocket['onopen'] = null;
  onmessage: WebSocket['onmessage'] = null;
  onerror: WebSocket['onerror'] = null;
  onclose: WebSocket['onclose'] = null;
  close = jest.fn();
}

afterEach(() => { jest.useRealTimers(); });

test('debounces events, reconnects and cleans up without sending credentials in the URL', () => {
  jest.useFakeTimers();
  const sockets: FakeSocket[] = [];
  const factory = jest.fn((url: string) => {
    expect(url).toBe('wss://home.example/base/ws/ers');
    const socket = new FakeSocket();
    sockets.push(socket);
    return socket;
  });
  const refresh = jest.fn();
  const stop = connectInventoryRealtime('https://home.example/base/', refresh, factory);
  Reflect.apply(sockets[0].onopen!, sockets[0], [{}]);
  Reflect.apply(sockets[0].onmessage!, sockets[0], [{}]);
  Reflect.apply(sockets[0].onmessage!, sockets[0], [{}]);
  jest.advanceTimersByTime(149);
  expect(refresh).not.toHaveBeenCalled();
  jest.advanceTimersByTime(1);
  expect(refresh).toHaveBeenCalledTimes(1);
  Reflect.apply(sockets[0].onclose!, sockets[0], [{}]);
  jest.advanceTimersByTime(1500);
  expect(sockets).toHaveLength(2);
  Reflect.apply(sockets[1].onopen!, sockets[1], [{}]);
  expect(refresh).toHaveBeenCalledTimes(2);
  stop();
  expect(sockets[1].close).toHaveBeenCalledTimes(1);
  jest.runOnlyPendingTimers();
  expect(sockets).toHaveLength(2);
});

test('rejects unsafe URLs before opening a socket', () => {
  const factory = jest.fn((_url: string) => new FakeSocket());
  expect(() => connectInventoryRealtime('https://user:password@home.example', () => {}, factory)).toThrow('Invalid server address');
  expect(factory).not.toHaveBeenCalled();
});

test('works with read-only URL properties in the native URL implementation', () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'URL');
  if (!descriptor) throw new Error('URL implementation is unavailable.');
  const OriginalURL = URL;
  class ReadOnlyURL extends OriginalURL {
    get protocol() { return super.protocol; }
    get pathname() { return super.pathname; }
  }
  Object.defineProperty(globalThis, 'URL', { configurable: true, writable: true, value: ReadOnlyURL });
  try {
    const factory = jest.fn((_url: string) => new FakeSocket());
    const stop = connectInventoryRealtime('https://home.example/base', () => {}, factory);
    expect(factory).toHaveBeenCalledWith('wss://home.example/base/ws/ers');
    stop();
  } finally { Object.defineProperty(globalThis, 'URL', descriptor); }
});
