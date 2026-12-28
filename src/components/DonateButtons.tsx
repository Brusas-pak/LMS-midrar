import { ExternalLink, HeartHandshake, MessageCircle, ShieldCheck } from 'lucide-react';
import { FOUNDATION } from '@/lib/institute';

/** True only for a page on the foundation's own site, so no other address is ever offered as "Donate now". */
function onFoundationSite(url: string) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && (u.hostname === FOUNDATION.host || u.hostname === `www.${FOUNDATION.host}`);
  } catch {
    return false;
  }
}

/** Giving for a welfare project: on the foundation's site or its WhatsApp. No money or bank detail passes through here. */
export function DonateButtons({ title, link }: { title: string; link: string | null }) {
  const donate = link && onFoundationSite(link) ? link : null;
  const other = link && !donate && /^https?:\/\//i.test(link) ? link : null;
  const text = `Assalam u alaikum, I want to donate.\nProject: ${title}\nPlease guide me on how to pay.`;
  return (
    <div className="mt-6 border-t border-line pt-5">
      <div className="flex flex-wrap gap-3">
        {donate && (
          <a href={donate} target="_blank" rel="noopener noreferrer" className="btn-primary min-h-11 w-full justify-center sm:w-auto">
            <HeartHandshake size={17} /> Donate now
          </a>
        )}
        <a
          href={`https://wa.me/${FOUNDATION.whatsapp}?text=${encodeURIComponent(text)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-ghost min-h-11 w-full justify-center border border-line sm:w-auto"
        >
          <MessageCircle size={17} /> Donate on WhatsApp
        </a>
        {other && (
          <a href={other} target="_blank" rel="noopener noreferrer" className="btn-ghost min-h-11 w-full justify-center border border-line sm:w-auto">
            Learn more <ExternalLink size={15} />
          </a>
        )}
      </div>
      <p className="mt-3 flex items-start gap-1.5 text-sm text-muted">
        <ShieldCheck size={16} className="mt-0.5 shrink-0" />
        <span>
          Donations go to {FOUNDATION.name}. Its WhatsApp number is <span className="whitespace-nowrap">{FOUNDATION.phone}</span>.
        </span>
      </p>
    </div>
  );
}
