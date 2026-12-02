import { useCallback, useEffect, useEffectEvent, useState } from 'react';
import { errorMessage } from '@/domain/errors';

export type AsyncState<T> =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'success'; data: T };

interface RequestState<T> {
  key: string;
  value: AsyncState<T>;
}

const objectIds = new WeakMap<object, number>();
let nextObjectId = 0;

/**
 * Builds a stable key from the dependency list. Primitives compare by value; objects
 * and functions compare by identity, matching the semantics of a React dependency
 * array without requiring the caller to serialise them.
 */
function dependencyKey(deps: readonly unknown[], nonce: number): string {
  const parts = deps.map((value) => {
    if (value === null) return 'null';
    const type = typeof value;
    if (type === 'object' || type === 'function') {
      const object = value as object;
      let id = objectIds.get(object);
      if (id === undefined) {
        nextObjectId += 1;
        id = nextObjectId;
        objectIds.set(object, id);
      }
      return `${type}#${id}`;
    }
    return `${type}:${String(value)}`;
  });
  return `${nonce}|${parts.join('|')}`;
}

/**
 * Runs an async loader whenever the dependency list or the manual reload token
 * changes. Loading is derived from the request key during render, so the hook never
 * calls setState synchronously inside an effect.
 */
export function useAsync<T>(
  loader: () => Promise<T>,
  deps: readonly unknown[],
): { state: AsyncState<T>; reload: () => void } {
  const [nonce, setNonce] = useState(0);
  const key = dependencyKey(deps, nonce);
  const [request, setRequest] = useState<RequestState<T>>(() => ({
    key,
    value: { status: 'loading' },
  }));

  // The loader is usually an inline closure; the event always sees the latest one
  // while the effect below only depends on the values the caller declared.
  const load = useEffectEvent(loader);

  useEffect(() => {
    let cancelled = false;
    void load().then(
      (data) => {
        if (!cancelled) setRequest({ key, value: { status: 'success', data } });
      },
      (error: unknown) => {
        if (!cancelled) {
          setRequest({ key, value: { status: 'error', message: errorMessage(error) } });
        }
      },
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce]);

  const reload = useCallback(() => setNonce((value) => value + 1), []);
  const state = request.key === key ? request.value : { status: 'loading' as const };
  return { state, reload };
}
