import { MessageCircle, Phone } from 'lucide-react';
import { INSTITUTE } from '@/lib/institute';

/** Under a guide: message or call the coordinator. `message` is already written in WhatsApp; never put private details in it. */
export function HelpContact({ message }: { message: string }) {
  const phone = INSTITUTE.phones[0];
  return (
    <div className="rounded-2xl bg-paper p-4 text-center">
      <p className="font-bold tracking-tight">Still stuck?</p>
      <p className="mt-0.5 text-sm text-muted">Message or call the coordinator. Never tell anyone your password or your code.</p>
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <a href={`https://wa.me/${INSTITUTE.whatsapp}?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer" className="btn-primary min-h-11"><MessageCircle size={17} /> WhatsApp</a>
        <a href={`tel:${phone.replace(/\D/g, '')}`} className="btn-ghost min-h-11 border border-line bg-surface"><Phone size={16} /> Call {phone}</a>
      </div>
    </div>
  );
}
