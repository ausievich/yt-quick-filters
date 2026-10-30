import type { Deps } from '../src/handler';
import type { FilterStore } from '../src/store';
import type { BoardDocument, SharedFilter } from '../src/types';

export const BASE_URL = 'https://team.youtrack.cloud';
export const TOKEN = 'perm:secret-token-value';

export class MemoryStore implements FilterStore {
  documents = new Map<string, BoardDocument>();
  failNextPut = false;

  async get(baseUrl: string, boardId: string): Promise<BoardDocument | null> {
    return this.documents.get(`${baseUrl}|${boardId}`) ?? null;
  }

  async put(
    baseUrl: string,
    boardId: string,
    filters: SharedFilter[],
    expectedVersion: number,
  ): Promise<number | null> {
    const key = `${baseUrl}|${boardId}`;
    const current = this.documents.get(key);
    if (this.failNextPut || (current?.version ?? 0) !== expectedVersion) {
      this.failNextPut = false;
      return null;
    }
    this.documents.set(key, { filters, version: expectedVersion + 1 });
    return expectedVersion + 1;
  }
}

export interface YouTrackBehavior {
  readStatus: number;
  writeStatus: number;
  userStatus: number;
  fullName: string;
}

export interface UpstreamCall {
  url: string;
  method: string;
  body?: unknown;
  redirect?: string;
}

/** Stands in for YouTrack: answers the three endpoints the backend calls. */
export function fakeYouTrack(behavior: Partial<YouTrackBehavior> = {}) {
  const settings: YouTrackBehavior = {
    readStatus: 200,
    writeStatus: 200,
    userStatus: 200,
    fullName: 'Anna Editor',
    ...behavior,
  };
  const calls: UpstreamCall[] = [];

  const fetch: Deps['fetch'] = async (input, init) => {
    const method = init?.method ?? 'GET';
    calls.push({ url: input, method, body: init?.body, redirect: init?.redirect });

    if (input.includes('/api/users/me')) {
      return new Response(JSON.stringify({ fullName: settings.fullName, login: 'anna' }), {
        status: settings.userStatus,
      });
    }
    if (input.includes('/api/agiles/')) {
      return new Response('{}', {
        status: method === 'POST' ? settings.writeStatus : settings.readStatus,
      });
    }
    return new Response('not found', { status: 404 });
  };

  return { fetch, calls, settings };
}

export function makeDeps(behavior: Partial<YouTrackBehavior> = {}, overrides: Partial<Deps> = {}) {
  const store = new MemoryStore();
  const youtrack = fakeYouTrack(behavior);
  let idCounter = 0;
  const deps: Deps = {
    store,
    fetch: youtrack.fetch,
    extraHosts: [],
    now: () => 1_700_000_000_000,
    newId: () => `id-${++idCounter}`,
    ...overrides,
  };
  return { deps, store, youtrack };
}

export function apiRequest(
  method: string,
  options: {
    boardId?: string;
    baseUrl?: string | null;
    token?: string | null;
    ifMatch?: string;
    body?: unknown;
    rawBody?: string;
  } = {},
): Request {
  const headers: Record<string, string> = {};
  const baseUrl = options.baseUrl === undefined ? BASE_URL : options.baseUrl;
  const token = options.token === undefined ? TOKEN : options.token;
  if (baseUrl !== null) headers['X-YouTrack-Base-Url'] = baseUrl;
  if (token !== null) headers.Authorization = `Bearer ${token}`;
  if (options.ifMatch !== undefined) headers['If-Match'] = options.ifMatch;

  const body =
    options.rawBody ?? (options.body === undefined ? undefined : JSON.stringify(options.body));
  return new Request(`https://backend.example/boards/${options.boardId ?? '204-2'}/filters`, {
    method,
    headers,
    body,
  });
}
