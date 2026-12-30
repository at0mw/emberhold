import { playSfx } from '../audio';
import { costEntries, maxHp } from '../input/entities';
import { DAY_LENGTH, DEEP } from '../shared/config';
import type { Component, HudContext } from './context';
import { button, clock, h, setClass, setContent, setHidden, setText, setVar } from './dom';
import { icon } from './icons';
import { count } from './times';

/** What the hold has given its word on: what is to be done, how far along it is, and how long there is. */
export function createQuest({ state, stage, controller }: HudContext): Component {
  const title = h('h2');
  const left = h('small');
  const task = h('p');
  const pips = h('div', { class: 'goal-pips' });
  const reward = h('div', { class: 'costs' });
  const act = button({ class: 'link', onclick: () => { const at = state.quest?.at; if (at) stage.focus(at); else controller.forest('plant'); playSfx('click'); } });
  const element = h('section', { class: 'quest', label: 'A promise', hidden: true }, h('span', { class: 'quest-mark' }, icon('quest')),
    h('div', {}, h('header', {}, title, left), task, pips, h('footer', {}, reward, act)));
  const hide = setHidden(element);
  const setTitle = setText(title), setLeft = setText(left), setTask = setText(task), setAct = setText(act), setPips = setContent(pips), setReward = setContent(reward);
  const hurry = setClass(element, 'is-pressing');
  return {
    element,
    update() {
      const { quest } = state;
      hide(!quest);
      if (!quest) return;
      const days = quest.eta / DAY_LENGTH;
      setTitle(quest.title);
      setLeft(days > 1 ? `${count(Math.ceil(days), 'day')} left` : clock(quest.eta));
      hurry(days < 1);
      setTask(quest.task);
      setAct(quest.at ? 'Show me' : 'Take up the spade');
      setPips(`${quest.id}|${quest.done}`, () => (quest.needed > 1 ? Array.from({ length: quest.needed }, (_, i) => h('i', { class: i < quest.done ? 'is-done' : '' })) : []));
      setReward(String(quest.id), () => costEntries(quest.reward).map(([kind, amount]) => h('span', { class: `cost res-${kind}` }, icon(kind), String(amount))));
    },
  };
}

/** Across the top while the Hollow King is above ground: how much of it is left. */
export function createKing({ state, stage }: HudContext): Component {
  const level = h('i');
  const element = button({ class: 'king', hidden: true, label: `${DEEP.name}. Look at it`, onclick: () => { const king = state.enemies.get(state.deep.kingId ?? -1); if (king) stage.focus(king); } },
    h('b', {}, icon('king'), `The ${DEEP.name}`), h('span', { class: 'king-bar' }, level));
  const hide = setHidden(element);
  const setLevel = setVar(element, '--level');
  return {
    element,
    update() {
      const king = state.enemies.get(state.deep.kingId ?? -1);
      hide(!king);
      if (king) setLevel(Math.max(0, king.hp / maxHp({ type: 'enemy', value: king }, state)));
    },
  };
}
