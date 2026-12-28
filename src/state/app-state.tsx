import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState as NativeAppState } from 'react-native';

import { clearNotifications, registerForPush, syncWidget } from '@/state/widget-sync';
import { BackendError, createBackend, type Backend, type BackendErrorCode, type Post, type Snapshot } from '@/backend';

type Status = 'loading' | 'failed' | 'ready';

type AppStateValue = {
  status: Status;
  isDemo: boolean;
  /** For reading things the shared state does not hold (memories, answers). */
  backend: Backend;
  snapshot: Snapshot | null;
  posts: Post[];
  /** Goes up with every refresh; screens that keep their own data reload on it. */
  version: number;
  reload: () => Promise<void>;
  /** Runs a backend action, then refreshes. Returns an error code, or null on success. */
  run: (action: (backend: Backend) => Promise<unknown>) => Promise<BackendErrorCode | null>;
};

const Context = createContext<AppStateValue | null>(null);

export function AppStateProvider({ children, backend: injected }: { children: ReactNode; backend?: Backend }) {
  const backend = useMemo(() => injected ?? createBackend(), [injected]);
  const [status, setStatus] = useState<Status>('loading');
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [version, setVersion] = useState(0);
  // Refreshes can overlap (realtime event during a manual reload); only the
  // newest one may write its result.
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    const ticket = ++latest.current;
    const next = await backend.load();
    const nextPosts = next.couple ? await backend.listPosts() : [];
    if (ticket !== latest.current) return;
    setSnapshot(next);
    setPosts(nextPosts);
    setVersion((current) => current + 1);
    setStatus('ready');
  }, [backend]);

  const reload = useCallback(async () => {
    try {
      await refresh();
    } catch {
      // Keep showing what we have; only a failed first load is a dead end.
      setStatus((current) => (current === 'ready' ? current : 'failed'));
    }
  }, [refresh]);

  useEffect(() => {
    // Deferred a tick so the first load starts after mount (and is cancelled
    // if the provider unmounts straight away, as in React strict mode).
    const initial = setTimeout(() => void reload(), 0);
    clearNotifications();
    const unsubscribe = backend.onChange(() => void reload());
    // Coming back to the app: catch up on anything missed while in background.
    const subscription = NativeAppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      clearNotifications();
      void reload();
    });
    return () => {
      clearTimeout(initial);
      unsubscribe();
      subscription.remove();
    };
  }, [backend, reload]);

  const run = useCallback<AppStateValue['run']>(
    async (action) => {
      try {
        await action(backend);
        await refresh();
        return null;
      } catch (error) {
        return error instanceof BackendError ? error.code : 'unknown';
      }
    },
    [backend, refresh],
  );

  // Keep the home screen widget in step with what the app knows.
  useEffect(() => {
    if (status === 'ready') syncWidget(snapshot, posts);
  }, [status, snapshot, posts]);

  // The server needs a profile to attach the phone to, so wait for the name.
  // Again when the account changes on this phone (restored from a code).
  const hasName = Boolean(snapshot?.me.name);
  const myId = snapshot?.me.id;
  useEffect(() => {
    if (hasName && myId) void registerForPush(backend);
  }, [backend, hasName, myId]);

  const value = useMemo(
    () => ({ status, isDemo: backend.isDemo, backend, snapshot, posts, version, reload, run }),
    [status, backend, snapshot, posts, version, reload, run],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useAppState(): AppStateValue {
  const value = useContext(Context);
  if (!value) throw new Error('useAppState must be used inside AppStateProvider');
  return value;
}
