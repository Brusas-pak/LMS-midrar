/** Editable home-page sections: questions, learner reviews and YouTube videos. Shared by the admin editor and the server. */
export type HomeKind = 'faq' | 'review' | 'video';

export type HomeItem = {
  id: number;
  title: string;
  body: string;
  extra: string;
  rating: number;
  sort: number;
  visible: boolean;
  /** A learner's voice with a video: its words may stay empty. */
  video?: boolean;
};

type Field = { label: string; min: number; max: number };
export const HOME_KINDS: Record<HomeKind, { title: Field; body?: Field; extra?: string }> = {
  faq: { title: { label: 'Question', min: 1, max: 200 }, body: { label: 'Answer', min: 1, max: 1500 } },
  review: { title: { label: 'Name', min: 1, max: 60 }, body: { label: 'Review', min: 10, max: 1200 }, extra: 'Course or role (optional)' },
  video: { title: { label: 'Title', min: 1, max: 120 }, extra: 'YouTube link' },
};

/** The 11-character id from a YouTube link (watch, youtu.be, shorts, embed) or a bare id; otherwise null. */
export function youtubeId(input: string): string | null {
  const s = String(input ?? '').trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  let id: string | null = null;
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    id = u.searchParams.get('v') ?? u.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1] ?? null;
  }
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}
