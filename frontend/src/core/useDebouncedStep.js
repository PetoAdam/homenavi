export const STEP_DEBOUNCE_MS = 400;
const scopes = new Map();

function scopeState(scope) {
  if (!scope) return null;
  if (!scopes.has(scope)) scopes.set(scope, { active: false, waiting: new Set() });
  return scopes.get(scope);
}

// Each frontend supplies its own React instance; Metro and Vite resolve dependencies separately.
export function useDebouncedStep(onCommit, disabled, hooks, scope) {
  const [draft, setDraft] = hooks.useState(null);
  const queued = hooks.useRef(null);
  const timer = hooks.useRef(null);
  const disabledRef = hooks.useRef(disabled);
  const mounted = hooks.useRef(false);
  const generation = hooks.useRef(0);

  const send = () => {
    const item = queued.current;
    if (!item) return;
    if (mounted.current && disabledRef.current) {
      item.ready = true;
      return;
    }
    const state = scopeState(item.scope);
    if (state?.active) {
      item.ready = true;
      if (!item.waiter) {
        item.waiter = () => { item.waiter = null; send(); };
        state.waiting.add(item.waiter);
      }
      return;
    }
    if (state) state.active = true;
    queued.current = null;
    timer.current = null;
    const version = item.version;
    const finish = () => {
      if (state) {
        state.active = false;
        const waiting = [...state.waiting];
        state.waiting.clear();
        waiting.forEach((wake) => wake());
        if (!state.active && !state.waiting.size) scopes.delete(item.scope);
      }
      if (mounted.current && generation.current === version) setDraft(null);
    };
    try {
      Promise.resolve(item.commit(item.value))
        .then((result) => { if (result === false) console.warn('Numeric control command was not sent.'); })
        .catch((error) => console.warn('Numeric control command failed.', error))
        .finally(finish);
    } catch (error) {
      console.warn('Numeric control command failed.', error);
      finish();
    }
  };

  const removeWaiter = () => {
    const item = queued.current;
    if (!item?.waiter) return;
    const state = scopes.get(item.scope);
    state?.waiting.delete(item.waiter);
    if (state && !state.active && !state.waiting.size) scopes.delete(item.scope);
  };

  hooks.useEffect(() => {
    disabledRef.current = disabled;
    if (!disabled && queued.current?.ready) send();
  }, [disabled]);

  hooks.useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (timer.current) clearTimeout(timer.current);
      if (queued.current) send();
    };
  }, []);

  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    removeWaiter();
    queued.current = null;
    generation.current += 1;
    setDraft(null);
  };

  const schedule = (value) => {
    if (timer.current) clearTimeout(timer.current);
    removeWaiter();
    const version = ++generation.current;
    queued.current = { value, commit: onCommit, scope, version, ready: false, waiter: null };
    setDraft(value);
    timer.current = setTimeout(() => {
      timer.current = null;
      if (!queued.current || queued.current.version !== version) return;
      if (disabledRef.current) queued.current.ready = true;
      else send();
    }, STEP_DEBOUNCE_MS);
  };

  return { draft, schedule, cancel };
}
