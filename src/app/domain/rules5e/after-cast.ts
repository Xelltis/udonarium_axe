import { decide, decides, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { foesOf, isUp } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import type { SpellCast } from '@axe/domain/rules5e/blows';
import { grant, heal, kindsOf } from '@axe/domain/rules5e/harm';
import type { CastGain, CreatureAction, DamageKind } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { rollDie } from '@axe/domain/rules5e/rules-dice';
import { usesLeftOf } from '@axe/domain/rules5e/stores';

/** The hit points one gives back to itself by a spell that heals another, besides as many as the level of it. */
const HEALER_REGAINS = 2;

/** What casting a spell does besides by the features of whoever cast it, all that comes of the spell being done. */
export function afterCast(battle: Battle, caster: Fighter, cast: SpellCast, came: readonly Beat[], draw: Draw): Beat[] {
  if (cast.spell.notSpell) return [];
  return (caster.creature.traits ?? []).flatMap(({ name, onCast }) =>
    onCast ? gainOf(battle, caster, cast, came, { name, gain: onCast }, draw) : []
  );
}

/**
 * What a caster lets itself have as it casts a spell that deals damage of some kinds, for a use of what its feature
 * counts that by (see `CastGain`), before any of the spell is done: by itself only against one that deals as much.
 */
export function asCast(
  battle: Battle,
  caster: Fighter,
  { spell, level }: SpellCast,
  kinds: readonly DamageKind[],
  draw: Draw
): Beat[] {
  if (spell.notSpell) return [];
  return (caster.creature.traits ?? []).flatMap(({ name, onCast }) => {
    if (onCast?.by !== 'deals' || !kinds.includes(onCast.kind)) return [];
    const { kind, pool, gives } = onCast;
    const left = usesLeftOf(caster, pool);
    if (left < 1 || caster.effects.some((one) => one.name === name && one.from === caster.id)) return [];
    const about = { is: 'casts' as const, who: caster.id, name: spell.name, level };
    const meets = (): boolean => foesOf(battle, caster).some((foe) => dealsKind(battle, foe, kind));
    if (!decides(battle, caster, about, { id: name, name, left }, meets)) return [];
    caster.used[pool] = (caster.used[pool] ?? 0) + 1;
    return grant(battle, caster, gives, { name, by: caster.id }, draw);
  });
}

/** Whether a creature deals damage of a kind by anything it does. */
function dealsKind(battle: Battle, { creature }: Fighter, kind: DamageKind): boolean {
  const does = (one: CreatureAction): boolean => {
    if (one.kind === 'attack') return kindsOf(one.hit).includes(kind) || kindsOf(one.then?.fail).includes(kind);
    if (one.kind === 'save') return kindsOf(one.fail).includes(kind);
    if (one.kind !== 'spells') return false;
    return one.spells.some(({ spell }) => {
      const { hit, fail } = battle.spellOf(spell) ?? {};
      return kindsOf(hit ?? fail).includes(kind);
    });
  };
  return [...(creature.actions ?? []), ...(creature.bonus ?? []), ...(creature.legendary ?? [])].some(does);
}

function gainOf(
  battle: Battle,
  caster: Fighter,
  { spell, slot, level, known }: SpellCast,
  came: readonly Beat[],
  { name, gain }: { name: string; gain: CastGain },
  draw: Draw
): Beat[] {
  switch (gain.by) {
    case 'healing': {
      const counted = gain.counts === 'slot' ? (slot ?? 0) : level;
      const heals = came.some((one) => one.is === 'heal' && one.who !== caster.id && one.amount > 0);
      return heals && counted > 0 ? heal(battle, caster, HEALER_REGAINS + counted, name, caster.id) : [];
    }
    case 'spell':
      return gain.spell === spell.id ? grant(battle, caster, gain.gives, { name, by: caster.id }, draw) : [];
    case 'cantrip': {
      const hurts = came.some((one) => one.is === 'hurt' && one.by === caster.id && one.amount > 0);
      if (spell.level > 0 || known.of !== gain.of || !hurts) return [];
      const whom = whoTakes(battle, caster, name, gain.tempHp, gain.within);
      return whom ? grant(battle, whom, { tempHp: `${gain.tempHp}` }, { name, by: caster.id }, draw) : [];
    }
    case 'slot': {
      if (!slot || slot > gain.upTo || rollDie(gain.die, draw) !== slot) return [];
      caster.used[`slot:${slot}`] = (caster.used[`slot:${slot}`] ?? 0) - 1;
      return [{ is: 'regains', who: caster.id, name, slot }];
    }
    case 'deals':
      return [];
  }
}

/**
 * Who is given the temporary hit points a feature lets a caster give one creature near it, itself or another: by itself
 * the worst off of its side whom they would do any good.
 */
function whoTakes(battle: Battle, caster: Fighter, name: string, amount: number, feet: number): Fighter | undefined {
  const near = battle.fighters.filter(
    (one) => one.side === caster.side && isUp(one) && !one.gone && feetBetween(battle.ground.grid, caster, one) <= feet
  );
  const itself = (): string => {
    const [worst] = near.filter(({ tempHp }) => tempHp < amount).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
    return worst?.id ?? PASS;
  };
  const options = near.map(({ id, creature }) => ({ id, name: creature.name, who: id }));
  const picked = decide(battle, caster, { is: 'gives', who: caster.id, name }, options, itself);
  return near.find(({ id }) => id === picked);
}
