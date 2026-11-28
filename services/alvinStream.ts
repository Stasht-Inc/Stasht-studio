import { API_BASE_URL, fetchWithRateLimitRetry, getAuthHeaders, tokenUtils, userUtils } from '../utils/authUtils';

// Alvin's live "Thinking" steps (contract handoff-20261114/alvin-thinking-contract.md §1–§2). A POST with
// `Accept: text/event-stream` answers with `step` events and one final `result` event { status, body } — the status and
// JSON body the plain endpoint would have sent. A JSON answer (validation before streaming, an older API) is handed back
// as it came, so callers treat both the same way.

export interface AlvinLiveStep {
  id: string;
  label: string;
  detail?: string[];
}

export type OnAlvinStep = (step: AlvinLiveStep) => void;

/** The live list after a `step` event: a new id adds a step (earlier ones are now done), the same id updates it. */
export function upsertStep(steps: AlvinLiveStep[], step: AlvinLiveStep): AlvinLiveStep[] {
  const i = steps.findIndex((s) => s.id === step.id);
  if (i === -1) return [...steps, step];
  const next = steps.slice();
  next[i] = step;
  return next;
}

export type AlvinStreamOutcome =
  // A response to feed into the normal handling: the JSON response itself, or one rebuilt from `result`.
  | { kind: 'response'; response: Response }
  // The stream ended (or broke) before `result`: the answer may still have been saved.
  | { kind: 'dropped' }
  // The saved token has expired (apiRequest's check before every request); auth data is already cleared.
  | { kind: 'expired' };

export interface SseEvent {
  event: string;
  data: string;
}

/**
 * Incremental SSE parser: feed it decoded text in any chunking; it calls onEvent for every complete event. Handles
 * CRLF / CR line ends (also split across chunks), `:` comments, multi-line data and `field:value` without a space.
 */
export function createSseParser(onEvent: (e: SseEvent) => void) {
  let buffer = '';
  let event = '';
  let data: string[] = [];

  const dispatch = () => {
    if (data.length) onEvent({ event: event || 'message', data: data.join('\n') });
    event = '';
    data = [];
  };

  const line = (l: string) => {
    if (l === '') return dispatch();
    if (l.startsWith(':')) return; // comment / ping / the padding comment
    const colon = l.indexOf(':');
    const field = colon === -1 ? l : l.slice(0, colon);
    let value = colon === -1 ? '' : l.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'event') event = value;
    else if (field === 'data') data.push(value);
  };

  const drain = (final: boolean) => {
    // A lone "\r" at the end may be the first half of a "\r\n" split across chunks.
    let text = buffer;
    let keep = '';
    if (!final && text.endsWith('\r')) {
      keep = '\r';
      text = text.slice(0, -1);
    }
    text = text.replace(/\r\n|\r/g, '\n');
    const parts = text.split('\n');
    buffer = (final ? '' : parts.pop() ?? '') + keep;
    parts.forEach(line);
  };

  return {
    push(chunk: string) {
      buffer += chunk;
      drain(false);
    },
    // The stream closed: a last event without its blank line still counts.
    end() {
      if (buffer) {
        drain(true);
      }
      dispatch();
    },
  };
}

/**
 * POSTs to an Alvin endpoint asking for the stream. `body`: a JSON object, or FormData (files). Sent with apiRequest's
 * headers (auth, property view). No 429 retry (the alvin-send throttle / daily limit: retrying can't help).
 * Network retries only for JSON (as apiRequest did) — a multipart send was never retried. Throws when fetch fails.
 */
export async function streamAlvin(path: string, body: Record<string, unknown> | FormData, onStep: OnAlvinStep): Promise<AlvinStreamOutcome> {
  const token = tokenUtils.getToken();
  if (token && tokenUtils.isTokenExpired(token)) {
    userUtils.clearAuthData();
    return { kind: 'expired' };
  }
  const isForm = body instanceof FormData;
  const { 'Content-Type': json, ...auth } = getAuthHeaders();
  const response = await fetchWithRateLimitRetry(`${API_BASE_URL}${path}`, {
    method: 'POST',
    headers: { ...auth, ...(isForm ? {} : { 'Content-Type': json }), Accept: 'text/event-stream' },
    body: isForm ? body : JSON.stringify(body),
    credentials: 'same-origin',
  }, 0, isForm ? 0 : undefined);

  const type = response.headers.get('Content-Type') || '';
  if (!type.includes('text/event-stream') || !response.body) {
    return { kind: 'response', response };
  }

  let result: { status: number; body: unknown } | null = null;
  // A `result` that isn't { status: int 100–599, body: object } (review #5): an error, never a success. Read as
  // "dropped" (generic error + the chat is read again: the answer may have been saved).
  let broken = false;
  const parser = createSseParser(({ event, data }) => {
    if (result || broken) return;
    let parsed: any;
    try {
      parsed = JSON.parse(data);
    } catch {
      if (event === 'result') broken = true;
      return;
    }
    if (event === 'step' && parsed && parsed.id != null && typeof parsed.label === 'string') {
      const detail = Array.isArray(parsed.detail) ? parsed.detail.filter((d: unknown) => typeof d === 'string' && d !== '') : undefined;
      try {
        onStep({ id: String(parsed.id), label: parsed.label, ...(detail?.length ? { detail } : {}) });
      } catch {
        // A UI problem must not break the request.
      }
    } else if (event === 'result') {
      result = validResult(parsed);
      if (!result) broken = true;
    }
  });

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parser.push(decoder.decode(value, { stream: true }));
      if (result || broken) break;
    }
    if (!result && !broken) {
      parser.push(decoder.decode());
      parser.end();
    }
  } catch {
    // Connection dropped mid-stream: handled below as "no result".
  } finally {
    if (result || broken) reader.cancel().catch(() => {});
  }

  if (!result) return { kind: 'dropped' };
  const { status, body: resultBody } = result as { status: number; body: unknown };
  return {
    kind: 'response',
    // A null-body status (204…) can't carry a body.
    response: new Response([204, 205, 304].includes(status) ? null : JSON.stringify(resultBody), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  };
}

/** `result` data as the contract has it: { status: an HTTP status (int, 200–599), body: a JSON object }; else null. */
export function validResult(parsed: unknown): { status: number; body: Record<string, unknown> } | null {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const { status, body } = parsed as { status?: unknown; body?: unknown };
  if (typeof status !== 'number' || !Number.isInteger(status) || status < 200 || status > 599) return null;
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  return { status, body: body as Record<string, unknown> };
}
