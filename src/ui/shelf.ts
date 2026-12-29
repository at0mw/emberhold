import { playSfx } from '../audio';
import { deleteBook, readBooks } from '../storage';
import { saveBook } from './book/file';
import type { Book } from './book';
import { founderNames, modeName, outcome, type Volume } from './book/volume';
import { button, h } from './dom';
import { icon } from './icons';

/** Finished stories to read again, save or let go. Drawn when opened, since it changes only here. */
export function createShelf(book: Book) {
  const element = h('div', { class: 'shelf', role: 'group', label: 'Past stories', hidden: true });

  function row(volume: Volume): HTMLElement {
    const node = h('li', { class: volume.ending === 'won' ? 'is-won' : 'is-lost' });
    const written = new Date(volume.endedAt).toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' });
    const title = founderNames(volume);
    const plain = () => node.replaceChildren(
      button({ class: 'shelf-book', label: `Read the story of ${title}`, onclick: () => book.read(volume) }, h('span', { class: 'shelf-spine' }, icon('book')), h('span', {}, h('b', {}, title), h('small', {}, `${modeName(volume)}. ${outcome(volume)}. ${written}`))),
      button({ class: 'link', label: `Save the story of ${title} as a file`, onclick: () => { if (!saveBook(volume)) playSfx('error'); } }, icon('save'), 'Save'),
      button({ class: 'link', label: `Delete the story of ${title}`, onclick: ask }, icon('close'), 'Delete'));
    function ask() {
      const keep = button({ class: 'link', onclick: () => { plain(); node.querySelector<HTMLElement>('.link:last-child')?.focus(); } }, 'Keep it');
      const refused = h('span', { role: 'status' });
      node.replaceChildren(h('span', { class: 'shelf-book' }, `Delete the story of ${title}? It cannot be brought back.`), refused, keep,
        button({ class: 'link is-danger', onclick: () => { if (deleteBook(volume.endedAt)) { playSfx('click'); draw(); } else refused.textContent = 'Could not delete it'; } }, 'Delete it'));
      keep.focus({ preventScroll: true });
    }
    plain();
    return node;
  }

  function draw() {
    const books = readBooks();
    element.replaceChildren(books.length ? h('ul', {}, ...books.map(row)) : h('p', {}, 'No finished stories left. The next one you see through to its end will be kept here.'));
  }
  return { element, draw, any: () => readBooks().length > 0 };
}
