import type { BoardDocument, SharedFilter } from './types';

export interface FilterStore {
  get(baseUrl: string, boardId: string): Promise<BoardDocument | null>;
  /**
   * Saves the filters if the stored version still equals `expectedVersion`
   * (0 means no document exists yet). Returns the new version, or null on a version conflict.
   */
  put(
    baseUrl: string,
    boardId: string,
    filters: SharedFilter[],
    expectedVersion: number,
  ): Promise<number | null>;
}

export class D1FilterStore implements FilterStore {
  constructor(private readonly db: D1Database) {}

  async get(baseUrl: string, boardId: string): Promise<BoardDocument | null> {
    const row = await this.db
      .prepare('SELECT filters, version FROM board_filters WHERE base_url = ? AND board_id = ?')
      .bind(baseUrl, boardId)
      .first<{ filters: string; version: number }>();
    if (!row) return null;
    return { filters: JSON.parse(row.filters) as SharedFilter[], version: row.version };
  }

  async put(
    baseUrl: string,
    boardId: string,
    filters: SharedFilter[],
    expectedVersion: number,
  ): Promise<number | null> {
    const json = JSON.stringify(filters);
    const now = Date.now();

    const statement =
      expectedVersion === 0
        ? this.db
            .prepare(
              'INSERT OR IGNORE INTO board_filters (base_url, board_id, filters, version, updated_at) VALUES (?, ?, ?, 1, ?)',
            )
            .bind(baseUrl, boardId, json, now)
        : this.db
            .prepare(
              'UPDATE board_filters SET filters = ?, version = version + 1, updated_at = ? WHERE base_url = ? AND board_id = ? AND version = ?',
            )
            .bind(json, now, baseUrl, boardId, expectedVersion);

    const result = await statement.run();
    return result.meta.changes === 1 ? expectedVersion + 1 : null;
  }
}
