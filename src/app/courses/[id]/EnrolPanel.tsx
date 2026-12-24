'use client';

import { useState } from 'react';
import { ArrowLeft, ArrowRight, Building2, CreditCard, MessageCircle, ShieldCheck, Store } from 'lucide-react';

const COUNTRIES = [
  ['Pakistan', '92'], ['United Arab Emirates', '971'], ['Saudi Arabia', '966'], ['Qatar', '974'], ['Oman', '968'],
  ['Kuwait', '965'], ['Bahrain', '973'], ['United Kingdom', '44'], ['United States', '1'], ['Canada', '1'],
  ['Australia', '61'], ['Other', ''],
] as const;
const METHODS = [
  ['Bank transfer', Building2], ['Card payment', CreditCard], ['Pay at the office', Store],
] as const;
const STEPS = ['Your details', 'Payment method', 'Confirmation'];

/**
 * Three steps like almidrar.com: details, payment method, confirmation. Nothing is saved on our server:
 * the last step opens WhatsApp to the office with the details, and the office confirms the seat and fee.
 */
export function EnrolPanel({ course, batch, whatsapp }: { course: string; batch: string; whatsapp: string }) {
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [country, setCountry] = useState(0);
  const [phone, setPhone] = useState('');
  const [method, setMethod] = useState(-1);

  const cleanName = name.replace(/\s+/g, ' ').trim();
  const digits = phone.replace(/\D/g, '').replace(/^0+/, '');
  const code = COUNTRIES[country][1];
  const detailsOk = cleanName.length >= 2 && cleanName.length <= 80 && digits.length >= 6 && digits.length <= 15;
  const number = code ? `+${code} ${digits}` : digits;
  const text =
    `Assalam u alaikum, I want to enrol in ${course} (${batch}).\n` +
    `Name: ${cleanName}\nWhatsApp: ${number}\nPayment: ${METHODS[method]?.[0] ?? 'Not chosen'}`;

  return (
    <div>
      <ol className="grid grid-cols-3 gap-2" aria-label="Steps">
        {STEPS.map((s, i) => (
          <li key={s} aria-current={i === step ? 'step' : undefined}>
            <span className={`block h-1 rounded-full ${i <= step ? 'bg-brand' : 'bg-line'}`} />
            <span className={`mt-1.5 block text-[11px] font-bold uppercase tracking-wide ${i === step ? 'text-brand-dark' : 'text-muted'}`}>{s}</span>
          </li>
        ))}
      </ol>

      {step === 0 && (
        <form
          className="mt-4 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (detailsOk) setStep(1);
          }}
        >
          <label className="block text-xs font-bold uppercase tracking-wide text-muted">
            Name
            <input className="input mt-1 w-full normal-case tracking-normal" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" placeholder="Your full name" required />
          </label>
          <div className="text-xs font-bold uppercase tracking-wide text-muted">
            <label htmlFor="enrol-phone">WhatsApp number</label>
            <div className="mt-1 grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] gap-2 normal-case tracking-normal">
              <select className="input" aria-label="Country" value={country} onChange={(e) => setCountry(Number(e.target.value))}>
                {COUNTRIES.map(([c, n], i) => (
                  <option key={c} value={i}>{n ? `${c} +${n}` : c}</option>
                ))}
              </select>
              <input id="enrol-phone" className="input" inputMode="tel" autoComplete="tel-national" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={20} placeholder={code ? '300 1234567' : 'With country code'} required />
            </div>
          </div>
          <button type="submit" disabled={!detailsOk} className="btn-primary w-full rounded-full py-3 disabled:opacity-50">
            Enroll now <ArrowRight size={17} />
          </button>
        </form>
      )}

      {step === 1 && (
        <div className="mt-4">
          <p className="text-sm font-semibold">How would you like to pay?</p>
          <div className="mt-2 space-y-2" role="radiogroup" aria-label="Payment method">
            {METHODS.map(([m, Icon], i) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={method === i}
                onClick={() => setMethod(i)}
                className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm font-semibold transition-colors ${method === i ? 'border-brand bg-brand-soft text-brand-dark' : 'border-line hover:border-brand'}`}
              >
                <Icon size={18} className="shrink-0" /> {m}
              </button>
            ))}
          </div>
          <div className="mt-4 flex gap-2">
            <button type="button" onClick={() => setStep(0)} className="btn-ghost rounded-full px-4 py-3"><ArrowLeft size={16} /> Back</button>
            <button type="button" disabled={method < 0} onClick={() => setStep(2)} className="btn-primary flex-1 rounded-full py-3 disabled:opacity-50">
              Continue <ArrowRight size={17} />
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="mt-4">
          <dl className="space-y-1.5 rounded-xl border border-line p-4 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-muted">Course</dt><dd className="text-right font-semibold">{course}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-muted">Name</dt><dd className="text-right font-semibold">{cleanName}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-muted">WhatsApp</dt><dd className="text-right font-semibold">{number}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-muted">Payment</dt><dd className="text-right font-semibold">{METHODS[method]?.[0]}</dd></div>
          </dl>
          <p className="mt-3 text-sm text-muted">Send these details to our office on WhatsApp. They will confirm your seat and share the fee details.</p>
          <a href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer" className="btn-primary mt-4 w-full rounded-full py-3">
            <MessageCircle size={17} /> Send on WhatsApp
          </a>
          <button type="button" onClick={() => setStep(1)} className="mt-2 w-full text-center text-sm font-semibold text-muted hover:text-brand-dark">Change details</button>
        </div>
      )}

      <p className="mt-4 flex items-center justify-center gap-1.5 text-xs text-muted"><ShieldCheck size={14} /> Your details go only to our office</p>
    </div>
  );
}
