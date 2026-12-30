import { EMBERS, UNITS } from '../shared/config';
import type { Session } from '../shared/session';
import type { GameEvent, GamePort, GameState, HappeningKind } from '../shared/types';
import type { AudioLayer, Frame, Stage } from '../shared/view';
import { createAmbience, listenAt } from './ambience';
import { isMilestone } from '../ui/milestones';
import { createDrums } from './drums';
import { armOnGesture, getEngine, isMuted, setMuted } from './engine';
import { createMusic } from './music';
import { playSfx } from './sfx';

export { getVolume, isMuted, setMuted, setVolume } from './engine';
export { playSfx, setListener, type SfxName } from './sfx';

/** What the last question was about; it is over by the time its answer is heard. */
let asked: HappeningKind | null = null;

function playEvent(event: GameEvent, { happening }: Readonly<GameState>): void {
  switch (event.type) {
    case 'shot': {
      const { shooter } = event;
      playSfx(shooter === 'turret' ? 'turret' : shooter === 'walker' ? 'cannon' : shooter === 'pyro' ? 'flame' : 'rifle', event.from);
      break;
    }
    case 'melee': playSfx('melee', event.at); break;
    case 'death': {
      if (event.entity in UNITS) playSfx('mourn'); else playSfx('enemyDeath', event.at);
      break;
    }
    case 'buildingPlaced': playSfx('place', event.at); break;
    case 'planted': playSfx('lay', event.at); break;
    case 'paved': playSfx('lay', event.at); break;
    case 'buildingComplete': playSfx('complete'); break;
    case 'buildingDestroyed': playSfx('collapse', event.at); break;
    case 'equipped': playSfx('equipped', event.at); break;
    case 'arrived': playSfx('arrived'); break;
    case 'siteFound': playSfx('found'); break;
    case 'siteDone': playSfx('searched'); break;
    case 'packWoken': playSfx('packWoken'); break;
    case 'paired': playSfx('paired'); break;
    case 'born': playSfx('born'); break;
    case 'grownUp': playSfx('arrived'); break;
    case 'downed': playSfx('downed'); break;
    case 'revived': playSfx('revived'); break;
    // Most levels pass quietly; the toast marks the ones worth hearing about.
    case 'skillUp': if (isMilestone(event.level)) playSfx('skillUp'); break;
    case 'waveIncoming': playSfx('horn'); break;
    // Felt wherever the camera is: it is the warning. Those climbing out are heard only near by.
    case 'burrowStirring': playSfx('rumble'); break;
    case 'emerged': playSfx('emerge', event.at); break;
    case 'burrowClosed': playSfx('caveIn'); break;
    case 'burrowOpened': playSfx('emerge'); break;
    case 'burrowsSealed': playSfx(event.sealed ? 'hearthRaised' : 'rumble'); break;
    case 'kingRisen': playSfx('king'); break;
    case 'kingGone': playSfx('rumble'); break;
    case 'kingSlain': playSfx('kingFalls'); break;
    case 'questBegun': break;
    case 'questDone': playSfx('paired'); break;
    case 'questFailed': playSfx('quiet'); break;
    case 'waveCleared': playSfx('cleared'); break;
    case 'stormWarning': playSfx('storm'); break;
    case 'dawn': playSfx('dawn'); break;
    case 'underAttack': playSfx('alarm'); break;
    case 'stolen': playSfx('alarm', event.at); break;
    case 'darkness': playSfx('rumble'); break;
    case 'freezing': playSfx('freezing'); break;
    case 'coalLow': playSfx(event.secondsLeft <= EMBERS.warnings[1] ? 'coalCritical' : 'coalLow'); break;
    case 'relit': playSfx('ignite'); break;
    case 'outOfCoal': playSfx('coalOut'); break;
    case 'happening': asked = happening?.kind ?? null; playSfx('happening'); break;
    case 'happeningOver': playSfx(asked === 'wedding' ? 'wedding' : 'settled'); asked = null; break;
    case 'goalReached': playSfx('goal'); break;
    case 'hearthRaised': playSfx('hearthRaised'); break;
    case 'towerRelit': playSfx('towerRelit'); break;
    case 'seasonChanged': playSfx(event.season === 'mild' ? 'thawing' : 'chilling'); break;
    case 'quietNight': playSfx('quiet'); break;
    case 'recovered': playSfx('revived'); break;
    case 'researched': playSfx('goal'); break;
    case 'tierUp': playSfx('tierUp'); break;
    case 'power': playSfx(event.power); break;
    case 'gameOver': playSfx('lost'); break;
    // Nightfall shares its moment with waveIncoming's horn; storm start and end are carried by the wind itself.
    // The book fills in silence; its news has already been heard.
    case 'achieved': case 'fetched': case 'aftermath': case 'fellSick': case 'storyWritten': case 'nightfall': case 'stormStart': case 'stormEnd': break;
  }
}

export function createAudio(game: GamePort, session: Session, stage: Stage): AudioLayer {
  armOnGesture();
  let ambience: ReturnType<typeof createAmbience> | null = null;
  let drums: ReturnType<typeof createDrums> | null = null;
  let music: ReturnType<typeof createMusic> | null = null;

  return {
    get muted() { return isMuted(); },
    set muted(value) { setMuted(value); },
    update(frame: Frame) {
      const engine = getEngine();
      if (!engine) return;
      ambience ??= createAmbience(engine);
      drums ??= createDrums(engine);
      music ??= createMusic(engine);
      ambience(game.state, listenAt(game.state, stage), session.started && !session.paused, session.frozen);
      music(game.state);
      drums(game.state, session.speed);
      for (const event of frame.events) playEvent(event, game.state);
    },
  };
}
