// AI generations currently running in this server, keyed by what they work on ("activity:42",
// "thread:abc"). A second request for the same key is refused instead of queueing behind the
// first in Ollama, and Stop can abort a generation even after the browser went away.
const running = ((globalThis as typeof globalThis & { __aiInflight?: Map<string, AbortController> }).__aiInflight ??=
  new Map());

export function beginRun(key: string): AbortController | null {
  if (running.has(key)) return null;
  const controller = new AbortController();
  running.set(key, controller);
  return controller;
}

export function endRun(key: string, controller: AbortController) {
  if (running.get(key) === controller) running.delete(key);
}

export function abortRun(key: string): boolean {
  const controller = running.get(key);
  if (!controller) return false;
  controller.abort();
  running.delete(key);
  return true;
}

export function isRunning(key: string): boolean {
  return running.has(key);
}
