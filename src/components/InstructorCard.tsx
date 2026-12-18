import { initialsOf } from '@/lib/initials';
import type { PublicInstructor } from '@/lib/instructors';

/** Public instructor card: photo, name, title, short qualifications and the courses they teach. */
export function InstructorCard({ t, showCourses = true }: { t: PublicInstructor; showCourses?: boolean }) {
  return (
    <article className="card flex h-full flex-col items-center p-5 text-center">
      {t.hasPhoto ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/instructor/${t.id}`} alt={t.name} loading="lazy" className="h-24 w-24 rounded-full object-cover ring-4 ring-brand/80" />
      ) : (
        <span className="grid h-24 w-24 place-items-center rounded-full bg-brand-soft text-2xl font-bold text-brand-dark ring-4 ring-brand/40">
          {initialsOf(t.name)}
        </span>
      )}
      <h3 className="mt-4 text-lg font-bold tracking-tight">{t.name}</h3>
      {t.title && <p className="text-sm font-semibold text-brand-dark">{t.title}</p>}
      {t.qualifications && <p className="mt-2 line-clamp-3 whitespace-pre-line text-sm text-muted">{t.qualifications}</p>}
      {t.bio && <p className="mt-2 line-clamp-4 text-sm">{t.bio}</p>}
      {showCourses && t.courses.length > 0 && (
        <ul className="mt-auto flex flex-wrap justify-center gap-1.5 pt-4">
          {t.courses.slice(0, 6).map((c) => (
            <li key={c} className="rounded-full bg-paper px-2.5 py-0.5 text-[11px] font-semibold text-muted">{c}</li>
          ))}
        </ul>
      )}
    </article>
  );
}
