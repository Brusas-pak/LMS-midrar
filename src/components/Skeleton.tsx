import type { ReactNode } from 'react';

/*
 * Shown while a page loads: the same boxes as the page that is coming, in the same places, so nothing jumps.
 * One shape per kind of page. A page whose heading is already on the screen gets a shape without a heading.
 * Where the phone app draws a page differently from the website, both are here (.app-only / .site-only).
 */

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
/** Line lengths that do not look like a pattern. */
const W = ['w-3/5', 'w-2/5', 'w-1/2', 'w-1/3', 'w-2/3'];

const Box = ({ c = '', children }: { c?: string; children?: ReactNode }) => <div className={`sk-card ${c}`}>{children}</div>;
const Title = ({ sub = true, button = false, c = 'site-only' }: { sub?: boolean; button?: boolean; c?: string }) => (
  <div className={`${c} mb-6 flex items-start justify-between gap-4`}>
    <div className="min-w-0 flex-1"><i className="h-8 w-56 max-w-full" />{sub && <i className="mt-2.5 h-4 w-80 max-w-full" />}</div>
    {button && <i className="h-10 w-36 rounded-full" />}
  </div>
);
/** Lines of text, the last one shorter. */
const Text = ({ n = 3 }: { n?: number }) => <div className="space-y-2.5">{range(n).map((i) => <i key={i} className={`h-3.5 ${i === n - 1 ? 'w-3/5' : 'w-full'}`} />)}</div>;
/** A list: sign, two lines, something at the end. */
const Rows = ({ n = 4, c = '', end = 'h-7 w-16 rounded-full', round = false }: { n?: number; c?: string; end?: string; round?: boolean }) => (
  <Box c={`divide-y divide-line ${c}`}>
    {range(n).map((i) => (
      <div key={i} className="flex min-h-16 items-center gap-3 px-4 py-3">
        <i className={`h-10 w-10 shrink-0 ${round ? 'rounded-full' : 'rounded-xl'}`} />
        <div className="min-w-0 flex-1"><i className={`h-3.5 ${W[i % 5]}`} /><i className={`mt-2 h-3 ${W[(i + 3) % 5]}`} /></div>
        <i className={`shrink-0 ${end}`} />
      </div>
    ))}
  </Box>
);
const Table = ({ n = 7, cols = 5, c = '' }: { n?: number; cols?: number; c?: string }) => (
  <Box c={`overflow-hidden ${c}`}>
    <div className="flex gap-6 border-b border-line px-5 py-4">{range(cols).map((i) => <i key={i} className="h-3 flex-1 first:flex-[2]" />)}</div>
    {range(n).map((r) => (
      <div key={r} className="flex min-h-14 items-center gap-6 border-b border-line px-5 last:border-0">
        {range(cols).map((i) => <div key={i} className="flex-1 first:flex-[2]"><i className={`h-3.5 ${W[(r + i) % 5]}`} /></div>)}
      </div>
    ))}
  </Box>
);
/** A table on a computer, a list in the app. */
const TableOrRows = ({ n, cols }: { n?: number; cols?: number }) => (
  <>
    <div className="site-only"><Table n={n} cols={cols} /></div>
    <Rows n={n} c="app-only" />
  </>
);
const Form = ({ n = 4, c = '' }: { n?: number; c?: string }) => (
  <Box c={`space-y-4 p-5 ${c}`}>
    {range(n).map((i) => <div key={i}><i className="h-3 w-24" /><i className="mt-2 h-10" /></div>)}
    <i className="h-11 w-36 rounded-full" />
  </Box>
);
const Chips = ({ n = 5 }: { n?: number }) => <div className="flex gap-2 overflow-hidden">{range(n).map((i) => <i key={i} className="h-10 w-24 shrink-0 rounded-full" />)}</div>;
/** A course card: picture, name, line, button. */
const CourseCard = ({ c = '' }: { c?: string }) => <Box c={`overflow-hidden ${c}`}><i className="h-36 rounded-none" /><div className="p-4"><i className="h-4 w-3/4" /><i className="mt-2.5 h-3 w-1/2" /><i className="mt-6 h-2 w-full" /></div></Box>;
const Hero = () => <Box c="p-5"><i className="h-6 w-24 rounded-full" /><i className="mt-4 h-6 w-3/5" /><i className="mt-3 h-3.5 w-2/5" /><i className="mt-5 h-12 rounded-full" /></Box>;
const Heading = () => <i className="mb-3 mt-6 h-4 w-32" />;

const SHAPES = {
  /** Staff overview: four numbers, a chart with a ring, three lists. App: the class, then numbers. */
  overview: () => (
    <>
      <div className="site-only">
        <Title button />
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">{range(4).map((i) => <Box key={i} c="h-[8.875rem] p-5"><i className="h-3.5 w-24" /><i className="mt-4 h-8 w-20" /><i className="mt-4 h-3 w-32" /></Box>)}</div>
        <div className="mt-13 grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Box c="p-5"><i className="h-5 w-40" /><div className="mt-8 flex h-72 items-end gap-2">{[40, 65, 30, 80, 55, 92, 45, 70, 35, 60, 85, 50].map((h, i) => <i key={i} className="flex-1 rounded-t-lg rounded-b-none" style={{ height: `${h}%` }} />)}</div></Box>
          <Box c="p-5"><i className="h-5 w-40" /><i className="mx-auto mt-10 h-52 w-52 rounded-full" /></Box>
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-2"><Rows n={3} /><Rows n={4} /></div>
      </div>
      <div className="app-only"><i className="mb-6 h-9 w-52" /><Hero /><Heading /><Rows n={2} /><Heading /><div className="grid grid-cols-2 gap-3">{range(4).map((i) => <Box key={i} c="h-[8.75rem] p-4"><i className="h-10 w-10 rounded-xl" /><i className="mt-4 h-6 w-16" /><i className="mt-2.5 h-3 w-24" /></Box>)}</div></div>
    </>
  ),
  /** Course Management: columns side by side. App: a list. */
  board: () => (
    <>
      <div className="site-only">
        <Title sub={false} button />
        <div className="flex gap-4 overflow-hidden">{range(5).map((i) => <Box key={i} c="h-[45rem] w-80 shrink-0 p-4"><i className="h-5 w-40" /><div className="mt-5 space-y-3">{range([6, 3, 5, 2, 4][i]).map((k) => <i key={k} className="h-16" />)}</div></Box>)}</div>
      </div>
      <div className="app-only"><i className="mb-3 h-12 rounded-full" /><Chips /><div className="mt-4 space-y-2.5">{range(7).map((i) => <Rows key={i} n={1} />)}</div></div>
    </>
  ),
  /** A batch for staff: its parts on the left, students on the right. */
  batch: () => (
    <>
      <div className="site-only">
        <i className="mb-6 h-[9.5rem]" />
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
          <Box c="space-y-4 p-4"><Chips n={4} />{range(3).map((i) => <div key={i} className="rounded-2xl border border-line p-4"><i className="h-5 w-48" /><div className="mt-4 space-y-3">{range(3 - (i % 2)).map((k) => <i key={k} className="h-12" />)}</div></div>)}</Box>
          <div className="space-y-5"><Box c="h-52 p-4"><i className="h-5 w-32" /><div className="mt-5"><Text n={4} /></div></Box><Rows n={6} round /></div>
        </div>
      </div>
      <div className="app-only space-y-3.5"><Box c="p-4"><i className="h-5 w-4/5" /><i className="mt-3 h-3.5 w-1/2" /><i className="mt-6 h-10 rounded-full" /></Box><i className="h-[3.375rem]" /><Rows n={6} /></div>
    </>
  ),
  /** Daily schedule: the message box, then three lists. */
  schedule: () => (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3"><i className="h-4 w-56" /><i className="site-only h-9 w-64 rounded-full" /></div>
      <Box c="flex h-[11.375rem] flex-col gap-3 p-5"><i className="h-4 w-36" /><i className="flex-1" /></Box>
      <i className="h-12 lg:hidden" />
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr_1fr]">
        {[3, 2, 2].map((n, i) => (
          <Box key={i} c={i ? 'hidden lg:block' : ''}>
            <div className="border-b border-line px-5 py-4"><i className="h-5 w-32" /></div>
            {range(n).map((k) => <div key={k} className="flex gap-4 border-b border-line px-5 py-4 last:border-0"><i className={`h-10 shrink-0 ${i ? 'w-10 rounded-xl' : 'w-16'}`} /><div className="flex-1"><i className="h-3.5 w-3/5" /><i className="mt-2 h-3 w-2/5" /></div></div>)}
          </Box>
        ))}
      </div>
    </div>
  ),
  /** Timetable: the file on top, then a card for each day. */
  timetable: () => (
    <div className="space-y-4">
      <Box c="flex items-center gap-4 p-5"><i className="h-11 w-11 shrink-0 rounded-2xl" /><div className="flex-1"><i className="h-4 w-48" /><i className="mt-2 h-3 w-64 max-w-full" /></div></Box>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {[5, 5, 4, 4].map((n, i) => (
          <Box key={i} c={i > 1 ? 'hidden lg:block' : ''}>
            <div className="border-b border-line px-5 py-4"><i className="h-5 w-28" /></div>
            {range(n).map((k) => <div key={k} className="flex gap-4 border-b border-line px-5 py-4 last:border-0"><i className="h-4 w-16 shrink-0" /><div className="flex-1"><i className="h-3.5 w-3/5" /><i className="mt-2 h-3 w-2/5" /></div></div>)}
          </Box>
        ))}
      </div>
    </div>
  ),
  /** Users: the table with the form to add one beside it. */
  people: () => (
    <>
      <div className="site-only">
        <Title sub={false} /><Chips n={6} />
        <div className="mt-5 grid items-start gap-5 lg:grid-cols-[1fr_320px]"><Table n={9} cols={5} /><Form n={5} /></div>
      </div>
      <div className="app-only"><i className="mb-3 h-12 rounded-full" /><Chips n={4} /><Rows n={9} round c="mt-3.5" /></div>
    </>
  ),
  /** One person's record: head, parts, lists. */
  person: () => (
    <>
      <div className="site-only"><Box c="mb-5 overflow-hidden"><i className="h-24 rounded-none" /><div className="flex items-end gap-4 p-5"><i className="-mt-14 h-20 w-20" /><div className="flex-1"><i className="h-6 w-56" /><i className="mt-2.5 h-3.5 w-72" /></div></div></Box><Chips n={6} /><div className="mt-5 grid gap-5 lg:grid-cols-2"><Form n={3} /><Rows n={5} /></div></div>
      <div className="app-only space-y-3.5"><Box c="grid justify-items-center gap-3 p-5"><i className="h-17 w-17 rounded-full" /><i className="h-5 w-40" /><i className="h-3.5 w-28" /></Box><Chips n={4} /><Rows n={6} /></div>
    </>
  ),
  table: () => <TableOrRows n={7} cols={5} />,
  titledTable: () => <><Title button /><Chips n={5} /><div className="mt-4"><TableOrRows n={7} cols={5} /></div></>,
  /** A table with a form beside it (invoices). */
  invoices: () => <div className="grid items-start gap-5 xl:grid-cols-[1fr_340px]"><div className="space-y-5"><Box c="flex h-23 items-end gap-3 p-4"><i className="h-10 flex-1" /><i className="h-10 flex-1" /><i className="h-10 w-24 rounded-full" /></Box><TableOrRows n={6} cols={6} /></div><Form n={5} /></div>,
  /** Certificate designs, then the ones given. */
  designs: () => <><div className="mt-6 grid grid-cols-[repeat(auto-fill,15rem)] gap-4">{range(3).map((i) => <Box key={i} c="overflow-hidden"><i className="h-40 rounded-none" /><div className="p-4"><i className="h-4 w-32" /><i className="mt-2 h-3 w-20" /></div></Box>)}</div><Heading /><TableOrRows n={4} cols={5} /></>,
  /** The student's certificates: large papers. */
  papers: () => <div className="mt-6 space-y-8">{range(2).map((i) => <Box key={i} c="p-5"><div className="flex items-center gap-3"><div className="flex-1"><i className="h-5 w-52 max-w-full" /><i className="mt-2 h-3.5 w-36" /></div><i className="site-only h-10 w-32 rounded-full" /></div><i className="mt-5 aspect-[1.41] w-full" /></Box>)}</div>,
  /** One paper (an invoice, a letter) with what can be done beside it. */
  paper: () => <><Title sub={false} /><div className="grid items-start gap-5 lg:grid-cols-[1fr_320px]"><Box c="space-y-8 p-6 sm:p-8"><div className="flex justify-between"><i className="h-12 w-12" /><i className="h-6 w-32" /></div><Text n={3} /><Table n={3} cols={3} c="!border-0" /><Text n={2} /></Box><div className="space-y-5"><Form n={2} /></div></div></>,
  /** Settings: cards two by two. */
  settings: () => <div className="grid gap-5 lg:grid-cols-2">{[5, 5, 2, 3].map((n, i) => <Box key={i} c="p-5"><i className="h-5 w-36" /><div className="mt-5 space-y-4"><Text n={n} /><i className="h-10 w-32 rounded-full" /></div></Box>)}</div>,
  /** Scanner: the camera and the way to do it by hand. */
  scanner: () => <div className="mt-6 grid items-start gap-5 md:grid-cols-[1.2fr_1fr]"><Box c="p-5"><i className="mx-auto aspect-square w-full max-w-md" /><i className="mt-5 h-11 rounded-full" /></Box><Form n={1} /></div>,
  /** A narrow column of rows (Waiting for you, More). */
  rows: () => <div className="space-y-6"><Rows n={4} /><Rows n={3} /></div>,
  /** The app's More: search, then groups of rows. */
  more: () => <><i className="h-12 rounded-full" /><Heading /><Rows n={6} end="h-4 w-4 rounded-full" /><Heading /><Rows n={4} end="h-4 w-4 rounded-full" /></>,
  /** A short list of one's own (tickets, invoices). */
  few: () => <><div className="site-only"><Table n={4} cols={5} /></div><Rows n={3} c="app-only" /></>,
  /** Letter requests: what it is, then the requests. */
  letters: () => <><div className="mb-6 flex gap-3.5"><i className="h-12 w-12 shrink-0" /><div className="flex-1"><i className="h-7 w-3/5" /><div className="mt-3"><Text n={3} /></div></div></div>{SHAPES.stack()}</>,
  /** Office lists with a search on top (LoR requests). */
  searchTable: () => <><Title button /><div className="app-only mb-4 space-y-4"><Chips n={2} />{range(3).map((i) => <div key={i}><i className="h-3 w-20" /><i className="mt-2 h-10" /></div>)}</div><Chips n={5} /><div className="mt-4"><TableOrRows n={6} cols={5} /></div></>,
  /** Cards one below another (requests, papers to mark). */
  stack: () => <div className="space-y-4">{range(3).map((i) => <Box key={i} c="p-5"><div className="flex items-center gap-3"><i className="h-10 w-10 rounded-full" /><div className="flex-1"><i className="h-4 w-44" /><i className="mt-2 h-3 w-28" /></div></div><div className="mt-5"><Text n={3} /></div></Box>)}</div>,
  titledStack: () => <><Title />{SHAPES.stack()}</>,
  /** A narrow form. */
  form: () => <Form n={4} />,
  /** Help: steps to read. */
  text: () => <Box c="space-y-8 p-6">{range(4).map((i) => <div key={i}><i className="mb-4 h-5 w-48" /><Text n={4} /></div>)}</Box>,
  /** My profile: picture card, then details. */
  profile: () => <div className="grid items-start gap-4 sm:gap-6 lg:grid-cols-[320px_1fr]"><Box c="grid justify-items-center gap-3 p-6"><i className="h-24 w-24 rounded-full" /><i className="h-5 w-40" /><i className="h-3.5 w-28" /></Box><div className="space-y-4 sm:space-y-6"><Rows n={3} /><div className="site-only"><Form n={3} /></div></div></div>,
  /** Two columns of work with a panel beside them (exam editor, a letter request, a certificate). */
  editor: () => <><Title button c="" /><div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]"><div className="space-y-4">{range(3).map((i) => <Box key={i} c="p-5"><i className="h-4 w-3/5" /><div className="mt-5 space-y-3">{range(4).map((k) => <i key={k} className="h-10" />)}</div></Box>)}</div><Form n={3} /></div></>,
  report: () => <><Title /><i className="mb-4 h-11 w-80 max-w-full" /><Box c="mb-4 flex h-[7.5rem] items-center gap-8 p-5">{range(4).map((i) => <div key={i} className="flex-1"><i className="h-7 w-16" /><i className="mt-3 h-3 w-24 max-w-full" /></div>)}</Box><Table n={10} cols={7} /></>,
  /** The student's home. App: greeting, class, course to go on with. */
  home: () => (
    <>
      <div className="site-only">
        <i className="h-[11rem] rounded-3xl" />
        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_310px]">
          <div><i className="mb-4 h-4 w-28" /><div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),17rem))] gap-4">{range(4).map((i) => <CourseCard key={i} />)}</div></div>
          <Rows n={7} />
        </div>
      </div>
      <div className="app-only"><div className="mb-3 flex items-center gap-3"><i className="h-12 w-12 rounded-full" /><div className="flex-1"><i className="h-3 w-28" /><i className="mt-2 h-5 w-36" /></div><i className="h-11 w-11 rounded-full" /></div><i className="mb-4 h-4 w-3/5" /><Hero /><div className="mt-4 grid grid-cols-4 gap-3">{range(4).map((i) => <i key={i} className="h-19" />)}</div><Heading /><Box c="flex gap-3 p-3.5"><i className="h-15 w-23 shrink-0" /><div className="flex-1"><i className="h-4 w-3/5" /><i className="mt-2.5 h-3 w-2/5" /><i className="mt-3 h-1.5" /></div></Box><Heading /><Rows n={3} /></div>
    </>
  ),
  /** The student's Courses tab. The website shows its one long page there. */
  courses: () => (
    <>
      <div className="site-only">{SHAPES.home()}</div>
      <div className="app-only"><i className="h-13" /><Box c="mt-3.5 divide-y divide-line">{range(5).map((i) => <div key={i} className="flex items-center gap-3 p-3.5"><i className="h-15 w-23 shrink-0" /><div className="min-w-0 flex-1"><i className={`h-4 ${W[i % 5]}`} /><i className="mt-2.5 h-3 w-4/5" /><i className="mt-3 h-1.5" /></div></div>)}</Box><Heading /><Rows n={1} /></div>
    </>
  ),
  /** The student's Reminders tab: filters, today, then what is for them. */
  reminders: () => (
    <div className="mx-auto max-w-3xl">
      <Title />
      <div className="app-only"><Chips n={4} /></div>
      <Heading /><Rows n={2} end="h-4 w-4 rounded-full" /><Heading /><Rows n={6} end="h-4 w-4 rounded-full" />
    </div>
  ),
  /** Before the address is known (first load only): <html data-view> from layout.tsx picks the tab. */
  student: () => <><div className="sk-home">{SHAPES.home()}</div><div className="sk-courses">{SHAPES.courses()}</div><div className="sk-reminders">{SHAPES.reminders()}</div></>,
  /** Inside a course: its head, subjects, the five parts, the lessons; reminders beside it. */
  course: () => (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_310px]">
      <div className="min-w-0"><i className="h-[9.5rem] rounded-3xl sm:h-[8rem]" /><div className="app-only mt-4"><i className="h-6 w-4/5" /><i className="mt-2.5 h-3 w-3/5" /><i className="mt-3 h-1.5" /></div><div className="mt-4 lg:hidden"><Rows n={1} end="h-4 w-4 rounded-full" /></div><div className="mt-5"><Chips n={5} /></div><i className="mt-3 h-13" /><i className="mb-2.5 mt-6 h-3 w-28" /><Rows n={6} /></div>
      <div className="site-only"><Rows n={3} /></div>
    </div>
  ),
  /** The live class: the dark opening screen. */
  stage: () => <div className="sk-stage grid place-items-center content-center gap-4"><i className="h-24 w-24 rounded-full" /><i className="mt-3 h-6 w-28 rounded-full" /><i className="h-8 w-64 max-w-[80%]" /><i className="h-4 w-44" /><i className="mt-6 h-12 w-48 rounded-full" /></div>,
  /** A recording: the player, its title, what comes next. */
  player: () => <><i className="mb-3 h-4 w-32" /><i className="aspect-video w-full" /><i className="mt-5 h-6 w-3/5" /><i className="mt-3 h-3.5 w-2/5" /><Rows n={3} c="mt-6" /></>,
  /** Notes: the bar with page and zoom, then the first page. */
  reader: () => <><i className="mb-3 h-6 w-3/5" /><i className="mb-3 h-14 w-full rounded-2xl" /><i className="mx-auto aspect-[1/1.414] w-full max-w-[900px]" /></>,
  /** An exam: its facts, then the questions. */
  exam: () => <div className="mx-auto max-w-3xl"><Box c="p-6"><i className="h-7 w-3/5" /><div className="mt-5 grid grid-cols-3 gap-3">{range(3).map((i) => <i key={i} className="h-16" />)}</div></Box>{range(2).map((i) => <Box key={i} c="mt-4 p-5"><i className="h-4 w-4/5" /><div className="mt-5 space-y-3">{range(4).map((k) => <i key={k} className="h-11" />)}</div></Box>)}</div>,
  /** One study card to turn over. */
  cards: () => <div className="mx-auto max-w-2xl"><Title c="" /><i className="h-1.5" /><Box c="mt-5 grid h-80 place-items-center content-center gap-3 p-8"><i className="h-5 w-3/5" /><i className="h-5 w-2/5" /></Box><div className="mt-5 grid grid-cols-2 gap-3"><i className="h-12 rounded-full" /><i className="h-12 rounded-full" /></div></div>,
  /** A result: the mark, then the marks behind it. */
  result: () => <div className="mx-auto max-w-3xl"><Box c="grid justify-items-center gap-4 p-8"><i className="h-28 w-28 rounded-full" /><i className="h-6 w-48" /><i className="h-3.5 w-32" /></Box><Rows n={5} c="mt-4" /></div>,
  /** The student's own profile: head with picture, ways on, devices. */
  me: () => (
    <>
      <div className="site-only grid items-start gap-6 lg:grid-cols-[360px_1fr]"><Box c="overflow-hidden"><i className="h-28 rounded-none" /><div className="p-6"><i className="-mt-16 h-24 w-24" /><i className="mt-4 h-7 w-52" /><div className="mt-5"><Text n={4} /></div></div></Box><div className="space-y-6"><i className="h-20" /><Rows n={6} /><Rows n={2} /></div></div>
      <div className="app-only"><Rows n={1} round /><Heading /><Rows n={3} /><Heading /><Rows n={4} /><Heading /><Rows n={2} /></div>
    </>
  ),
  /** A card shown to others (the student card). */
  idcard: () => <Box c="mx-auto grid max-w-sm justify-items-center gap-4 p-6"><i className="h-24 w-24 rounded-full" /><i className="h-6 w-44" /><i className="h-3.5 w-28" /><i className="mt-3 h-52 w-52" /></Box>,
  /** A talk with the office. */
  chat: () => <Box c="mt-6 space-y-5 p-5">{range(4).map((i) => <div key={i} className={`flex ${i % 2 ? 'justify-end' : ''}`}><i className={`h-16 w-3/5 rounded-3xl ${i % 2 ? 'rounded-br-md' : 'rounded-bl-md'}`} /></div>)}<i className="h-12 rounded-full" /></Box>,
};
export type Shape = keyof typeof SHAPES;

export function Skeleton({ shape, label = 'Loading…' }: { shape: Shape; label?: string }) {
  return (
    <div role="status" className="skeleton" aria-live="polite">
      <span className="sr-only">{label}</span>
      {SHAPES[shape]()}
    </div>
  );
}
