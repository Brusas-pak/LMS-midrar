import { Suspense } from 'react';
import { Award, CircleHelp, ClipboardCheck, FileSignature, Globe, Inbox, LifeBuoy, LogOut, Moon, QrCode, ReceiptText, Settings, ShieldCheck, UserRound, Video } from 'lucide-react';
import { logout } from '@/app/actions/auth';
import { MenuRows } from '@/components/MenuRows';
import { Skeleton } from '@/components/Skeleton';
import { ThemeToggle } from '@/components/ThemeToggle';
import { WaitingCount } from '@/components/waiting';
import { requireUser } from '@/lib/auth';
import { waitingForStaff } from '@/lib/staffHome';
import { TopSearch } from '../TopSearch';

export const metadata = { title: 'More' };

/** The phone app's last tab for admins: everything the website keeps in its side menu, in groups. */
async function Content({ searchParams }: PageProps<'/admin/more'>) {
  const user = await requireUser('admin');
  const find = (await searchParams).find === '1';
  const waiting = (await waitingForStaff()).length;
  const plain = 'bg-paper text-ink';
  return (
    <div className="stack">
      <WaitingCount n={waiting} />
      <TopSearch isAdmin focus={find} className="block [&_label]:min-h-12 [&_label]:rounded-2xl [&_label]:border [&_label]:border-line [&_label]:bg-surface [&_input]:text-base" />
      <h2 className="ap-h">Students</h2>
      <MenuRows
        items={[
          { href: '/admin/waiting', label: 'Waiting for you', text: waiting ? 'Sign-ups, tickets, letters' : 'Nothing is waiting', icon: Inbox, tone: 'ap-soft', count: waiting },
          { href: '/admin/attendance', label: 'QR attendance', text: 'Scan a student’s code', icon: QrCode, tone: 'bg-blue-50 text-blue-700' },
          { href: '/admin/results', label: 'Results', text: 'Marks and result cards', icon: ClipboardCheck, tone: 'bg-violet-50 text-violet-700' },
          { href: '/admin/certificates', label: 'Certificates', text: 'Make, print and post', icon: Award, tone: 'bg-emerald-50 text-emerald-700' },
          { href: '/admin/lor', label: 'LoR requests', text: 'Letters and vivas', icon: FileSignature, tone: 'bg-blue-50 text-blue-700' },
          { href: '/admin/support', label: 'Support tickets', text: 'Questions from students', icon: LifeBuoy, tone: 'bg-emerald-50 text-emerald-700' },
        ]}
      />
      <h2 className="ap-h">Office</h2>
      <MenuRows
        items={[
          { href: '/admin/invoices', label: 'Invoices', text: 'Fees and payments', icon: ReceiptText, tone: 'bg-emerald-50 text-emerald-700' },
          { href: '/admin/website', label: 'Website', text: 'Banners, blogs, instructors', icon: Globe, tone: 'bg-blue-50 text-blue-700' },
          { href: '/admin/zoom', label: 'Zoom accounts', text: 'Which account makes the classes', icon: Video, tone: plain },
          { href: '/admin/settings', label: 'System settings', text: 'Devices, WhatsApp, limits', icon: Settings, tone: plain },
        ]}
      />
      <h2 className="ap-h">You</h2>
      <MenuRows items={[{ href: '/admin/profile', label: 'My profile', text: user.name, icon: UserRound, tone: plain },
        { href: '/admin/profile/two-step', label: 'Two-step sign-in', text: 'A code from your phone', icon: ShieldCheck, tone: plain },
        { href: '/admin/help', label: 'Help', text: 'How two-step sign-in works', icon: CircleHelp, tone: plain }]}>
        <div className="ap-row"><span className={`ap-ic ${plain}`}><Moon size={20} /></span><span className="ap-text"><b>Dark mode</b></span><ThemeToggle /></div>
      </MenuRows>
      <form action={logout} className="mt-4">
        <button type="submit" className="btn-ghost min-h-12 w-full justify-center border border-line bg-surface text-red-700"><LogOut size={18} /> Log out</button>
      </form>
    </div>
  );
}

export default function MorePage(props: PageProps<'/admin/more'>) {
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="site-only mb-4 text-xl font-bold tracking-tight">More</h1>
      <Suspense fallback={<Skeleton shape="more" />}>
        <Content {...props} />
      </Suspense>
    </div>
  );
}
