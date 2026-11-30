/**
 * Direct Neon Serverless HTTP Database Client
 * Executes SQL queries over Neon's native HTTP API using standard fetch.
 * Zero npm dependencies, 100% compatible with Vercel Serverless & Edge.
 */

try {
  const dns = require('dns');
  if (typeof dns.setDefaultResultOrder === 'function') {
    dns.setDefaultResultOrder('ipv4first');
  }
} catch {}

export const ACTIVE_NEON_DB_URL =
  'postgresql://neondb_owner:npg_VzZWl5Td8gxf@ep-super-heart-ax2fet8a.c-4.us-east-2.aws.neon.tech/neondb?sslmode=require';

export function getNeonSqlEndpoint(dbUrl: string): string {
  try {
    const match = dbUrl.match(/@([^/:]+)/);
    if (match && match[1]) {
      const host = match[1].replace('-pooler.', '.');
      return `https://${host}/sql`;
    }
  } catch {}
  return 'https://ep-super-heart-ax2fet8a.c-4.us-east-2.aws.neon.tech/sql';
}

export async function queryNeon<T = any>(
  sql: string,
  params: any[] = []
): Promise<{ rows: T[]; rowCount: number }> {
  let dbUrl = process.env.DATABASE_URL || ACTIVE_NEON_DB_URL;
  if (!dbUrl || dbUrl.includes('ep-ancient-smoke')) {
    dbUrl = ACTIVE_NEON_DB_URL;
  }
  let endpoint = getNeonSqlEndpoint(dbUrl);
  if (!endpoint) {
    dbUrl = ACTIVE_NEON_DB_URL;
    endpoint = getNeonSqlEndpoint(dbUrl);
  }

  let lastError: any = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      // If first attempt failed or was quota exceeded, force active database on retry
      if (attempt > 0 && dbUrl !== ACTIVE_NEON_DB_URL) {
        dbUrl = ACTIVE_NEON_DB_URL;
        endpoint = getNeonSqlEndpoint(dbUrl);
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15000);

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Neon-Connection-String': dbUrl,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          query: sql,
          params,
        }),
        cache: 'no-store',
        keepalive: true,
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!res.ok) {
        const errText = await res.text();
        if (res.status === 402 && dbUrl !== ACTIVE_NEON_DB_URL) {
          // Automatic seamless switch from quota-exceeded DB to active DB
          dbUrl = ACTIVE_NEON_DB_URL;
          endpoint = getNeonSqlEndpoint(dbUrl);
          continue;
        }
        throw new Error(`Neon SQL HTTP error (${res.status}): ${errText}`);
      }

      const json = await res.json();
      return {
        rows: (json.rows || []) as T[],
        rowCount: json.rowCount || (json.rows ? json.rows.length : 0),
      };
    } catch (err: any) {
      lastError = err;
      if (attempt === 0) {
        if (dbUrl !== ACTIVE_NEON_DB_URL) {
          dbUrl = ACTIVE_NEON_DB_URL;
          endpoint = getNeonSqlEndpoint(dbUrl);
        }
        await new Promise((r) => setTimeout(r, 250));
      }
    }
  }

  throw lastError;
}
