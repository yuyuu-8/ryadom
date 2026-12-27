/** Ordinary requests: long enough for a slow mobile network, short enough not to look frozen. */
export const REQUEST_TIMEOUT_MS = 15_000;
/** Sending an image file of up to 3 MB. */
export const UPLOAD_TIMEOUT_MS = 60_000;

/** The message is matched by the backend's error mapping, which shows "no connection". */
export const TIMEOUT_MESSAGE = 'network timeout';

/** An image upload is a POST of the file itself; signing links and removing files are quick. */
export function timeoutFor(url: string, method: string | undefined): number {
  const isUpload =
    (method ?? 'GET').toUpperCase() === 'POST' &&
    /\/storage\/v1\/object\/(?!sign\/|list\/|info\/|move$|copy$)/.test(url);
  return isUpload ? UPLOAD_TIMEOUT_MS : REQUEST_TIMEOUT_MS;
}

/**
 * Wraps `fetch` so a request that gets no answer fails instead of waiting
 * forever. On a phone the answer arrives whole, so the limit covers the body too.
 */
export function fetchWithTimeout(
  inner: typeof fetch,
  pickMs: (url: string, method: string | undefined) => number = timeoutFor,
): typeof fetch {
  return async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const method = init?.method ?? (typeof input === 'object' && 'method' in input ? input.method : undefined);

    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, pickMs(url, method));

    // The caller's own cancellation keeps working.
    const outer = init?.signal;
    const forward = () => controller.abort();
    if (outer?.aborted) controller.abort();
    else outer?.addEventListener('abort', forward);

    try {
      return await inner(input, { ...init, signal: controller.signal });
    } catch (error) {
      if (timedOut) throw new Error(TIMEOUT_MESSAGE);
      throw error;
    } finally {
      clearTimeout(timer);
      outer?.removeEventListener('abort', forward);
    }
  };
}
