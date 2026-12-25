/** Shown while a page loads: the shape of what is coming, so nothing jumps. */
export function Skeleton({ label = 'Loading…' }: { label?: string }) {
  return (
    <div role="status" className="skeleton" aria-live="polite">
      <span className="sr-only">{label}</span>
      <i className="h-8 w-56" />
      <i className="mt-3 h-4 w-72 max-w-full" />
      <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((n) => <i key={n} className="h-32" />)}
      </div>
      <i className="mt-4 h-72" />
    </div>
  );
}
