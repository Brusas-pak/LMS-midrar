'use client';

import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Download, FileText, Minus, Plus, RotateCw } from 'lucide-react';

/* The little of Mozilla's pdf.js that is used here (its files are in public/pdfjs, never from another site). */
type Page = {
  getViewport: (o: { scale: number }) => { width: number; height: number };
  render: (o: { canvas: HTMLCanvasElement; viewport: unknown }) => { promise: Promise<void>; cancel: () => void };
  getTextContent: () => Promise<{ items: { str?: string }[] }>;
  cleanup: () => void;
};
type Pdf = { numPages: number; getPage: (n: number) => Promise<Page> };
type Lib = { GlobalWorkerOptions: { workerSrc: string }; getDocument: (o: object) => { promise: Promise<Pdf>; destroy: () => Promise<void> } };

const HOME = '/pdfjs/';
/** The server gives a note's bytes only to a request that says it is this reader (see /api/files). */
export const VIEW_HEADER = 'x-lms-view';
const ZOOMS = [1, 1.25, 1.5, 2, 2.5, 3];

/** A PDF or picture read inside the portal: nothing is saved on the phone, and a live class goes on beside it. */
export function Reader({ src, kind, title, download, name }: { src: string; kind: string; title: string; /** the link that saves it, when the office allows that */ download?: string; name?: string | null }) {
  const [pdf, setPdf] = useState<Pdf | null>(null);
  const [picture, setPicture] = useState('');
  const [error, setError] = useState('');
  const [round, setRound] = useState(0);
  const [zoom, setZoom] = useState(0);
  const [at, setAt] = useState(1);
  const pages = useRef<HTMLDivElement>(null);
  /** Bigger or smaller, with the same lines still on the screen. */
  const size = (z: number) => {
    const was = pages.current?.getBoundingClientRect();
    flushSync(() => setZoom(z));
    const now = pages.current?.getBoundingClientRect();
    if (was && now && was.top < 0) window.scrollBy({ top: now.top - (was.top * now.height) / was.height, behavior: 'instant' });
  };
  const office = kind !== 'pdf' && kind !== 'image';

  useEffect(() => {
    if (office) return;
    const stop = new AbortController();
    let url = '', task: ReturnType<Lib['getDocument']> | null = null;
    (async () => {
      try {
        const res = await fetch(src, { headers: { [VIEW_HEADER]: '1' }, signal: stop.signal });
        if (!res.ok) throw new Error(res.status === 401 ? 'Sign in again to open this file.' : res.status === 429 ? 'Too many files at once. Wait a minute, then try again.' : 'This file is not open to you any more.');
        const bytes = await res.arrayBuffer();
        if (stop.signal.aborted) return;
        if (kind === 'image') {
          url = URL.createObjectURL(new Blob([bytes], { type: res.headers.get('content-type') ?? 'image/jpeg' }));
          return setPicture(url);
        }
        const lib = (await import(/* turbopackIgnore: true */ /* webpackIgnore: true */ `${HOME}build/pdf.min.mjs` as string)) as Lib;
        if (stop.signal.aborted) return;
        lib.GlobalWorkerOptions.workerSrc = `${HOME}build/pdf.worker.min.mjs`;
        task = lib.getDocument({ data: new Uint8Array(bytes), cMapUrl: `${HOME}cmaps/`, cMapPacked: true, standardFontDataUrl: `${HOME}standard_fonts/`, wasmUrl: `${HOME}wasm/`, enableXfa: false });
        const doc = await task.promise;
        if (!stop.signal.aborted) setPdf(doc);
      } catch (e) {
        if (stop.signal.aborted) return;
        const n = e instanceof Error ? e.name : '';
        setError(n === 'PasswordException' ? 'This PDF is locked with a password. Ask the office for an open copy.'
          : n === 'InvalidPDFException' ? 'This file is damaged. Ask the office to upload it again.'
          : e instanceof TypeError ? 'It could not load. Check your internet and try again.'
          : n === 'Error' && e instanceof Error ? e.message : 'It could not be opened on this phone. Update Android System WebView or Chrome, then try again.');
      }
    })();
    return () => {
      stop.abort();
      task?.destroy().catch(() => {});
      if (url) URL.revokeObjectURL(url);
      setPdf(null);
      setPicture('');
    };
  }, [src, kind, office, round]);

  const save = download && (
    <a href={download} className="tap inline-flex h-11 items-center gap-2 rounded-full px-3 text-sm font-semibold text-muted hover:text-ink" aria-label="Download">
      <Download size={17} /> <span className="hidden sm:inline">Download</span>
    </a>
  );

  if (office)
    return (
      <section className="card grid justify-items-center gap-2 px-5 py-12 text-center">
        <FileText size={32} className="text-brand" />
        <p className="font-semibold">{name || title}</p>
        <p className="max-w-sm text-sm text-muted">{download ? 'Word, PowerPoint and Excel files open in their own app. Download it to read it.' : 'This kind of file cannot be read here. Ask your teacher for a PDF of it.'}</p>
        {download && <a href={download} className="btn-primary mt-3 min-h-11"><Download size={16} /> Download</a>}
      </section>
    );

  return (
    <section aria-label={title}>
      <div className="reader-bar">
        <p className="min-w-0 flex-1 truncate pl-2 text-sm font-semibold tabular-nums text-muted">{pdf ? `Page ${at} of ${pdf.numPages}` : picture ? 'Picture' : ''}</p>
        <button type="button" className="tap" aria-label="Smaller" disabled={zoom === 0} onClick={() => size(zoom - 1)}><Minus size={18} /></button>
        <span className="w-11 text-center text-xs font-semibold tabular-nums">{ZOOMS[zoom] * 100}%</span>
        <button type="button" className="tap" aria-label="Bigger" disabled={zoom === ZOOMS.length - 1} onClick={() => size(zoom + 1)}><Plus size={18} /></button>
        {save}
      </div>
      {error ? (
        <div role="alert" className="card grid justify-items-center gap-3 px-5 py-12 text-center">
          <p className="max-w-sm text-sm font-medium">{error}</p>
          <button type="button" className="btn-ghost min-h-11" onClick={() => { setError(''); setRound(round + 1); }}><RotateCw size={16} /> Try again</button>
        </div>
      ) : (
        <div ref={pages} className="reader" style={{ '--z': ZOOMS[zoom] } as React.CSSProperties} aria-busy={!pdf && !picture}>
          {picture ? (
            // eslint-disable-next-line @next/next/no-img-element -- made in the browser from bytes only this person may read
            <img src={picture} alt={title} className="reader-page" />
          ) : pdf ? (
            Array.from({ length: pdf.numPages }, (_, i) => <PdfPage key={i} pdf={pdf} n={i + 1} zoom={ZOOMS[zoom]} onSeen={setAt} />)
          ) : (
            <div className="reader-page skeleton aspect-[1/1.414]"><span className="sr-only">Opening the file…</span></div>
          )}
        </div>
      )}
    </section>
  );
}

/** One page: drawn when it comes near the screen and let go when it is far, so long notes do not fill a small phone. */
function PdfPage({ pdf, n, zoom, onSeen }: { pdf: Pdf; n: number; zoom: number; onSeen: (n: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(n === 1);
  const [ratio, setRatio] = useState(1.414);
  const [text, setText] = useState('');

  useEffect(() => {
    const el = box.current!;
    const close = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: '900px 0px' });
    const seen = new IntersectionObserver(([e]) => e.isIntersecting && onSeen(n), { rootMargin: '-45% 0px -50% 0px' });
    close.observe(el);
    seen.observe(el);
    return () => {
      close.disconnect();
      seen.disconnect();
    };
  }, [n, onSeen]);

  useEffect(() => {
    if (!near) return;
    const el = box.current!;
    let off = false, job: ReturnType<Page['render']> | null = null, page: Page | null = null;
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    let drawn = 0;
    const draw = async (width: number) => {
      if (!width || Math.abs(width - drawn) < 2) return;
      drawn = width;
      try {
        page ??= await pdf.getPage(n);
        if (off) return;
        const plain = page.getViewport({ scale: 1 });
        setRatio(plain.height / plain.width);
        job?.cancel();
        // Sharp on phone screens, but never a picture so big that an old phone runs out of memory.
        const sharp = Math.min(window.devicePixelRatio || 1, 2.5);
        const scale = Math.min((width * sharp) / plain.width, Math.sqrt(9_000_000 / (plain.width * plain.height)));
        const viewport = page.getViewport({ scale });
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        const mine = (job = page.render({ canvas, viewport }));
        await mine.promise;
        if (off || mine !== job) return;
        el.prepend(canvas);
        const words = (await page.getTextContent()).items.map((t) => t.str ?? '').join(' ').trim();
        if (!off) setText(words.slice(0, 20_000));
      } catch {
        // Stopped because the page left the screen or its size changed.
      }
    };
    const size = new ResizeObserver(([e]) => void draw(e.contentRect.width));
    size.observe(el);
    return () => {
      off = true;
      size.disconnect();
      job?.cancel();
      canvas.remove();
      canvas.width = canvas.height = 0;
      page?.cleanup();
    };
  }, [near, pdf, n, zoom]);

  return (
    <div ref={box} className="reader-page" style={{ aspectRatio: `1 / ${ratio}` }}>
      {/* The drawing says nothing to a screen reader: the words of the page do. */}
      <p className="sr-only" dir="auto">{`Page ${n}. ${text}`}</p>
    </div>
  );
}
