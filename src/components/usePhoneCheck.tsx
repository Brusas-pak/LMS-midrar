'use client';

import { useState, type ChangeEvent, type FocusEvent } from 'react';
import { normalizePhone, PHONE_ERROR } from '@/lib/phone';

/**
 * Checks a WhatsApp number in the browser, the same rule the server uses (lib/phone).
 * A wrong number marks only that field red with the message under it; the browser then refuses to send
 * the form, so nothing else the person typed is lost. `serverError` lets the server's answer mark it too.
 */
export function usePhoneCheck(answer?: { error?: string } | null) {
  const serverError = answer?.error;
  const [bad, setBad] = useState('');
  // The server answer the person has since typed over (each new answer is a new object, so it shows again).
  const [seen, setSeen] = useState<object | null>(null);
  const check = (el: HTMLInputElement) => {
    // PhoneInput puts the whole number (or '!' for a wrong length) in data-full.
    const wrong = normalizePhone(el.dataset.full ?? el.value) === null;
    el.setCustomValidity(wrong ? PHONE_ERROR : '');
    setBad(wrong ? PHONE_ERROR : '');
  };
  const shown = bad || (answer && seen !== answer && serverError === PHONE_ERROR ? PHONE_ERROR : '');
  return {
    message: shown,
    /** True when the form-wide error is this phone error (show it under the field instead). */
    isPhoneError: serverError === PHONE_ERROR,
    props: {
      'aria-invalid': shown ? true : undefined,
      onBlur: (e: FocusEvent<HTMLInputElement>) => check(e.currentTarget),
      onInvalid: (e: React.InvalidEvent<HTMLInputElement>) => check(e.currentTarget),
      onChange: (e: ChangeEvent<HTMLInputElement>) => {
        if (answer) setSeen(answer);
        if (bad) check(e.currentTarget);
        else e.currentTarget.setCustomValidity('');
      },
    },
  };
}

export function PhoneNote({ message }: { message: string }) {
  if (!message) return null;
  return <p className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">{message}</p>;
}
