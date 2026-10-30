/** A filter as stored and returned by the backend. Array order is the display order. */
export interface SharedFilter {
  id: string;
  label: string;
  query: string;
  createdBy: string;
  updatedBy: string;
  updatedAt: number; // epoch milliseconds
}

/** A filter as sent by the client. `id` is absent for new filters. */
export interface FilterInput {
  id?: string;
  label: string;
  query: string;
}

export interface BoardDocument {
  filters: SharedFilter[];
  version: number;
}

export const LIMITS = {
  maxBodyBytes: 32 * 1024,
  maxFilters: 50,
  maxLabelLength: 100,
  maxQueryLength: 1000,
};
