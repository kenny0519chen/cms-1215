/** Dates are 'yyyy-MM-dd' Taipei dates. */
export interface TokenUsageQuery {
  dateFrom: string | null;
  dateTo: string | null;
  userId: string | null;
  project: string | null;
  model: string | null;
}

export interface TokenUsageRow {
  date: string;
  userId: string;
  userName: string;
  project: string;
  model: string;
  tokensIn: number;
  tokensOut: number;
  /** Estimated USD; null when the model has no price. */
  cost: number | null;
}

export interface TokenUsageResult {
  rows: TokenUsageRow[];
  totals: { tokensIn: number; tokensOut: number; cost: number; hasUnpriced: boolean };
}

export interface TokenUsageFilters {
  users: { userId: string; userName: string }[];
  projects: string[];
  models: string[];
}
