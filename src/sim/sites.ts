import { EXTRA_BUILDER, SITES, SPRING, WILDS } from '../shared/config';
import type { Vec2 } from '../shared/types';
import { reveal, UNSEEN } from './exploration';
import { distance, siteRect, tileAt, tileCentre } from './geometry';
import { remember } from './morale';
import { approach, faceToward } from './movement';
import { packOf } from './packs';
import { tellDiscovery, tellTooLate } from './story';
import { waitIfFar } from './watch';
import { finishJob, setOrder } from './workers';
import { addPerson, credit, DT, fullName, missingResource, removeSite, room, type SimSite, type SimUnit, type World } from './world';

/** Warmth left in someone who has been waiting in a wreck. */
const STRANDED_WARMTH = 45;

/** Sends someone to search a site. Returns null on success or a player-facing reason. */
export function orderSearch(w: World, u: SimUnit, site: SimSite): string | null {
  if (!site.found) return UNSEEN;
  if (!w.nav.canReachRect(tileAt(u.x, u.z), siteRect(site))) return 'Cannot reach that';
  if (site.progress >= 1) {
    if (!isRelit(site)) return 'There is nothing left there';
    setOrder(u, { type: 'move', to: { x: site.x, z: site.z }, attack: false });
    return null;
  }
  const refusal = u.kind === 'walker' ? 'A walker is too clumsy to search' : searchRefusal(w, site);
  if (refusal) return refusal;
  setOrder(u, { type: 'search', siteId: site.id });
  return null;
}

/** Why nobody can search a site at the moment. */
function searchRefusal(w: World, site: SimSite) {
  if (site.kind === 'survivor' && room(w) <= 0) return 'The hold cannot take anyone else just now';
  if (site.kind === 'den' && packOf(w, site.id).length > 0) return 'Not while the pack that sleeps there is alive';
  if (site.kind === 'tower') return towerRefusal(w, site);
  return null;
}

function towerRefusal(w: World, site: SimSite) {
  const { stage } = w.state.hearth;
  if (stage < site.needsHearth) return `Needs ${site.needsHearth === 1 ? 'the first stage' : `stage ${site.needsHearth}`} of the Great Hearth, it is too deep in the cold`;
  if (packOf(w, site.id).length > 0) return 'Not while the pack that sleeps there is alive';
  const missing = site.progress > 0 ? null : missingResource(w, SPRING.cost);
  return missing && `Not enough ${missing} to relight it, it takes ${SPRING.cost.coal} coal and ${SPRING.cost.steel} steel`;
}

export function search(w: World, u: SimUnit, siteId: number) {
  const site = w.state.sites.get(siteId);
  if (!site || site.progress >= 1 || u.unreachable || searchRefusal(w, site)) {
    endErrand(u);
    return;
  }
  u.targetId = site.id;
  if (!approach(w, u, siteRect(site))) {
    u.activity = 'moving';
    return;
  }
  u.activity = 'gathering';
  faceToward(u, site);
  if (site.kind === 'tower' && site.progress === 0) credit(w, SPRING.cost, -1);
  site.progress += ((site.searchers++ === 0 ? 1 : EXTRA_BUILDER) * DT) / SITES[site.kind].searchTime;
  if (site.progress < 1 - 1e-9) return;
  site.progress = 1;
  complete(w, u, site);
}

function endErrand(u: SimUnit) {
  finishJob(u);
  waitIfFar(u);
}

function complete(w: World, finder: SimUnit, site: SimSite) {
  const at = { x: site.x, z: site.z };
  site.loot = site.contents;
  credit(w, site.loot, 1);
  w.events.push({ type: 'siteDone', siteId: site.id, at });
  const found = site.kind === 'survivor' ? rescue(w, finder, site) : null;
  tellDiscovery(w, finder, site, found);
  switch (site.kind) {
    case 'shelter':
      w.heatDirty = true;
      remember(w, finder, 'I lit a stove at the end of the world. It caught first time.', 6, 1);
      break;
    case 'tower':
      w.heatDirty = true;
      w.events.push({ type: 'towerRelit', siteId: site.id, at });
      remember(w, finder, 'The tower drew one long breath, and then I could hear water.', 14, 2);
      for (const u of w.state.units.values()) if (u !== finder) remember(w, u, 'They say there is grass out there now. Actual grass.', 6, 1.5);
      break;
    case 'mast':
      reveal(w, at, WILDS.mastReveal);
      remember(w, finder, 'From up there you can see how small we are. And how warm.', 6, 1);
      break;
    case 'den': remember(w, finder, 'We walked into their den and walked out again.', 8, 1); break;
  }
}

function rescue(w: World, finder: SimUnit, site: SimSite): SimUnit | null {
  const { person } = site;
  if (!person) return null;
  site.person = null;
  const tile = w.nav.nearestFree('unit', site.x, site.z + 1.5, tileAt(finder.x, finder.z));
  const u = addPerson(w, { ...person, since: w.state.weather.day }, 'worker', tile === null ? finder : tileCentre(tile));
  u.warmth = STRANDED_WARMTH;
  waitIfFar(u);
  remember(w, u, `I had stopped counting the days when ${finder.person.first} knocked on the hatch.`, 20, 2.5);
  remember(w, finder, `${u.person.first} would not let go of my sleeve all the way out.`, 10, 1.5);
  for (const o of w.state.units.values()) {
    if (o !== u && o !== finder) remember(w, o, `They found ${fullName(u.person)} alive out there.`, 5, 1);
  }
  w.events.push({ type: 'arrived', unitId: u.id, at: { x: u.x, z: u.z } });
  return u;
}

/** Shelters, and towers too: there is always a warm corner beside one. */
export const isRelit = (site: SimSite) => (site.kind === 'shelter' || site.kind === 'tower') && site.progress >= 1;

/** Those who waited too long for help. */
export function updateSites(w: World) {
  for (const site of w.state.sites.values()) {
    if (site.until === null || site.progress >= 1 || w.state.time < site.until || site.searchers > 0) continue;
    tellTooLate(w, site);
    for (const u of w.state.units.values()) remember(w, u, `Nobody got to ${site.person!.first} in time. We saw the light go out.`, -7, 1.5);
    removeSite(w, site);
  }
}

/** The nearest relit shelter, if there is one closer than `than`. */
export function shelterCloser(w: World, u: SimUnit, than: Vec2): SimSite | null {
  let best: SimSite | null = null, bestDistance = distance(u, than);
  for (const site of w.state.sites.values()) {
    const d = isRelit(site) ? distance(u, site) : Infinity;
    if (d < bestDistance) { best = site; bestDistance = d; }
  }
  return best;
}
