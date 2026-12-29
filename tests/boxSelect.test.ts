import { expect, it } from 'vitest';
import { chooseSquad } from '../src/input/boxSelect';
import type { Unit, UnitActivity, UnitKind } from '../src/shared/types';

let id = 0;
const unit = (kind: UnitKind, activity: UnitActivity = 'idle') => ({ id: ++id, kind, activity }) as Unit;
const idsOf = (units: Unit[]) => units.map((u) => u.id);

it('takes whichever of workers or soldiers a box holds more of', () => {
  const workers = [unit('worker'), unit('worker'), unit('worker')];
  const soldiers = [unit('rifleman'), unit('pyro')];
  expect(chooseSquad([...soldiers, ...workers])).toEqual(idsOf(workers));
  expect(chooseSquad([...soldiers, unit('worker')])).toEqual(idsOf(soldiers));
  expect(chooseSquad([])).toEqual([]);
});

it('leaves dome farmers and sleepers where they are unless they are all there is', () => {
  const farmer = unit('worker', 'farming');
  const sleeper = unit('worker', 'resting');
  const hauler = unit('worker', 'hauling');
  expect(chooseSquad([farmer, sleeper, hauler])).toEqual([hauler.id]);
  expect(chooseSquad([farmer, sleeper])).toEqual([farmer.id, sleeper.id]);
  // Farmers staying put must not outvote the soldiers either.
  const soldiers = [unit('rifleman'), unit('rifleman')];
  expect(chooseSquad([farmer, unit('worker', 'farming'), hauler, ...soldiers])).toEqual(idsOf(soldiers));
});

it('never picks up children or the downed, nor lets them outvote anyone', () => {
  const children = [unit('child', 'playing'), unit('child', 'resting'), unit('child')];
  const down = [unit('worker', 'downed'), unit('worker', 'downed')];
  const soldier = unit('rifleman');
  expect(chooseSquad([...children, ...down])).toEqual([]);
  expect(chooseSquad([...children, ...down, soldier])).toEqual([soldier.id]);
});
