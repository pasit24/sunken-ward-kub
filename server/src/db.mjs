import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';

export async function openDatabase({ url, directory } = {}) {
  const migration = await readFile(new URL('../migrations/001.sql',import.meta.url),'utf8');
  if (!url) {
    const store = new PGlite(directory ?? 'memory://');
    await store.exec(migration);
    return store;
  }
  const pool = new pg.Pool({connectionString:url,max:8});
  await pool.query(migration);
  return {
    query:(...args)=>pool.query(...args),
    close:()=>pool.end(),
    async transaction(work) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await work(client);
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally { client.release(); }
    },
  };
}
