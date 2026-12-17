import Image from 'next/image';
import { ordinal, type ResultRow, type ResultSubject } from '@/lib/resultShared';

/** One student's result card, in the LMS look. Prints on its own (see .print-area in globals.css). */
export function ResultCard({
  course, batch, qualification, subjects, total, passPercent, row, of, date,
}: {
  course: string; batch: string; qualification: string; subjects: ResultSubject[]; total: number;
  passPercent: number; row: ResultRow; of: number; date: string;
}) {
  return (
    <div className="print-area card overflow-hidden">
      <div className="flex flex-wrap items-center gap-4 border-b-4 border-brand bg-brand-soft/50 px-6 py-5">
        <Image className="logo-img" src="/logo.png" alt="Al Midrar Institute" width={86} height={61} style={{ height: 'auto' }} />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-widest text-brand-dark">Result card</p>
          <h2 className="text-xl font-bold tracking-tight" dir="auto">{course}</h2>
          <p className="text-sm text-muted" dir="auto">{qualification} · {batch}</p>
        </div>
        <span className={`rounded-full px-4 py-1.5 text-sm font-bold ${row.passed ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-700'}`}>
          {row.passed ? 'PASS' : 'FAIL'}
        </span>
      </div>

      <div className="grid gap-4 px-6 py-5 sm:grid-cols-2">
        <div>
          <p className="text-xs text-muted">Student</p>
          <p className="text-lg font-semibold" dir="auto">{row.name}</p>
          <p className="text-sm text-muted">{row.email}</p>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          <Stat label="Percentage" value={`${row.percent}%`} />
          <Stat label="Grade" value={row.grade} />
          <Stat label="Position" value={`${ordinal(row.position)}`} sub={`of ${of}`} />
        </div>
      </div>

      <div className="overflow-x-auto px-6">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-y border-line bg-paper/70 text-left text-xs uppercase tracking-wider text-muted">
              <th className="p-2.5">Subject</th>
              <th className="p-2.5 text-center">Total</th>
              <th className="p-2.5 text-center">Passing</th>
              <th className="p-2.5 text-center">Obtained</th>
              <th className="p-2.5 text-center">Status</th>
            </tr>
          </thead>
          <tbody>
            {subjects.map((s) => {
              const m = row.marks[s.id];
              const fail = row.failed.includes(s.id);
              return (
                <tr key={s.id} className="border-b border-line/60">
                  <td className="p-2.5 font-medium" dir="auto">{s.title}</td>
                  <td className="p-2.5 text-center">{s.total}</td>
                  <td className="p-2.5 text-center text-muted">{s.passing}</td>
                  <td className={`p-2.5 text-center font-bold ${fail ? 'text-red-600' : ''}`}>{m ?? <span className="font-normal text-muted">Absent</span>}</td>
                  <td className={`p-2.5 text-center text-xs font-semibold ${fail ? 'text-red-600' : 'text-emerald-700'}`}>{fail ? 'Fail' : 'Pass'}</td>
                </tr>
              );
            })}
            <tr className="bg-brand-soft/40 font-bold">
              <td className="p-2.5">Total</td>
              <td className="p-2.5 text-center">{total}</td>
              <td className="p-2.5" />
              <td className="p-2.5 text-center">{row.obtained}</td>
              <td className="p-2.5" />
            </tr>
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap justify-between gap-2 px-6 py-4 text-xs text-muted">
        <span>Passing marks are {passPercent}% of each subject. Marks in red are below passing.</span>
        <span>Issued {date}</span>
      </div>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-line px-2 py-2.5">
      <p className="text-[11px] uppercase tracking-wider text-muted">{label}</p>
      <p className="text-lg font-bold">{value}</p>
      {sub && <p className="text-[11px] text-muted">{sub}</p>}
    </div>
  );
}
