const GLOBAL_KEY = '__homenaviSharedWebSockets__';

function getStore() {
  const g = globalThis;
  if (!g[GLOBAL_KEY]) {
    g[GLOBAL_KEY] = new Map();
  }
  return g[GLOBAL_KEY];
}

export function wsUrlForPath(path) {
  const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
  const normalized = String(path || '').startsWith('/') ? String(path || '') : `/${String(path || '')}`;
  return `${proto}://${window.location.host}${normalized}`;
}

function computeBackoffMs(attempt) {
  const capped = Math.min(Math.max(0, attempt), 6);
  return Math.min(30_000, 1000 * (2 ** capped));
}

class SharedWebSocket {
  constructor(url) {
    this.url = url;
    this.ws = null;
    this.status = 'idle'; // idle|connecting|open|closed|error
    this.reconnectAttempt = 0;
    this.reconnectTimer = null;
    this.idleCloseTimer = null;

    this.messageListeners = new Set();
    this.statusListeners = new Set();
    this.hiddenAt = document.visibilityState === 'hidden' ? Date.now() : null;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        this.hiddenAt = Date.now();
      } else if (this.hiddenAt !== null) {
        const hiddenFor = Date.now() - this.hiddenAt;
        this.hiddenAt = null;
        if (hiddenFor >= 5000 && this.messageListeners.size > 0) this.reconnect('resume');
      }
    });
    window.addEventListener('online', () => {
      if (this.messageListeners.size > 0 && this.ws?.readyState !== WebSocket.OPEN) this.reconnect('online');
    });
    window.addEventListener('pageshow', (event) => {
      if (event.persisted && this.messageListeners.size > 0) this.reconnect('pageshow');
    });
  }

  _emitStatus(next, detail) {
    this.status = next;
    for (const cb of this.statusListeners) {
      try {
        cb({ status: next, detail, url: this.url });
      } catch {
        // ignore
      }
    }
  }

  _clearReconnectTimer() {
    if (this.reconnectTimer) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  _clearIdleCloseTimer() {
    if (this.idleCloseTimer) {
      window.clearTimeout(this.idleCloseTimer);
      this.idleCloseTimer = null;
    }
  }

  _scheduleReconnect() {
    this._clearReconnectTimer();
    if (this.messageListeners.size === 0) {
      return;
    }
    const delay = computeBackoffMs(this.reconnectAttempt);
    this.reconnectAttempt = Math.min(this.reconnectAttempt + 1, 6);
    this.reconnectTimer = window.setTimeout(() => this._connect(), delay);
  }

  _connect() {
    if (this.messageListeners.size === 0) {
      return;
    }
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this._clearIdleCloseTimer();
    this._emitStatus('connecting');

    let ws;
    try {
      ws = new WebSocket(this.url);
    } catch (err) {
      this._emitStatus('error', err);
      this._scheduleReconnect();
      return;
    }

    this.ws = ws;

    ws.onopen = () => {
      if (ws !== this.ws) return;
      this.reconnectAttempt = 0;
      this._emitStatus('open');
    };

    ws.onmessage = (ev) => {
      if (ws !== this.ws) return;
      for (const cb of this.messageListeners) {
        try {
          cb(ev);
        } catch {
          // ignore
        }
      }
    };

    ws.onerror = (err) => {
      if (ws !== this.ws) return;
      // Some browsers fire onerror with no useful info; onclose handles retry.
      this._emitStatus('error', err);
      try {
        ws.close();
      } catch {
        // ignore
      }
    };

    ws.onclose = () => {
      if (ws !== this.ws) return;
      this._emitStatus('closed');
      this.ws = null;
      this._scheduleReconnect();
    };
  }

  subscribe(onMessage) {
    if (typeof onMessage !== 'function') {
      return () => {};
    }

    this.messageListeners.add(onMessage);
    this._clearIdleCloseTimer();
    this._connect();

    return () => {
      this.messageListeners.delete(onMessage);
      if (this.messageListeners.size === 0) {
        this._scheduleIdleClose();
      }
    };
  }

  onStatus(onStatus) {
    if (typeof onStatus !== 'function') {
      return () => {};
    }
    this.statusListeners.add(onStatus);
    try {
      onStatus({ status: this.status, url: this.url });
    } catch {
      // ignore
    }
    return () => {
      this.statusListeners.delete(onStatus);
    };
  }

  _scheduleIdleClose() {
    this._clearIdleCloseTimer();
    this._clearReconnectTimer();

    // Give React route transitions a bit of time so we don't thrash sockets.
    this.idleCloseTimer = window.setTimeout(() => {
      if (this.messageListeners.size !== 0) return;
      try {
        this.ws?.close();
      } catch {
        // ignore
      }
      this.ws = null;
      this._emitStatus('idle');
      // Manager will delete us when asked.
    }, 10_000);
  }

  reconnect(reason = 'manual') {
    this._clearReconnectTimer();
    this._clearIdleCloseTimer();

    const ws = this.ws;
    this.ws = null;

    if (ws) {
      try {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        ws.close();
      } catch {
        // ignore
      }
    }

    this._emitStatus('closed', { reason });
    if (this.messageListeners.size > 0) {
      this._connect();
    }
  }

  send(data) {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    try {
      ws.send(data);
      return true;
    } catch {
      return false;
    }
  }
}

export function getSharedWebSocket(url) {
  if (globalThis.__HOMENAVI_DEMO__) return globalThis.__HOMENAVI_DEMO__.webSocket(url);
  const key = String(url || '').trim();
  if (!key) {
    throw new Error('getSharedWebSocket requires a url');
  }

  const store = getStore();
  let entry = store.get(key);
  if (!entry) {
    entry = new SharedWebSocket(key);
    store.set(key, entry);
  }
  return entry;
}
