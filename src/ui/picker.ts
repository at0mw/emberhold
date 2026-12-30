import { playSfx } from '../audio';
import { BUILDINGS, craftOf, skillFactor, SKILLS, TRAITS, UNITS } from '../shared/config';
import type { Building, Outfit, Unit } from '../shared/types';
import { canWork, farmersOf, isAlwaysOn, freeBeds, freePlots, fullName } from '../input/people';
import type { Component, HudContext } from './context';
import { button, h, setContent, setHidden, setText } from './dom';
import { icon } from './icons';
import { createFace } from './portrait';

/** A list of people to choose from: for an empty bed, a place in a dome, or to take up arms. */
export function createPicker({ state, session, controller }: HudContext): Component {
  const title = h('h2');
  const note = h('p');
  const list = h('div', { class: 'picker-list' });
  const element = h('section', { class: 'panel picker', label: 'Choose someone', hidden: true },
    h('header', {}, h('div', {}, title, note), button({ class: 'close', label: 'Close', onclick: () => controller.cancelMode() }, icon('close'))), list);
  const hide = setHidden(element);
  const setTitle = setText(title);
  const setNote = setText(note);
  const setList = setContent(list);

  const row = (unit: Unit, detail: string, tone: string, choose: () => void) => {
    const frame = createFace();
    frame.set(unit.person, unit.kind);
    return button({ class: 'picker-row', label: `${fullName(unit.person)}. ${detail}`, onclick: choose }, frame.node, h('span', {}, h('b', {}, unit.person.first), h('small', { class: tone }, detail)));
  };

  const housing = (unit: Unit, home: Building): [detail: string, rank: number] => {
    const { homeId, partnerId } = unit.person;
    if (partnerId !== null && home.residentIds.includes(partnerId)) return [`Partner of ${state.units.get(partnerId)?.person.first ?? 'a resident'}`, 0];
    return homeId === null ? ['No home', 1] : ['Lives elsewhere', 2];
  };

  function update() {
    const { picking } = controller;
    const building = picking && state.buildings.get(picking.buildingId);
    hide(!building);
    if (!picking || !building) return;
    const adults = [...state.units.values()].filter((unit) => unit.kind !== 'child' && unit.activity !== 'downed');
    if (picking.outfit) return showArms(building, picking.outfit, adults);
    if (BUILDINGS[building.kind].farmSlots) return showFarm(building, adults);
    const free = freeBeds(building);
    if (free <= 0) { controller.picking = null; return; }
    setTitle('Who sleeps here?');
    setNote(`${free} of ${BUILDINGS[building.kind].beds} beds free. Partners and children come along.`);
    const people = adults.filter((unit) => !building.residentIds.includes(unit.id)).map((unit) => ({ unit, housing: housing(unit, building) })).sort((a, b) => a.housing[1] - b.housing[1]);
    show(people.map(({ unit, housing: [detail, rank] }) => ({ unit, detail, tone: rank < 2 ? 'is-warm' : '', choose: () => controller.assignHome([unit.id], building) })));
  }

  function showFarm(dome: Building, adults: Unit[]) {
    const free = freePlots(state, dome);
    if (free <= 0) { controller.picking = null; return; }
    const craft = craftOf(dome.kind), isDome = craft === 'farming';
    setTitle(isDome ? 'Who tends this dome?' : dome.kind === 'mine' ? 'Who digs here?' : 'Who studies here?');
    setNote(`${free} of ${BUILDINGS[dome.kind].farmSlots} places free. ${isDome ? 'Best growers' : dome.kind === 'mine' ? 'Strongest' : 'Best learners'} first.${later()}`);
    const here = new Set(farmersOf(state, dome).map(({ id }) => id));
    const yieldOf = ({ person }: Unit) => skillFactor(person.skills[craft]) * (isDome && person.traits.includes('greenThumb') ? 1.3 : 1) * (craft === 'learning' && person.traits.includes('quickLearner') ? 1.25 : 1);
    const people = adults.filter((unit) => canWork(unit) && !isAlwaysOn(unit) && !here.has(unit.id)).sort((a, b) => yieldOf(b) - yieldOf(a));
    show(people.map((unit) => {
      const level = Math.floor(unit.person.skills[craft]);
      const gifted = isDome && unit.person.traits.includes('greenThumb');
      return {
        unit, tone: level >= 6 || gifted ? 'is-warm' : '',
        detail: `${SKILLS[craft].name} ${level}${gifted ? `, ${TRAITS.greenThumb.name.toLowerCase()}` : unit.activity === 'farming' ? ', at work elsewhere' : unit.kind === 'worker' ? '' : ', by day'}`,
        choose: () => { if (controller.send({ type: 'interact', unitIds: [unit.id], targetId: dome.id })) playSfx('gather'); },
      };
    }));
  }

  function showArms(building: Building, outfit: Outfit, adults: Unit[]) {
    setTitle(`Who becomes a ${UNITS[outfit].name}?`);
    setNote(`Best shots first. ${session.frozen ? 'They walk here to change when time runs.' : 'They walk here to change.'}`);
    const waiting = new Set([...state.buildings.values()].flatMap((b) => b.outfitting.map(({ unitId }) => unitId)));
    const people = adults.filter((unit) => unit.kind !== outfit && unit.activity !== 'arming' && !waiting.has(unit.id) && controller.headingOf(unit)?.outfit !== outfit).sort((a, b) => b.person.skills.shooting - a.person.skills.shooting);
    show(people.map((unit) => {
      const level = Math.floor(unit.person.skills.shooting);
      return { unit, detail: `Shooting ${level}${unit.kind === 'worker' ? '' : `, ${UNITS[unit.kind].name}`}`, tone: level >= 6 ? 'is-warm' : '', choose: () => controller.equip(outfit, [unit.id], building.id) };
    }));
  }

  const later = () => (session.frozen ? ' They walk over when time runs.' : '');

  function show(rows: { unit: Unit; detail: string; tone: string; choose: () => void }[]) {
    setList(`${controller.picking?.buildingId}${controller.picking?.outfit}|${rows.map(({ unit, detail }) => unit.id + detail).join()}`, () =>
      (rows.length ? rows.map(({ unit, detail, tone, choose }) => row(unit, detail, tone, choose)) : [h('p', {}, 'Nobody to choose just now')]));
  }

  return { element, update };
}
