'use client';

import { forwardRef } from 'react';
import { MARKS, MARK_COLOR, MARK_LABEL, type Counts } from '@/lib/activityStats';

/**
 * Plain SVG charts with fixed colours and fonts, so they look the same on screen, as PNG and inside Excel.
 */
const FONT = 'Arial, Helvetica, sans-serif';

export const Donut = forwardRef<SVGSVGElement, { counts: Counts; title: string }>(function Donut({ counts, title }, ref) {
  const W = 420;
  const H = 250;
  const cx = 120;
  const cy = 135;
  const r = 82;
  const stroke = 30;
  const circ = 2 * Math.PI * r;
  let offset = 0;
  const parts = MARKS.map((m) => ({ m, v: counts[m] })).filter((p) => p.v > 0);
  const live = counts.total ? Math.round(((counts.B + counts.L) / counts.total) * 100) : 0;
  return (
    <svg ref={ref} viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={title} style={{ maxWidth: W }} xmlns="http://www.w3.org/2000/svg">
      <rect width={W} height={H} fill="#ffffff" rx="12" />
      <text x="16" y="26" fontFamily={FONT} fontSize="14" fontWeight="700" fill="#1f2937">{title}</text>
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="#eef0f3" strokeWidth={stroke} />
      {parts.map((p) => {
        const len = (p.v / Math.max(1, counts.total)) * circ;
        const el = (
          <circle
            key={p.m}
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke={MARK_COLOR[p.m]}
            strokeWidth={stroke}
            strokeDasharray={`${len} ${circ - len}`}
            strokeDashoffset={-offset}
            transform={`rotate(-90 ${cx} ${cy})`}
          />
        );
        offset += len;
        return el;
      })}
      <text x={cx} y={cy - 2} textAnchor="middle" fontFamily={FONT} fontSize="26" fontWeight="700" fill="#111827">{live}%</text>
      <text x={cx} y={cy + 18} textAnchor="middle" fontFamily={FONT} fontSize="11" fill="#6b7280">came live</text>
      {MARKS.map((m, i) => (
        <g key={m} transform={`translate(240 ${78 + i * 34})`}>
          <rect width="12" height="12" rx="3" fill={MARK_COLOR[m]} />
          <text x="20" y="10" fontFamily={FONT} fontSize="12" fill="#374151">{MARK_LABEL[m]}</text>
          <text x="20" y="25" fontFamily={FONT} fontSize="11" fill="#6b7280">
            {counts[m]} ({counts.total ? Math.round((counts[m] / counts.total) * 100) : 0}%)
          </text>
        </g>
      ))}
    </svg>
  );
});

export type BarRow = { label: string; sub?: string; counts: Counts };

/** 100% stacked bars, one row each (classes, subjects, weeks). */
export const StackedBars = forwardRef<SVGSVGElement, { rows: BarRow[]; title: string }>(function StackedBars({ rows, title }, ref) {
  const W = 720;
  const labelW = 210;
  const barW = W - labelW - 70;
  const rowH = 24;
  const top = 64;
  const H = top + Math.max(1, rows.length) * rowH + 16;
  const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
  return (
    <svg ref={ref} viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={title} xmlns="http://www.w3.org/2000/svg">
      <rect width={W} height={H} fill="#ffffff" rx="12" />
      <text x="16" y="26" fontFamily={FONT} fontSize="14" fontWeight="700" fill="#1f2937">{title}</text>
      {MARKS.map((m, i) => (
        <g key={m} transform={`translate(${16 + i * 150} 40)`}>
          <rect width="10" height="10" rx="2" fill={MARK_COLOR[m]} />
          <text x="15" y="9" fontFamily={FONT} fontSize="11" fill="#4b5563">{MARK_LABEL[m]}</text>
        </g>
      ))}
      {rows.length === 0 && (
        <text x="16" y={top + 14} fontFamily={FONT} fontSize="12" fill="#6b7280">No classes in this period.</text>
      )}
      {rows.map((r, i) => {
        const y = top + i * rowH;
        let x = labelW;
        const live = r.counts.total ? Math.round(((r.counts.B + r.counts.L) / r.counts.total) * 100) : 0;
        return (
          <g key={i}>
            <text x="16" y={y + 15} fontFamily={FONT} fontSize="11" fill="#374151">
              {cut(r.label, 30)}
              {r.sub ? <tspan fill="#9ca3af"> {cut(r.sub, 12)}</tspan> : null}
            </text>
            <rect x={labelW} y={y + 4} width={barW} height={rowH - 8} rx="4" fill="#eef0f3" />
            {MARKS.map((m) => {
              const w = r.counts.total ? (r.counts[m] / r.counts.total) * barW : 0;
              const el = w > 0 ? <rect key={m} x={x} y={y + 4} width={w} height={rowH - 8} fill={MARK_COLOR[m]} /> : null;
              x += w;
              return el;
            })}
            <text x={labelW + barW + 8} y={y + 15} fontFamily={FONT} fontSize="11" fill="#111827">{live}% live</text>
          </g>
        );
      })}
    </svg>
  );
});

/** SVG -> PNG bytes (2x, white background), for downloads and Excel. */
export async function svgToPng(svg: SVGSVGElement, scale = 2): Promise<Uint8Array> {
  const vb = svg.viewBox.baseVal;
  const xml = new XMLSerializer().serializeToString(svg);
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(vb.width * scale);
  canvas.height = Math.round(vb.height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('png'))), 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}

export function saveFile(bytes: Uint8Array, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
