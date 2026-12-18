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
