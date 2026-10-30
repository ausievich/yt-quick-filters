/**
 * Shared Filters API
 * Talks to the shared-filters backend. The backend verifies board access by calling YouTrack
 * with the user's own token, so the token and the YouTrack URL travel with every request.
 */

import { TokenManager } from './tokenManager';
import { SharedDocument, SharedFilterInput } from '../types';

export class SharedFiltersError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    // The document stored on the backend, sent with a version conflict (409).
    public readonly latest?: SharedDocument,
  ) {
    super(message);
  }
}

export class SharedFiltersAPI {
  private readonly backendUrl: string;
  private readonly tokenManager = TokenManager.getInstance();

  constructor(backendUrl: string) {
    this.backendUrl = backendUrl.replace(/\/+$/, '');
  }

  public async fetchFilters(boardId: string): Promise<SharedDocument> {
    return this.request(boardId, 'GET');
  }

  public async saveFilters(
    boardId: string,
    filters: SharedFilterInput[],
    version: number,
  ): Promise<SharedDocument> {
    return this.request(boardId, 'PUT', { filters }, version);
  }

  private async request(
    boardId: string,
    method: 'GET' | 'PUT',
    body?: { filters: SharedFilterInput[] },
    version?: number,
  ): Promise<SharedDocument> {
    await this.tokenManager.hasValidToken();
    const token = this.tokenManager.getTokenForCurrentDomain();
    if (!token) {
      throw new SharedFiltersError('No YouTrack token found', 401);
    }

    const headers: Record<string, string> = {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
      'X-YouTrack-Base-Url': this.tokenManager.getApiBaseUrlForCurrentDomain(),
    };
    if (body) headers['Content-Type'] = 'application/json';
    if (version !== undefined) headers['If-Match'] = String(version);

    let response: Response;
    try {
      response = await fetch(`${this.backendUrl}/boards/${encodeURIComponent(boardId)}/filters`, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (error) {
      throw new SharedFiltersError(
        `Network error: ${error instanceof Error ? error.message : 'Unknown error'}`,
        0,
      );
    }

    if (response.ok) {
      return (await response.json()) as SharedDocument;
    }

    let payload: Partial<SharedDocument> & { error?: string } = {};
    try {
      payload = await response.json();
    } catch {
      // Not JSON: keep the status only.
    }

    throw new SharedFiltersError(
      payload.error ?? `Request failed: ${response.status}`,
      response.status,
      response.status === 409 ? (payload as SharedDocument) : undefined,
    );
  }
}
