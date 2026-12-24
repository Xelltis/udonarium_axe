import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { isUp } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { countsAsOneOf } from '@axe/domain/rules5e/kin';
import { ROUNDS_A_DAY } from '@axe/domain/rules5e/rounds';
import type { Spell } from '@axe/domain/rules5e/rules-data';

/** Who answers what a caster asks, where it is no god or power: a beast or a plant beside them, or a corpse. */
export type Informant = 'beast' | 'plant' | 'corpse';

/** How near a beast has to be to be talked to, and how near plants are that have been given a voice, in feet. */
const TALKING_FEET = 60;
const PLANT_FEET = 30;
/** How near a corpse is that is asked, and for how many days it answers nobody again. */
const CORPSE_FEET = 10;
const SILENT_DAYS = 10;

/** Whether a spell asks a corpse. */
export function needsCorpse({ works }: Spell): boolean {
  return works?.does === 'tells' && works.telling.what === 'answers' && works.telling.from === 'corpse';
}

/** The nearest corpse a caster may ask: of no undead, and one that spell has not had speak these ten days. */
export function corpseToAsk({ fighters, about = [], ground }: Battle, caster: Fighter): Fighter | undefined {
  const off = (one: Fighter): number => feetBetween(ground.grid, caster, one);
  return [...fighters, ...about]
    .filter((one) => one.dead && !one.gone && !one.dust && !one.headless && one.creature.type !== 'undead')
    .filter((one) => off(one) <= CORPSE_FEET && !one.effects.some(({ silent }) => silent))
    .sort((a, b) => off(a) - off(b))[0];
}

/** Has the corpse a spell had speak answer nobody again for ten days. */
export function noteAsked(battle: Battle, caster: Fighter, spell: string): void {
  corpseToAsk(battle, caster)?.effects.push({
    name: spell,
    from: caster.id,
    turns: SILENT_DAYS * ROUNDS_A_DAY,
    silent: true,
  });
}

/** Whether there is anybody of a sort about a caster to answer what they ask. */
export function hasInformant(battle: Battle, caster: Fighter, from: Informant): boolean {
  const { fighters, about = [], ground, floor } = battle;
  if (from === 'corpse') return corpseToAsk(battle, caster) !== undefined;
  const isNear = (one: Fighter, feet: number): boolean => feetBetween(ground.grid, caster, one) <= feet;
  const kind = from === 'beast' ? 'beast' : 'plant';
  const feet = from === 'beast' ? TALKING_FEET : PLANT_FEET;
  const speaks = [...fighters, ...about].some(
    (one) => one !== caster && isUp(one) && isNear(one, feet) && countsAsOneOf(one.creature, [kind])
  );
  const { trees = [] } = ground;
  const hasTree = trees.some((tree) => feetBetween(ground.grid, caster, tree) <= PLANT_FEET);
  return speaks || (from === 'plant' && (hasTree || floor?.natural === true));
}
