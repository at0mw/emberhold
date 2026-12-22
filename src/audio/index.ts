import type { Session } from '../shared/session';
import type { GameEvent, GamePort } from '../shared/types';
import type { AudioLayer, Frame } from '../shared/view';
import { createAmbience } from './ambience';
import { armOnGesture, getEngine, isMuted, setMuted } from './engine';
import { createMusic } from './music';
import { playSfx } from './sfx';

export { getVolume, isMuted, setMuted, setVolume } from './engine';
export { playSfx, setListener, type SfxName } from './sfx';

function playEvent(event: GameEvent): void {
  switch (event.type) {
    case 'shot': {
      const { shooter } = event;
      playSfx(shooter === 'turret' ? 'turret' : shooter === 'walker' ? 'cannon' : shooter === 'pyro' ? 'flame' : 'rifle', event.from);
      break;
    }
    case 'melee': playSfx('melee', event.at); break;
    case 'death': {
      const ours = event.entity === 'worker' || event.entity === 'rifleman' || event.entity === 'pyro' || event.entity === 'walker';
      if (ours) playSfx('unitDeath'); else playSfx('enemyDeath', event.at);
      break;
    }
    case 'buildingPlaced': playSfx('place', event.at); break;
    case 'buildingComplete': playSfx('complete'); break;
    case 'buildingDestroyed': playSfx('collapse', event.at); break;
    case 'trained': playSfx('trained'); break;
    case 'waveIncoming': playSfx('horn'); break;
    case 'waveCleared': playSfx('cleared'); break;
    case 'stormWarning': playSfx('storm'); break;
    case 'dawn': playSfx('dawn'); break;
    case 'underAttack': playSfx('alarm'); break;
    case 'freezing': playSfx('freezing'); break;
    case 'outOfCoal': playSfx('coalOut'); break;
    case 'tierUp': playSfx('tierUp'); break;
    case 'power': playSfx(event.power); break;
    case 'gameOver': playSfx(event.won ? 'won' : 'lost'); break;
    // Nightfall shares its moment with waveIncoming's horn; storm start and end are carried by the wind itself.
    case 'nightfall': case 'stormStart': case 'stormEnd': break;
  }
}

export function createAudio(game: GamePort, session: Session): AudioLayer {
  armOnGesture();
  let ambience: ReturnType<typeof createAmbience> | null = null;
  let music: ReturnType<typeof createMusic> | null = null;

  return {
    get muted() { return isMuted(); },
    set muted(value) { setMuted(value); },
    update(frame: Frame) {
      const engine = getEngine();
      if (!engine || engine.ctx.state !== 'running') return;
      ambience ??= createAmbience(engine);
      music ??= createMusic(engine);
      ambience(game.state, session.started && !session.paused);
      music(game.state);
      for (const event of frame.events) playEvent(event);
    },
  };
}
