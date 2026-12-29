import type { Component, HudContext } from './context';
import { button, h, setContent, setHidden } from './dom';
import { icon } from './icons';
import { playSfx } from '../audio';
import { describePerson, introduction } from './people';

/** Three strangers in orbit and room for one. Never blocks: the choice can wait. */
export function createPodOffer({ state, controller, tooltips }: HudContext): Component {
  const cards = h('div', { class: 'passengers' });
  const element = h('section', { class: 'panel offer', label: 'Passengers in orbit', hidden: true },
    h('header', {}, icon('pod'), h('h2', {}, 'One seat left on the pod'), button({ class: 'link', onclick: () => controller.callPod() }, 'Decide later', h('kbd', {}, 'O'))), cards);
  const hide = setHidden(element);
  const setCards = setContent(cards);
  return {
    element,
    update() {
      const { offer } = state.pod;
      hide(!offer || !controller.offerOpen);
      if (!offer) return;
      setCards(offer.map(({ id, person }) => `${id}${person.first}`).join(), () => offer.map(({ id, person }) =>
        button({
          class: 'candidate passenger', label: `Bring down ${person.first} ${person.last}`, describe: describePerson(person),
          onclick: () => { if (controller.send({ type: 'acceptPod', candidateId: id })) playSfx('home'); },
        }, ...introduction(person, tooltips), h('span', { class: 'choose' }, `Bring ${person.first} down`))));
    },
  };
}
