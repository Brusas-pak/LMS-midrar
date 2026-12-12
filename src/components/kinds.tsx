import { ClipboardCheck, FileText, Image as ImageIcon, Link2, Music, PlayCircle, Presentation, Video } from 'lucide-react';

/** Icon and colour per item type, shared by the admin and student pages. */
export function KindIcon({ kind, size = 18 }: { kind: string; size?: number }) {
  switch (kind) {
    case 'exam':
      return <ClipboardCheck size={size} className="shrink-0 text-violet-600" />;
    case 'live':
      return <Video size={size} className="shrink-0 text-blue-600" />;
    case 'video':
      return <PlayCircle size={size} className="shrink-0 text-red-500" />;
    case 'audio':
      return <Music size={size} className="shrink-0 text-purple-500" />;
    case 'image':
      return <ImageIcon size={size} className="shrink-0 text-emerald-600" />;
    case 'link':
      return <Link2 size={size} className="shrink-0 text-sky-600" />;
    case 'document':
      return <Presentation size={size} className="shrink-0 text-amber-600" />;
    default:
      return <FileText size={size} className="shrink-0 text-brand-dark" />;
  }
}

export const KIND_LABEL: Record<string, string> = {
  pdf: 'PDF',
  image: 'Image',
  video: 'Video',
  audio: 'Audio',
  document: 'Document',
  link: 'Link',
  live: 'Live class',
  exam: 'Exam',
};

export function formatSize(bytes: number | string | null) {
  const b = Number(bytes || 0);
  if (!b) return '';
  if (b < 1024 * 1024) return `${Math.max(1, Math.round(b / 1024))} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / 1024 / 1024).toFixed(1)} MB`;
  return `${(b / 1024 / 1024 / 1024).toFixed(2)} GB`;
}
