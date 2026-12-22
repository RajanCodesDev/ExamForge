import type { PGlite } from '@electric-sql/pglite';
import type { RpcClient } from '@/data/rpcClient';

export class PgliteRpcClient implements RpcClient {
  constructor(private readonly db: PGlite) {}

  async rpc<T = unknown>(fn: string, params: Record<string, unknown> = {}): Promise<T> {
    const keys = Object.keys(params);
    const placeholders = keys
      .map((key, index) => {
        const value = params[key];
        const cast = typeof value === 'object' && value !== null ? '::jsonb' : '';
        return `${key} := $${index + 1}${cast}`;
      })
      .join(', ');
    const sql =
      keys.length > 0
        ? `select public.${fn}(${placeholders}) as result`
        : `select public.${fn}() as result`;
    const values = keys.map((key) => {
      const value = params[key];
      return typeof value === 'object' && value !== null ? JSON.stringify(value) : value;
    });
    const res = await this.db.query(sql, values);
    const row = (res.rows?.[0] ?? {}) as { result?: T };
    return (row.result ?? null) as T;
  }
}