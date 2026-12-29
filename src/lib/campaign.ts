/**
 * A campaign page of the website: an Umrah trip, an event, a product. Everything on the page is plain text the
 * office types in Website settings. Pure: the form, the page and the server's check share it.
 */
export type CampaignData = {
  kicker: string;
  arabic: string;
  /** The last words of the title, in the brand colour. */
  accent: string;
  summary: string;
  facts: { label: string; value: string }[];
  /** YYYY-MM-DD: the countdown runs to it. */
  date: string;
  dateLabel: string;
  optionsTitle: string;
  optionsNote: string;
  options: { name: string; note: string; price: string }[];
  included: string[];
  cardsTitle: string;
  cards: { title: string; text: string }[];
  faqs: { q: string; a: string }[];
  /** Digits only, with the country code. */
  whatsapp: string;
  button: string;
};

export const EMPTY_CAMPAIGN: CampaignData = {
  kicker: '', arabic: '', accent: '', summary: '', facts: [], date: '', dateLabel: '', optionsTitle: '', optionsNote: '', options: [], included: [], cardsTitle: '', cards: [], faqs: [], whatsapp: '', button: '',
};

const str = (v: unknown, max: number) => String(v ?? '').replace(/[ \t]+/g, ' ').trim().slice(0, max);
const list = <T>(v: unknown, max: number, one: (x: Record<string, unknown>) => T | null): T[] =>
  (Array.isArray(v) ? v : []).slice(0, max).map((x) => one((x ?? {}) as Record<string, unknown>)).filter((x): x is T => x !== null);

/** Only known fields, only text, each with its own limit; empty rows fall away. */
export function cleanCampaign(raw: unknown): CampaignData {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const pair = (a: string, b: string, ma: number, mb: number) => (x: Record<string, unknown>) => {
    const one = str(x[a], ma);
    return one ? ({ [a]: one, [b]: str(x[b], mb) } as Record<string, string>) : null;
  };
  const date = str(r.date, 10);
  return {
    kicker: str(r.kicker, 80), arabic: str(r.arabic, 120), accent: str(r.accent, 40), summary: str(r.summary, 400),
    facts: list(r.facts, 4, pair('label', 'value', 30, 60)) as CampaignData['facts'],
    date: /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) ? date : '',
    dateLabel: str(r.dateLabel, 40), optionsTitle: str(r.optionsTitle, 60), optionsNote: str(r.optionsNote, 300),
    options: list(r.options, 6, (x) => (str(x.name, 50) ? { name: str(x.name, 50), note: str(x.note, 120), price: str(x.price, 40) } : null)),
    included: (Array.isArray(r.included) ? r.included : []).map((x) => str(x, 80)).filter(Boolean).slice(0, 12),
    cardsTitle: str(r.cardsTitle, 60),
    cards: list(r.cards, 8, pair('title', 'text', 80, 400)) as CampaignData['cards'],
    faqs: list(r.faqs, 12, pair('q', 'a', 200, 800)) as CampaignData['faqs'],
    whatsapp: str(r.whatsapp, 30).replace(/\D/g, '').slice(0, 15),
    button: str(r.button, 40),
  };
}

export type CampaignCard = { id: number; title: string; accent: string; kicker: string; summary: string; price: string; image: boolean };
/** The lowest-looking line for a card: the first option's price. */
export const cardOf = (r: { id: string; title: string; image_key: string | null; data: unknown }): CampaignCard => {
  const d = cleanCampaign(r.data);
  return { id: Number(r.id), title: r.title, accent: d.accent, kicker: d.kicker, summary: d.summary, price: d.options[0]?.price ?? '', image: !!r.image_key };
};
