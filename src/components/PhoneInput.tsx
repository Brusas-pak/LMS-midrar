'use client';

import { useRef, useState, type ChangeEvent, type FocusEvent, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { DIAL_COUNTRIES, joinPhone, phoneLengthWrong, splitPhone, trimPhoneTyping, type DialCountry } from '@/lib/phone';

type CheckProps = {
  'aria-invalid'?: boolean;
  onBlur?: (e: FocusEvent<HTMLInputElement>) => void;
  onInvalid?: (e: React.InvalidEvent<HTMLInputElement>) => void;
  onChange?: (e: ChangeEvent<HTMLInputElement>) => void;
};

/**
 * WhatsApp number with a country picker, as on the LoR site: digits stop once the number is full.
 * The form gets one field (`name`, default "phone") with the whole number, e.g. "+92 3001234567";
 * the server checks it again (lib/phone normalizePhone). Pass usePhoneCheck's props as `check`.
 */
export function PhoneInput({
  name = 'phone',
  defaultValue = '',
  id,
  icon,
  big,
  label = 'WhatsApp number',
  check,
}: {
  name?: string;
  defaultValue?: string;
  id?: string;
  icon?: ReactNode;
  big?: boolean;
  label?: string;
  check?: CheckProps;
}) {
  const start = splitPhone(defaultValue);
  const [country, setCountry] = useState<DialCountry>(start.country);
  const [local, setLocal] = useState(start.local);
  const ref = useRef<HTMLInputElement>(null);
  // What usePhoneCheck reads: '!' marks a wrong length for the chosen country.
  const marker = (c: DialCountry, v: string) => (phoneLengthWrong(c, v) ? '!' : joinPhone(c, v));
  const full = joinPhone(country, local);

  const box = big
    ? 'flex items-center rounded-xl border border-line bg-paper pr-4 transition focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20'
    : 'flex items-stretch rounded-xl border border-line bg-surface text-sm focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20';

  return (
    <div className={box}>
      <div className={`relative flex shrink-0 items-center gap-1.5 border-r border-line font-semibold ${big ? 'h-12 pl-4 pr-3 text-[15px]' : 'pl-3 pr-2 text-sm'}`}>
        {icon && <span className="text-muted" aria-hidden>{icon}</span>}
        <span aria-hidden className="tabular-nums">{country.iso === 'XX' ? '+' : `${country.iso} ${country.dial}`}</span>
        <ChevronDown size={14} className="text-muted" aria-hidden />
        <select
          aria-label="Country code"
          value={country.iso}
          onChange={(e) => {
            const next = DIAL_COUNTRIES.find((c) => c.iso === e.target.value) ?? DIAL_COUNTRIES[0];
            const v = trimPhoneTyping(next, local);
            setCountry(next);
            setLocal(v);
            const el = ref.current;
            if (el) {
              el.dataset.full = marker(next, v);
              if (check?.['aria-invalid']) check.onBlur?.({ currentTarget: el } as FocusEvent<HTMLInputElement>);
            }
          }}
          className="absolute inset-0 w-full cursor-pointer opacity-0"
        >
          {DIAL_COUNTRIES.map((c) => (
            <option key={c.iso} value={c.iso}>{c.iso === 'XX' ? c.name : `${c.name} (${c.dial})`}</option>
          ))}
        </select>
      </div>
      <input
        ref={ref}
        id={id}
        type="tel"
        inputMode="tel"
        autoComplete={country.iso === 'XX' ? 'tel' : 'tel-national'}
        aria-label={label}
        maxLength={24}
        placeholder={country.example}
        value={local}
        data-full={marker(country, local)}
        aria-invalid={check?.['aria-invalid']}
        onBlur={check?.onBlur}
        onInvalid={check?.onInvalid}
        onChange={(e) => {
          const v = trimPhoneTyping(country, e.currentTarget.value);
          setLocal(v);
          e.currentTarget.dataset.full = marker(country, v);
          check?.onChange?.(e);
        }}
        className={`min-w-0 flex-1 bg-transparent tabular-nums outline-none placeholder:text-muted ${big ? 'h-12 pl-3 text-[15px]' : 'px-3 py-2'}`}
      />
      <input type="hidden" name={name} value={full || local} />
    </div>
  );
}
