import type { EnemyKind } from '../../../shared/types';
import { breaker } from './breaker';
import { husk } from './husk';
import type { UnitModel } from './pose';
import { stalker } from './stalker';

export const enemyModels: Record<EnemyKind, UnitModel> = { husk, stalker, breaker };
