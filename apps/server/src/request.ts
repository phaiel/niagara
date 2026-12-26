const TIMEOUT_MS = 25_000;

/** Every request the server makes. It gives up in time and never follows a redirect, which could carry a token elsewhere. */
export const request = (url: string, options: RequestInit = {}) =>
  fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) });
