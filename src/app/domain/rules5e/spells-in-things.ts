import type { Battle, Beat, Fighter, SpellStored } from '@axe/domain/rules5e/battle';
import { fighterOf } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween } from '@axe/domain/rules5e/battle-ground';
import type { SpellCast, Use } from '@axe/domain/rules5e/blows';
import { capturedAs } from '@axe/domain/rules5e/captives';
import { isAtHand } from '@axe/domain/rules5e/grips';
import type { CreatureTrait, Spell, SpellsAction } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/** Something worn that spells are cast into, for its wearer to cast them out of it (see `CreatureTrait.keepsSpells`). */
interface Keeper {
  readonly wearer: Fighter;
  readonly name: string;
  readonly keeps: NonNullable<CreatureTrait['keepsSpells']>;
}

/** What stands between whoever wears such a thing and what that goes by, where a spell is cast into it. */
const OF = '|';

function keepersOn(wearer: Fighter): Keeper[] {
  return (wearer.creature.traits ?? []).flatMap((trait) =>
    trait.keepsSpells && isAtHand(wearer, trait) ? [{ wearer, name: trait.name, keeps: trait.keepsSpells }] : []
  );
}

/** The spells in something somebody wears, in the order they were cast into it. */
export function spellsIn({ stores }: Pick<Fighter, 'stores'>, name: string): readonly SpellStored[] {
  return stores?.[name]?.spells ?? [];
}

function levelsOf(spells: readonly SpellStored[]): number {
  return spells.reduce((sum, { known }) => sum + (known.level ?? 0), 0);
}

function keep(wearer: Fighter, name: string, spells: readonly SpellStored[]): void {
  const { spells: _, ...wait } = wearer.stores?.[name] ?? {};
  wearer.stores = { ...wearer.stores, [name]: { ...wait, ...(spells.length > 0 ? { spells } : {}) } };
  wearer.used[name] = levelsOf(spells);
}

/**
 * The thing a spell of a use may be cast into as its caster touches that: one somebody beside them of their side wears, or
 * they themselves, with room for a spell of that level. By the books one there is no room for is lost; nobody casts
 * that.
 */
export function keeperFor(battle: Battle, caster: Fighter, { cast }: Use): string | undefined {
  if (!cast || cast.level < 1 || cast.spell.level < 1 || cast.scroll) return undefined;
  const near = battle.fighters.filter(
    (one) =>
      one.side === caster.side && !one.dead && !one.gone && feetBetween(battle.ground.grid, caster, one) <= FEET_A_CELL
  );
  const found = near
    .flatMap(keepersOn)
    .find(
      ({ wearer, name, keeps }) =>
        cast.level <= keeps.most && levelsOf(spellsIn(wearer, name)) + cast.level <= keeps.levels
    );
  return found && `${found.wearer.id}${OF}${found.name}`;
}

/** Whose thing a spell is cast into, and what that goes by, where it is one and no guardian. */
export function keeperNamed(into: string): { readonly wearer: string; readonly name: string } | undefined {
  const at = into.indexOf(OF);
  return at < 0 ? undefined : { wearer: into.slice(0, at), name: into.slice(at + 1) };
}

/** Has a spell be in the thing it was cast into, in place of doing anything. */
export function castIntoThing(
  battle: Battle,
  caster: Fighter,
  into: string,
  stored: SpellStored,
  cast: SpellCast
): Beat[] {
  const { wearer: whose = '', name = '' } = keeperNamed(into) ?? {};
  const wearer = fighterOf(battle, whose);
  if (!wearer) return [];
  keep(wearer, name, [...spellsIn(wearer, name), stored]);
  return [
    { is: 'stores', who: caster.id, at: wearer.id, spell: cast.spell.id, level: cast.level, as: 'kept', in: name },
  ];
}

/** What the wearer of such things casts out of them: each spell with what whoever cast it in adds, at no cost of their own. */
export function listsKept(wearer: Fighter): SpellsAction[] {
  return keepersOn(wearer).flatMap(({ name }) =>
    spellsIn(wearer, name).map(({ known, dc, bonus, plus }, nth): SpellsAction => {
      const spell = { ...known, keptIn: { name, nth } };
      return {
        kind: 'spells',
        name,
        text: '',
        without: ['verbal', 'somatic', 'material'],
        dc,
        bonus,
        plus,
        spells: [spell],
      };
    })
  );
}

/** Takes a spell that is cast out of a thing from it. */
export function takeOutOfThing(wearer: Fighter, { name, nth }: { readonly name: string; readonly nth: number }): void {
  keep(
    wearer,
    name,
    spellsIn(wearer, name).filter((_, at) => at !== nth)
  );
}

/** Has somebody be in the thing they were shut in from then on, for whoever has that to let them out again. */
export function capture(holder: Fighter, name: string, one: Fighter): void {
  keep(holder, name, [capturedAs(one.creature.id)]);
}

/** The numbers whoever cast a spell into a thing had, for one it is found with. */
const FOUND_WITH = { dc: 15, bonus: 7, plus: 4 } as const;
/** The callings whose spells a thing may be found with. */
const FOUND_OF: readonly string[] = ['cleric', 'druid', 'wizard'];

/** Some spells of so many levels together that a thing is found with, none of a higher level than it takes. */
export function spellsFound(
  spells: readonly Spell[],
  levels: number,
  most: number,
  draw: Draw
): readonly SpellStored[] {
  const found: SpellStored[] = [];
  for (let left = levels; left > 0;) {
    const those = spells.filter(
      ({ level, cast, kind, classes }) =>
        level >= 1 &&
        level <= Math.min(left, most) &&
        cast === 'action' &&
        kind !== 'text' &&
        kind !== 'works' &&
        classes?.some((one) => FOUND_OF.includes(one))
    );
    if (those.length < 1) break;
    const { id, level } = those[Math.min(those.length - 1, Math.floor(draw() * those.length))];
    found.push({ known: { spell: id, level }, by: '', ...FOUND_WITH });
    left -= level;
  }
  return found;
}
