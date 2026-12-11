// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const clients = vi.hoisted(() => []);
vi.mock('paho-mqtt', () => ({ default: { Client: class {
  constructor() { clients.push(this); this.connected = false; }
  connect(options) { this.options = options; }
  isConnected() { return this.connected; }
  disconnect() { this.connected = false; }
  subscribe() {}
  unsubscribe() {}
} } }));

import { getSharedMqttConnection } from './sharedMqtt';
import { getSharedWebSocket } from './sharedWebSocket';

beforeEach(() => {
  vi.useFakeTimers();
  clients.length = 0;
  globalThis.__homenaviSharedMqtt__ = new Map();
  globalThis.__homenaviSharedWebSockets__ = new Map();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('realtime resume recovery', () => {
  it('replaces an MQTT connection after suspension and ignores stale callbacks', () => {
    const connection = getSharedMqttConnection({ path: '/ws/test' });
    const unsubscribe = connection.subscribe('test/#', vi.fn());
    const old = clients[0];
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(6000);
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(clients).toHaveLength(2);
    old.options.onFailure(new Error('stale'));
    expect(connection.status).toBe('connecting');
    unsubscribe();
  });

  it('replaces an open websocket after suspension', () => {
    const sockets = [];
    class Socket {
      static OPEN = 1;
      static CONNECTING = 0;
      constructor() { this.readyState = Socket.OPEN; sockets.push(this); }
      close() { this.readyState = 3; }
    }
    vi.stubGlobal('WebSocket', Socket);
    const connection = getSharedWebSocket('ws://localhost/test');
    const unsubscribe = connection.subscribe(vi.fn());
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(6000);
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(sockets).toHaveLength(2);
    expect(sockets[0].readyState).toBe(3);
    unsubscribe();
  });

  it('reconnects a restored page from the back-forward cache', () => {
    const connection = getSharedMqttConnection({ path: '/ws/pageshow' });
    const unsubscribe = connection.subscribe('test/#', vi.fn());
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    expect(clients).toHaveLength(2);
    unsubscribe();
  });
});