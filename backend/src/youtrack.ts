export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

export type Access = 'ok' | 'unauthorized' | 'forbidden' | 'error';

function toAccess(status: number): Access {
  if (status === 200) return 'ok';
  if (status === 401) return 'unauthorized';
  if (status === 403 || status === 404) return 'forbidden';
  return 'error';
}

async function request(
  fetchFn: FetchFn,
  url: string,
  token: string,
  init: RequestInit = {},
): Promise<Response | null> {
  try {
    return await fetchFn(url, {
      ...init,
      // A redirect would send the token to a host that was never checked against the allowlist.
      redirect: 'manual',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
        ...(init.method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
      },
    });
  } catch {
    return null;
  }
}

/** The user can open the board. */
export async function checkRead(
  fetchFn: FetchFn,
  baseUrl: string,
  boardId: string,
  token: string,
): Promise<Access> {
  const response = await request(fetchFn, `${baseUrl}/api/agiles/${boardId}?fields=id`, token);
  return response ? toAccess(response.status) : 'error';
}

/**
 * The user can edit the board. YouTrack has no "can edit" field, so this sends an empty update:
 * 200 for users who can edit the board, 403 for everyone else, and nothing changes.
 */
export async function checkWrite(
  fetchFn: FetchFn,
  baseUrl: string,
  boardId: string,
  token: string,
): Promise<Access> {
  const response = await request(fetchFn, `${baseUrl}/api/agiles/${boardId}?fields=id`, token, {
    method: 'POST',
    body: '{}',
  });
  return response ? toAccess(response.status) : 'error';
}

/** Display name of the token owner, or null if it cannot be read. */
export async function fetchDisplayName(
  fetchFn: FetchFn,
  baseUrl: string,
  token: string,
): Promise<string | null> {
  const response = await request(fetchFn, `${baseUrl}/api/users/me?fields=fullName,login`, token);
  if (!response || response.status !== 200) return null;
  try {
    const data = (await response.json()) as { fullName?: string; login?: string };
    return data.fullName || data.login || null;
  } catch {
    return null;
  }
}
