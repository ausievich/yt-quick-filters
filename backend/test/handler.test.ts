import { describe, expect, it } from 'vitest';
import { handleRequest } from '../src/handler';
import type { BoardDocument } from '../src/types';
import { BASE_URL, TOKEN, apiRequest, makeDeps } from './helpers';

const FILTERS = [
  { label: 'My bugs', query: 'for: me #Bug' },
  { label: 'Unresolved', query: '#Unresolved' },
];

async function readJson(response: Response) {
  return (await response.json()) as Record<string, unknown>;
}

describe('CORS', () => {
  it('answers preflight requests', async () => {
    const { deps } = makeDeps();
    const response = await handleRequest(
      new Request('https://backend.example/boards/204-2/filters', { method: 'OPTIONS' }),
      deps,
    );
    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Headers')).toContain('If-Match');
  });
});

describe('request validation', () => {
  it('returns 404 for unknown routes and 405 for unsupported methods', async () => {
    const { deps } = makeDeps();
    expect((await handleRequest(new Request('https://backend.example/nope'), deps)).status).toBe(
      404,
    );
    expect((await handleRequest(apiRequest('DELETE'), deps)).status).toBe(405);
  });

  it('rejects malformed board ids', async () => {
    const { deps } = makeDeps();
    for (const boardId of ['abc', '204', '204-2-3', '204-x', '%20']) {
      const response = await handleRequest(apiRequest('GET', { boardId }), deps);
      expect(response.status).toBe(400);
    }
  });

  it('rejects hosts outside the allowlist without calling them', async () => {
    const { deps, youtrack } = makeDeps();
    for (const baseUrl of ['https://evil.com', 'http://team.youtrack.cloud', null]) {
      const response = await handleRequest(apiRequest('GET', { baseUrl }), deps);
      expect(response.status).toBe(400);
    }
    expect(youtrack.calls).toHaveLength(0);
  });

  it('requires a bearer token', async () => {
    const { deps, youtrack } = makeDeps();
    const response = await handleRequest(apiRequest('GET', { token: null }), deps);
    expect(response.status).toBe(401);
    expect(youtrack.calls).toHaveLength(0);
  });
});

describe('GET /boards/:id/filters', () => {
  it('returns an empty document for a board without shared filters', async () => {
    const { deps } = makeDeps();
    const response = await handleRequest(apiRequest('GET'), deps);
    expect(response.status).toBe(200);
    expect(await readJson(response)).toEqual({ filters: [], version: 0 });
  });

  it('returns stored filters', async () => {
    const { deps, store } = makeDeps();
    const document: BoardDocument = {
      version: 3,
      filters: [
        { id: 'a', label: 'L', query: 'q', createdBy: 'Anna', updatedBy: 'Anna', updatedAt: 1 },
      ],
    };
    store.documents.set(`${BASE_URL}|204-2`, document);
    const response = await handleRequest(apiRequest('GET'), deps);
    expect(await readJson(response)).toEqual(document);
  });

  it('checks board access with the caller token', async () => {
    const { deps, youtrack } = makeDeps();
    await handleRequest(apiRequest('GET'), deps);
    expect(youtrack.calls).toHaveLength(1);
    expect(youtrack.calls[0]).toMatchObject({
      url: `${BASE_URL}/api/agiles/204-2?fields=id`,
      method: 'GET',
      redirect: 'manual',
    });
  });

  it.each([
    [401, 401],
    [403, 403],
    [404, 403],
    [500, 502],
  ])('maps YouTrack status %i to %i', async (readStatus, expected) => {
    const { deps } = makeDeps({ readStatus });
    const response = await handleRequest(apiRequest('GET'), deps);
    expect(response.status).toBe(expected);
  });

  it('returns 502 when YouTrack is unreachable', async () => {
    const { deps } = makeDeps(
      {},
      {
        fetch: async () => {
          throw new Error('network down');
        },
      },
    );
    const response = await handleRequest(apiRequest('GET'), deps);
    expect(response.status).toBe(502);
  });
});

describe('PUT /boards/:id/filters', () => {
  it('requires If-Match', async () => {
    const { deps } = makeDeps();
    for (const ifMatch of [undefined, 'abc', '-1']) {
      const response = await handleRequest(
        apiRequest('PUT', { ifMatch, body: { filters: FILTERS } }),
        deps,
      );
      expect(response.status).toBe(428);
    }
  });

  it('rejects users who cannot edit the board and leaves the store untouched', async () => {
    const { deps, store } = makeDeps({ writeStatus: 403 });
    const response = await handleRequest(
      apiRequest('PUT', { ifMatch: '0', body: { filters: FILTERS } }),
      deps,
    );
    expect(response.status).toBe(403);
    expect(store.documents.size).toBe(0);
  });

  it('probes edit rights with an empty update', async () => {
    const { deps, youtrack } = makeDeps();
    await handleRequest(apiRequest('PUT', { ifMatch: '0', body: { filters: FILTERS } }), deps);
    const probe = youtrack.calls.find((call) => call.method === 'POST');
    expect(probe).toMatchObject({
      url: `${BASE_URL}/api/agiles/204-2?fields=id`,
      body: '{}',
      redirect: 'manual',
    });
  });

  it('creates the first version with the author taken from YouTrack', async () => {
    const { deps, store } = makeDeps();
    const response = await handleRequest(
      apiRequest('PUT', { ifMatch: '0', body: { filters: FILTERS } }),
      deps,
    );
    expect(response.status).toBe(200);
    const body = (await readJson(response)) as unknown as BoardDocument;
    expect(body.version).toBe(1);
    expect(body.filters).toEqual([
      {
        id: 'id-1',
        label: 'My bugs',
        query: 'for: me #Bug',
        createdBy: 'Anna Editor',
        updatedBy: 'Anna Editor',
        updatedAt: 1_700_000_000_000,
      },
      {
        id: 'id-2',
        label: 'Unresolved',
        query: '#Unresolved',
        createdBy: 'Anna Editor',
        updatedBy: 'Anna Editor',
        updatedAt: 1_700_000_000_000,
      },
    ]);
    expect(store.documents.get(`${BASE_URL}|204-2`)?.version).toBe(1);
  });

  it('ignores authorship fields sent by the client', async () => {
    const { deps } = makeDeps();
    const response = await handleRequest(
      apiRequest('PUT', {
        ifMatch: '0',
        body: { filters: [{ label: 'A', query: 'q', createdBy: 'Mallory', updatedBy: 'Mallory' }] },
      }),
      deps,
    );
    const body = (await readJson(response)) as unknown as BoardDocument;
    expect(body.filters[0]).toMatchObject({ createdBy: 'Anna Editor', updatedBy: 'Anna Editor' });
  });

  it('keeps the author of unchanged filters and credits the editor of changed ones', async () => {
    const { deps, store } = makeDeps({ fullName: 'Ben Editor' });
    store.documents.set(`${BASE_URL}|204-2`, {
      version: 1,
      filters: [
        { id: 'a', label: 'Old', query: 'q1', createdBy: 'Anna', updatedBy: 'Anna', updatedAt: 5 },
        { id: 'b', label: 'Same', query: 'q2', createdBy: 'Anna', updatedBy: 'Anna', updatedAt: 5 },
      ],
    });
    const response = await handleRequest(
      apiRequest('PUT', {
        ifMatch: '1',
        body: {
          filters: [
            { id: 'b', label: 'Same', query: 'q2' },
            { id: 'a', label: 'Renamed', query: 'q1' },
          ],
        },
      }),
      deps,
    );
    const body = (await readJson(response)) as unknown as BoardDocument;
    expect(body.version).toBe(2);
    expect(body.filters).toEqual([
      { id: 'b', label: 'Same', query: 'q2', createdBy: 'Anna', updatedBy: 'Anna', updatedAt: 5 },
      {
        id: 'a',
        label: 'Renamed',
        query: 'q1',
        createdBy: 'Anna',
        updatedBy: 'Ben Editor',
        updatedAt: 1_700_000_000_000,
      },
    ]);
  });

  it('returns 409 with the current document when the version is stale', async () => {
    const { deps, store } = makeDeps();
    const current: BoardDocument = { version: 4, filters: [] };
    store.documents.set(`${BASE_URL}|204-2`, current);
    const response = await handleRequest(
      apiRequest('PUT', { ifMatch: '3', body: { filters: FILTERS } }),
      deps,
    );
    expect(response.status).toBe(409);
    expect(await readJson(response)).toEqual(current);
    expect(store.documents.get(`${BASE_URL}|204-2`)).toEqual(current);
  });

  it('returns 409 when another write wins the race', async () => {
    const { deps, store } = makeDeps();
    store.failNextPut = true;
    const response = await handleRequest(
      apiRequest('PUT', { ifMatch: '0', body: { filters: FILTERS } }),
      deps,
    );
    expect(response.status).toBe(409);
  });

  it('rejects ids that are unknown or repeated', async () => {
    const { deps, store } = makeDeps();
    store.documents.set(`${BASE_URL}|204-2`, {
      version: 1,
      filters: [
        { id: 'a', label: 'L', query: 'q', createdBy: 'Anna', updatedBy: 'Anna', updatedAt: 1 },
      ],
    });
    for (const filters of [
      [{ id: 'zzz', label: 'L', query: 'q' }],
      [
        { id: 'a', label: 'L', query: 'q' },
        { id: 'a', label: 'L', query: 'q' },
      ],
    ]) {
      const response = await handleRequest(
        apiRequest('PUT', { ifMatch: '1', body: { filters } }),
        deps,
      );
      expect(response.status).toBe(400);
    }
  });

  it.each([
    ['not json', { rawBody: 'nope' }],
    ['no filters key', { body: {} }],
    ['filters not an array', { body: { filters: 'x' } }],
    ['empty label', { body: { filters: [{ label: ' ', query: 'q' }] } }],
    ['empty query', { body: { filters: [{ label: 'L', query: '' }] } }],
    ['non-string label', { body: { filters: [{ label: 1, query: 'q' }] } }],
    ['label too long', { body: { filters: [{ label: 'x'.repeat(101), query: 'q' }] } }],
    ['query too long', { body: { filters: [{ label: 'L', query: 'x'.repeat(1001) }] } }],
    [
      'too many filters',
      { body: { filters: Array.from({ length: 51 }, (_, i) => ({ label: `L${i}`, query: 'q' })) } },
    ],
  ])('rejects an invalid body: %s', async (_name, options) => {
    const { deps, youtrack } = makeDeps();
    const response = await handleRequest(apiRequest('PUT', { ifMatch: '0', ...options }), deps);
    expect(response.status).toBe(400);
    expect(youtrack.calls).toHaveLength(0);
  });

  it('rejects oversized bodies', async () => {
    const { deps } = makeDeps();
    const response = await handleRequest(
      apiRequest('PUT', { ifMatch: '0', rawBody: ' '.repeat(33 * 1024) }),
      deps,
    );
    expect(response.status).toBe(413);
  });

  it('returns 502 when the author cannot be read from YouTrack', async () => {
    const { deps, store } = makeDeps({ userStatus: 500 });
    const response = await handleRequest(
      apiRequest('PUT', { ifMatch: '0', body: { filters: FILTERS } }),
      deps,
    );
    expect(response.status).toBe(502);
    expect(store.documents.size).toBe(0);
  });
});

describe('token handling', () => {
  it('never echoes the token in responses', async () => {
    const scenarios = [
      makeDeps(),
      makeDeps({ readStatus: 403, writeStatus: 403 }),
      makeDeps({ readStatus: 500, writeStatus: 500 }),
    ];
    for (const { deps } of scenarios) {
      for (const request of [
        apiRequest('GET'),
        apiRequest('PUT', { ifMatch: '0', body: { filters: FILTERS } }),
        apiRequest('PUT', { ifMatch: '0', rawBody: 'nope' }),
      ]) {
        const text = await (await handleRequest(request, deps)).text();
        expect(text).not.toContain(TOKEN);
      }
    }
  });

  it('does not follow redirects from YouTrack', async () => {
    const { deps, youtrack } = makeDeps({ readStatus: 302 });
    const response = await handleRequest(apiRequest('GET'), deps);
    expect(response.status).toBe(502);
    expect(youtrack.calls.every((call) => call.redirect === 'manual')).toBe(true);
  });
});
