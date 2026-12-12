import { Fragment, type ReactNode } from 'react';

/**
 * Exam text with light formatting: **bold** only. Built as React elements, never as HTML,
 * so nothing typed into a question can run as code. Urdu runs get the Urdu font and spacing.
 */
const ARABIC = /([؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿][؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿\s،؟۔.,:;!?()«»"'0-9٠-٩۰-۹-]*)/;

function scripts(text: string, key: string): ReactNode[] {
  return text.split(ARABIC).map((part, i) =>
    !part ? null : i % 2 === 1 ? (
      <span key={`${key}-${i}`} className="urdu">
        {part}
      </span>
    ) : (
      <Fragment key={`${key}-${i}`}>{part}</Fragment>
    )
  );
}

export function RichText({ text }: { text: string }) {
  // "**" toggles bold; an unpaired "**" is shown as typed.
  const parts = text.split('**');
  if (parts.length % 2 === 0) return <>{scripts(text, 'p')}</>;
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? <strong key={i}>{scripts(p, `b${i}`)}</strong> : <Fragment key={i}>{scripts(p, `t${i}`)}</Fragment>
      )}
    </>
  );
}

export type QuestionStyle = { size: 'sm' | 'base' | 'lg' | 'xl'; dir: 'auto' | 'rtl' | 'ltr' };
export const DEFAULT_STYLE: QuestionStyle = { size: 'base', dir: 'auto' };

export const SIZE_CLASS: Record<QuestionStyle['size'], string> = {
  sm: 'text-sm',
  base: 'text-base',
  lg: 'text-lg',
  xl: 'text-xl',
};

/** Only known values pass; anything else falls back to the default. */
export function cleanStyle(v: unknown): QuestionStyle {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const size = ['sm', 'base', 'lg', 'xl'].includes(String(o.size)) ? (o.size as QuestionStyle['size']) : 'base';
  const dir = ['auto', 'rtl', 'ltr'].includes(String(o.dir)) ? (o.dir as QuestionStyle['dir']) : 'auto';
  return { size, dir };
}
