'use client';

import { useEffect, useRef } from 'react';

type G = { render: (el: HTMLElement, o: { sitekey: string; theme?: string }) => number; reset: (id?: number) => void; ready: (f: () => void) => void };
declare global {
  interface Window {
    grecaptcha?: G;
  }
}

const KEY = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY?.trim() ?? '';

/** "I'm not a robot" box (Google reCAPTCHA v2), only when the site key is set. `reset` changes after each try. */
export function Captcha({ reset }: { reset?: unknown }) {
  const box = useRef<HTMLDivElement>(null);
  const id = useRef<number | null>(null);
  useEffect(() => {
    if (!KEY || !box.current) return;
    const draw = () => {
      if (!window.grecaptcha?.render || !box.current || id.current !== null) return;
      window.grecaptcha.ready(() => {
        if (box.current && id.current === null) id.current = window.grecaptcha!.render(box.current, { sitekey: KEY, theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light' });
      });
    };
    if (window.grecaptcha?.render) return draw();
    let s = document.querySelector<HTMLScriptElement>('script[data-recaptcha]');
    if (!s) {
      s = document.createElement('script');
      s.src = 'https://www.google.com/recaptcha/api.js?render=explicit';
      s.async = true;
      s.dataset.recaptcha = '1';
      document.head.appendChild(s);
    }
    const t = setInterval(() => {
      if (window.grecaptcha?.render) {
        clearInterval(t);
        draw();
      }
    }, 200);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (reset !== undefined && id.current !== null) window.grecaptcha?.reset(id.current);
  }, [reset]);
  if (!KEY) return null;
  return <div ref={box} className="flex justify-center" />;
}
