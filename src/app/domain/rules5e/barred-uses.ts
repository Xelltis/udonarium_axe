import { isOutOfShot } from '@axe/domain/rules5e/ammo';
import type { Battle, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { boonsOf } from '@axe/domain/rules5e/battle';
import type { Footing } from '@axe/domain/rules5e/battle-ground';
import { isBesideTheFrenzy } from '@axe/domain/rules5e/berserk';
import type { Use } from '@axe/domain/rules5e/blows';
import { calledStill } from '@axe/domain/rules5e/called-out-of';
import { isCloud, turnsForm } from '@axe/domain/rules5e/cloud-forms';
import { isInCompany } from '@axe/domain/rules5e/company';
import { attacksLeftOf, isHeldBack } from '@axe/domain/rules5e/conditions';
import { isLostWith } from '@axe/domain/rules5e/dropped-weapons';
import { edgesToEat } from '@axe/domain/rules5e/dug-ways';
import { holdsAnybody } from '@axe/domain/rules5e/fit-for';
import { hasNoHandsFor, isHanded } from '@axe/domain/rules5e/grappling';
import { plansToUse } from '@axe/domain/rules5e/hands-to-cast';
import { isHushedAt } from '@axe/domain/rules5e/hushed';
import { filledBy, isAttackAction } from '@axe/domain/rules5e/imbued';
import { hasWater, isUnderwater } from '@axe/domain/rules5e/immersion';
import { isInWildShape } from '@axe/domain/rules5e/kept-in-change';
import { isInBrightLight } from '@axe/domain/rules5e/light-sources';
import { magicItemOf } from '@axe/domain/rules5e/magic-items';
import { isStillLoading } from '@axe/domain/rules5e/noting-blows';
import { isIdleShape } from '@axe/domain/rules5e/own-shapes';
import { rageOn } from '@axe/domain/rules5e/raging';
import type { CreatureAction, Spell, SpellKind, SpellPart } from '@axe/domain/rules5e/rules-data';
import { worksByMagic } from '@axe/domain/rules5e/stilled-magic';
import { isRooted } from '@axe/domain/rules5e/swallowing';
import { stillerAt } from '@axe/domain/rules5e/wards';
import { isWishedOf } from '@axe/domain/rules5e/wishing';
import { hasGearAtHand } from '@axe/domain/rules5e/worn-in-shape';

/**
 * Whether a fighter is kept from a use as it stands: from casting a spell, where something on it lets it cast none, or
 * none that takes words, as that one does; from activating a magic item, where something on it lets it activate none,
 * as by the older rules; and from the Magic action, where something on it lets it take none, as by the newer, or where
 * the action it has left is the one Action Surge gave it, which by the newer rules is no Magic action. Whatever it may
 * do only one of on its turns keeps it from its action or its bonus action besides (see `isHeldBack`), but for what is
 * free; what lets it make one attack alone keeps it from any attack once it has made one in its turn (see
 * `attacksLeftOf`), or from the several attacks of the Attack action (see `OneAttack`). A weapon pulled out of its
 * hands keeps it from the blows struck with that weapon until it picks it up again (see `isLostWith`), whom it holds by
 * hand from those it has no hand left for, and from spells and from what is held where it has none for them (see
 * `planToUse`), a weapon it has nothing left to shoot with from blows with that (see `isOutOfShot`), one that takes a
 * while to load from another shot with the same action (see `isStillLoading`), somebody in its grip from what it does
 * with nobody there (see `ActionBase.emptyHanded`), being out of the company something takes from that (see
 * `ActionBase.amid`), nobody there to wish for anything from granting wishes (see `isWishedOf`), being out of the water from what is done under it, nothing beside
 * it to eat through from that (see `edgesToEat`), being where nobody teleports from that (see `isRooted`), being where
 * all magic is stilled from whatever works by magic (see `worksByMagic`), a rage from another, and what it did as part
 * of the Attack action from any action but that (see `TurnSpent.pledged`), the shape it is in from what is no use of it
 * in that (see `isNoUseInShape`), and despair from anything harmful (see `BoonGiven.harmless`).
 */
export function isBarred(battle: Battle, fighter: Fighter, use: Use): boolean {
  return barsOn(battle, fighter)(use);
}

/**
 * What tells of any use whether a fighter is kept from it (see {@link isBarred}), with how the fighter stands looked at
 * but once for all of them: as long as neither it nor the battle is any different.
 */
export function barsOn(battle: Battle, fighter: Fighter): (use: Use) => boolean {
  if (isIdleShape(fighter)) return ({ action }) => action.kind !== 'changes';
  const { form, spent, stilled } = fighter;
  const boons = boonsOf(fighter);
  const isHeld = { action: isHeldBack(fighter, 'action'), bonus: isHeldBack(fighter, 'bonus') };
  const isPledged = spent.pledged === true && !spent.action;
  const isWisp = isCloud(fighter);
  const hushes = boons.filter(({ noSpells }) => noSpells);
  const isDumb = fighter.creature.mute === true || hushes.some(({ noSpells }) => noSpells === 'verbal');
  const isHeldToOne = boons.some(({ oneAttack }) => oneAttack === 'attackAction');
  const isBodiless = boons.some(({ bodiless }) => bodiless);
  const isHarmless = boons.some(({ harmless }) => harmless);
  const isShutToItems = boons.some(({ noMagic }) => noMagic === 'items');
  const isSurged = spent.surged === true && battle.edition === '5.2.1';
  const isShutToMagic = isSurged || boons.some(({ noMagic }) => noMagic === 'actions');
  const planFor = plansToUse(battle, fighter);
  const barred = new Map<CreatureAction, boolean>();
  const isKeptFrom = (action: CreatureAction): boolean => {
    let known = barred.get(action);
    if (known === undefined) barred.set(action, (known = isUnfitFor(battle, fighter, action)));
    return known;
  };
  let attacks: number | undefined;
  return (use) => {
    const { action, as, cast } = use;
    if ((as === 'action' || as === 'bonus') && !action.free && isHeld[as]) return true;
    if (as === 'action' && !action.free && isBesideTheFrenzy(battle, fighter, action)) return true;
    if (isPledged && as === 'action' && (cast !== undefined || !isAttackAction(action))) return true;
    if (isKeptFrom(action)) return true;
    if (use.pending && isStillLoading(fighter, action)) return true;
    if (planFor(use) === null) return true;
    if (form && (isNoUseInShape(battle, fighter, use) || isNoUseTurned(battle, fighter, use))) return true;
    if (cast?.known.unlit && isInBrightLight(battle, fighter)) return true;
    if ((cast?.spell.underwater || action.underwater) && !isUnderwater(battle, fighter)) return true;
    if (cast?.spell.tide && !use.standing && !hasWater(battle.ground)) return true;
    if (stilled && worksByMagic(use)) return true;
    if (teleports(use) && isRooted(fighter)) return true;
    if (makesAttack(use) && (attacks ??= attacksLeftOf(battle, fighter)) <= 0) return true;
    if (isHeldToOne && action.kind === 'multi' && action.attackAction) return true;
    if (hushes.length > 0 && castsASpell(use) && hushes.some(({ noSpells }) => noSpells === true || takesWords(use)))
      return true;
    if (isDumb && speaksCommand(battle, use)) return true;
    if (isBodiless && takesABody(use)) return true;
    if (isWisp && !turnsForm(action, fighter)) return true;
    if (cast?.spell.on === 'self' && cast.spell.imbues && filledBy(battle, fighter, cast.spell).length < 1) return true;
    if (isShutToItems && activatesItem(use)) return true;
    if (isHarmless && isHarmful(use)) return true;
    return isShutToMagic && isMagicAction(use);
  };
}

/**
 * Whether a fighter is kept from something it can do by what that is alone, whatever spell is cast by it: by a weapon it
 * has not, or cannot strike with, by somebody in its grip, by the company it is in or has not, by nobody wishing for
 * anything, by nothing there to eat through, or by a rage (see {@link isBarred}).
 */
function isUnfitFor(battle: Battle, fighter: Fighter, action: CreatureAction): boolean {
  if (action.emptyHanded && holdsAnybody(battle, fighter)) return true;
  if (action.amid && !isInCompany(battle, fighter, action.amid)) return true;
  if (action.whileCalled !== undefined && calledStill(battle, fighter, action.whileCalled).length < 1) return true;
  switch (action.kind) {
    case 'attack':
      if (isLostWith(battle, fighter, action) || hasNoHandsFor(battle, fighter, action)) return true;
      return isOutOfShot(battle, fighter, action, action.to === 'ranged');
    case 'multi':
      return isLostWith(battle, fighter, action);
    case 'spells':
      return action.behalf === true && !isWishedOf(battle, fighter);
    case 'gnaws':
      return edgesToEat(battle, fighter, action).length < 1;
    case 'gives':
      return action.gives?.rage !== undefined && rageOn(fighter) !== undefined;
    default:
      return false;
  }
}

/** The kinds of spells that do nothing but harm to those they are cast at. */
const HARMING: readonly SpellKind[] = ['attack', 'save', 'darts', 'mark', 'sleep', 'word', 'crush', 'haul'];

/**
 * Whether a use does harm to those it is done to, besides an attack: something asks a save of them, or a spell strikes
 * them, leaves something on them, or lays an area or a wall that harms them, and does not let them welcome it.
 */
function isHarmful({ action, cast }: Use): boolean {
  if (!cast) return action.kind === 'save';
  const { kind, welcome, hit, fail, both, stays } = cast.spell;
  return !welcome && (HARMING.includes(kind) || [hit, fail, both, stays?.fail].some((one) => one !== undefined));
}

/**
 * Whether a use is one nobody does at a place for what the spells left make of it there: a spell that takes words, or by
 * the older rules what a word of command sets off, where no sound is made, and what works by magic where all of that is stilled.
 */
export function isShutAt(battle: Battle, spot: Footing, use: Use): boolean {
  if (worksByMagic(use) && stillerAt(battle, spot)) return true;
  if (speaksCommand(battle, use) && isHushedAt(battle, spot)) return true;
  return castsASpell(use) && takesWords(use) && isHushedAt(battle, spot);
}

/**
 * Works something out as though what keeps a fighter from casting where it is, and nowhere else, were not on it, for
 * what it could do once it is out of there.
 */
export function asIfOutside<T>(fighter: Fighter, work: () => T): T {
  const { effects, stilled } = fighter;
  const isOfPlace = ({ until, boon }: EffectOn): boolean => until === 'leaves' && boon?.noSpells !== undefined;
  if (!stilled && !effects.some(isOfPlace)) return work();
  fighter.effects = effects.filter((one) => !isOfPlace(one));
  fighter.stilled = undefined;
  const worked = work();
  fighter.effects = effects;
  fighter.stilled = stilled;
  return worked;
}

/**
 * Whether a use casts the spell it carries now: not what a spell cast before and still in the air does again, nor
 * pointing those a spell cast before compels (see `BoonGiven.compelled`).
 */
export function castsNow({ action, cast, standing }: Use): boolean {
  return cast !== undefined && !standing && action.kind !== 'steer';
}

/**
 * Whether a use is none to one in a shape that lets it keep what it has learnt: whatever it has about it, unless the
 * shape wears that, which takes hands (see `hasGearAtHand`); and spells, unless its features let it cast them so. By the
 * newer rules it casts any but those with a material component that has a cost or is consumed then, and by the older
 * those of a druid alone, and none that takes any material component it cannot go without.
 */
function isNoUseInShape({ edition }: Battle, fighter: Fighter, use: Use): boolean {
  if (!isInWildShape(fighter)) return false;
  if (use.action.pouch || use.action.gear !== undefined) return !hasGearAtHand(fighter);
  if (!castsASpell(use) || !use.cast) return false;
  const { spell, known } = use.cast;
  if (!fighter.creature.traits?.some(({ does }) => does === 'beastSpells') || spell.material === 'costly') return true;
  return edition === '5.1' && (known.of !== 'druid' || (spell.material === 'free' && !goesWithout(use, 'material')));
}

/**
 * Whether a use is none to one something turned into a shape: whatever it had about it, where that has gone into the
 * shape (see `hasGearAtHand`), and a spell that takes any of that; any spell, where it may cast none; and, for one that
 * keeps all its features, a spell that takes words where the shape has no speech, or gestures where it has no hands.
 */
function isNoUseTurned({ edition }: Battle, fighter: Fighter, use: Use): boolean {
  const { form, creature } = fighter;
  if (!form || isInWildShape(fighter)) return false;
  const isBare = !hasGearAtHand(fighter);
  if ((use.action.pouch || use.action.gear !== undefined) && isBare) return true;
  if (!castsASpell(use)) return false;
  if (form.gear && isBare && matterOf(use)) return true;
  if (form.mute || form.keeps !== 'features') return form.mute === true;
  return (creature.mute === true && takesWords(use)) || (!isHanded(creature, edition) && takesGestures(use));
}

/** Whether a use takes a word spoken aloud for the thing it is done with to work (see `ActionBase.spoken`). */
function speaksCommand({ edition }: Battle, { action }: Use): boolean {
  return edition === '5.1' && action.spoken === true;
}

/** Whether a use has whoever does it teleport. */
function teleports({ action, cast }: Use): boolean {
  return cast ? cast.spell.kind === 'step' : action.kind === 'step' && action.on !== 'others';
}

/** Whether a use takes a body to do it with, or a voice: striking, casting, and handling anything. */
function takesABody(use: Use): boolean {
  const { action } = use;
  const isOfGear = action.gear !== undefined || action.kind === 'gear';
  const isHandled = (action.kind === 'heal' && action.eats === true) || isOfGear || activatesItem(use);
  return makesAttack(use) || action.kind === 'multi' || use.cast !== undefined || isHandled;
}

/**
 * Whether a use makes an attack: a blow, what takes the place of one, as a grapple, a shove and a flask thrown do, or a
 * spell that makes one.
 */
export function makesAttack({ action, cast }: Use): boolean {
  if (action.replacesAttack) return true;
  return action.kind === 'attack' || action.anybodys === true || cast?.spell.kind === 'attack';
}

/**
 * Whether a use casts a spell: not what is no spell (see `Spell.notSpell`), nor what a spell cast before does (see
 * `castsNow`), nor what a thing taken out of the pouch does as a spell would, a scroll read being the one that casts.
 */
function castsASpell(use: Use): boolean {
  const { action, cast } = use;
  if (!cast || cast.spell.notSpell || !castsNow(use)) return false;
  return !action.pouch || magicItemOf(action.name)?.sort === 'scroll';
}

/**
 * Whether a spell is cast by a use without the words or the gestures it takes: by one who casts it without them (see
 * `SpellsAction.without`), or out of a magic item, which provides all it takes unless it is a scroll to be read.
 */
export function goesWithout({ action }: Use, part: SpellPart): boolean {
  const item = magicItemOf(action.name);
  return (
    (item !== null && item.sort !== 'scroll') || (action.kind === 'spells' && action.without?.includes(part) === true)
  );
}

/** Whether a use casts a spell with words, a verbal component. */
export function takesWords(use: Use): boolean {
  return use.cast !== undefined && use.cast.spell.wordless !== true && !goesWithout(use, 'verbal');
}

/** Whether a use casts a spell with gestures, a somatic component, for which it takes a free hand. */
export function takesGestures(use: Use): boolean {
  return use.cast?.spell.somatic === true && castsASpell(use) && !goesWithout(use, 'somatic');
}

/**
 * The material component a use takes to cast its spell, for which it takes a hand too, or nothing where it takes none: a
 * scroll takes none of its reader.
 */
export function matterOf(use: Use): Spell['material'] {
  const matter = use.cast?.spell.material;
  if (matter === undefined || !castsASpell(use) || goesWithout(use, 'material')) return undefined;
  return magicItemOf(use.action.name)?.sort === 'scroll' ? undefined : matter;
}

/**
 * Whether a use activates a magic item: one taken out of the pouch, worn or held that the action of the use goes by
 * the name of, or one whose working the spell of the use is (see `Spell.item`); but not one struck with as one of the
 * attacks of the Attack action (see `AttackAction.ofAttack`).
 */
function activatesItem({ action, cast }: Use): boolean {
  if (action.kind === 'attack' && action.ofAttack) return false;
  return magicItemOf(action.name) !== null || cast?.spell.item === true;
}

/**
 * Whether a use takes the Magic action, as the newer rules have it: an action that casts a spell or does what one
 * kept up does, activates a magic item, or is of a feature that says it takes it (see `ActionBase.magic`).
 */
export function isMagicAction(use: Use): boolean {
  return use.as === 'action' && (use.cast !== undefined || activatesItem(use) || use.action.magic === true);
}
