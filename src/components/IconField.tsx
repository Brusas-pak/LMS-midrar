import type { ReactNode } from 'react';

/** Text box with an icon on its left, as on the old LMS. */
export function IconField({ icon, ...props }: { icon: ReactNode } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex items-center gap-3 rounded-xl border border-line bg-paper px-4 transition focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20">
      <span className="text-muted">{icon}</span>
      <input {...props} className="h-12 w-full bg-transparent text-[15px] outline-none placeholder:text-muted" />
    </label>
  );
}
