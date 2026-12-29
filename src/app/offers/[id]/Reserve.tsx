'use client';

import { useState, type ReactNode } from 'react';
import { MessageCircle } from 'lucide-react';
import type { CampaignData } from '@/lib/campaign';

/**
 * Pick an option and send the details on WhatsApp. Nothing is saved on our server: the message opens in the
 * person's own WhatsApp, and they press send.
 */
export function Reserve({ name, options, whatsapp, button, children }: { name: string; options: CampaignData['options']; whatsapp: string; button: string; children: ReactNode }) {
  const [at, setAt] = useState(0);
  const [who, setWho] = useState('');
  const [city, setCity] = useState('');
  const [phone, setPhone] = useState('');
  const [people, setPeople] = useState('1');
  const pick = options[at];
  const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
  const digits = phone.replace(/\D/g, '');
  const ok = clean(who).length >= 2 && digits.length >= 7 && digits.length <= 15 && Number(people) >= 1;
  const text = [
    `Assalam u alaikum, I want to reserve: ${name}.`,
    pick ? `Option: ${pick.name}${pick.price ? ` (${pick.price})` : ''}` : '',
    `Name: ${clean(who)}`, clean(city) ? `City: ${clean(city)}` : '', `WhatsApp: ${phone.trim()}`, `People: ${people}`,
  ].filter(Boolean).join('\n');
  const field = 'mt-1 min-h-12 w-full rounded-xl border border-white/20 bg-white/10 px-3.5 text-base text-white outline-none placeholder:text-white/45 focus:border-brand';

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:items-start">
      <div>
        {options.length > 0 && (
          <div role="radiogroup" aria-label="Options" className="grid gap-3">
            {options.map((o, i) => (
              <label key={i} className={`tap flex cursor-pointer items-center gap-4 rounded-2xl border-2 bg-surface p-4 sm:p-5 ${at === i ? 'border-brand' : 'border-line hover:border-brand/50'}`}>
                <input type="radio" name="option" checked={at === i} onChange={() => setAt(i)} className="h-5 w-5 shrink-0 accent-[#f48a33]" />
                <span className="min-w-0 flex-1"><b className="block text-lg tracking-tight">{o.name}</b>{o.note && <span className="block text-sm text-muted">{o.note}</span>}</span>
                {o.price && <b className="shrink-0 text-right text-lg tabular-nums tracking-tight max-[380px]:text-base">{o.price}</b>}
              </label>
            ))}
          </div>
        )}
        {children}
      </div>
      <form
        id="reserve"
        className="scroll-mt-24 rounded-3xl bg-[#1d1b19] p-6 text-white dark:bg-[#232a35]"
        onSubmit={(e) => {
          e.preventDefault();
          if (ok) window.open(`https://wa.me/${whatsapp}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
        }}
      >
        <h3 className="text-xl font-bold tracking-tight">{button || 'Reserve your place'}</h3>
        {pick && <p className="mt-1 text-sm text-white/75">Selected: <b className="text-brand">{pick.name}{pick.price ? `, ${pick.price}` : ''}</b></p>}
        <div className="mt-4 grid gap-3.5 text-sm font-medium">
          <label>Full name<input className={field} value={who} onChange={(e) => setWho(e.target.value)} maxLength={80} autoComplete="name" required /></label>
          <label>WhatsApp number<input className={field} value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={20} inputMode="tel" autoComplete="tel" placeholder="+92 300 1234567" required /></label>
          <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-3">
            <label>City<input className={field} value={city} onChange={(e) => setCity(e.target.value)} maxLength={60} autoComplete="address-level2" /></label>
            <label>People<input className={field} type="number" min={1} max={99} value={people} onChange={(e) => setPeople(e.target.value)} required /></label>
          </div>
        </div>
        <button type="submit" disabled={!ok} className="tap mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-brand font-bold text-[#1d1b19] disabled:opacity-50"><MessageCircle size={18} /> Send on WhatsApp</button>
        <p className="mt-3 text-center text-xs text-white/65">Your WhatsApp opens with this message. The team replies there to confirm.</p>
      </form>
    </div>
  );
}
