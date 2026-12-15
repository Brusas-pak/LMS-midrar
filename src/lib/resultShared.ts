// Result types and small helpers that the browser may use too (no database here).

export type ResultSubject = { id: number; title: string; total: number; passing: number };
export type ResultRow = {
  userId: number;
  name: string;
  email: string;
  marks: Record<number, number | null>; // null: sat no exam of that subject
  obtained: number;
  percent: number;
  failed: number[]; // subject ids failed
  passed: boolean;
  position: number;
  grade: string;
};
export type BatchResult = {
  batchId: number;
  batch: string;
  course: string;
  qualification: string;
  passPercent: number;
  published: boolean;
  publishedAt: string | null;
  subjects: ResultSubject[];
  total: number;
  rows: ResultRow[];
};

export const DEFAULT_PASS = 33;

export function gradeOf(percent: number, passed: boolean) {
  if (!passed) return 'F';
  if (percent >= 80) return 'A+';
  if (percent >= 70) return 'A';
  if (percent >= 60) return 'B';
  if (percent >= 50) return 'C';
  if (percent >= 40) return 'D';
  return 'E';
}

export const round1 = (n: number) => Math.round(n * 10) / 10;

export const ordinal = (n: number) => {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th';
  return `${n}${s}`;
};
