'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Camera, Trash2 } from 'lucide-react';
import { UserAvatar } from './UserAvatar';

/**
 * Change your own profile photo. The browser cuts it to a 320 px square JPEG first, so the upload is
 * small and the camera's hidden details (such as GPS location) are left behind.
 */
export function PhotoPicker({ id, name, photo, className = 'h-24 w-24 text-3xl' }: { id: number; name: string; photo: string | null; className?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setErr('');
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return setErr('Use a JPG, PNG or WebP picture.');
    if (file.size > 15 * 1024 * 1024) return setErr('This picture is too big.');
    setBusy(true);
    try {
      const bmp = await createImageBitmap(file);
      const side = Math.min(bmp.width, bmp.height);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 320;
      canvas.getContext('2d')!.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, 320, 320);
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.88));
      if (!blob) throw new Error('Could not read this picture.');
      const res = await fetch('/api/avatar?name=photo.jpg', { method: 'PUT', body: blob, headers: { 'Content-Type': 'image/jpeg' } });
      const j = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !j.ok) throw new Error(j.error || 'Upload failed.');
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Upload failed.');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };
  const remove = async () => {
    setBusy(true);
    const res = await fetch('/api/avatar', { method: 'DELETE' });
    setBusy(false);
    if (res.ok) router.refresh();
    else setErr('Could not remove the photo.');
  };

  return (
    <div className="flex flex-col items-center">
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={busy}
        className="group relative rounded-full border-4 border-surface shadow-lg"
        title="Change photo"
      >
        <UserAvatar id={id} name={name} photo={photo} className={className} />
        <span className="absolute inset-0 grid place-items-center rounded-full bg-black/50 text-white opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">
          <Camera size={22} />
        </span>
        {busy && <span className="absolute inset-0 animate-pulse rounded-full bg-white/40" />}
      </button>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" aria-label="Profile photo" onChange={(e) => pick(e.target.files?.[0])} />
      <div className="mt-2 flex gap-3 text-xs font-semibold">
        <button type="button" className="text-brand-dark hover:underline" onClick={() => input.current?.click()} disabled={busy}>
          {photo ? 'Change photo' : 'Add a photo'}
        </button>
        {photo && (
          <button type="button" className="inline-flex items-center gap-1 text-muted hover:text-red-600" onClick={remove} disabled={busy}>
            <Trash2 size={12} /> Remove
          </button>
        )}
      </div>
      {err && <p className="mt-1 text-xs text-red-600">{err}</p>}
    </div>
  );
}
