import { normalizeBaseUrl } from './allowlist';
import type { FilterStore } from './store';
import { LIMITS, type FilterInput, type SharedFilter } from './types';
import { checkRead, checkWrite, fetchDisplayName, type Access, type FetchFn } from './youtrack';

export interface Deps {
  store: FilterStore;
  fetch: FetchFn;
  extraHosts: string[];
  now?: () => number;
  newId?: () => string;
}

const BOARD_ID = /^\d+-\d+$/;
const ROUTE = /^\/boards\/([^/]+)\/filters$/;

// Requests are authenticated with a bearer token, not cookies, so any origin may call the API.
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, If-Match, X-YouTrack-Base-Url',
  'Access-Control-Max-Age': '86400',
  // Lets a page on the public internet reach a backend running on localhost during development.
  'Access-Control-Allow-Private-Network': 'true',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

function error(status: number, code: string): Response {
  return json({ error: code }, status);
}

function accessError(access: Exclude<Access, 'ok'>): Response {
  if (access === 'unauthorized') return error(401, 'unauthorized');
  if (access === 'forbidden') return error(403, 'forbidden');
  return error(502, 'youtrack_unavailable');
}

function parseBearerToken(request: Request): string | null {
  const match = /^Bearer (\S{1,4096})$/.exec(request.headers.get('Authorization') ?? '');
  return match ? match[1] : null;
}

function parseFilterInputs(body: unknown): FilterInput[] | null {
  if (typeof body !== 'object' || body === null) return null;
  const filters = (body as { filters?: unknown }).filters;
  if (!Array.isArray(filters) || filters.length > LIMITS.maxFilters) return null;

  const result: FilterInput[] = [];
  for (const item of filters) {
    if (typeof item !== 'object' || item === null) return null;
    const { id, label, query } = item as Record<string, unknown>;
    if (typeof label !== 'string' || typeof query !== 'string') return null;
    if (id !== undefined && typeof id !== 'string') return null;

    const trimmedLabel = label.trim();
    const trimmedQuery = query.trim();
    if (!trimmedLabel || trimmedLabel.length > LIMITS.maxLabelLength) return null;
    if (!trimmedQuery || trimmedQuery.length > LIMITS.maxQueryLength) return null;

    result.push({ id, label: trimmedLabel, query: trimmedQuery });
  }
  return result;
}

/**
 * Applies the client's list to the stored one. Authorship comes from the verified token owner,
 * never from the client: unchanged filters keep their stored author and date.
 * Returns null if the client references an unknown or duplicate id.
 */
function mergeFilters(
  inputs: FilterInput[],
  current: SharedFilter[],
  author: string,
  now: number,
  newId: () => string,
): SharedFilter[] | null {
  const byId = new Map(current.map((filter) => [filter.id, filter]));
  const seen = new Set<string>();
  const merged: SharedFilter[] = [];

  for (const input of inputs) {
    if (input.id === undefined) {
      merged.push({
        id: newId(),
        label: input.label,
        query: input.query,
        createdBy: author,
        updatedBy: author,
        updatedAt: now,
      });
      continue;
    }

    const previous = byId.get(input.id);
    if (!previous || seen.has(input.id)) return null;
    seen.add(input.id);

    const unchanged = previous.label === input.label && previous.query === input.query;
    merged.push(
      unchanged
        ? previous
        : {
            ...previous,
            label: input.label,
            query: input.query,
            updatedBy: author,
            updatedAt: now,
          },
    );
  }
  return merged;
}

export async function handleRequest(request: Request, deps: Deps): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const route = ROUTE.exec(new URL(request.url).pathname);
  if (!route) return error(404, 'not_found');
  if (request.method !== 'GET' && request.method !== 'PUT') return error(405, 'method_not_allowed');

  const boardId = route[1];
  if (!BOARD_ID.test(boardId)) return error(400, 'invalid_board_id');

  const baseUrl = normalizeBaseUrl(
    request.headers.get('X-YouTrack-Base-Url') ?? '',
    deps.extraHosts,
  );
  if (!baseUrl) return error(400, 'invalid_base_url');

  const token = parseBearerToken(request);
  if (!token) return error(401, 'unauthorized');

  if (request.method === 'GET') {
    const access = await checkRead(deps.fetch, baseUrl, boardId, token);
    if (access !== 'ok') return accessError(access);

    const document = await deps.store.get(baseUrl, boardId);
    return json(document ?? { filters: [], version: 0 });
  }

  const ifMatch = request.headers.get('If-Match');
  if (ifMatch === null || !/^\d+$/.test(ifMatch)) return error(428, 'if_match_required');
  const expectedVersion = Number(ifMatch);

  const text = await request.text();
  if (new TextEncoder().encode(text).length > LIMITS.maxBodyBytes) {
    return error(413, 'body_too_large');
  }
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return error(400, 'invalid_body');
  }
  const inputs = parseFilterInputs(body);
  if (!inputs) return error(400, 'invalid_body');

  const access = await checkWrite(deps.fetch, baseUrl, boardId, token);
  if (access !== 'ok') return accessError(access);

  const author = await fetchDisplayName(deps.fetch, baseUrl, token);
  if (!author) return error(502, 'youtrack_unavailable');

  const current = (await deps.store.get(baseUrl, boardId)) ?? { filters: [], version: 0 };
  if (current.version !== expectedVersion) return json(current, 409);

  const merged = mergeFilters(
    inputs,
    current.filters,
    author,
    (deps.now ?? Date.now)(),
    deps.newId ?? (() => crypto.randomUUID()),
  );
  if (!merged) return error(400, 'invalid_body');

  const version = await deps.store.put(baseUrl, boardId, merged, expectedVersion);
  if (version === null) {
    const latest = (await deps.store.get(baseUrl, boardId)) ?? { filters: [], version: 0 };
    return json(latest, 409);
  }
  return json({ filters: merged, version });
}
