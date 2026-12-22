import type { SupabaseClient } from '@supabase/supabase-js';
import type { RpcClient } from '@/data/rpcClient';

export class SupabaseRpcClient implements RpcClient {
  constructor(private readonly client: SupabaseClient) {}

  async rpc<T = unknown>(fn: string, params: Record<string, unknown> = {}): Promise<T> {
    const { data, error } = await this.client.rpc(fn, params);
    if (error) throw new Error(error.message);
    return data as T;
  }
}