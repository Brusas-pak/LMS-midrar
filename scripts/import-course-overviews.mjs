// Fills courses.overview from .data/import/almidrar-course-overviews.json (read from the institute's own
// public almidrar.com course pages). Only courses whose overview is still empty are filled; nothing is deleted.
//   Local:  node scripts/import-course-overviews.mjs            (shows the matches only)
//           node scripts/import-course-overviews.mjs --write    (saves them)
//   Demo:   add --demo (DATABASE_URL from .env.demo.local)
import { readFileSync } from 'node:fs';

const demo = process.argv.includes('--demo');
const write = process.argv.includes('--write');
// --redo refills only overviews this script wrote before (source is almidrar.com); one written by staff is never touched.
const redo = process.argv.includes('--redo');
const src = JSON.parse(readFileSync('.data/import/almidrar-course-overviews.json', 'utf8'));

const STOP = new Set(['the', 'in', 'of', 'and', 'course', 'ul', 'o', 'a', 'al']);
const toks = (s) => new Set(String(s).toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w && !STOP.has(w)));
function score(a, b) {
  const A = toks(a), B = toks(b);
  if (!A.size || !B.size) return 0;
  let hit = 0;
  for (const w of A) if (B.has(w)) hit++;
  return hit / Math.max(A.size, B.size);
}
const str = (v, n = 2000) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const list = (v, n = 15) => (Array.isArray(v) ? v.map((x) => str(x, 400)).filter(Boolean).slice(0, n) : []);
const pack = (c) => ({
  tagline: str(c.tagline, 300), short: str(c.shortDesc, 600), // About keeps its lines: a line indented on the site is a bullet ("• "), "Module ..." lines are headings.
  about: (Array.isArray(c.about) ? c.about : []).join('\n').split('\n')
    .map((l) => (/^\s+\S/.test(l) ? '• ' : '') + str(l, 600)).filter((l) => l && l !== '• ').slice(0, 60),
  learn: list(c.learnPoints), audience: list(c.audience), materials: list(c.materials), features: list(c.features),
  requirements: list(c.requirements), curriculum: (Array.isArray(c.curriculum) ? c.curriculum : []).slice(0, 20).map((x) =>
    typeof x === 'string' ? { title: str(x, 200), units: [] } : { title: str(x?.title, 200), summary: str(x?.summary, 600), units: list(x?.units, 60) }
  ).filter((x) => x.title), quote: str(c.closingQuote, 400),
  facts: { duration: str(c.durationText, 80), structure: str(c.structureText, 80), format: str(c.formatText, 80), language: str(c.languageText, 80), level: str(c.levelText, 80) },
  source: str(c.url, 300),
});

let q, close;
if (demo) {
  const line = readFileSync('.env.demo.local', 'utf8').split(/\r?\n/).find((l) => l.startsWith('DATABASE_URL='));
  const url = (line ?? '').slice('DATABASE_URL='.length).trim().replace(/^["']|["']$/g, '');
  const { default: postgres } = await import('postgres');
  const sql = postgres(url, { prepare: false, max: 1, connect_timeout: 15, onnotice: () => {} });
  q = async (t, p = []) => [...(await sql.unsafe(t, p))];
  close = () => sql.end();
} else {
  const { PGlite } = await import('@electric-sql/pglite');
  const pg = await PGlite.create('.data/pglite');
  q = async (t, p = []) => (await pg.query(t, p)).rows;
  close = () => pg.close();
}

// Same statement as db/schema.sql, so the script also works before the app has migrated.
await q(`ALTER TABLE courses ADD COLUMN IF NOT EXISTS overview jsonb NOT NULL DEFAULT '{}'::jsonb`);
const rows = await q(
  `SELECT c.id, c.title, q.title AS qual, (c.overview = '{}'::jsonb OR ($1 AND c.overview->>'source' LIKE 'https://almidrar.com/%')) AS empty
     FROM courses c JOIN qualifications q ON q.id = c.qualification_id WHERE NOT c.archived AND NOT q.archived ORDER BY q.id, c.id`,
  [redo]
);
let saved = 0;
for (const r of rows) {
  // Programmes (diplomas, Alim programme) share one overview across their semesters.
  const programme = /diploma|program|alim/i.test(r.qual) && !/webinar|workshop/i.test(r.title);
  let best = null, top = 0;
  for (const c of src) {
    const s = Math.max(score(r.title, c.title), programme ? score(r.qual, c.title) : 0);
    if (s > top) { top = s; best = c; }
  }
  if (!best || top < 0.75) continue;
  console.log(`${r.empty ? '' : '(has one, kept) '}#${r.id} ${r.title} [${r.qual}] <- ${best.title} (${top.toFixed(2)})`);
  if (write && r.empty) {
    const n = await q(`UPDATE courses SET overview = $2::text::jsonb WHERE id = $1 AND (overview = '{}'::jsonb OR ($3 AND overview->>'source' LIKE 'https://almidrar.com/%')) RETURNING id`, [r.id, JSON.stringify(pack(best)), redo]);
    saved += n.length;
  }
}
if (write) {
  await q(`INSERT INTO audit_log (user_id, action, entity, entity_id, detail) VALUES (NULL, 'import', 'course_overview', NULL, $1::text::jsonb)`, [JSON.stringify({ saved })]);
  console.log('saved', saved);
}
await close();
