export function isAbort(error: unknown): boolean {
  return error instanceof DOMException
    ? error.name === "AbortError"
    : error instanceof Error && error.name === "AbortError";
}

export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function abortError(): DOMException {
  return new DOMException("Aborted", "AbortError");
}

export async function fetchText(url: string, signal: AbortSignal, headers: Record<string, string>, ms = 25_000): Promise<string> {
  const timed = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    timed.abort();
  }, ms);
  const onParent = () => timed.abort();
  if (signal.aborted) onParent();
  else signal.addEventListener("abort", onParent, { once: true });
  try {
    const res = await fetch(url, { signal: timed.signal, headers });
    if (!res.ok) throw new Error(`Request failed (${res.status}).`);
    return await res.text();
  } catch (error) {
    if (timedOut) throw new Error("The request timed out. Try again in a moment.");
    if (isAbort(error)) throw error;
    if (error instanceof Error && error.message.startsWith("Request failed")) throw error;
    throw new Error("The network request failed.");
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", onParent);
  }
}

export async function mapPool<T, R>(
  items: T[],
  limit: number,
  gapMs: number,
  fn: (item: T) => Promise<R>,
  signal?: AbortSignal,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  async function worker(workerIndex: number) {
    if (gapMs > 0 && workerIndex > 0) await sleep(gapMs * workerIndex, signal);
    while (cursor < items.length) {
      if (signal?.aborted) throw abortError();
      const index = cursor;
      cursor += 1;
      results[index] = await fn(items[index]);
      if (gapMs > 0 && cursor < items.length) await sleep(gapMs * Math.max(1, limit - 1), signal);
    }
  }
  const workers = Math.min(Math.max(limit, 1), items.length);
  if (workers === 0) return [];
  await Promise.all(Array.from({ length: workers }, (_, i) => worker(i)));
  return results;
}

export async function withRetry<T>(fn: () => Promise<T>, attempts = 2): Promise<T> {
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (error) {
      if (isAbort(error)) throw error;
      last = error;
      if (i < attempts - 1) await sleep(350 * (i + 1));
    }
  }
  throw last instanceof Error ? last : new Error("The request failed.");
}
