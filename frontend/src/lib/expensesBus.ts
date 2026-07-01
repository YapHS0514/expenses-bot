// router.refresh() only re-renders Server Components — dashboard/page.tsx fetches
// its own data client-side, so without this, navigating back from add/edit shows a
// stale list whenever the dashboard page instance survives the round trip.
const listeners = new Set<() => void>()

export function notifyExpensesChanged(): void {
  listeners.forEach((fn) => fn())
}

export function subscribeExpensesChanged(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
