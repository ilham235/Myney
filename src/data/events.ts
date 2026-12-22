export type DataChangeScope =
  | 'all'
  | 'transactions'
  | 'categories'
  | 'accounts'
  | 'budgets'
  | 'plans'
  | 'settings';

type Listener = (scope: DataChangeScope) => void;

const listeners = new Set<Listener>();

export function onDataChanged(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function emitDataChanged(scope: DataChangeScope = 'all'): void {
  for (const fn of listeners) {
    try {
      fn(scope);
    } catch {
      // ignore listener errors
    }
  }
}
