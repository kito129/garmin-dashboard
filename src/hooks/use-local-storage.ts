import { useCallback, useMemo, useSyncExternalStore } from "react";

const CHANGE_EVENT = "local-storage-change";

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

// Per-browser UI preferences (visible columns, last tab). The server snapshot is always the
// default, so hydration matches and the stored value applies right after.
export function useLocalStorage<T>(key: string, initial: T): [T, (value: T) => void] {
  // Serialized so callers can pass a fresh object literal on every render.
  const initialJson = JSON.stringify(initial);

  const subscribe = useCallback(
    (onChange: () => void) => {
      const onStorage = (event: Event) => {
        if (!(event instanceof StorageEvent) || event.key === key) onChange();
      };
      window.addEventListener("storage", onStorage);
      window.addEventListener(CHANGE_EVENT, onStorage);
      return () => {
        window.removeEventListener("storage", onStorage);
        window.removeEventListener(CHANGE_EVENT, onStorage);
      };
    },
    [key],
  );

  const raw = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  );

  const value = useMemo(() => {
    try {
      return JSON.parse(raw ?? initialJson) as T;
    } catch {
      return JSON.parse(initialJson) as T;
    }
  }, [raw, initialJson]);

  const setValue = useCallback(
    (next: T) => {
      try {
        window.localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Storage can be unavailable (private mode); the preference just won't persist.
      }
      window.dispatchEvent(new Event(CHANGE_EVENT));
    },
    [key],
  );

  return [value, setValue];
}
