import { Fragment, type ReactNode } from 'react';
import { RichText } from './RichText';

/**
 * A blog post written in simple marks: "## heading", "### small heading", "- list", "1. list", "> quote",
 * "![text](images/….webp)" for a picture, "| a | b |" for a table, **bold** and [words](https://link).
 * Everything becomes React elements, never HTML, so nothing written in a post can run as code.
 */
const LINK = /(\[[^\]\n]+\]\((?:https?:\/\/|\/(?!\/))[^\s)]*\))/g;
const PICTURE = /^!\[([^\]]*)\]\(images\/([0-9a-f]{32}\.(?:jpg|jpeg|png|webp))\)$/;

function Inline({ text }: { text: string }) {
  return (
    <>
      {text.split(LINK).map((part, i) => {
        const m = i % 2 === 1 ? /^\[([^\]\n]+)\]\(([^\s)]+)\)$/.exec(part) : null;
        if (!m) return part ? <RichText key={i} text={part} /> : null;
        const out = !m[2].startsWith('/');
        return (
          <a key={i} href={m[2]} className="font-semibold text-brand-dark underline underline-offset-2 hover:no-underline" {...(out ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
            <RichText text={m[1]} />
          </a>
        );
      })}
    </>
  );
}

const cells = (l: string) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());

export function headings(body: string) {
  return body.split('\n').filter((l) => l.startsWith('## ')).map((l) => l.slice(3).replace(/\*\*/g, '').trim());
}

export function BlogBody({ id, body }: { id: number; body: string }) {
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  const out: ReactNode[] = [];
  let h = 0;
  let i = 0;
  const take = (test: (l: string) => boolean) => {
    const got: string[] = [];
    while (i < lines.length && test(lines[i])) got.push(lines[i++]);
    return got;
  };
  while (i < lines.length) {
    const l = lines[i];
    const key = i;
    const pic = PICTURE.exec(l.trim());
    if (!l.trim()) i++;
    else if (pic) {
      i++;
      out.push(
        // eslint-disable-next-line @next/next/no-img-element
        <img key={key} src={`/api/blog/${id}/${pic[2]}`} alt={pic[1]} loading="lazy" className="mx-auto max-h-[70svh] w-auto max-w-full rounded-xl" />
      );
    } else if (l.startsWith('## ')) {
      i++;
      out.push(<h2 key={key} id={`part-${++h}`} dir="auto" className="scroll-mt-24 pt-5 text-2xl font-bold tracking-tight"><Inline text={l.slice(3)} /></h2>);
    } else if (l.startsWith('### ')) {
      i++;
      out.push(<h3 key={key} dir="auto" className="pt-3 text-lg font-bold tracking-tight"><Inline text={l.slice(4)} /></h3>);
    } else if (l.startsWith('> ')) {
      out.push(
        <blockquote key={key} dir="auto" className="border-s-4 border-brand bg-brand-soft/50 py-3 pe-4 ps-5 font-medium">
          <Inline text={take((x) => x.startsWith('> ')).map((x) => x.slice(2)).join(' ')} />
        </blockquote>
      );
    } else if (/^- /.test(l)) {
      out.push(
        <ul key={key} className="list-disc space-y-2 ps-6 marker:text-brand">
          {take((x) => /^- /.test(x)).map((x, k) => <li key={k} dir="auto"><Inline text={x.slice(2)} /></li>)}
        </ul>
      );
    } else if (/^\d+\. /.test(l)) {
      out.push(
        <ol key={key} start={parseInt(l, 10)} className="list-decimal space-y-2 ps-6 marker:font-bold marker:text-brand-dark">
          {take((x) => /^\d+\. /.test(x)).map((x, k) => <li key={k} dir="auto"><Inline text={x.replace(/^\d+\. /, '')} /></li>)}
        </ol>
      );
    } else if (l.startsWith('|')) {
      const [head, ...rows] = take((x) => x.startsWith('|')).map(cells);
      out.push(
        <div key={key} tabIndex={0} role="region" aria-label="Table" className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[34rem] text-sm [overflow-wrap:normal]">
            <thead className="bg-brand-soft"><tr>{head.map((c, k) => <th key={k} dir="auto" scope="col" className="px-4 py-2.5 text-start font-bold"><Inline text={c} /></th>)}</tr></thead>
            <tbody>{rows.map((r, k) => <tr key={k} className="border-t border-line">{r.map((c, j) => <td key={j} dir="auto" className="px-4 py-2.5 align-top"><Inline text={c} /></td>)}</tr>)}</tbody>
          </table>
        </div>
      );
    } else {
      const block = take((x) => Boolean(x.trim()) && !/^(#{2,3} |> |- |\d+\. |\||!\[)/.test(x));
      if (!block.length) block.push(lines[i++]); // a mark that did not match anything above: shown as typed
      out.push(
        <p key={key} dir="auto">
          {block.map((x, k) => <Fragment key={k}>{k > 0 && <br />}<Inline text={x} /></Fragment>)}
        </p>
      );
    }
  }
  return <div className="space-y-4 leading-relaxed [overflow-wrap:anywhere]">{out}</div>;
}
