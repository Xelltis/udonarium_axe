import type { Battle, Beat, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import type { BattleGround } from '@axe/domain/rules5e/battle-ground';
import type { Clime, Weather } from '@axe/domain/rules5e/climate';
import { type Draw, rollDie } from '@axe/domain/rules5e/rules-dice';

/** The three things of the weather a spell takes hold of, each by the stages the books have of it. */
export const SKY_SIDES = ['falls', 'heat', 'wind'] as const;
export type SkySide = (typeof SKY_SIDES)[number];
export type SkyStages = Readonly<Record<SkySide, number>>;

/** How many stages there are of each: from clear to a downpour, from unbearable heat to arctic cold, from calm to storm. */
const LAST: SkyStages = { falls: 5, heat: 6, wind: 5 };
/** The stage from which on what falls is as hard on those in it as the rules have it, and a wind is a strong one. */
const POURS = 5;
const BLOWS = 3;
/** The stages at which it is as hot, or as cold, as is hard on anybody. */
const BAKES = 1;
const FREEZES = 6;
/** The stages both of which make a storm of it that spells of lightning gain by. */
const STORMS: Pick<SkyStages, 'falls' | 'wind'> = { falls: 4, wind: 4 };
/** Below this what falls does so as snow. */
const SNOWS = 5;

/** What the weather is of itself, by the stages the books have of it. */
function stagesOf({ weather }: Pick<BattleGround, 'weather'>, clime: Clime | undefined): SkyStages {
  return {
    falls: weather?.falls ? LAST.falls : 1,
    heat: clime?.heat ? BAKES : clime?.cold || weather?.falls === 'snow' ? FREEZES : 3,
    wind: weather?.wind ? BLOWS : 1,
  };
}

/** What a spell left has hold of the weather by, where one does. */
function skyHeld(standing: readonly StandingSpell[]): SkyStages | undefined {
  return standing.find(({ sky }) => sky !== undefined)?.sky;
}

/**
 * Has a caster change one thing of the weather by a stage, the one or the other way, as they take hold of it or once
 * what they changed before has come about; and tells in how many minutes that comes about.
 */
export function changeSky(
  battle: Battle,
  caster: Fighter,
  spell: string,
  left: StandingSpell,
  { side, by }: { readonly side: SkySide; readonly by: 1 | -1 },
  draw: Draw
): Beat[] {
  const { standing, ground, clime } = battle;
  const now = skyHeld(standing) ?? stagesOf(ground, clime);
  const stage = Math.min(LAST[side], Math.max(1, now[side] + by));
  battle.standing = standing.filter((one) => one.from !== caster.id || one.spell !== spell);
  battle.standing.push({ ...left, sky: { ...now, [side]: stage } });
  const minutes = rollDie(4, draw) * 10;
  return [{ is: 'works', who: caster.id, name: spell, wrought: { is: 'weather', side, stage, minutes } }];
}

/** The ground and what the place is like with the weather a spell holds over them, where one does. */
export function underSkyHeld(
  standing: readonly StandingSpell[],
  ground: BattleGround,
  clime: Clime | undefined
): { readonly ground: BattleGround; readonly clime: Clime | undefined } {
  const sky = ground.outdoors ? skyHeld(standing) : undefined;
  if (!sky) return { ground, clime };
  const { weather: _, stormy: __, ...bare } = ground;
  const weather: Weather = {
    ...(sky.falls >= POURS ? { falls: sky.heat >= SNOWS ? 'snow' : 'rain' } : {}),
    ...(sky.wind >= BLOWS ? { wind: true } : {}),
  };
  const isStorm = sky.falls >= STORMS.falls && sky.wind >= STORMS.wind;
  const { cold: _cold, heat: _heat, ...place } = clime ?? {};
  const now: Clime = {
    ...place,
    ...(sky.heat <= BAKES ? { heat: true } : {}),
    ...(sky.heat >= FREEZES ? { cold: true } : {}),
  };
  return {
    ground: { ...bare, ...(Object.keys(weather).length > 0 ? { weather } : {}), ...(isStorm ? { stormy: true } : {}) },
    clime: Object.keys(now).length > 0 ? now : undefined,
  };
}
