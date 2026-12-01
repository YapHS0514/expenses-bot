// Dedupe, cluster and daily-cap state in D1. Every claim is a single atomic
// statement: Sentry can deliver concurrent alerts, and the routine /fire
// endpoint has no idempotency key, so a race here means a duplicate run.

/** The subset of D1Database this module uses (lets tests back it with SQLite). */
export interface SqlDb {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      first<T = Record<string, unknown>>(): Promise<T | null>;
      run(): Promise<{ meta: { changes?: number } }>;
    };
  };
}

export type IssueStatus =
  | "received"
  | "attached"
  | "capped"
  | "fired"
  | "fire_failed"
  | "relay_only";

export type ClusterClaim = { owner: true } | { owner: false; ownerIssueId: string };

export interface Store {
  /** True when this call claimed the issue (new, or re-armed after rearmMs). */
  claimIssue(issueId: string, clusterKey: string, nowMs: number, rearmMs: number): Promise<boolean>;
  claimCluster(clusterKey: string, issueId: string, nowMs: number, windowMs: number): Promise<ClusterClaim>;
  /** New run count for `day`, or null when the cap is reached. */
  incrementDaily(day: string, cap: number): Promise<number | null>;
  setStatus(issueId: string, status: IssueStatus, nowMs: number, detail?: string): Promise<void>;
}

export class D1Store implements Store {
  constructor(private readonly db: SqlDb) {}

  async claimIssue(issueId: string, clusterKey: string, nowMs: number, rearmMs: number): Promise<boolean> {
    const row = await this.db
      .prepare(
        `INSERT INTO issues (issue_id, cluster_key, status, created_at, updated_at)
         VALUES (?1, ?2, 'received', ?3, ?3)
         ON CONFLICT(issue_id) DO UPDATE SET
           cluster_key = excluded.cluster_key, status = 'received',
           detail = NULL, updated_at = excluded.updated_at
         WHERE issues.updated_at < ?4
         RETURNING issue_id`,
      )
      .bind(issueId, clusterKey, nowMs, nowMs - rearmMs)
      .first();
    return row !== null;
  }

  async claimCluster(clusterKey: string, issueId: string, nowMs: number, windowMs: number): Promise<ClusterClaim> {
    const won = await this.db
      .prepare(
        `INSERT INTO clusters (cluster_key, issue_id, claimed_at) VALUES (?1, ?2, ?3)
         ON CONFLICT(cluster_key) DO UPDATE SET
           issue_id = excluded.issue_id, claimed_at = excluded.claimed_at
         WHERE clusters.claimed_at < ?4
         RETURNING issue_id`,
      )
      .bind(clusterKey, issueId, nowMs, nowMs - windowMs)
      .first();
    if (won) return { owner: true };
    const owner = await this.db
      .prepare(`SELECT issue_id FROM clusters WHERE cluster_key = ?1`)
      .bind(clusterKey)
      .first<{ issue_id: string }>();
    return { owner: false, ownerIssueId: owner?.issue_id ?? "unknown" };
  }

  async incrementDaily(day: string, cap: number): Promise<number | null> {
    if (cap <= 0) return null;
    const row = await this.db
      .prepare(
        `INSERT INTO daily_runs (day, count) VALUES (?1, 1)
         ON CONFLICT(day) DO UPDATE SET count = count + 1
         WHERE daily_runs.count < ?2
         RETURNING count`,
      )
      .bind(day, cap)
      .first<{ count: number }>();
    return row ? row.count : null;
  }

  async setStatus(issueId: string, status: IssueStatus, nowMs: number, detail?: string): Promise<void> {
    await this.db
      .prepare(`UPDATE issues SET status = ?2, detail = ?3, updated_at = ?4 WHERE issue_id = ?1`)
      .bind(issueId, status, detail ?? null, nowMs)
      .run();
  }
}
