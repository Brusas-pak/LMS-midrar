// Loads the names of qualifications, courses, batches, subjects and (empty) sections
// read from the old LMS into the LOCAL test database. No files, links or students.
// Old rows are archived, never deleted. Local PGlite only (refuses when DATABASE_URL is set).
// Run with the server stopped:  node scripts/import-real-structure.mjs <structure.txt>
// File lines:  S|idx|sec1~sec2   Q|id|title   C|id|qualId|seq|title
//              B|id|courseId|seq|status|start|end|title   T|secIdx|subject (belongs to the B above)
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

if ((process.env.DATABASE_URL || '').trim()) {
  console.error('DATABASE_URL is set: this script only fills the local test database.');
  process.exit(1);
}
const file = process.argv[2];
if (!file) {
  console.error('Usage: node scripts/import-real-structure.mjs <structure.txt>');
  process.exit(1);
}

const clean = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
const day = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);
const int = (s) => (/^-?\d+$/.test(s) ? Number(s) : 0);
const STATUS = { Published: 'published', Private: 'private', 'Coming Soon': 'coming_soon' };

const secs = [], quals = [], courses = [], batches = [];
for (const raw of readFileSync(file, 'utf8').split(/\r?\n/)) {
  if (!raw) continue;
  const p = raw.split('|');
  if (p[0] === 'S') secs[int(p[1])] = p.slice(2).join('|').split('~').map(clean).filter(Boolean);
  else if (p[0] === 'Q') quals.push({ id: p[1], title: clean(p[2]) });
  else if (p[0] === 'C') courses.push({ id: p[1], q: p[2], seq: int(p[3]), title: clean(p.slice(4).join('|')) });
  else if (p[0] === 'B')
    batches.push({ id: p[1], c: p[2], seq: int(p[3]), status: STATUS[p[4]] ?? 'draft', start: day(p[5]), end: day(p[6]), title: clean(p.slice(7).join('|')), subjects: [] });
  else if (p[0] === 'T') {
    const b = batches.at(-1);
    if (!b) throw new Error('Subject before any batch: ' + raw);
    b.subjects.push({ sec: int(p[1]), title: clean(p.slice(2).join('|')) });
  } else throw new Error('Unknown line: ' + raw.slice(0, 60));
}
if (!quals.length || !courses.length || !batches.length) throw new Error('File looks empty.');

const db = await PGlite.create('.data/pglite');
const one = async (sql, p = []) => (await db.query(sql, p)).rows[0];

if (await one(`SELECT 1 FROM audit_log WHERE action = 'import' AND detail::text LIKE '%real-lms%'`)) {
  console.log('The real LMS names are already loaded. Nothing changed.');
  process.exit(0);
}
const admin = await one("SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1");

const n = { archived: {}, q: 0, c: 0, b: 0, s: 0, sec: 0 };
await db.transaction(async (tx) => {
  const q1 = async (sql, p = []) => (await tx.query(sql, p)).rows[0];
  // Archive (hide) everything that is there now. Nothing is deleted.
  for (const t of ['sections', 'subjects', 'batches', 'courses', 'qualifications']) {
    const r = await tx.query(`UPDATE ${t} SET archived = true WHERE NOT archived`);
    n.archived[t] = r.affectedRows ?? 0;
  }
  const qMap = new Map(), cMap = new Map();
  for (const [i, q] of quals.entries()) {
    qMap.set(q.id, (await q1('INSERT INTO qualifications (title, sort) VALUES ($1, $2) RETURNING id', [q.title, i])).id);
    n.q++;
  }
  for (const c of courses) {
    const qid = qMap.get(c.q);
    if (!qid) throw new Error('Course without qualification: ' + c.title);
    cMap.set(c.id, (await q1('INSERT INTO courses (qualification_id, title, sort) VALUES ($1, $2, $3) RETURNING id', [qid, c.title, c.seq])).id);
    n.c++;
  }
  for (const b of batches) {
    const cid = cMap.get(b.c);
    if (!cid) throw new Error('Batch without course: ' + b.title);
    const bid = (await q1(
      'INSERT INTO batches (course_id, title, status, start_date, end_date, sort) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
      [cid, b.title, b.status, b.start, b.end, b.seq]
    )).id;
    n.b++;
    for (const [si, s] of b.subjects.entries()) {
      const sid = (await q1('INSERT INTO subjects (batch_id, title, sort) VALUES ($1, $2, $3) RETURNING id', [bid, s.title, si])).id;
      n.s++;
      for (const [xi, title] of (secs[s.sec] ?? []).entries()) {
        await tx.query('INSERT INTO sections (subject_id, title, sort) VALUES ($1, $2, $3)', [sid, title, xi]);
        n.sec++;
      }
    }
  }
  await tx.query(
    `INSERT INTO audit_log (user_id, action, entity, entity_id, detail) VALUES ($1, 'import', 'structure', NULL, $2)`,
    [admin?.id ?? null, JSON.stringify({ source: 'real-lms', qualifications: n.q, courses: n.c, batches: n.b, subjects: n.s, sections: n.sec })]
  );
});
console.log(JSON.stringify(n, null, 1));
await db.close();
