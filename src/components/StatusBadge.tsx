const STYLE: Record<string, { label: string; cls: string }> = {
  draft: { label: 'Draft', cls: 'bg-gray-100 text-gray-600' },
  published: { label: 'Published', cls: 'bg-green-50 text-green-700' },
  coming_soon: { label: 'Coming soon', cls: 'bg-blue-50 text-blue-700' },
  private: { label: 'Private', cls: 'bg-brand-soft text-brand-dark' },
};

export function StatusBadge({ status }: { status: string }) {
  const s = STYLE[status] ?? STYLE.draft;
  return <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${s.cls}`}>{s.label}</span>;
}
