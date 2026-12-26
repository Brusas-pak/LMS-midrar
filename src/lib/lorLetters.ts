import 'server-only';
import { audit, query, queryOne } from '@/lib/db';
import { notify } from '@/lib/push';
import { mailLetterReady } from '@/lib/lor';
import { discardUpload, newKey, readStream, saveStream, statFile } from '@/lib/storage';
import { ART_KEY, cleanLetterFields, cleanLine, defaultKind, type CourseLetter, type LetterDesign, type LetterDetails, type LetterKind, type Signer } from '@/lib/letters';

/**
 * The letter side of the LoR requests: designs, signers, which course gets which letter, and the finished PDF.
 * The office's browser draws the letter; the server checks the picture, makes the PDF and keeps it privately.
 * A student only ever receives that finished PDF (never the design or the signature by itself), once per permission.
 */
type Result = { ok: boolean; error?: string; id?: number };
const LETTER_KEY = /^letters\/[0-9a-f]{32}\.pdf$/;

export type LetterSettings = { designs: Record<LetterKind, LetterDesign | null>; signers: Signer[]; courses: CourseLetter[] };

async function designs(): Promise<LetterSettings['designs']> {
  const rows = await query<{ kind: LetterKind; image_key: string; width: number; height: number; font: 'sans' | 'serif'; color: string; fields: unknown }>(
    'SELECT DISTINCT ON (kind) kind, image_key, width, height, font, color, fields FROM lor_designs ORDER BY kind, id DESC'
  );
  const of = (kind: LetterKind) => {
    const r = rows.find((x) => x.kind === kind);
    return r ? { imageKey: r.image_key, width: r.width, height: r.height, font: r.font, color: r.color, fields: cleanLetterFields(r.fields, kind) } : null;
  };
  return { exam: of('exam'), faculty: of('faculty') };
}

async function signers(): Promise<Signer[]> {
  const rows = await query<{ id: string; name: string; title: string; ceo: boolean; signature_key: string | null; active: boolean }>(
    'SELECT id, name, title, ceo, signature_key, active FROM lor_signers ORDER BY ceo DESC, active DESC, name'
  );
  return rows.map((r) => ({ id: Number(r.id), name: r.name, title: r.title, ceo: r.ceo, signatureKey: r.signature_key, active: r.active }));
}

export async function letterSettings(): Promise<LetterSettings> {
  const [d, s, rows] = await Promise.all([
    designs(),
    signers(),
    query<{ id: string; title: string; grp: string; kind: LetterKind | null; signer_id: string | null }>(
      `SELECT c.id, c.title, q.title AS grp, l.kind, l.signer_id
         FROM courses c JOIN qualifications q ON q.id = c.qualification_id LEFT JOIN lor_course_letters l ON l.course_id = c.id
        WHERE NOT c.archived AND NOT q.archived ORDER BY q.sort, q.id, c.sort, c.id`
    ),
  ]);
  return {
    designs: d, signers: s,
    courses: rows.map((r) => ({ courseId: Number(r.id), course: r.title, group: r.grp, kind: r.kind ?? defaultKind(r.title), signerId: r.signer_id === null ? null : Number(r.signer_id) })),
  };
}

// ── Settings (admins) ───────────────────────────────────────────────────────

export async function saveDesign(adminId: number, kind: LetterKind, d: LetterDesign): Promise<Result> {
  const key = String(d?.imageKey ?? '');
  if (!ART_KEY.test(key) || (await statFile(key)) === null) return { ok: false, error: 'Upload the design picture again.' };
  const w = Math.round(Number(d.width)), h = Math.round(Number(d.height));
  if (!(w >= 200 && w <= 10000 && h >= 200 && h <= 10000)) return { ok: false, error: 'The picture size could not be read.' };
  const color = /^#[0-9a-f]{6}$/i.test(String(d.color)) ? String(d.color).toLowerCase() : '#2c221e';
  const row = await queryOne<{ id: string }>(
    `INSERT INTO lor_designs (kind, image_key, width, height, font, color, fields, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7::text::jsonb, $8) RETURNING id`,
    [kind, key, w, h, d.font === 'serif' ? 'serif' : 'sans', color, JSON.stringify(cleanLetterFields(d.fields, kind)), adminId]
  );
  await audit(adminId, 'save', 'lor_design', Number(row!.id), { kind });
  return { ok: true, id: Number(row!.id) };
}

export async function saveSigner(adminId: number, s: { id: number | null; name: string; title: string; signatureKey: string | null; active: boolean }): Promise<Result> {
  const name = cleanLine(s?.name, 80), title = cleanLine(s?.title, 120);
  if (name.length < 2) return { ok: false, error: 'Write the name of the signer.' };
  const key = s.signatureKey ? String(s.signatureKey) : null;
  if (key && (!ART_KEY.test(key) || (await statFile(key)) === null)) return { ok: false, error: 'Upload the signature again.' };
  const active = s.active !== false;
  if (s.id === null) {
    const row = await queryOne<{ id: string }>('INSERT INTO lor_signers (name, title, signature_key, updated_by) VALUES ($1, $2, $3, $4) RETURNING id', [name, title, key, adminId]);
    await audit(adminId, 'create', 'lor_signer', Number(row!.id), { name, signature: !!key });
    return { ok: true, id: Number(row!.id) };
  }
  const old = await queryOne<{ signature_key: string | null }>('SELECT signature_key FROM lor_signers WHERE id = $1', [s.id]);
  const row = old && (await queryOne('UPDATE lor_signers SET name = $2, title = $3, signature_key = $4, active = ($5 OR ceo), updated_by = $6, updated_at = now() WHERE id = $1 RETURNING id', [s.id, name, title, key, active, adminId]));
  if (!row) return { ok: false, error: 'Signer not found.' };
  await audit(adminId, 'update', 'lor_signer', s.id, { name, active, signatureChanged: old!.signature_key !== key });
  return { ok: true, id: s.id };
}

export async function saveCourseLetter(adminId: number, courseId: number, kind: LetterKind, signerId: number | null): Promise<Result> {
  if (!(await queryOne('SELECT 1 FROM courses WHERE id = $1 AND NOT archived', [courseId]))) return { ok: false, error: 'Course not found.' };
  const signer = kind === 'exam' ? null : signerId;
  if (signer !== null && !(await queryOne('SELECT 1 FROM lor_signers WHERE id = $1 AND active AND NOT ceo', [signer]))) return { ok: false, error: 'Choose a teacher from the list.' };
  await query(
    `INSERT INTO lor_course_letters (course_id, kind, signer_id, updated_by) VALUES ($1, $2, $3, $4)
     ON CONFLICT (course_id) DO UPDATE SET kind = $2, signer_id = $3, updated_by = $4, updated_at = now()`,
    [courseId, kind, signer, adminId]
  );
  await audit(adminId, 'letter_kind', 'course', courseId, { kind, signer });
  return { ok: true };
}

// ── One request's letter ────────────────────────────────────────────────────

export type Letter = LetterDetails & { allowed: number; used: number; lastDownloadAt: string | null; madeAt: string; madeBy: string };

/** Everything the office needs to make this request's letter. */
export async function letterFor(requestId: number, courseId: number, course: string) {
  const [d, s, c, l] = await Promise.all([
    designs(),
    signers(),
    queryOne<{ kind: LetterKind; signer_id: string | null }>('SELECT kind, signer_id FROM lor_course_letters WHERE course_id = $1', [courseId]),
    queryOne<{ name_on: string; course_on: string; issue_date: string; attendance: string; marks: string; grade: string; signer_id: string; downloads_allowed: number; downloads_used: number; last_download_at: Date | null; made_at: Date; by_name: string | null }>(
      'SELECT l.*, u.name AS by_name FROM lor_letters l LEFT JOIN users u ON u.id = l.made_by WHERE l.request_id = $1',
      [requestId]
    ),
  ]);
  const kind = c?.kind ?? defaultKind(course);
  const letter: Letter | null = l && {
    nameOn: l.name_on, courseOn: l.course_on, issueDate: l.issue_date, attendance: l.attendance, marks: l.marks, grade: l.grade, signerId: Number(l.signer_id),
    allowed: l.downloads_allowed, used: l.downloads_used, lastDownloadAt: l.last_download_at ? new Date(l.last_download_at).toISOString() : null,
    madeAt: new Date(l.made_at).toISOString(), madeBy: l.by_name ?? '',
  };
  return { kind, design: d[kind], signers: s, courseSigner: c?.signer_id ? Number(c.signer_id) : null, letter };
}

/** Turns the drawn letter into a one-page A4 PDF, keeps it, and tells the student it is ready. */
export async function makeLetter(adminId: number, requestId: number, d: LetterDetails, jpeg: Uint8Array): Promise<Result> {
  const r = await queryOne<{ ref: string; user_id: string; course_id: string; course: string; status: string }>(
    `SELECT r.ref, r.user_id, r.status, c.id AS course_id, c.title AS course
       FROM lor_requests r JOIN batches b ON b.id = r.batch_id JOIN courses c ON c.id = b.course_id WHERE r.id = $1`,
    [requestId]
  );
  if (!r) return { ok: false, error: 'Request not found.' };
  if (r.status !== 'approved') return { ok: false, error: 'A letter can only be made for an approved request.' };
  const nameOn = cleanLine(d.nameOn, 120);
  if (nameOn.length < 2) return { ok: false, error: 'Write the student name for the letter.' };
  const now = await letterFor(requestId, Number(r.course_id), r.course);
  const signer = now.kind === 'exam' ? now.signers.find((s) => s.ceo) : now.signers.find((s) => s.id === d.signerId && s.active && !s.ceo);
  if (!now.design) return { ok: false, error: 'The design for this letter is not uploaded yet.' };
  if (!signer?.signatureKey) return { ok: false, error: 'The signature is not uploaded yet.' };
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8 || jpeg[2] !== 0xff) return { ok: false, error: 'The letter picture was not readable. Try again.' };

  let pdf: Uint8Array;
  try {
    const { PDFDocument } = await import('pdf-lib');
    const doc = await PDFDocument.create();
    doc.setTitle(`Letter of Recommendation ${r.ref}`);
    doc.setCreator('Al Midrar LMS');
    const pic = await doc.embedJpg(jpeg);
    const [pw, ph] = pic.width > pic.height ? [841.89, 595.28] : [595.28, 841.89];
    const scale = Math.min(pw / pic.width, ph / pic.height);
    const w = pic.width * scale, h = pic.height * scale;
    doc.addPage([pw, ph]).drawImage(pic, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
    pdf = await doc.save();
  } catch {
    return { ok: false, error: 'The letter picture was not readable. Try again.' };
  }
  const key = newKey('letters', 'letter.pdf');
  await saveStream(key, new Blob([pdf as BlobPart]).stream());
  // A letter made again replaces the file and gives the student one fresh download of the new one.
  const exam = now.kind === 'exam';
  const row = await queryOne<{ first: boolean }>(
    `INSERT INTO lor_letters AS l (request_id, kind, name_on, course_on, issue_date, attendance, marks, grade, signer_id, file_key, made_by)
     SELECT r.id, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11 FROM lor_requests r WHERE r.id = $1 AND r.status = 'approved'
     ON CONFLICT (request_id) DO UPDATE SET kind = $2, name_on = $3, course_on = $4, issue_date = $5, attendance = $6, marks = $7, grade = $8, signer_id = $9,
            file_key = $10, made_by = $11, made_at = now(), downloads_allowed = LEAST(100, GREATEST(l.downloads_allowed, l.downloads_used + 1))
     RETURNING (xmax = 0) AS first`,
    [requestId, now.kind, nameOn, cleanLine(d.courseOn, 200), cleanLine(d.issueDate, 60), exam ? cleanLine(d.attendance, 40) : '', exam ? cleanLine(d.marks, 40) : '', exam ? cleanLine(d.grade, 40) : '', signer.id, key, adminId]
  );
  if (!row) {
    await discardUpload(key);
    return { ok: false, error: 'This request is not approved any more.' };
  }
  await audit(adminId, row.first ? 'make_letter' : 'remake_letter', 'lor_request', requestId, { kind: now.kind, signer: signer.id, file: key });
  await notify([Number(r.user_id)], { title: 'Your LoR is ready', body: `Your signed letter for ${r.course} is ready to download.`, url: '/dashboard/lor', tag: `lor-${requestId}` });
  await mailLetterReady(requestId);
  return { ok: true };
}

/** One more download for the student (their file was lost, a new phone). */
export async function allowDownload(adminId: number, requestId: number): Promise<Result> {
  const r = await queryOne('UPDATE lor_letters SET downloads_allowed = downloads_used + 1 WHERE request_id = $1 AND downloads_used >= downloads_allowed AND downloads_used < 100 RETURNING request_id', [requestId]);
  if (!r) return { ok: false, error: 'The student can still download this letter.' };
  await audit(adminId, 'allow_download', 'lor_request', requestId, {});
  const who = await queryOne<{ user_id: string }>('SELECT user_id FROM lor_requests WHERE id = $1', [requestId]);
  await notify([Number(who!.user_id)], { title: 'Your LoR can be downloaded again', body: 'The office allowed one more download of your letter.', url: '/dashboard/lor', tag: `lor-${requestId}` });
  return { ok: true };
}

async function bytesOf(key: string) {
  if (!LETTER_KEY.test(key)) throw new Error('Bad letter key');
  return new Uint8Array(await new Response(await readStream(key)).arrayBuffer());
}

/** The office's own look at the finished letter. Does not use up the student's download. */
export async function letterForStaff(adminId: number, requestId: number) {
  const l = await queryOne<{ file_key: string; ref: string }>('SELECT l.file_key, r.ref FROM lor_letters l JOIN lor_requests r ON r.id = l.request_id WHERE l.request_id = $1', [requestId]);
  if (!l) return null;
  const bytes = await bytesOf(l.file_key);
  await audit(adminId, 'view_letter', 'lor_request', requestId, {});
  return { bytes, ref: l.ref };
}

/**
 * The student's download. The file is read first, so a storage fault never costs them their download; then one
 * download is taken in a single step, so pressing twice at once cannot give two.
 */
export async function takeLetter(userId: number, requestId: number): Promise<{ bytes: Uint8Array; ref: string } | 'none' | 'used'> {
  const l = await queryOne<{ file_key: string; ref: string; left: boolean }>(
    `SELECT l.file_key, r.ref, l.downloads_used < l.downloads_allowed AS left
       FROM lor_letters l JOIN lor_requests r ON r.id = l.request_id WHERE r.id = $1 AND r.user_id = $2 AND r.status = 'approved'`,
    [requestId, userId]
  );
  if (!l) return 'none';
  if (!l.left) return 'used';
  const bytes = await bytesOf(l.file_key);
  const taken = await queryOne(
    `UPDATE lor_letters SET downloads_used = downloads_used + 1, last_download_at = now()
      WHERE request_id = $1 AND file_key = $2 AND downloads_used < downloads_allowed RETURNING request_id`,
    [requestId, l.file_key]
  );
  if (!taken) return 'used';
  await audit(userId, 'download_letter', 'lor_request', requestId, {});
  return { bytes, ref: l.ref };
}
