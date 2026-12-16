type Socket = Pick<WebSocket, 'onopen' | 'onclose' | 'onerror' | 'onmessage' | 'close'>;
type SocketFactory = (url: string) => Socket;

export function connectInventoryRealtime(baseUrl: string, onChange: () => void, createSocket: SocketFactory = (url) => new WebSocket(url)) {
  const url = new URL(baseUrl);
  if (!['http:', 'https:'].includes(url.protocol) || !url.host || url.username || url.password || url.search || url.hash) {
    throw new Error('Invalid server address for inventory updates.');
  }
  const socketUrl = `${url.protocol === 'https:' ? 'wss:' : 'ws:'}//${url.host}${url.pathname.replace(/\/+$/, '')}/ws/ers`;
  let stopped = false;
  let socket: Socket | null = null;
  let retry: ReturnType<typeof setTimeout> | null = null;
  let debounce: ReturnType<typeof setTimeout> | null = null;
  let attempts = 0;
  let connectedBefore = false;

  const schedule = () => {
    if (stopped || retry) return;
    const delay = Math.min(30000, 1500 * 2 ** Math.min(attempts++, 6));
    retry = setTimeout(() => { retry = null; connect(); }, delay);
  };
  const connect = () => {
    if (stopped) return;
    let current: Socket;
    try { current = createSocket(socketUrl); }
    catch {
      console.warn('Inventory updates could not connect; retrying.');
      schedule();
      return;
    }
    socket = current;
    current.onopen = () => {
      if (stopped || socket !== current) return;
      attempts = 0;
      if (connectedBefore) onChange();
      connectedBefore = true;
    };
    current.onmessage = () => {
      if (stopped || socket !== current) return;
      if (debounce) clearTimeout(debounce);
      debounce = setTimeout(() => { debounce = null; if (!stopped) onChange(); }, 150);
    };
    current.onerror = () => {
      if (stopped || socket !== current) return;
      console.warn('Inventory updates disconnected; reconnecting.');
      current.close();
    };
    current.onclose = () => {
      if (stopped || socket !== current) return;
      socket = null;
      schedule();
    };
  };
  connect();
  return () => {
    stopped = true;
    if (retry) clearTimeout(retry);
    if (debounce) clearTimeout(debounce);
    if (socket) {
      socket.onopen = null;
      socket.onmessage = null;
      socket.onerror = null;
      socket.onclose = null;
      socket.close();
      socket = null;
    }
  };
}
