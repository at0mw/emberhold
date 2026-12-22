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

it('leaves dome farmers at work unless they are all there is', () => {
  const farmer = unit('worker', 'farming');
  const hauler = unit('worker', 'hauling');
  expect(chooseSquad([farmer, hauler])).toEqual([hauler.id]);
  expect(chooseSquad([farmer])).toEqual([farmer.id]);
  // Farmers staying put must not outvote the soldiers either.
  const soldiers = [unit('rifleman'), unit('rifleman')];
  expect(chooseSquad([farmer, unit('worker', 'farming'), hauler, ...soldiers])).toEqual(idsOf(soldiers));
});
