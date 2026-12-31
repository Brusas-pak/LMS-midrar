import 'server-only';
import { esc } from '@/lib/mail';

/**
 * The branded email frame from the LoR portal: maroon header with the logo, gold line, white card,
 * Jazakumullah footer with the office contacts. Tables and inline styles only (Gmail ignores <style>
 * and media queries for some accounts). Every value put in here by callers must already be escaped.
 */
export const EMAIL_FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const MAROON = '#5A1818';
const GOLD = '#D4B27B';
const SAND = '#E5DEC9';
const MUTED = '#7A6A5D';
const INK = '#2C221E';

export function emailPage(base: string, subtitle: string, body: string) {
  const logo = `${esc(base)}/logo.png`;
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Al Midrar Institute</title></head>
<body style="margin:0;padding:0;background-color:#F7F3EB;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F7F3EB;">
    <tr><td align="center" style="padding:16px 8px;font-family:${EMAIL_FONT};">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#ffffff;border-radius:12px;overflow:hidden;border:1px solid ${SAND};">
        <tr><td style="background:${MAROON};padding:24px 20px;text-align:center;border-bottom:3px solid ${GOLD};">
          <div style="display:inline-block;background:#ffffff;border-radius:10px;padding:8px 16px;margin:0 0 12px;"><img src="${logo}" alt="Al Midrar Institute" style="height:48px;width:auto;display:block;" /></div>
          <h1 style="color:#ffffff;margin:0;font-size:20px;line-height:1.3;font-weight:700;font-family:${EMAIL_FONT};">Al Midrar Institute</h1>
          <p style="color:${SAND};margin:4px 0 0;font-size:14px;line-height:1.4;font-family:${EMAIL_FONT};">${subtitle}</p>
        </td></tr>
        <tr><td style="padding:24px 20px;font-family:${EMAIL_FONT};font-size:15px;line-height:1.6;color:${INK};text-align:left;word-break:break-word;">
          ${body}
        </td></tr>
        <tr><td style="background-color:#FAF6F0;border-top:2px solid ${SAND};padding:20px;text-align:center;">
          <img src="${logo}" alt="Al Midrar Institute" style="height:52px;width:auto;margin:0 auto 12px;display:block;" />
          <p style="margin:0;font-size:15px;color:${MAROON};font-weight:700;">جَزَاكُمُ اللَّهُ خَيْرًا</p>
          <p style="margin:6px 0 2px;font-size:12px;color:${MUTED};line-height:1.9;">
            Al Midrar Institute<br/>Phone: +92 333 0139526<br/>WhatsApp: +92 319 0026872<br/>Email: info@almidrar.com
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

/** "Assalam u alaikum <name>," in the frame's style. */
export const greeting = (name: string) => `<p style="margin:0 0 12px;" dir="auto">Assalam u alaikum <strong>${esc(name)}</strong>,</p>`;

/** A maroon button. */
export function emailButton(href: string, label: string) {
  return `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:22px 0 6px;"><tr>
  <td style="border-radius:8px;background-color:${MAROON};"><a href="${esc(href)}" target="_blank" style="display:inline-block;padding:12px 22px;font-size:14px;font-weight:600;color:#ffffff;text-decoration:none;">${esc(label)}</a></td>
</tr></table>`;
}

const TONES = {
  info: ['#FAF6F0', MAROON],
  warn: ['#FFF8F0', '#D4A574'],
  good: ['#F0FBF4', '#2D7D46'],
  bad: ['#FFF5F5', '#C0392B'],
} as const;

/** A box with a coloured left edge. `html` must already be escaped. */
export function emailNote(html: string, tone: keyof typeof TONES = 'info') {
  const [bg, edge] = TONES[tone];
  return `<div style="background-color:${bg};border-left:4px solid ${edge};padding:14px 16px;border-radius:0 8px 8px 0;margin:18px 0;" dir="auto">${html}</div>`;
}

/** A number to copy, large and alone in its box; where the mail app allows it, one press marks all of it. Already escaped. */
export function emailCode(label: string, code: string, hint: string) {
  return `<div style="margin:18px 0;padding:14px 12px;border:1px dashed ${GOLD};border-radius:10px;background-color:#FAF6F0;text-align:center;">
  <div style="font-size:13px;line-height:1.4;color:${MUTED};">${label}</div>
  <div style="margin:4px 0;font-size:19px;line-height:1.4;font-weight:700;color:${MAROON};white-space:nowrap;-webkit-user-select:all;user-select:all;">${code}</div>
  <div style="font-size:12px;line-height:1.5;color:${MUTED};">${hint}</div>
</div>`;
}

/** Label above value, so long values keep the full width on a phone. Values must already be escaped. */
export function emailRows(rows: [label: string, valueHtml: string][]) {
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:20px 0;border-bottom:1px solid ${SAND};">
${rows
  .map(
    ([label, value]) => `<tr><td style="padding:10px 0;border-top:1px solid ${SAND};font-family:${EMAIL_FONT};word-break:break-word;">
  <div style="font-size:13px;line-height:1.4;color:${MUTED};">${label}</div>
  <div style="margin-top:2px;font-size:15px;line-height:1.5;font-weight:600;color:${INK};" dir="auto">${value}</div>
</td></tr>`
  )
  .join('')}
</table>`;
}

export const emailSmall = (html: string) => `<p style="font-size:12px;color:${MUTED};margin:12px 0 0;">${html}</p>`;
export const EMAIL_COLORS = { MAROON, GOLD, SAND, MUTED, INK };
