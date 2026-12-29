'use client';

import { useState } from 'react';
import { PlayCircle } from 'lucide-react';
import type { Cat, StudentReminders } from '@/lib/reminders';
import type { NoticeItem } from '@/components/NoticeCard';
import { OpenCards } from '@/components/OpenCard';
import { ClassRow, NoteRow, NoticeRow } from './AppRows';

/** Short filter names, each with the kinds of reminder behind it. */
const FILTERS: { label: string; cats: Cat[] }[] = [
  { label: 'For you', cats: ['change', 'exam', 'new', 'study', 'result', 'letter', 'access', 'fees', 'help'] },
  { label: 'Classes', cats: ['class', 'change'] },
  { label: 'Exams', cats: ['exam'] },
  { label: 'Lessons', cats: ['new', 'study'] },
  { label: 'Results', cats: ['result'] },
  { label: 'Letters', cats: ['letter'] },
  { label: 'Account', cats: ['access', 'fees', 'help'] },
];

/** The phone app's Reminders tab: today's classes and changes first, then everything else for this student. */
export function AppReminders({ r, notices }: { r: StudentReminders; notices: NoticeItem[] }) {
  const [only, setOnly] = useState('');
  const classes = [...r.live, ...r.upcoming, ...r.past];
  const today = classes.length + notices.length + r.open.length;
  const count = (cats: Cat[]) => (cats.includes('class') ? today : 0) + r.notes.filter((n) => cats.includes(n.cat)).length;
  const filters = FILTERS.filter((f) => count(f.cats) > 0);
  const cats = filters.find((f) => f.label === only)?.cats;
  const showToday = today > 0 && (!cats || cats.includes('class'));
  const notes = cats ? r.notes.filter((n) => cats.includes(n.cat)) : r.notes;
  if (!today && !r.notes.length)
    return (
      <div className="card px-5 py-12 text-center">
        <PlayCircle className="mx-auto text-brand" size={30} />
        <p className="mt-2 font-semibold">All caught up</p>
        <p className="text-sm text-muted">Classes, exams and new lessons show here.</p>
      </div>
    );
  return (
    <>
      {filters.length > 1 && (
        <div className="ap-chips" role="group" aria-label="Show">
          <button type="button" aria-pressed={!cats} onClick={() => setOnly('')}>All {today + r.notes.length}</button>
          {filters.map((f) => (
            <button key={f.label} type="button" aria-pressed={cats === f.cats} onClick={() => setOnly(only === f.label ? '' : f.label)}>{f.label}{f.label === 'For you' && ` ${r.notes.length}`}</button>
          ))}
        </div>
      )}
      <div key={only} className="settle-in">
        {showToday && <OpenCards list={r.open} className="mt-4" />}
        {showToday && classes.length + notices.length > 0 && (
          <>
            <h2 className="ap-h">Today</h2>
            <div className="card divide-y divide-line overflow-hidden">
              {classes.filter((c) => c.status !== 'ended').map((c) => <ClassRow key={c.id} c={c} />)}
              {notices.map((n) => <NoticeRow key={n.id} n={n} />)}
              {r.past.map((c) => <ClassRow key={c.id} c={c} />)}
            </div>
          </>
        )}
        {notes.length > 0 && (
          <>
            <h2 className="ap-h">For you</h2>
            <div className="card divide-y divide-line overflow-hidden">
              {notes.map((n) => <NoteRow key={n.key} n={n} />)}
            </div>
          </>
        )}
      </div>
    </>
  );
}
