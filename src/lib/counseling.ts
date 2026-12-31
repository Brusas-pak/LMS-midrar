/** Counseling types offered, as on almidrar.com. Shared by the public form and the admin list. */
export const COUNSELING_TYPES = [
  'Marriage Counseling',
  'Family Counseling',
  'Relationship Counseling',
  'Business Counseling',
  'Educational Counseling',
  'Financial Counseling',
  'Mental Health Counseling',
  'Parenting Counseling',
  'Ruqya Counseling',
  'Spiritual Counseling',
  'Career Counseling',
  'Youth Counseling',
] as const;

export const COUNSELING_STATUS = { new: 'New', contacted: 'Contacted', done: 'Done', closed: 'Closed' } as const;
export type CounselingStatus = keyof typeof COUNSELING_STATUS;

/** Picture of a type in /public/counseling: "Mental Health Counseling" -> mental-health.webp */
export const counselingPicture = (t: string) => `/counseling/${t.replace(' Counseling', '').toLowerCase().replace(/ /g, '-')}.webp`;

/** Questions people ask before booking, as on almidrar.com. */
export const COUNSELING_FAQS = [
  ['Is everything I share kept confidential?', 'Yes. What you tell your counsellor stays between the two of you. Only the office sees your booking details, to arrange the session.'],
  ['Can I have sessions online?', 'Yes. Sessions are online or in person, and private either way. Choose whichever suits your situation and schedule.'],
  ['Can I choose a specific counsellor?', 'Yes. Pick any of our counsellors in the form. Not sure who? Leave it on No preference and we will match you.'],
  ['What if I am not sure which counseling I need?', 'That is fine. Message us on WhatsApp and we will help you find the right kind of support. There is no commitment.'],
  ['I have never had counseling before. Will it feel strange?', 'The first few minutes might. There is no script to follow, and most people wish they had reached out sooner.'],
  ['Will I be judged for what I share?', 'No. You will be heard, not judged or lectured. Our counsellors have walked alongside hundreds through every kind of struggle.'],
  ['Is this really Islamic counseling?', 'Yes. Every counsellor is a qualified scholar trained in the classical Islamic sciences and in counseling. Your spiritual life is part of the conversation.'],
  ['How much does a session cost?', 'We share the price on WhatsApp after you send your request. It is kept reasonable, so that cost does not stand between you and guidance.'],
  ['What if I cannot afford counseling?', 'Reach out anyway. We will work with you to find a way. No genuine seeker is turned away.'],
  ['How long is each session?', 'Usually 45 to 60 minutes. If your situation needs more time, we tell you in advance.'],
  ['Do you offer counseling in Urdu and English?', 'Yes, both. Speak in whichever language you are most comfortable with.'],
  ['What kinds of issues can I bring to a session?', 'Anything that is weighing on you: marriage, anxiety, depression, family conflict, grief, faith or a big decision. Nothing is too big or too small.'],
  ['Can my spouse and I attend together?', 'Yes. We offer joint marriage sessions, and individual sessions if one of you is not ready yet.'],
  ['My family disapproves of counseling. What should I do?', 'You are not alone in this. We do not tell anyone that you reached out, unless you choose to tell them yourself.'],
] as const;
