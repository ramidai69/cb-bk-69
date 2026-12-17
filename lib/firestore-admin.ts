import crypto from 'node:crypto';
import { neon, type NeonQueryFunction } from '@neondatabase/serverless';
import { Pool } from 'pg';
import firebaseConfig from '../firebase-applet-config.json';

interface ServiceAccount {
  client_email: string;
  private_key: string;
  token_uri?: string;
}

interface CachedToken {
  accessToken: string;
  expiresAtMs: number;
}

let cachedToken: CachedToken | null = null;
let cachedDbUrl = '';
let cachedNeonSql: NeonQueryFunction<false, false> | null = null;
let cachedPgPool: Pool | null = null;
let pgSchemaInitPromise: Promise<boolean> | null = null;

function getPostgresConnectionString(): string {
  const candidates = [
    process.env.DATABASE_URL,
    process.env.POSTGRES_URL,
    process.env.NEON_DATABASE_URL,
  ];
  for (const raw of candidates) {
    const trimmed = raw?.trim();
    if (trimmed && /^postgres(ql)?:\/\//i.test(trimmed)) {
      return trimmed;
    }
  }
  return '';
}

function isNeonHostUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    return host.endsWith('.neon.tech') || host.includes('.neon.');
  } catch {
    return url.toLowerCase().includes('neon.tech');
  }
}

function isLocalPostgresUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0' || url.toLowerCase().includes('sslmode=disable');
  } catch {
    return false;
  }
}

function hasPostgresConfigured(): boolean {
  return Boolean(getPostgresConnectionString());
}

function getPostgresClients(): {
  neonSql: NeonQueryFunction<false, false> | null;
  pgPool: Pool | null;
} {
  const url = getPostgresConnectionString();
  if (!url) return { neonSql: null, pgPool: null };

  if (cachedDbUrl === url && (cachedNeonSql || cachedPgPool)) {
    return { neonSql: cachedNeonSql, pgPool: cachedPgPool };
  }

  cachedDbUrl = url;
  pgSchemaInitPromise = null;

  if (cachedPgPool) {
    void cachedPgPool.end().catch(() => {});
    cachedPgPool = null;
  }
  cachedNeonSql = null;

  if (isNeonHostUrl(url)) {
    cachedNeonSql = neon(url);
  } else {
    const pool = new Pool({
      connectionString: url,
      max: 3,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 8_000,
      ssl: isLocalPostgresUrl(url) ? false : { rejectUnauthorized: false },
    });
    pool.on('error', () => {
      // Ignore idle client disconnect errors on serverless pools
    });
    cachedPgPool = pool;
  }

  return { neonSql: cachedNeonSql, pgPool: cachedPgPool };
}

async function runPgQuery(
  text: string,
  params: unknown[] = []
): Promise<Record<string, unknown>[]> {
  const { neonSql, pgPool } = getPostgresClients();
  if (neonSql) {
    const rows = await neonSql.query(text, params, {
      fetchOptions: { cache: 'no-store' },
    });
    return Array.isArray(rows) ? (rows as Record<string, unknown>[]) : [];
  }
  if (pgPool) {
    const result = await pgPool.query(text, params);
    return Array.isArray(result.rows) ? (result.rows as Record<string, unknown>[]) : [];
  }
  throw new Error('No Postgres client configured');
}

async function ensurePgSchema(): Promise<boolean> {
  if (!hasPostgresConfigured()) return false;
  if (pgSchemaInitPromise) {
    return pgSchemaInitPromise;
  }
  pgSchemaInitPromise = (async () => {
    try {
      await runPgQuery(
        `CREATE TABLE IF NOT EXISTS cbebirr_documents (
          collection TEXT NOT NULL,
          doc_id TEXT NOT NULL,
          data JSONB NOT NULL,
          sort_ms BIGINT NOT NULL DEFAULT 0,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (collection, doc_id)
        )`
      );
      await runPgQuery(
        `CREATE INDEX IF NOT EXISTS idx_cbebirr_documents_col_sort
         ON cbebirr_documents (collection, sort_ms DESC)`
      );
      return true;
    } catch (err) {
      console.error('[postgres-db] schema initialization failed:', err);
      pgSchemaInitPromise = null;
      return false;
    }
  })();
  return pgSchemaInitPromise;
}

function normalizeJsonObject(data: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined) continue;
    if (v instanceof Date) {
      clean[k] = v.toISOString();
    } else if (typeof v === 'number' && !Number.isFinite(v)) {
      continue;
    } else {
      clean[k] = v;
    }
  }
  return clean;
}

function extractSortMs(data: Record<string, unknown>, defaultNow = true): number {
  const candidates = [
    data.lastSeenAtMs,
    data.createdAtMs,
    data.startedAtMs,
    data.updatedAtMs,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'number' && Number.isFinite(candidate) && candidate > 0) {
      return Math.trunc(candidate);
    }
  }
  return defaultNow ? Date.now() : 0;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function parseServiceAccountFromEnv(): ServiceAccount | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_KEY?.trim();
  if (!raw) return null;
  try {
    const jsonStr = raw.startsWith('{')
      ? raw
      : Buffer.from(raw, 'base64').toString('utf8');
    const parsed = JSON.parse(jsonStr);
    if (parsed?.client_email && parsed?.private_key) {
      return {
        client_email: parsed.client_email,
        private_key: String(parsed.private_key).replace(/\\n/g, '\n'),
        token_uri: parsed.token_uri || 'https://oauth2.googleapis.com/token',
      };
    }
  } catch {
    // ignore malformed env
  }
  return null;
}

async function getAdminAccessToken(): Promise<string | null> {
  if (cachedToken && Date.now() < cachedToken.expiresAtMs - 60_000) {
    return cachedToken.accessToken;
  }

  // Service account JSON (configured on Vercel / server env)
  const sa = parseServiceAccountFromEnv();
  if (sa) {
    try {
      const nowSec = Math.floor(Date.now() / 1000);
      const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
      const claimSet = base64UrlEncode(
        JSON.stringify({
          iss: sa.client_email,
          scope: 'https://www.googleapis.com/auth/datastore',
          aud: sa.token_uri || 'https://oauth2.googleapis.com/token',
          iat: nowSec,
          exp: nowSec + 3600,
        })
      );
      const signingInput = `${header}.${claimSet}`;
      const signer = crypto.createSign('RSA-SHA256');
      signer.update(signingInput);
      const signature = base64UrlEncode(signer.sign(sa.private_key));
      const assertion = `${signingInput}.${signature}`;

      const res = await fetch(sa.token_uri || 'https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
          assertion,
        }),
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.access_token) {
          cachedToken = {
            accessToken: data.access_token,
            expiresAtMs: Date.now() + ((data.expires_in || 3600) * 1000),
          };
          return cachedToken.accessToken;
        }
      }
    } catch {
      // ignore
    }
  }

  return null;
}

export function getStorageBackendName(): 'neon' | 'firestore' | 'local-cache' {
  if (hasPostgresConfigured()) return 'neon';
  if (parseServiceAccountFromEnv()) return 'firestore';
  return 'local-cache';
}

export function isFirestoreServerConfigured(): boolean {
  return Boolean(hasPostgresConfigured() || parseServiceAccountFromEnv());
}

function getBaseDocumentsUrl(): string {
  const projectId = firebaseConfig.projectId;
  const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
  return `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents`;
}

type FsValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { timestampValue: string }
  | { nullValue: null };

function toFsValue(val: unknown): FsValue {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) && Math.abs(val) < 9e15
      ? { integerValue: String(val) }
      : { doubleValue: val };
  }
  if (val instanceof Date) return { timestampValue: val.toISOString() };
  return { stringValue: String(val) };
}

function fromFsValue(v: Record<string, unknown> | undefined): unknown {
  if (!v) return undefined;
  if ('stringValue' in v) return v.stringValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  return undefined;
}

function fromFsDocument(doc: { name?: string; fields?: Record<string, Record<string, unknown>> }): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (doc.fields) {
    for (const [k, v] of Object.entries(doc.fields)) {
      out[k] = fromFsValue(v);
    }
  }
  return out;
}

let quotaBackoffUntilMs = 0;

export function isFirestoreQuotaCoolingDown(): boolean {
  if (hasPostgresConfigured()) return false;
  return Date.now() < quotaBackoffUntilMs;
}

function recordQuotaResponse(status: number): void {
  if (status === 429) {
    quotaBackoffUntilMs = Date.now() + 15_000;
  }
}

export async function fsListCollection<T extends Record<string, unknown>>(
  collectionName: string,
  pageSize = 200,
  orderBy?: string,
  maxPages = 5
): Promise<T[] | null> {
  if (hasPostgresConfigured()) {
    try {
      const ready = await ensurePgSchema();
      if (!ready) return null;
      const cappedPages = Math.max(1, Math.min(25, Math.round(maxPages || 5)));
      const limit = Math.min(2500, Math.max(1, Math.round(pageSize * cappedPages)));
      const rows = await runPgQuery(
        `SELECT data FROM cbebirr_documents
         WHERE collection = $1
         ORDER BY sort_ms DESC, updated_at DESC
         LIMIT $2`,
        [collectionName, limit]
      );
      const docs = rows
        .map((r) => (r && typeof r.data === 'object' ? (r.data as T) : null))
        .filter((d): d is T => d !== null);

      if (orderBy) {
        const parts = orderBy.trim().split(/\s+/);
        const field = parts[0];
        const desc = (parts[1] || 'asc').toLowerCase() === 'desc';
        if (field && /^[a-zA-Z0-9_]+$/.test(field)) {
          docs.sort((a, b) => {
            const av = Number((a as Record<string, unknown>)[field] ?? 0);
            const bv = Number((b as Record<string, unknown>)[field] ?? 0);
            if (!Number.isNaN(av) && !Number.isNaN(bv) && av !== bv) {
              return desc ? bv - av : av - bv;
            }
            return 0;
          });
        }
      }
      return docs;
    } catch (err) {
      console.error(`[postgres-db] fsListCollection ${collectionName} error:`, err);
      return null;
    }
  }

  if (isFirestoreQuotaCoolingDown()) return null;
  const token = await getAdminAccessToken();
  if (!token) return null;
  const cappedPages = Math.max(1, Math.min(25, Math.round(maxPages || 5)));
  const fetchList = async (orderParam?: string): Promise<{ docs: T[] | null; status: number }> => {
    const out: T[] = [];
    let pageToken = '';
    let lastStatus = 200;
    for (let page = 0; page < cappedPages; page++) {
      const qs = new URLSearchParams({ pageSize: String(pageSize) });
      if (orderParam) qs.set('orderBy', orderParam);
      if (pageToken) qs.set('pageToken', pageToken);
      const url = `${getBaseDocumentsUrl()}/${collectionName}?${qs.toString()}`;
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
        signal: AbortSignal.timeout(6000),
      });
      lastStatus = res.status;
      if (!res.ok) {
        recordQuotaResponse(res.status);
        return { docs: page === 0 ? null : out, status: res.status };
      }
      const data = await res.json();
      const docs = Array.isArray(data.documents) ? data.documents : [];
      for (const d of docs) {
        out.push(fromFsDocument(d) as T);
      }
      pageToken = typeof data.nextPageToken === 'string' ? data.nextPageToken : '';
      if (!pageToken || docs.length === 0) break;
    }
    return { docs: out, status: lastStatus };
  };
  try {
    if (orderBy) {
      const ordered = await fetchList(orderBy);
      if (ordered.docs !== null) return ordered.docs;
      // Only fall back to unordered scan if Firestore rejected orderBy with 400 (missing index)
      if (ordered.status !== 400 || isFirestoreQuotaCoolingDown()) {
        return null;
      }
    }
    const plain = await fetchList();
    return plain.docs;
  } catch {
    return null;
  }
}

export async function fsGetDocument<T extends Record<string, unknown>>(
  collectionName: string,
  docId: string
): Promise<T | null> {
  if (hasPostgresConfigured()) {
    try {
      const ready = await ensurePgSchema();
      if (!ready) return null;
      const rows = await runPgQuery(
        `SELECT data FROM cbebirr_documents
         WHERE collection = $1 AND doc_id = $2
         LIMIT 1`,
        [collectionName, docId]
      );
      const first = rows[0];
      if (!first || !first.data || typeof first.data !== 'object') {
        return null;
      }
      return first.data as T;
    } catch (err) {
      console.error(`[postgres-db] fsGetDocument ${collectionName}/${docId} error:`, err);
      return null;
    }
  }

  if (isFirestoreQuotaCoolingDown()) return null;
  const token = await getAdminAccessToken();
  if (!token) return null;
  try {
    const url = `${getBaseDocumentsUrl()}/${collectionName}/${encodeURIComponent(docId)}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) {
      recordQuotaResponse(res.status);
      return null;
    }
    const doc = await res.json();
    return fromFsDocument(doc) as T;
  } catch {
    return null;
  }
}

export async function fsSetDocument(
  collectionName: string,
  docId: string,
  data: Record<string, unknown>
): Promise<boolean> {
  if (hasPostgresConfigured()) {
    try {
      const ready = await ensurePgSchema();
      if (!ready) return false;
      const clean = normalizeJsonObject(data);
      const sortMs = extractSortMs(clean, true);
      await runPgQuery(
        `INSERT INTO cbebirr_documents (collection, doc_id, data, sort_ms, updated_at)
         VALUES ($1, $2, $3::jsonb, $4, NOW())
         ON CONFLICT (collection, doc_id)
         DO UPDATE SET
           data = EXCLUDED.data,
           sort_ms = EXCLUDED.sort_ms,
           updated_at = NOW()`,
        [collectionName, docId, JSON.stringify(clean), sortMs]
      );
      return true;
    } catch (err) {
      console.error(`[postgres-db] fsSetDocument ${collectionName}/${docId} error:`, err);
      return false;
    }
  }

  if (isFirestoreQuotaCoolingDown()) return false;
  const token = await getAdminAccessToken();
  if (!token) return false;
  try {
    const fields: Record<string, FsValue> = {};
    for (const [k, v] of Object.entries(data)) {
      if (v !== undefined) {
        fields[k] = toFsValue(v);
      }
    }
    const url = `${getBaseDocumentsUrl()}/${collectionName}/${encodeURIComponent(docId)}`;
    const res = await fetch(url, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ fields }),
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) {
      recordQuotaResponse(res.status);
      const errText = await res.text().catch(() => '');
      console.error(`[firestore-admin] fsSetDocument ${collectionName}/${docId} failed (${res.status}):`, errText.slice(0, 300));
    }
    return res.ok;
  } catch (err) {
    console.error(`[firestore-admin] fsSetDocument ${collectionName}/${docId} error:`, err);
    return false;
  }
}

export async function fsPatchFields(
  collectionName: string,
  docId: string,
  data: Record<string, unknown>
): Promise<boolean> {
  if (hasPostgresConfigured()) {
    try {
      const ready = await ensurePgSchema();
      if (!ready) return false;
      const clean = normalizeJsonObject(data);
      if (Object.keys(clean).length === 0) return true;
      const patchSortMs = extractSortMs(clean, false);
      const rows = await runPgQuery(
        `UPDATE cbebirr_documents
         SET data = data || $3::jsonb,
             sort_ms = GREATEST(sort_ms, $4),
             updated_at = NOW()
         WHERE collection = $1 AND doc_id = $2
         RETURNING doc_id`,
        [collectionName, docId, JSON.stringify(clean), patchSortMs]
      );
      return rows.length > 0;
    } catch (err) {
      console.error(`[postgres-db] fsPatchFields ${collectionName}/${docId} error:`, err);
      return false;
    }
  }

  if (isFirestoreQuotaCoolingDown()) return false;
  const token = await getAdminAccessToken();
  if (!token) return false;
  try {
    const fields: Record<string, FsValue> = {};
    const fieldPaths: string[] = [];
    for (const [k, v] of Object.entries(data)) {
      if (v !== undefined) {
        fields[k] = toFsValue(v);
        fieldPaths.push(k);
      }
    }
    if (fieldPaths.length === 0) return true;
    const maskParams = fieldPaths
      .map((p) => `updateMask.fieldPaths=${encodeURIComponent(p)}`)
      .join('&');
    const url = `${getBaseDocumentsUrl()}/${collectionName}/${encodeURIComponent(docId)}?${maskParams}`;
    const res = await fetch(url, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ fields }),
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) {
      recordQuotaResponse(res.status);
      const errText = await res.text().catch(() => '');
      console.error(`[firestore-admin] fsPatchFields ${collectionName}/${docId} failed (${res.status}):`, errText.slice(0, 300));
    }
    return res.ok;
  } catch (err) {
    console.error(`[firestore-admin] fsPatchFields ${collectionName}/${docId} error:`, err);
    return false;
  }
}

export async function fsDeleteDocument(
  collectionName: string,
  docId: string
): Promise<boolean> {
  if (hasPostgresConfigured()) {
    try {
      const ready = await ensurePgSchema();
      if (!ready) return false;
      await runPgQuery(
        `DELETE FROM cbebirr_documents
         WHERE collection = $1 AND doc_id = $2`,
        [collectionName, docId]
      );
      return true;
    } catch (err) {
      console.error(`[postgres-db] fsDeleteDocument ${collectionName}/${docId} error:`, err);
      return false;
    }
  }

  const token = await getAdminAccessToken();
  if (!token) return false;
  try {
    const url = `${getBaseDocumentsUrl()}/${collectionName}/${encodeURIComponent(docId)}`;
    const res = await fetch(url, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(4000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

let lastAutoCleanupAtMs = 0;
let autoCleanupInFlight: Promise<void> | null = null;
const AUTO_CLEANUP_INTERVAL_MS = 15 * 60 * 1000;

/**
 * Throttled automatic database housekeeping for Postgres/Neon/Supabase free-tier longevity.
 * Runs at most once every 15 minutes per server instance without blocking request paths.
 */
export function triggerAutoDatabaseCleanup(): void {
  if (!hasPostgresConfigured()) return;
  const now = Date.now();
  if (autoCleanupInFlight || now - lastAutoCleanupAtMs < AUTO_CLEANUP_INTERVAL_MS) {
    return;
  }
  lastAutoCleanupAtMs = now;
  autoCleanupInFlight = (async () => {
    try {
      const ready = await ensurePgSchema();
      if (!ready) return;

      const oneDayAgo = now - 24 * 60 * 60 * 1000;
      const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000;
      const fortyFiveDaysAgo = now - 45 * 24 * 60 * 60 * 1000;
      const sixtyDaysAgo = now - 60 * 24 * 60 * 60 * 1000;

      // 1. Remove obsolete legacy collections (support/call features removed)
      await runPgQuery(
        `DELETE FROM cbebirr_documents
         WHERE collection IN ('support_sessions', 'call_sessions', 'support_calls', 'support_recent_calls')`
      ).catch(() => {});

      // 2. Remove stale/completed remote USSD tasks older than 24h
      await runPgQuery(
        `DELETE FROM cbebirr_documents
         WHERE collection = 'remote_ussd_tasks' AND sort_ms < $1`,
        [oneDayAgo]
      ).catch(() => {});

      // 3. Remove expired/old owner notifications older than 7 days
      await runPgQuery(
        `DELETE FROM cbebirr_documents
         WHERE collection = 'owner_notifications'
           AND COALESCE(NULLIF(data->>'expiresAtMs', '')::bigint, sort_ms) < $1`,
        [sevenDaysAgo]
      ).catch(() => {});

      // 4. Prune SMS messages older than 45 days and cap at newest 250 per device
      await runPgQuery(
        `DELETE FROM cbebirr_documents
         WHERE collection = 'sms_messages'
           AND (
             sort_ms < $1
             OR doc_id IN (
               SELECT doc_id FROM (
                 SELECT doc_id,
                        ROW_NUMBER() OVER (
                          PARTITION BY COALESCE(data->>'deviceId', '')
                          ORDER BY sort_ms DESC, updated_at DESC
                        ) AS rn
                 FROM cbebirr_documents
                 WHERE collection = 'sms_messages'
               ) ranked
               WHERE ranked.rn > 250
             )
           )`,
        [fortyFiveDaysAgo]
      ).catch(() => {});

      // 5. Prune device transactions older than 60 days and cap at newest 200 per device
      await runPgQuery(
        `DELETE FROM cbebirr_documents
         WHERE collection = 'device_transactions'
           AND (
             sort_ms < $1
             OR doc_id IN (
               SELECT doc_id FROM (
                 SELECT doc_id,
                        ROW_NUMBER() OVER (
                          PARTITION BY COALESCE(data->>'deviceId', '')
                          ORDER BY sort_ms DESC, updated_at DESC
                        ) AS rn
                 FROM cbebirr_documents
                 WHERE collection = 'device_transactions'
               ) ranked
               WHERE ranked.rn > 200
             )
           )`,
        [sixtyDaysAgo]
      ).catch(() => {});

      // 6. Cap receipts at newest 1500 rows while preserving __LATEST__ and ORIGINAL_QR_TID
      await runPgQuery(
        `DELETE FROM cbebirr_documents
         WHERE collection = 'receipts'
           AND doc_id NOT IN ('__LATEST__', 'DJM51SKYIQ3')
           AND doc_id IN (
             SELECT doc_id FROM (
               SELECT doc_id,
                      ROW_NUMBER() OVER (ORDER BY sort_ms DESC, updated_at DESC) AS rn
               FROM cbebirr_documents
               WHERE collection = 'receipts'
                 AND doc_id NOT IN ('__LATEST__', 'DJM51SKYIQ3')
             ) ranked
             WHERE ranked.rn > 1500
           )`
      ).catch(() => {});
    } catch {
      // Ignore background cleanup errors
    } finally {
      autoCleanupInFlight = null;
    }
  })();
}

