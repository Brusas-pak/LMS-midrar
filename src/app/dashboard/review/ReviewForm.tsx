'use client';

import { useRef, useState, useTransition } from 'react';
import { CheckCircle2, Clock, EyeOff, Star, Video, X } from 'lucide-react';
import { removeMyReviewVideo, saveMyReview } from '@/app/actions/reviews';

export type MyReview = { id: number; rating: number; body: string; status: 'pending' | 'approved' | 'hidden'; hasVideo: boolean };

const STATUS = {
  pending: { icon: Clock, text: 'Waiting for approval', cls: 'bg-amber-100 text-amber-800' },
  approved: { icon: CheckCircle2, text: 'On the website', cls: 'bg-emerald-100 text-emerald-800' },
  hidden: { icon: EyeOff, text: 'Not shown', cls: 'bg-paper text-muted' },
} as const;
const MAX_SECONDS = 90;

/** One course: stars, a few words and an optional short video (up to 90 seconds). */
export function ReviewForm({ batchId, course, batch, initial }: { batchId: number; course: string; batch: string; initial: MyReview | null }) {
  const [saved, setSaved] = useState(initial);
  const [rating, setRating] = useState(initial?.rating ?? 0);
  const [body, setBody] = useState(initial?.body ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  const pick = (f: File | undefined) => {
    setMsg(null);
    if (preview) URL.revokeObjectURL(preview);
    if (!f) return (setFile(null), setPreview(null));
    if (!/\.(mp4|mov|m4v|webm)$/i.test(f.name)) return setMsg({ ok: false, text: 'Use an MP4, MOV or WebM video.' });
    const url = URL.createObjectURL(f);
    const probe = document.createElement('video');
    probe.preload = 'metadata';
    probe.onloadedmetadata = () => {
      if (probe.duration > MAX_SECONDS + 1) {
        URL.revokeObjectURL(url);
        if (input.current) input.current.value = '';
        setMsg({ ok: false, text: `Keep the video under ${MAX_SECONDS} seconds.` });
      } else {
        setFile(f);
        setPreview(url);
      }
    };
    probe.onerror = () => {
      setFile(f);
      setPreview(url);
    };
    probe.src = url;
  };

  const submit = () =>
    start(async () => {
      setMsg(null);
      const res = await saveMyReview(batchId, rating, body);
      if (!res.ok) return setMsg({ ok: false, text: res.error });
      const id = res.id!;
      let hasVideo = saved?.hasVideo ?? false;
      if (file) {
        const up = await fetch(`/api/review-video/${id}?name=${encodeURIComponent(file.name)}`, { method: 'PUT', body: file })
          .then((r) => r.json())
          .catch(() => ({ ok: false, error: 'Upload stopped. Check your internet and try again.' }));
        if (!up.ok) {
          setSaved({ id, rating, body, status: 'pending', hasVideo });
          return setMsg({ ok: false, text: `Your words are saved, but the video was not: ${up.error}` });
        }
        hasVideo = true;
        setFile(null);
        if (input.current) input.current.value = '';
      }
      setSaved({ id, rating, body: body.trim(), status: 'pending', hasVideo });
      setMsg({ ok: true, text: 'Thank you! The office will check it and put it on the website.' });
    });

  const st = saved ? STATUS[saved.status] : null;
  return (
    <div className="card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-bold tracking-tight">{course}</p>
          <p className="text-xs text-muted">{batch}</p>
        </div>
        {st && (
          <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${st.cls}`}>
            <st.icon size={13} /> {st.text}
          </span>
        )}
      </div>

      <div className="mt-4 flex items-center gap-1" role="radiogroup" aria-label="Your stars">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star${n > 1 ? 's' : ''}`} onClick={() => setRating(n)} className="p-0.5">
            <Star size={26} className={n <= rating ? 'fill-brand text-brand' : 'text-line'} />
          </button>
        ))}
      </div>
      <label className="mt-3 block text-sm font-semibold">
        Your words
        <textarea
          className="input mt-1 min-h-28"
          value={body}
          maxLength={1200}
          placeholder="What did you learn? How did the course help you?"
          onChange={(e) => setBody(e.target.value)}
        />
      </label>
      <p className="mt-1 text-right text-xs text-muted">{body.trim().length} / 1200</p>

      <div className="mt-2 flex flex-wrap items-center gap-3">
        <label className="btn-ghost cursor-pointer">
          <Video size={16} /> {file || saved?.hasVideo ? 'Change video' : 'Add a short video'}
          <input ref={input} type="file" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
        </label>
        <span className="text-xs text-muted">Optional, up to {MAX_SECONDS} seconds.</span>
      </div>
      {(preview || (saved?.hasVideo && !file)) && (
        <div className="relative mt-3 w-full max-w-sm overflow-hidden rounded-xl bg-night">
          <video src={preview ?? `/api/review-video/${saved!.id}`} controls playsInline preload="metadata" className="aspect-video w-full" />
          <button
            type="button"
            aria-label="Remove the video"
            className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-black/60 text-white hover:bg-black"
            onClick={() => {
              if (file) return pick(undefined);
              start(async () => {
                const res = await removeMyReviewVideo(saved!.id);
                if (res.ok) setSaved({ ...saved!, hasVideo: false });
                else setMsg({ ok: false, text: res.error });
              });
            }}
          >
            <X size={16} />
          </button>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" className="btn-primary" disabled={pending} onClick={submit}>
          {pending ? (file ? 'Uploading…' : 'Saving…') : saved ? 'Update my review' : 'Send my review'}
        </button>
        {msg && <span className={`text-sm ${msg.ok ? 'text-emerald-700' : 'text-red-600'}`}>{msg.text}</span>}
      </div>
      {saved && <p className="mt-2 text-xs text-muted">Any change goes back to the office for approval.</p>}
    </div>
  );
}
