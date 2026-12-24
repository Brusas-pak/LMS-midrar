'use client';

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { FIELD_ORDER, type Fields, type FontName } from '@/lib/certificateFields';
import { saveInApp } from '@/lib/appNative';

/**
 * Draws a certificate in the browser: the template picture at full size, then the text on top.
 * The browser does the lettering, so Urdu names join and run right to left correctly.
 * The same drawing is used for the admin's live preview and for the student's PDF.
 */
export type CertValues = { name: string; course: string; date: string; code: string; verifyUrl: string };
export type CertTemplate = { imageUrl: string; width: number; height: number; fields: Fields };
export type CertificateHandle = { pdf: (fileName: string) => Promise<void>; ready: boolean };

const ARABIC = /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/;

function family(font: FontName, text: string) {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string) => css.getPropertyValue(name).trim();
  // Urdu/Arabic letters always use Amiri: the other fonts have no such letters.
  if (ARABIC.test(text)) return `${v('--font-urdu') || 'serif'}, serif`;
  if (font === 'script') return `${v('--font-script') || 'cursive'}, cursive`;
  if (font === 'sans') return `${v('--font-ui') || 'sans-serif'}, sans-serif`;
  return `${v('--font-urdu') || 'serif'}, serif`;
}

const imageCache = new Map<string, Promise<HTMLImageElement>>();
function loadImage(url: string) {
  if (!imageCache.has(url)) {
    imageCache.set(
      url,
      new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => {
          imageCache.delete(url);
          reject(new Error('Picture did not load'));
        };
        img.src = url;
      })
    );
  }
  return imageCache.get(url)!;
}

async function draw(canvas: HTMLCanvasElement, t: CertTemplate, v: CertValues) {
  const img = await loadImage(t.imageUrl);
  canvas.width = t.width;
  canvas.height = t.height;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, t.width, t.height);
  ctx.drawImage(img, 0, 0, t.width, t.height);

  const texts: Record<string, string> = { name: v.name, course: v.course, date: v.date, code: v.code ? `Certificate no. ${v.code}` : '' };
  for (const key of FIELD_ORDER) {
    const f = t.fields[key];
    if (!f.on) continue;
    const cx = f.x * t.width;
    const cy = f.y * t.height;

    if (key === 'qr') {
      if (!v.verifyUrl) continue;
      const side = Math.round(f.size * t.height);
      const qr = document.createElement('canvas');
      await QRCode.toCanvas(qr, v.verifyUrl, { width: side, margin: 1, color: { dark: f.color, light: '#ffffff' } });
      ctx.drawImage(qr, cx - side / 2, cy - side / 2, side, side);
      continue;
    }

    const text = texts[key];
    if (!text) continue;
    const fam = family(f.font, text);
    const weight = f.bold ? 700 : 400;
    let px = Math.max(6, f.size * t.height);
    await document.fonts.load(`${weight} ${px}px ${fam}`, text).catch(() => {});
    ctx.font = `${weight} ${px}px ${fam}`;
    const room = f.maxWidth * t.width;
    const w = ctx.measureText(text).width;
    if (w > room) {
      px = (px * room) / w; // long name: shrink, never cut
      ctx.font = `${weight} ${px}px ${fam}`;
    }
    ctx.fillStyle = f.color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.direction = ARABIC.test(text) ? 'rtl' : 'ltr';
    ctx.fillText(text, cx, cy);
  }
}

export const CertificateCanvas = forwardRef<CertificateHandle, { template: CertTemplate; values: CertValues; className?: string }>(
  function CertificateCanvas({ template, values, className }, ref) {
    const canvas = useRef<HTMLCanvasElement>(null);
    const [ready, setReady] = useState(false);
    const [error, setError] = useState('');
    const key = JSON.stringify([template, values]);

    useEffect(() => {
      let stop = false;
      const c = canvas.current;
      if (!c) return;
      draw(c, template, values)
        .then(() => {
          if (!stop) {
            setReady(true);
            setError('');
          }
        })
        .catch((e: Error) => !stop && setError(e.message));
      return () => {
        stop = true;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key]);

    useImperativeHandle(
      ref,
      () => ({
        ready,
        /** One-page PDF the size of the picture (landscape or portrait), the drawing embedded as a JPEG. */
        pdf: async (fileName: string) => {
          const c = canvas.current;
          if (!c) return;
          await draw(c, template, values);
          const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not draw'))), 'image/jpeg', 0.93));
          const { PDFDocument } = await import('pdf-lib');
          const doc = await PDFDocument.create();
          doc.setTitle(fileName);
          doc.setCreator('Al Midrar LMS');
          const jpg = await doc.embedJpg(await blob.arrayBuffer());
          // Long side = A4 long side (842 pt); the other side follows the picture.
          const scale = 842 / Math.max(template.width, template.height);
          const w = template.width * scale;
          const h = template.height * scale;
          doc.addPage([w, h]).drawImage(jpg, { x: 0, y: 0, width: w, height: h });
          const bytes = await doc.save();
          const pdf = new Blob([bytes as BlobPart], { type: 'application/pdf' });
          const name = `${fileName.replace(/[^\w\- ]+/g, '').trim() || 'certificate'}.pdf`;
          // In our phone app the page cannot download a file it made: the app saves it to Downloads.
          if (await saveInApp(pdf, name)) return;
          const url = URL.createObjectURL(pdf);
          const a = document.createElement('a');
          a.href = url;
          a.download = name;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 10_000);
        },
      }),
      [ready, template, values]
    );

    return (
      <div className={className}>
        <canvas ref={canvas} className="block h-auto w-full rounded-lg shadow-sm" style={{ aspectRatio: `${template.width} / ${template.height}` }} />
        {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      </div>
    );
  }
);
