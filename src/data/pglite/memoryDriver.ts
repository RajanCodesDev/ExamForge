import { PGlite } from '@electric-sql/pglite';
import { PgliteRpcClient } from './rpcClient';
import type { RpcClient } from '@/data/rpcClient';

export class PgliteMemoryDriver extends PGlite implements RpcClient {
  private readonly rpcClient: PgliteRpcClient;

  constructor() {
    super();
    this.rpcClient = new PgliteRpcClient(this);
  }

  async rpc<T = unknown>(fn: string, params?: Record<string, unknown>): Promise<T> {
    return this.rpcClient.rpc<T>(fn, params);
  }

  get db(): this {
    return this;
  }
}

export async function createPgliteMemoryDriver(): Promise<PgliteMemoryDriver> {
  const driver = new PgliteMemoryDriver();
  return driver;
}