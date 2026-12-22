import { load, save } from '../ui/storage';

/** Player comfort settings, edited in the pause menu. */
export const preferences = {
  edgePan: load('edgePan') !== '0',
  setEdgePan(value: boolean) {
    preferences.edgePan = value;
    save('edgePan', value ? '1' : '0');
  },
};
