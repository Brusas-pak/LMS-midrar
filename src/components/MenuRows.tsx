import Link from 'next/link';
import { ChevronRight, type LucideIcon } from 'lucide-react';

export type MenuItem = { href: string; label: string; text: string; icon: LucideIcon; tone: string; count?: number };

/** A short list of places to go, one per line (the phone app's Profile and More tabs). `children` = extra lines at the end. */
export function MenuRows({ items, children }: { items: MenuItem[]; children?: React.ReactNode }) {
  return (
    <div className="card divide-y divide-line overflow-hidden">
      {items.map(({ href, label, text, icon: Icon, tone, count }) => (
        <Link key={href} href={href} className="ap-row">
          <span className={`ap-ic ${tone}`}><Icon size={20} /></span>
          <span className="ap-text"><b>{label}</b><small>{text}</small></span>
          {count ? <span className="ap-pill bg-brand text-night">{count}</span> : null}
          <ChevronRight size={18} />
        </Link>
      ))}
      {children}
    </div>
  );
}
