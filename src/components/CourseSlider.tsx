import Link from 'next/link';
import { ArrowRight, CircleCheck } from 'lucide-react';
import { query } from '@/lib/db';
import { formatPrice } from '@/lib/price';
import { initialsOf } from '@/lib/initials';
import { CoverImage } from '@/app/HomeCourses';
import { LoopSlider } from './LoopSlider';

type Person = { id: number; name: string; photo: boolean };
type Card = { id: number; course: string; desc: string; price: string; pills: string[]; hasCover: boolean; soon: boolean; people: Person[] };

const pills = (duration: string, sessions: number | null, delivery: string) => {
  const d = duration.trim();
  const list = [/^\d+$/.test(d) ? '' : d, sessions ? `${sessions} sessions` : ''].filter(Boolean); // a bare number says nothing
  return list.length ? list : [delivery === 'recorded' ? 'Recorded' : 'Live online'];
};

/** One card per course: its coming-soon batch, otherwise the newest public one. `skip` leaves out the course being viewed. */
async function cards(skip?: string): Promise<Card[]> {
  const rows = await query<{
    id: string; course: string; status: string; short_desc: string; price: string; duration: string; sessions: number | null; delivery: string; has_cover: boolean; people: Person[] | string | null;
  }>(
    `SELECT * FROM (
       SELECT DISTINCT ON (lower(c.title)) b.id, c.title AS course, b.status, b.short_desc, b.price, b.duration, b.sessions, b.delivery,
              (b.cover_key IS NOT NULL) AS has_cover, q.sort AS qsort, c.sort AS csort,
              (SELECT json_agg(json_build_object('id', i.id, 'name', i.name, 'photo', i.image_key IS NOT NULL) ORDER BY i.sort, i.id)
                 FROM instructors i JOIN batch_trainers t ON t.user_id = i.user_id AND t.active
                WHERE t.batch_id = b.id AND i.visible AND NOT i.archived) AS people
         FROM batches b JOIN courses c ON c.id = b.course_id JOIN qualifications q ON q.id = c.qualification_id
        WHERE NOT b.archived AND NOT c.archived AND NOT q.archived AND b.status IN ('published', 'coming_soon')
          AND ($1::text IS NULL OR lower(c.title) <> lower($1))
        ORDER BY lower(c.title), (b.status = 'coming_soon') DESC, b.start_date DESC NULLS LAST, b.id DESC) x
      ORDER BY (status = 'coming_soon') DESC, qsort, csort, id LIMIT 24`,
    [skip ?? null]
  );
  return rows.map((r) => ({
    id: Number(r.id), course: r.course, desc: r.short_desc, price: formatPrice(r.price), hasCover: r.has_cover, soon: r.status === 'coming_soon',
    pills: pills(r.duration, r.sessions === null ? null : Number(r.sessions), r.delivery),
    people: (typeof r.people === 'string' ? (JSON.parse(r.people) as Person[]) : r.people) ?? [],
  }));
}

function CourseCard({ c, copy = false }: { c: Card; copy?: boolean }) {
  const tab = copy ? -1 : undefined;
  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/[0.06] text-white transition hover:border-brand/60">
      <div className="relative aspect-[16/10] overflow-hidden">
        <CoverImage b={c} className="h-full w-full transition duration-500 group-hover:scale-[1.04]" />
        {c.soon && <span className="absolute left-3 top-3 rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-night">Coming soon</span>}
      </div>
      <div className="flex flex-1 flex-col p-5">
        <ul className="flex flex-wrap gap-2">
          {c.pills.map((p) => (
            <li key={p} className="inline-flex items-center gap-1 rounded-full bg-brand px-2.5 py-1 text-xs font-bold text-night"><CircleCheck size={13} aria-hidden /> {p}</li>
          ))}
        </ul>
        <h3 className="mt-3 text-lg font-bold leading-snug tracking-tight">{c.course}</h3>
        {c.desc && <p className="mt-1.5 line-clamp-2 text-sm text-white/70">{c.desc}</p>}
        {c.people.length > 0 && (
          <div className="mt-4 flex items-center gap-2.5">
            <span className="flex -space-x-2.5">
              {c.people.slice(0, 3).map((t) =>
                t.photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={t.id} src={`/api/instructor/${t.id}`} alt="" loading="lazy" className="h-9 w-9 rounded-full object-cover ring-2 ring-night" />
                ) : (
                  <span key={t.id} className="grid h-9 w-9 place-items-center rounded-full bg-brand-soft text-[11px] font-bold text-brand-dark ring-2 ring-night">{initialsOf(t.name)}</span>
                )
              )}
            </span>
            <span className="min-w-0 truncate text-sm font-medium text-white/85">
              {c.people[0].name}
              {c.people.length > 1 && ` +${c.people.length - 1} more`}
            </span>
          </div>
        )}
        <div className="mt-auto flex items-center justify-between gap-3 pt-5">
          <span className="text-lg font-extrabold tracking-tight">{c.price}</span>
          <Link href={`/courses/${c.id}`} tabIndex={tab} aria-label={`View ${c.course}`} className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-brand px-4 text-sm font-bold text-night transition hover:bg-white">
            View course <ArrowRight size={15} aria-hidden />
          </Link>
        </div>
      </div>
    </article>
  );
}

/** Dark band of course cards that keeps moving, as on almidrar.com. Used on the home page and under each course. */
export async function CourseSlider({ title, note, skip }: { title: string; note: string; skip?: string }) {
  const list = await cards(skip);
  if (!list.length) return null;
  return (
    <section className="bg-night">
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <h2 className="text-3xl font-extrabold tracking-tight text-white">{title}</h2>
        <p className="mb-8 mt-1 text-white/70">{note}</p>
        <LoopSlider
          label={title}
          itemClassName="w-[82%] sm:w-[calc(50%-10px)] lg:w-[calc(33.333%-14px)] xl:w-[calc(25%-15px)]"
          items={list.map((c) => <CourseCard key={c.id} c={c} />)}
          copies={list.map((c) => <CourseCard key={c.id} c={c} copy />)}
        />
      </div>
    </section>
  );
}
