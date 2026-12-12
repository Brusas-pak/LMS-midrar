// Adds demo batches for local testing. Local PGlite only (refuses when DATABASE_URL is set).
// Run with the dev server stopped:  node scripts/seed-demo.mjs
import { PGlite } from '@electric-sql/pglite';

if ((process.env.DATABASE_URL || '').trim()) {
  console.error('DATABASE_URL is set: this script only fills the local test database.');
  process.exit(1);
}
const db = await PGlite.create('.data/pglite');
const one = async (sql, p = []) => (await db.query(sql, p)).rows[0];

if (await one("SELECT 1 FROM batches WHERE title LIKE '%(Demo)%'")) {
  console.log('Demo data is already there.');
  process.exit(0);
}
const admin = await one("SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1");
const student = await one("SELECT id FROM users WHERE email = 'student@lms.test'");
// Reuse the test files already uploaded, so demo items open.
const pdf = await one("SELECT file_key, file_name, mime, size_bytes FROM activities WHERE kind = 'pdf' AND file_key IS NOT NULL ORDER BY id LIMIT 1");
const video = await one("SELECT file_key, file_name, mime, size_bytes FROM activities WHERE kind = 'video' AND file_key IS NOT NULL ORDER BY id LIMIT 1");

async function batch(qualTitle, courseTitle, batchTitle, status, start, desc, subjects) {
  const q = (await one('SELECT id FROM qualifications WHERE title = $1 AND NOT archived', [qualTitle]))
    ?? (await one('INSERT INTO qualifications (title) VALUES ($1) RETURNING id', [qualTitle]));
  const c = (await one('SELECT id FROM courses WHERE title = $1 AND qualification_id = $2 AND NOT archived', [courseTitle, q.id]))
    ?? (await one('INSERT INTO courses (qualification_id, title) VALUES ($1, $2) RETURNING id', [q.id, courseTitle]));
  const b = await one(
    'INSERT INTO batches (course_id, title, status, start_date, short_desc) VALUES ($1, $2, $3, $4, $5) RETURNING id',
    [c.id, batchTitle, status, start, desc]
  );
  for (const [si, subj] of subjects.entries()) {
    const s = await one('INSERT INTO subjects (batch_id, title, sort) VALUES ($1, $2, $3) RETURNING id', [b.id, subj, si]);
    const rec = await one('INSERT INTO sections (subject_id, title, sort) VALUES ($1, $2, 0) RETURNING id', [s.id, 'Class Links & Recordings']);
    const notes = await one('INSERT INTO sections (subject_id, title, sort) VALUES ($1, $2, 1) RETURNING id', [s.id, 'Notes & Manuals']);
    for (let n = 1; n <= 2; n++) {
      if (video)
        await db.query(
          `INSERT INTO activities (section_id, kind, title, file_key, file_name, mime, size_bytes, created_by, sort)
           VALUES ($1, 'video', $2, $3, $4, $5, $6, $7, $8)`,
          [rec.id, `${subj} · Session #0${n} recording`, video.file_key, video.file_name, video.mime, video.size_bytes, admin.id, n]
        );
    }
    if (pdf)
      await db.query(
        `INSERT INTO activities (section_id, kind, title, file_key, file_name, mime, size_bytes, allow_download, created_by)
         VALUES ($1, 'pdf', $2, $3, $4, $5, $6, true, $7)`,
        [notes.id, `${subj} notes, part 1`, pdf.file_key, pdf.file_name, pdf.mime, pdf.size_bytes, admin.id]
      );
    await db.query(
      `INSERT INTO activities (section_id, kind, title, url, created_by, sort) VALUES ($1, 'link', $2, 'https://almidrar.com/', $3, 5)`,
      [notes.id, `${subj} reading list`, admin.id]
    );
  }
  if (student && status === 'published')
    await db.query('INSERT INTO enrollments (user_id, batch_id, enrolled_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [student.id, b.id, admin.id]);
  await db.query(`INSERT INTO audit_log (user_id, action, entity, entity_id, detail) VALUES ($1, 'create', 'batch', $2, '{"seed":"demo"}')`, [admin.id, b.id]);
  return b.id;
}

await batch('DIPLOMA IN ISLAMIC STUDIES', 'Diploma Islamic Studies', 'Batch #28 (Demo)', 'published', '2026-11-20',
  'Learn, Reflect, Lead (Alim program)', ['Hadith-III', 'Tafsir-III', 'Fiqh-uz-Zakat']);
await batch('TAJWEED', 'Tajweed', 'Tajweed Batch #06 (Demo)', 'published', '2026-12-01',
  'Correct recitation from Makharij to Qawaid', ['Makharij', 'Qawaid']);
await batch('DIPLOMA IN ARABIC LANGUAGE', 'Applicative Quranic Arabic', 'Quranic Arabic 3.0 (Demo)', 'coming_soon', '2027-01-15',
  'Understand the Quran in its own language', ['Grammar', 'Vocabulary']);

if (!(await one('SELECT 1 FROM initiatives'))) {
  const w = [
    ['Solar Water Well', 'Clean water for villages through solar-powered tube wells.'],
    ['Iftar Drive', 'Ramadan iftar for families in need.'],
    ['Flood Relief Camp', 'Food, shelter and medical aid after the floods.'],
  ];
  for (const [i, [t, s]] of w.entries())
    await db.query('INSERT INTO initiatives (title, summary, details, created_by, sort) VALUES ($1, $2, $3, $4, $5)', [t, s, `${s}\n\n(Demo text)`, admin.id, i]);
}
console.log('Demo data added.');
await db.close();
