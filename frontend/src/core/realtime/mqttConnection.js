import Paho from 'paho-mqtt';

function joinPath(basePath, suffix) {
  const base = (!basePath || basePath === '/') ? '' : basePath.replace(/\/$/, '');
  const next = String(suffix || '').startsWith('/') ? String(suffix || '') : `/${String(suffix || '')}`;
  return `${base}${next}`;
}

export function buildWsConfig(path, baseUrl) {
  const gateway = new URL(baseUrl);
  if (!['http:', 'https:', 'ws:', 'wss:'].includes(gateway.protocol) || !gateway.hostname || gateway.username || gateway.password || gateway.search || gateway.hash) {
    throw new Error('Invalid MQTT gateway address');
  }
  const useSSL = gateway.protocol === 'https:' || gateway.protocol === 'wss:';
  const port = gateway.port ? Number(gateway.port) : (useSSL ? 443 : 80);
  const fullPath = joinPath(gateway.pathname, path);
  return {
    host: gateway.hostname,
    port,
    path: fullPath,
    useSSL,
  };
}

function computeBackoffMs(attempt) {
  const capped = Math.min(Math.max(0, attempt), 6);
  return Math.min(30_000, 1500 * (2 ** capped));
}

function mqttTopicMatches(filter, topic) {
  const f = String(filter || '');
  const t = String(topic || '');
  if (!f || !t) return false;
  if (f === t) return true;

  const fp = f.split('/');
  const tp = t.split('/');

  for (let i = 0, j = 0; i < fp.length; i += 1, j += 1) {
    const seg = fp[i];
    if (seg === '#') {
      return true;
    }
    if (j >= tp.length) {
      return false;
    }
    if (seg === '+') {
      continue;
    }
    if (seg !== tp[j]) {
      return false;
    }
  }

  return fp[fp.length - 1] === '#' || fp.length === tp.length;
}

export class SharedMqttConnection {
  constructor({ path, clientIdPrefix, baseUrl }) {
    this.cfg = buildWsConfig(path, baseUrl);
    this.path = path;
    this.clientIdPrefix = clientIdPrefix || 'rt';

    this.client = null;
    this.status = 'idle'; // idle|connecting|connected|disconnected|error
    this.reconnectAttempt = 0;
    this.reconnectTimer = null;
    this.idleDisconnectTimer = null;

    this.subscriptions = new Map(); // filter -> { handlers:Set<fn>, ackListeners:Set<fn>, subscribed:boolean, subscribedAt:number }
    this.statusListeners = new Set();
  }

  _getOrCreateSubscriptionEntry(filter) {
    const key = String(filter || '').trim();
    if (!key) return null;
    if (!this.subscriptions.has(key)) {
      this.subscriptions.set(key, {
        handlers: new Set(),
        ackListeners: new Set(),
        subscribed: false,
        subscribedAt: 0,
      });
    }
    return this.subscriptions.get(key);
  }

  _resetSubscriptionState() {
    for (const entry of this.subscriptions.values()) {
      if (!entry) continue;
      entry.subscribed = false;
      entry.subscribedAt = 0;
    }
  }

  _emitStatus(next, detail) {
    this.status = next;
    for (const cb of this.statusListeners) {
      try {
        cb({ status: next, connected: next === 'connected', detail });
      } catch {
        // ignore
      }
    }
  }

  _hasActiveListeners() {
    for (const entry of this.subscriptions.values()) {
      if (entry?.handlers && entry.handlers.size) return true;
    }
    return false;
  }

  _clearReconnectTimer() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  _clearIdleDisconnectTimer() {
    if (this.idleDisconnectTimer) {
      clearTimeout(this.idleDisconnectTimer);
      this.idleDisconnectTimer = null;
    }
  }

  _scheduleReconnect() {
    this._clearReconnectTimer();
    if (!this._hasActiveListeners()) return;
    const delay = computeBackoffMs(this.reconnectAttempt);
    this.reconnectAttempt = Math.min(this.reconnectAttempt + 1, 6);
    this.reconnectTimer = setTimeout(() => this._connect(), delay);
  }

  _ensureClient() {
    if (this.client) return this.client;
    const id = `${this.clientIdPrefix}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const client = new Paho.Client(this.cfg.host, Number(this.cfg.port), this.cfg.path, id);
    this.client = client;

    client.onConnectionLost = (response) => {
      if (client !== this.client) return;
      this._resetSubscriptionState();
      this._emitStatus('disconnected', response);
      if (this._hasActiveListeners()) {
        this._scheduleReconnect();
      }
    };

    client.onMessageArrived = (message) => {
      if (client !== this.client) return;
      if (!message || !message.destinationName) return;
      const topic = message.destinationName;
      const payloadString = typeof message.payloadString === 'string' ? message.payloadString : '';
      const payloadBytes = message.payloadBytes;

      for (const [filter, entry] of this.subscriptions.entries()) {
        const handlers = entry?.handlers;
        if (!handlers || handlers.size === 0) continue;
        if (!mqttTopicMatches(filter, topic)) continue;
        for (const handler of handlers) {
          try {
            handler({ topic, payloadString, payloadBytes, raw: message });
          } catch {
            // ignore
          }
        }
      }
    };

    return client;
  }

  _connect() {
    this._clearIdleDisconnectTimer();
    if (!this._hasActiveListeners()) {
      return;
    }

    if (this.status === 'connecting') {
      return;
    }

    const client = this._ensureClient();
    if (typeof client.isConnected === 'function' && client.isConnected()) {
      this._emitStatus('connected');
      this._ensureBrokerSubscriptions();
      return;
    }

    this._emitStatus('connecting');

    try {
      client.connect({
        useSSL: this.cfg.useSSL,
        timeout: 6,
        mqttVersion: 4,
        cleanSession: true,
        onSuccess: () => {
          if (client !== this.client) {
            try { client.disconnect(); } catch { /* already disconnected */ }
            return;
          }
          this.reconnectAttempt = 0;
          this._resetSubscriptionState();
          this._emitStatus('connected');
          this._ensureBrokerSubscriptions();
        },
        onFailure: (err) => {
          if (client !== this.client) return;
          this._emitStatus('error', err);
          try {
            client.disconnect();
          } catch {
            // ignore
          }
          if (this._hasActiveListeners()) {
            this._scheduleReconnect();
          }
        },
      });
    } catch (err) {
      this._emitStatus('error', err);
      if (this._hasActiveListeners()) {
        this._scheduleReconnect();
      }
    }
  }

  _ensureBrokerSubscriptions() {
    const client = this.client;
    if (!client || typeof client.isConnected !== 'function' || !client.isConnected()) return;

    for (const [filter, entry] of this.subscriptions.entries()) {
      const handlers = entry?.handlers;
      if (!handlers || handlers.size === 0) continue;
      if (entry.subscribed) continue;
      try {
        client.subscribe(filter, {
          qos: 0,
          onSuccess: () => {
            if (client !== this.client) return;
            const current = this.subscriptions.get(filter);
            if (!current) return;
            current.subscribed = true;
            current.subscribedAt = Date.now();
            for (const listener of current.ackListeners) {
              try {
                listener({ filter, subscribedAt: current.subscribedAt });
              } catch {
                // ignore
              }
            }
          },
          onFailure: (err) => {
            if (client !== this.client) return;
            this._subscriptionFailed(filter, err);
          },
        });
      } catch (error) {
        this._subscriptionFailed(filter, error);
        break;
      }
    }
  }

  _subscriptionFailed(filter, error) {
    const client = this.client;
    this.client = null;
    this._resetSubscriptionState();
    this._emitStatus('error', { filter, error });
    if (client?.isConnected?.()) {
      try { client.disconnect(); } catch (reason) { console.warn('MQTT disconnect failed.', reason); }
    }
    this._scheduleReconnect();
  }

  onStatus(cb) {
    if (typeof cb !== 'function') return () => {};
    this.statusListeners.add(cb);
    try {
      cb({ status: this.status, connected: this.status === 'connected' });
    } catch {
      // ignore
    }
    return () => {
      this.statusListeners.delete(cb);
    };
  }

  subscribe(filter, handler, options = {}) {
    const topicFilter = String(filter || '').trim();
    if (!topicFilter || typeof handler !== 'function') {
      return () => {};
    }

    this._clearIdleDisconnectTimer();

    const entry = this._getOrCreateSubscriptionEntry(topicFilter);
    if (!entry) {
      return () => {};
    }
    entry.handlers.add(handler);
    const onSubscribed = typeof options.onSubscribed === 'function' ? options.onSubscribed : null;
    if (onSubscribed) {
      entry.ackListeners.add(onSubscribed);
      if (entry.subscribed) {
        try {
          onSubscribed({ filter: topicFilter, subscribedAt: entry.subscribedAt || Date.now() });
        } catch {
          // ignore
        }
      }
    }

    this._connect();

    // If we are already connected, subscribe immediately.
    this._ensureBrokerSubscriptions();

    return () => {
      const current = this.subscriptions.get(topicFilter);
      if (current) {
        current.handlers.delete(handler);
        if (onSubscribed) {
          current.ackListeners.delete(onSubscribed);
        }
        if (current.handlers.size === 0) {
          this.subscriptions.delete(topicFilter);
          try {
            this.client?.unsubscribe?.(topicFilter);
          } catch {
            // ignore
          }
        }
      }

      if (!this._hasActiveListeners()) {
        this._scheduleIdleDisconnect();
      }
    };
  }

  _scheduleIdleDisconnect() {
    this._clearReconnectTimer();
    this._clearIdleDisconnectTimer();

    // Keep it around briefly to avoid connect/disconnect thrash on route changes.
    this.idleDisconnectTimer = setTimeout(() => {
      if (this._hasActiveListeners()) return;
      try {
        this.client?.disconnect?.();
      } catch {
        // ignore
      }
      this.client = null;
      this._emitStatus('idle');
    }, 60_000);
  }

  reconnect(reason = 'manual') {
    this._clearReconnectTimer();
    this._clearIdleDisconnectTimer();

    const client = this.client;
    this.client = null;
    this._resetSubscriptionState();

    if (client) {
      try {
        client.onConnectionLost = null;
      } catch {
        // ignore
      }
      try {
        if (typeof client.isConnected === 'function' && client.isConnected()) {
          client.disconnect();
        }
      } catch {
        // ignore
      }
    }

    this._emitStatus('disconnected', { reason });
    if (this._hasActiveListeners()) {
      this._connect();
    }
  }

  dispose() {
    this._clearReconnectTimer();
    this._clearIdleDisconnectTimer();
    const client = this.client;
    this.client = null;
    this.subscriptions.clear();
    this.statusListeners.clear();
    if (client?.isConnected?.()) client.disconnect();
  }

  publish(topic, payloadString, { qos = 0, retained = false } = {}) {
    const client = this.client;
    if (!client || typeof client.isConnected !== 'function' || !client.isConnected()) {
      throw new Error('Not connected');
    }
    const message = new Paho.Message(String(payloadString ?? ''));
    message.destinationName = String(topic || '');
    message.qos = qos;
    message.retained = retained;
    client.send(message);
  }

  isConnected() {
    const c = this.client;
    return Boolean(c && typeof c.isConnected === 'function' && c.isConnected());
  }
}
