'use client';

import { useRef, useState } from 'react';
import { ImagePlus, X } from 'lucide-react';

export const imgUrl = (key: string) => `/api/img/${key.replace(/^images\//, '')}`;

/** Picks a picture (click, or drag it onto the box), uploads it to /api/img and hands back its key. Shows a preview. */
export function ImageUpload({
  value,
  onChange,
  aspect = 'aspect-[2/1]',
  disabled,
}: {
  value: string | null;
  onChange: (key: string | null) => void;
  aspect?: string;
  disabled?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [percent, setPercent] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [over, setOver] = useState(false);

  const upload = (file: File) => {
    setError('');
    setPercent(0);
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', `/api/img?${new URLSearchParams({ name: file.name })}`);
    xhr.upload.onprogress = (e) => e.lengthComputable && setPercent(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      setPercent(null);
      try {
        const r = JSON.parse(xhr.responseText);
        if (r.ok) onChange(r.key);
        else setError(r.error || 'Upload failed.');
      } catch {
        setError('Upload failed.');
      }
      if (input.current) input.current.value = '';
    };
    xhr.onerror = () => {
      setPercent(null);
      setError('Connection lost. Try again.');
    };
    xhr.send(file);
  };

  return (
    <div>
      <div
        className={`group relative overflow-hidden rounded-xl border border-dashed bg-paper transition ${over ? 'border-brand ring-2 ring-brand/30' : 'border-line'} ${aspect}`}
        onDragOver={(e) => {
          if (disabled) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          if (disabled) return;
          e.preventDefault();
          setOver(false);
          const file = e.dataTransfer.files?.[0];
          if (!file) return;
          // The server checks the file again; this only saves a pointless upload.
          if (!/\.(jpe?g|png|webp)$/i.test(file.name)) return setError('Use a JPG, PNG or WebP picture.');
          upload(file);
        }}
      >
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imgUrl(value)} alt="" className="h-full w-full object-cover" />
        ) : (
          <div className="grid h-full place-items-center text-center text-xs text-muted">
            <span>
              <ImagePlus className="mx-auto mb-1" size={22} />
              {over ? 'Drop the picture here' : 'Drag a picture here, or click to choose'}
              <span className="mt-0.5 block text-[11px]">JPG, PNG or WebP · up to 5 MB</span>
            </span>
          </div>
        )}
        {percent !== null && (
          <div className="absolute inset-x-0 bottom-0 h-1.5 bg-black/10">
            <div className="h-full bg-brand transition-all" style={{ width: `${percent}%` }} />
          </div>
        )}
        {!disabled && (
          <label className="absolute inset-0 cursor-pointer">
            <span className="sr-only">Choose picture</span>
            <input
              ref={input}
              type="file"
              accept=".jpg,.jpeg,.png,.webp"
              className="sr-only"
              onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
            />
          </label>
        )}
        {value && !disabled && (
          <button
            type="button"
            title="Remove picture"
            onClick={() => onChange(null)}
            className="absolute right-2 top-2 rounded-lg bg-black/50 p-1 text-white hover:bg-black/70"
          >
            <X size={14} />
          </button>
        )}
      </div>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}
