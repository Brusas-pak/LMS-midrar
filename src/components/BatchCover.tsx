/**
 * Placeholder cover art for a batch until real images are uploaded: an eight-point star lattice
 * (a nod to Islamic geometric patterns) over a warm gradient. The colours are picked from the batch id,
 * so every batch keeps the same cover.
 */
const PALETTES = [
  ['#f48a33', '#b4501a'], // brand orange
  ['#1d1b19', '#4a3b2c'], // ink
  ['#0f766e', '#134e4a'], // teal
  ['#9a3412', '#431407'], // rust
  ['#a16207', '#422006'], // amber
  ['#1e3a8a', '#172554'], // indigo
];

export function BatchCover({
  id,
  title,
  className = '',
  initials: showInitials = false,
  coverKey,
}: {
  id: number | string;
  title: string;
  className?: string;
  initials?: boolean;
  coverKey?: string | null;
}) {
  if (coverKey) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={`/api/img/${coverKey.replace(/^images\//, '')}`} alt={title} className={`object-cover ${className}`} />;
  }
  const n = Number(id) || 0;
  const [a, b] = PALETTES[Math.max(0, n - 1) % PALETTES.length];
  const pid = `star-${n}`;
  const gid = `grad-${n}`;
  const initials = title
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
  return (
    <svg viewBox="0 0 320 160" preserveAspectRatio="xMidYMid slice" className={className} role="img" aria-label={title}>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={a} />
          <stop offset="1" stopColor={b} />
        </linearGradient>
        <pattern id={pid} width="40" height="40" patternUnits="userSpaceOnUse" patternTransform={`rotate(${(n * 7) % 45})`}>
          <g fill="none" stroke="#fff" strokeOpacity="0.16" strokeWidth="1.2">
            <rect x="10" y="10" width="20" height="20" />
            <rect x="10" y="10" width="20" height="20" transform="rotate(45 20 20)" />
            <circle cx="20" cy="20" r="4" />
            <path d="M0 0 L10 10 M40 0 L30 10 M0 40 L10 30 M40 40 L30 30" />
          </g>
        </pattern>
      </defs>
      <rect width="320" height="160" fill={`url(#${gid})`} />
      <rect width="320" height="160" fill={`url(#${pid})`} />
      <circle cx="270" cy="30" r="70" fill="#fff" fillOpacity="0.07" />
      {showInitials && (
      <text x="22" y="138" fill="#fff" fillOpacity="0.9" fontSize="44" fontWeight="800" letterSpacing="-1">
        {initials}
      </text>
      )}
    </svg>
  );
}
