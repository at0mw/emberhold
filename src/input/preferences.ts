import { load, save } from '../ui/storage';

/** Player comfort settings, edited in the pause menu. */
export const preferences = {
  edgePan: load('edgePan') !== '0',
  setEdgePan(value: boolean) {
    preferences.edgePan = value;
    save('edgePan', value ? '1' : '0');
  },
  /** Stop time by itself when someone goes down or an attack begins. */
  autoFreeze: load('autoFreeze') === '1',
  setAutoFreeze(value: boolean) {
    preferences.autoFreeze = value;
    save('autoFreeze', value ? '1' : '0');
  },
  /** The same when something comes up that wants an answer. */
  askFreeze: load('askFreeze') === '1',
  setAskFreeze(value: boolean) {
    preferences.askFreeze = value;
    save('askFreeze', value ? '1' : '0');
  },
};
