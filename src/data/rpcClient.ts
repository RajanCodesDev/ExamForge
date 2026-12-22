export interface RpcClient {
  rpc<T = unknown>(fn: string, params?: Record<string, unknown>): Promise<T>;
}

export function isRpcClient(value: unknown): value is RpcClient {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { rpc?: unknown }).rpc === 'function'
  );
}