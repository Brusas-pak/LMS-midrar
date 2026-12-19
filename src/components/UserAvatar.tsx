/** A round profile picture, or the person's initials when there is none. */
export function UserAvatar({ id, name, photo, className = 'h-8 w-8 text-xs' }: { id: number; name: string; photo: string | null; className?: string }) {
  const initials = name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('');
  return photo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={`/api/avatar/${id}?v=${photo}`} alt="" className={`shrink-0 rounded-full object-cover ${className}`} />
  ) : (
    <span className={`grid shrink-0 place-items-center rounded-full bg-night font-bold text-white ${className}`}>{initials}</span>
  );
}
