/**
 * Letters of Recommendation: what is printed on a letter and where. Shared by the server (to check input)
 * and the browser (to draw). Positions are in % of the page, so they fit any picture size.
 *
 * Exam letters (e.g. Diploma Islamic Studies): Al Midrar design, the CEO signs, with attendance, marks and grade.
 * Faculty letters (courses without exams): the course teacher's design and signature.
 */
export type LetterKind = 'exam' | 'faculty';

export const LETTER_FIELDS = ['studentName', 'course', 'date', 'attendance', 'marks', 'grade', 'reference', 'signature', 'signerName', 'signerTitle'] as const;
export type LetterField = (typeof LETTER_FIELDS)[number];
export type LetterValues = Partial<Record<LetterField, string>>;

export const LETTER_LABEL: Record<LetterField, string> = {
  studentName: 'Student name', course: 'Course name', date: 'Date', attendance: 'Attendance', marks: 'Marks', grade: 'Grade',
  reference: 'LoR reference', signature: 'Signature', signerName: 'Signer name', signerTitle: 'Signer title',
};
const EXAM_ONLY: LetterField[] = ['attendance', 'marks', 'grade'];
export const fieldsOf = (kind: LetterKind) => LETTER_FIELDS.filter((f) => kind === 'exam' || !EXAM_ONLY.includes(f));

/** x, y = top-left of the field's box and w = its width, in % of the page. size = text size in % of the page width. */
export type FieldBox = { on: boolean; x: number; y: number; w: number; size: number; align: 'left' | 'center' | 'right'; bold: boolean };
export type LetterFont = 'sans' | 'serif';
export type LetterDesign = { imageKey: string; width: number; height: number; font: LetterFont; color: string; fields: Record<LetterField, FieldBox> };
export type Signer = { id: number; name: string; title: string; ceo: boolean; signatureKey: string | null; active: boolean };
export type CourseLetter = { courseId: number; course: string; group: string; kind: LetterKind; signerId: number | null };
export type LetterDetails = { nameOn: string; courseOn: string; issueDate: string; attendance: string; marks: string; grade: string; signerId: number | null };

/** Letter designs and signatures: private pictures, served to admins only. */
export const ART_KEY = /^letterart\/[0-9a-f]{32}\.(jpg|jpeg|png)$/;
export const artUrl = (key: string) => `/api/letterart/${key.replace(/^letterart\//, '')}`;

const box = (x: number, y: number, w: number, size: number, on = true, bold = false): FieldBox => ({ on, x, y, w, size, align: 'center', bold });

/** Starting places on a new design; the admin drags them. */
export function defaultFields(kind: LetterKind): Record<LetterField, FieldBox> {
  const exam = kind === 'exam';
  return {
    studentName: box(20, 38, 60, 3.4, true, true),
    course: box(20, 47, 60, 2.6),
    date: box(8, 82, 26, 2),
    attendance: box(20, 55, 18, 2, exam),
    marks: box(41, 55, 18, 2, exam),
    grade: box(62, 55, 18, 2, exam),
    reference: box(8, 88, 26, 1.6, false),
    signature: box(64, 72, 22, 1.5),
    signerName: box(60, 82, 30, 2, true, true),
    signerTitle: box(60, 85.5, 30, 1.7),
  };
}

const num = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Number(v);
  return v !== null && v !== '' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};
export const cleanLine = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/** Keeps only known fields and safe values; anything odd falls back to the default. */
export function cleanLetterFields(input: unknown, kind: LetterKind): Record<LetterField, FieldBox> {
  const src = (input && typeof input === 'object' ? input : {}) as Partial<Record<LetterField, Partial<FieldBox>>>;
  const d = defaultFields(kind);
  const allowed = fieldsOf(kind);
  return Object.fromEntries(
    LETTER_FIELDS.map((f) => {
      const b = src[f] && typeof src[f] === 'object' ? src[f]! : {};
      return [f, {
        on: allowed.includes(f) && (typeof b.on === 'boolean' ? b.on : d[f].on),
        x: num(b.x, 0, 100, d[f].x), y: num(b.y, 0, 100, d[f].y), w: num(b.w, 2, 100, d[f].w), size: num(b.size, 0.5, 12, d[f].size),
        align: b.align === 'left' || b.align === 'right' || b.align === 'center' ? b.align : d[f].align,
        bold: typeof b.bold === 'boolean' ? b.bold : d[f].bold,
      }];
    })
  ) as Record<LetterField, FieldBox>;
}

/** Until the office chooses: Diploma Islamic Studies has exams, every other course gets the faculty letter. */
export const defaultKind = (course: string): LetterKind => (/^diploma\s+(in\s+)?islamic\s+studies/i.test(course.trim()) ? 'exam' : 'faculty');

/** What is printed, for one student and signer. `signature` is a picture address; '' leaves the space for a pen. */
export function letterValues(d: LetterDetails, kind: LetterKind, ref: string, signer: Signer | undefined, signed: boolean): LetterValues {
  const exam = kind === 'exam';
  return {
    studentName: d.nameOn, course: d.courseOn, date: d.issueDate, reference: ref,
    attendance: exam ? d.attendance : '', marks: exam ? d.marks : '', grade: exam ? d.grade : '',
    signature: signed && signer?.signatureKey ? artUrl(signer.signatureKey) : '', signerName: signer?.name ?? '', signerTitle: signer?.title ?? '',
  };
}
