import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';

/** Translation needs ANTHROPIC_API_KEY on the server (in .env.local, never in the code). */
export const translateConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY?.trim());

const URDU = /[؀-ۿ]/;
/** Urdu if the text is written in Arabic script, else English. */
export const languageOf = (text: string): 'ur' | 'en' => (URDU.test(text) ? 'ur' : 'en');

const Result = z.object({ prompt: z.string(), options: z.array(z.string()) });

const SYSTEM = `You translate exam questions for Al Midrar Institute, an Islamic studies institute in Pakistan.
Translate the question and every option into the target language, keeping the same number of options in the same order.
Keep the meaning exact, since students answer from it. Keep Quran verses and hadith text in Arabic as they are.
Use the usual English spelling of Islamic terms (e.g. Salah, Zakat, Hadith, Tafsir) in English, and normal Urdu script in Urdu.
Do not answer the question, do not mark the right option, and do not add notes.`;

let client: Anthropic | undefined;

/**
 * Translates one question and its options (Urdu ⇄ English). Returns null when the service refused or failed,
 * so the admin can still type the translation by hand.
 */
export async function translateQuestion(prompt: string, options: string[], to: 'ur' | 'en') {
  client ??= new Anthropic();
  try {
    const res = await client.beta.messages.parse({
      model: 'claude-opus-5-5',
      max_tokens: 4000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: betaZodOutputFormat(Result) },
      system: SYSTEM,
      messages: [
        {
          role: 'user',
          content: `Target language: ${to === 'en' ? 'English' : 'Urdu'}\n\n${JSON.stringify({ prompt, options })}`,
        },
      ],
    });
    if (res.stop_reason === 'refusal') return null;
    const out = res.parsed_output;
    if (!out || out.options.length !== options.length) return null;
    return { prompt: out.prompt.trim(), options: out.options.map((o) => o.trim()) };
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) console.error('Translation: the API key is not valid.');
    else if (e instanceof Anthropic.RateLimitError) console.error('Translation: rate limited.');
    else if (e instanceof Anthropic.APIError) console.error(`Translation: API error ${e.status}`);
    else console.error(e);
    return null;
  }
}
