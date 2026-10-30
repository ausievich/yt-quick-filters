-- One document per (YouTrack base URL, board id).
CREATE TABLE IF NOT EXISTS board_filters (
  base_url   TEXT    NOT NULL,
  board_id   TEXT    NOT NULL,
  filters    TEXT    NOT NULL, -- JSON array of SharedFilter, in display order
  version    INTEGER NOT NULL,
  updated_at INTEGER NOT NULL, -- epoch milliseconds
  PRIMARY KEY (base_url, board_id)
);
