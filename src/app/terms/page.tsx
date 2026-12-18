import { PublicFooter, PublicHeader } from '../PublicFrame';
import { INSTITUTE } from '@/lib/institute';

export const metadata = { title: 'Terms & conditions', description: 'Refunds, cancellations, payments and course access at Al Midrar Institute.' };

/** Each section: heading, then paragraphs; a paragraph that is an array is a bullet list. */
type Part = { h: string; sub?: { h: string; p: (string | string[])[] }[]; p?: (string | string[])[] };

const TERMS: Part[] = [
  {
    h: '1. Refund policy',
    sub: [
      {
        h: '1.1 Refund eligibility',
        p: [
          'Refund requests must be submitted in writing within 7 calendar days of enrollment and shall be reviewed solely at the discretion of Al Midrar Institute.',
          'A refund request may only be considered if:',
          [
            'The student has not attended any live class, mentoring session, counseling session, or examination;',
            'The student has not accessed, viewed, downloaded, or received any course materials, recordings, LMS content, PDFs, notes, or assessments;',
            'The student provides proof of payment and a written explanation for the request.',
          ],
          'Submission of a refund request does not guarantee approval.',
        ],
      },
      {
        h: '1.2 Non-refundable services',
        p: [
          'The following payments are strictly non-refundable:',
          [
            'Any course, workshop, seminar, or program after access has been granted;',
            'Digital materials, recordings, notes, PDFs, and downloadable resources once accessed or delivered;',
            'Counseling, mentoring, coaching, tutoring, or personalized learning services;',
            'Administrative, enrollment, registration, processing, banking, or payment gateway fees;',
            'Live sessions that have been attended, scheduled, or missed by the student;',
            'Donations, Zakat, Sadaqah, sponsorships, Qurbani contributions, water projects, welfare projects, and other charitable contributions once processed or allocated.',
          ],
        ],
      },
      {
        h: '1.3 Refund processing',
        p: ['Approved refunds shall be processed within 14–21 business days through the original payment method, subject to applicable banking, processing, administrative, and payment gateway deductions.'],
      },
      {
        h: '1.4 Chargebacks and payment disputes',
        p: ['Students must first contact the Institute regarding any payment concerns. Unauthorized chargebacks, payment reversals, or disputes initiated without prior communication may result in suspension of all services, course access, certifications, and future enrollments until the matter is resolved.'],
      },
    ],
  },
  {
    h: '2. Cancellation policy',
    sub: [
      {
        h: '2.1 Student cancellation',
        p: [
          'Students may request cancellation before the course commencement date and before receiving access credentials, whichever occurs first.',
          'Once access credentials, LMS access, recordings, study materials, or course content have been provided, cancellation requests shall not be accepted.',
        ],
      },
      {
        h: '2.2 Scheduled sessions',
        p: [
          'Live classes, mentoring sessions, and one-on-one appointments may only be rescheduled if at least 24 hours’ prior notice is provided.',
          'Missed sessions without prior notice may be treated as completed sessions and shall not be eligible for refund or rescheduling.',
        ],
      },
      {
        h: '2.3 Student non-attendance',
        p: ['Failure to attend classes, participate in sessions, or access course materials shall not constitute cancellation and shall not entitle the student to any refund, credit, or extension unless approved in writing by management.'],
      },
      {
        h: '2.4 Institute’s right to reschedule',
        p: [
          'Al Midrar Institute reserves the right to postpone, reschedule, merge, modify, replace instructors, adjust course timings, alter delivery methods, or cancel any course, session, or event due to academic, operational, religious, technical, or unforeseen circumstances.',
          'In such cases, the Institute may provide a replacement session, rescheduled class, course credit, or alternative arrangement at its sole discretion.',
        ],
      },
    ],
  },
  {
    h: '3. Payment and late payment policy',
    sub: [
      { h: '3.1 Fee payment', p: ['All fees are payable upon enrollment unless otherwise agreed in writing by the Institute.'] },
      {
        h: '3.2 Installment plans',
        p: [
          'Where installment plans are approved, all payments must be made on or before their due dates.',
          'Failure to pay any installment may result in:',
          [
            'Immediate suspension of course access;',
            'Suspension of LMS access and recordings;',
            'Restriction from examinations and assessments;',
            'Withholding of certificates and academic records;',
            'Cancellation of enrollment.',
          ],
          'The Institute may declare the entire remaining balance immediately due and payable in the event of payment default.',
        ],
      },
      {
        h: '3.3 Outstanding dues',
        p: [
          'The Institute reserves the right to withhold:',
          ['Certificates;', 'Completion letters;', 'Academic transcripts;', 'Examination results;', 'Recommendation letters;', 'LMS access;', 'Course recordings;', 'Future enrollments;'],
          'until all outstanding dues have been fully cleared.',
        ],
      },
    ],
  },
  {
    h: '4. Intellectual property rights',
    p: [
      'All lectures, recordings, presentations, course materials, assessments, notes, study guides, LMS content, branding, and educational resources remain the exclusive intellectual property of Al Midrar Institute.',
      'Students shall not copy, record, reproduce, distribute, share, upload, publish, sell, or otherwise use Institute materials without prior written permission.',
      'Violation of this clause may result in immediate termination of access without refund and may lead to legal action.',
    ],
  },
  {
    h: '5. Account sharing and unauthorized access',
    p: [
      'Course access is granted solely to the registered student.',
      'Sharing login credentials, recordings, study materials, or access with any third party is strictly prohibited.',
      'The Institute reserves the right to immediately suspend or terminate access without refund if unauthorized sharing is detected.',
    ],
  },
  {
    h: '6. Student conduct',
    p: [
      'Students are expected to maintain respectful and professional conduct throughout their engagement with the Institute.',
      'The Institute reserves the right to suspend or remove any student for misconduct, abusive behavior, harassment, disruption of classes, misuse of Institute resources, violation of Islamic ethics, or breach of Institute policies.',
      'No refund shall be payable in such cases.',
    ],
  },
  {
    h: '7. Certification requirements',
    p: [
      'Certificates are issued only upon successful completion of all applicable requirements, including:',
      ['Attendance requirements;', 'Assessments and examinations;', 'Academic performance standards;', 'Full payment clearance.'],
      'Meeting attendance requirements alone does not guarantee certification.',
    ],
  },
  {
    h: '8. Limitation of liability',
    p: ['Al Midrar Institute shall not be liable for any indirect, incidental, consequential, or special damages arising from participation in its courses, services, events, counseling programs, or online platforms.'],
  },
  {
    h: '9. Governing law',
    p: [
      'These Terms and Conditions shall be governed by and construed in accordance with the laws of the Islamic Republic of Pakistan.',
      'Any dispute arising from these Terms shall be subject to the exclusive jurisdiction of the courts located in Karachi, Pakistan.',
    ],
  },
  {
    h: '10. Acceptance of terms',
    p: ['By enrolling in any course, program, counseling service, welfare initiative, or educational activity offered by Al Midrar Institute, the participant acknowledges that they have read, understood, and agreed to these Terms and Conditions.'],
  },
];

function Paras({ p }: { p: (string | string[])[] }) {
  return p.map((x, i) =>
    Array.isArray(x) ? (
      <ul key={i} className="ml-5 list-disc space-y-1.5 marker:text-brand">
        {x.map((li) => <li key={li}>{li}</li>)}
      </ul>
    ) : (
      <p key={i}>{x}</p>
    )
  );
}

export default function TermsPage() {
  return (
    <div className="min-h-screen overflow-x-clip">
      <PublicHeader />
      <main>
        <section className="bg-night text-white">
          <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6">
            <p className="text-xs font-bold uppercase tracking-[0.25em] text-brand">Policies</p>
            <h1 className="mt-2 text-4xl font-extrabold tracking-tight">Terms &amp; conditions</h1>
            <p className="mt-3 text-white/70">Refunds, cancellations, payments and course access.</p>
          </div>
        </section>
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[220px_1fr]">
          <nav aria-label="Sections" className="hidden lg:block">
            <ol className="sticky top-24 space-y-2 text-sm">
              {TERMS.map((t, i) => (
                <li key={t.h}>
                  <a href={`#t${i + 1}`} className="text-muted hover:text-brand-dark">{t.h}</a>
                </li>
              ))}
            </ol>
          </nav>
          <article className="space-y-10 leading-relaxed text-ink/85">
            {TERMS.map((t, i) => (
              <section key={t.h} id={`t${i + 1}`} className="scroll-mt-24 space-y-4">
                <h2 className="text-2xl font-bold tracking-tight text-ink">{t.h}</h2>
                {t.p && <Paras p={t.p} />}
                {t.sub?.map((s) => (
                  <div key={s.h} className="space-y-3">
                    <h3 className="font-semibold text-ink">{s.h}</h3>
                    <Paras p={s.p} />
                  </div>
                ))}
              </section>
            ))}
            <p className="rounded-2xl bg-paper p-5 text-sm text-muted">
              Questions about these terms? Write to <a className="font-semibold text-brand-dark hover:underline" href={`mailto:${INSTITUTE.email}`}>{INSTITUTE.email}</a>.
            </p>
          </article>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
