import { portraitMarkup } from '../portrait';
import { chapters, founderNames, outcome, type Character, type Volume } from './volume';

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = (text: string) => text.replace(/[&<>"']/g, (character) => ENTITIES[character]);

const STYLE = `body{margin:0;background:#1a100a;color:#3b2614;font:1.15rem/1.6 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
main{max-width:42rem;margin:2rem auto;padding:3rem clamp(1.2rem,6vw,4rem);background:#f1e0bd}
h1,header p{text-align:center}h1{margin:0;font-size:2.4rem;line-height:1.15}header p{margin:.4rem 0;font-style:italic}
h2{margin:3rem 0 1rem;border-bottom:1px solid #a98455;font-size:1.6rem}
.cast{display:flex;flex-wrap:wrap;justify-content:center;gap:1rem;margin:2rem 0}figure{margin:0;width:6rem;text-align:center;font-size:.85rem;line-height:1.25}
svg{display:block;margin:0 auto .3rem;width:4rem;height:4rem;border-radius:50%;background:#8a4f22}.gone svg{filter:grayscale(.85);background:#5d5a57}small{display:block;font-style:italic}
.major{font-size:1.25em;font-weight:600}.death{padding-left:1rem;border-left:3px solid #6b6a68}`;

const figure = ({ person, kind, fallen }: Character) =>
  `<figure${fallen ? ' class="gone"' : ''}><svg viewBox="0 0 100 100" aria-hidden="true">${portraitMarkup(person, kind)}</svg>${escape(`${person.first} ${person.last}`)}${fallen ? `<small>lost on day ${Number(fallen.day)}</small>` : ''}</figure>`;

/** The whole book as one page that needs nothing else, now or in twenty years. Every word in it is escaped, and it may run no script. */
export function bookPage(book: Volume): string {
  const days = chapters(book.story).map(([day, entries]) =>
    `<h2>Day ${Number(day)}</h2>${entries.map(({ text, kind, major }) => `<p class="${[major && 'major', kind === 'death' && 'death'].filter(Boolean).join(' ')}">${escape(text)}</p>`).join('')}`).join('\n');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>The story of the hold</title><style>${STYLE}</style></head>
<body><main><header><h1>The story of the hold</h1><p>${escape(founderNames(book))}</p><p>${escape(outcome(book))}</p></header>
<div class="cast">${book.people.map(figure).join('')}</div>
${days}
</main></body></html>`;
}

/** False when the browser will not hand out files. */
export function saveBook(book: Volume): boolean {
  try {
    const url = URL.createObjectURL(new Blob([bookPage(book)], { type: 'text/html' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `emberhold-day-${book.day}.html`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return true;
  } catch { return false; }
}
