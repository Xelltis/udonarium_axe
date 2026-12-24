import { letFall } from '@axe/domain/rules5e/aloft';
import { loseThoughts } from '@axe/domain/rules5e/bared-thoughts';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { settleBonds } from '@axe/domain/rules5e/bonds';
import { settleAshore } from '@axe/domain/rules5e/breath';
import { quenchUnderwater } from '@axe/domain/rules5e/burning';
import { burnDown } from '@axe/domain/rules5e/burning-webs';
import { untieCalled } from '@axe/domain/rules5e/called-out-of';
import { loseSight } from '@axe/domain/rules5e/carried-along';
import { goOffAll } from '@axe/domain/rules5e/charges';
import { slipAnchors } from '@axe/domain/rules5e/climbing-gear';
import { settleTurning } from '@axe/domain/rules5e/cloud-forms';
import { allOn, dropEffects, settleHale, stopHolding } from '@axe/domain/rules5e/conditions';
import { trailBehind } from '@axe/domain/rules5e/conjured-helpers';
import { settleDancers } from '@axe/domain/rules5e/dancing-swords';
import { settleDonned, settleShields, settleUnworn } from '@axe/domain/rules5e/donning';
import { settleEngrossed } from '@axe/domain/rules5e/engrossed';
import { washOff } from '@axe/domain/rules5e/envenoming';
import { settleBarriers } from '@axe/domain/rules5e/force-cubes';
import { unpin } from '@axe/domain/rules5e/grappling';
import { settleWornOut } from '@axe/domain/rules5e/hastened';
import { freeSouls } from '@axe/domain/rules5e/haunting';
import { settleHelms } from '@axe/domain/rules5e/helm-gems';
import { breakThinIce } from '@axe/domain/rules5e/ice';
import { settleImmersed } from '@axe/domain/rules5e/immersion';
import { settleJars } from '@axe/domain/rules5e/jar-settling';
import { settleLamps } from '@axe/domain/rules5e/lamps-doused';
import { settleSpheres } from '@axe/domain/rules5e/lightning-spheres';
import { quenchOverlaps, winkOut } from '@axe/domain/rules5e/lights';
import { followWithHands, letHandsGo } from '@axe/domain/rules5e/made-hands';
import { makeRoom } from '@axe/domain/rules5e/making-room';
import { settleMarks } from '@axe/domain/rules5e/marks';
import { settleImages } from '@axe/domain/rules5e/mere-images';
import { settleOaths } from '@axe/domain/rules5e/oaths';
import { settlePlanes } from '@axe/domain/rules5e/planes';
import { settleRiding } from '@axe/domain/rules5e/riding';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { settleSmitten } from '@axe/domain/rules5e/smitten';
import { washAway } from '@axe/domain/rules5e/soaking';
import { grantedIn, leaveDomes, leftBehind } from '@axe/domain/rules5e/standing-spells';
import { settleStilled } from '@axe/domain/rules5e/stilled-magic';
import { settleInside } from '@axe/domain/rules5e/swallowing';
import { tidedBy } from '@axe/domain/rules5e/tides';
import { settleUpended } from '@axe/domain/rules5e/upended';
import { blowAway } from '@axe/domain/rules5e/winds';
import { settleHeldUp } from '@axe/domain/rules5e/worn-settle';

/** Ends what bore somebody through the air till they were down again, as they are (see `BoonGiven.tillLanded`). */
function settleLanded({ fighters }: Battle): Beat[] {
  return fighters.flatMap((one) => {
    const isAloft = (one.up ?? 0) > 0;
    const bearing = one.effects.filter(({ boon }) => boon?.tillLanded);
    if (isAloft) for (const each of bearing) each.hasFlown = true;
    return isAloft || bearing.length < 1 ? [] : dropEffects(one, (each) => bearing.includes(each) && !!each.hasFlown);
  });
}

/**
 * What the spells left do to one another as everything lies now, once something has moved or come: what was to go off
 * as its spell ended does (see `goOffAll`), before all else and after it, where more of those have ended by then; those
 * worn out by having been hastened keep nothing up any more (see `settleWornOut`), the souls no spell keeps out of
 * their bodies any more are back in those (see `settleJars`), the water is as those that rule it now have it (see
 * `tidedBy`), thin ice breaks under those too heavy for it (see `breakThinIce`), those under it now are under all that
 * does, and those no more are not (see `settleImmersed`), with every flame on them out (see `quenchUnderwater`) and all
 * poison washed off what they have (see `washOff`), those that breathe under it alone go without air out of it (see
 * `settleAshore`), those on the ethereal plane now are there, and those no more are back (see `settlePlanes`), those
 * nothing keeps inside of a creature any more come out of it (see `settleInside`), those on the back of another are
 * where that is or come off it (see `settleRiding`), those as large again as they are have room for it (see
 * `makeRoom`), the thoughts of one too far off are read no more (see `loseThoughts`), those pinned by a hold that is
 * over are free (see `unpin`), the hands of spells are between their casters and those they keep off (see
 * `followWithHands`) and let go of those they hold no more (see `letHandsGo`), those taken too far from where they
 * anchored themselves are so no more (see `slipAnchors`), the strong winds blow away what they come over (see
 * `blowAway`), the flames somebody can hold no more are on the floor, and those something puts out are out (see
 * `settleLamps`), what of the webs has burnt for long enough is gone (see `burnDown`), what lasts only in its caster's
 * sight ends out of that (see `loseSight`), a dome whose caster has left it is over (see `leaveDomes`), those bonded
 * that are too far apart are no more (see `settleBonds`), a mark is free to go on from one that has fallen (see
 * `settleMarks`), what is for one without armour ends on one that has put some on (see `settleDonned`), what something
 * gave whoever wore it ends once that is off them (see `settleUnworn`), a
 * shield that hovers about somebody no more is on their arm or on the floor (see `settleShields`), those out of
 * hearing of whoever they were taken up with are so no more (see `settleEngrossed`), those who find nothing behind an
 * image make it out (see `settleImages`), magic is stilled or wakes on those who have come where all of it is stilled
 * or gone from there (see `settleStilled`), the lights put up beyond their range of their casters go out (see
 * `winkOut`), the spells of light and of darkness end those their areas overlap (see `quenchOverlaps`), what an area
 * keeps on those in it ends on those it has moved off or that have gone out of it (see `leftBehind`), the areas that
 * grant something lay it on those of their side now in them (see `grantedIn`), those in the areas where down is up fall
 * up (see `settleUpended`), and those nothing holds up any more fall down (see `letFall`), out of the hands of spells
 * where they are now too far down for those.
 */
export function settleStanding(battle: Battle, draw: Draw): Beat[] {
  const burst = goOffAll(battle, draw);
  battle.ground = tidedBy(battle.ground, battle.standing, battle.spellOf);
  const broken = breakThinIce(battle, draw);
  settleImmersed(battle);
  settleAshore(battle);
  followWithHands(battle);
  const beats = [
    ...burst,
    ...broken,
    ...quenchUnderwater(battle),
    ...washOff(battle),
    ...settleWornOut(battle),
    ...settleJars(battle, draw),
    ...freeSouls(battle),
    ...settlePlanes(battle, draw),
    ...settleTurning(battle),
    ...settleInside(battle),
    ...settleRiding(battle, draw),
    ...makeRoom(battle),
    ...unpin(battle),
    ...letHandsGo(battle),
    ...slipAnchors(battle),
    ...trailBehind(battle),
    ...untieCalled(battle),
    ...loseThoughts(battle),
    ...blowAway(battle),
    ...settleLamps(battle, draw),
    ...washAway(battle),
    ...burnDown(battle),
    ...loseSight(battle),
    ...leaveDomes(battle),
    ...settleBonds(battle),
    ...settleMarks(battle),
    ...settleDonned(battle),
    ...settleUnworn(battle),
    ...settleLanded(battle),
    ...settleSmitten(battle, draw),
    ...settleHeldUp(battle),
    ...settleSpheres(battle, draw),
    ...settleDancers(battle),
    ...settleOaths(battle),
    ...settleBarriers(battle),
    ...settleHelms(battle),
    ...settleHale(battle),
    ...settleShields(battle),
    ...settleEngrossed(battle),
    ...settleImages(battle),
    ...settleStilled(battle),
    ...winkOut(battle),
    ...quenchOverlaps(battle),
    ...leftBehind(battle),
    ...grantedIn(battle, draw),
    ...settleUpended(battle, draw),
    ...letFall(battle, draw),
    ...letHandsGo(battle),
  ];
  return battle.bursting ? [...beats, ...settleStanding(battle, draw)] : beats;
}

/**
 * Has a creature stop concentrating on what it does, as it may at any time, with all that comes of it (see
 * `settleStanding`): the spell ends so, and takes even those along that would turn on it were its concentration broken.
 */
export function letDown(battle: Battle, caster: Fighter, draw: Draw): Beat[] {
  if (caster.holding === undefined) return [];
  for (const one of battle.fighters.flatMap(allOn)) if (one.held && one.from === caster.id) one.turnsOn = undefined;
  return [...stopHolding(battle, caster), ...settleStanding(battle, draw)];
}
