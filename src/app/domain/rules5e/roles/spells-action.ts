import type { Numbers } from '@axe/domain/rules5e/adventurer-kit';
import { ABILITIES, type SpellKnown, type SpellsAction } from '@axe/domain/rules5e/rules-data';

/**
 * The spells of an adventurer as something it does. One it may cast once without a slot is there twice, once for that and
 * once for its slots, but for one it has no slot for at all.
 */
export function castingOf({ ready, readies, changes = [], slots, mod, skill }: Numbers, ability: number): SpellsAction {
  const bonus = skill + mod[ability];
  return {
    kind: 'spells',
    name: 'Spellcasting',
    text: '',
    ability: ABILITIES[ability],
    dc: 8 + bonus,
    bonus,
    spells: ready.flatMap(
      ({ level, isFree, freeTimes, freeLevel, isOnlyFree, isAtWill, isShort, ...one }): SpellKnown[] => {
        const spell = {
          spell: one.spell,
          ...(one.as ? { as: one.as } : {}),
          ...(one.isSteady ? { steady: true as const } : {}),
          ...(one.of ? { of: one.of } : {}),
          ...(one.by && one.by !== ABILITIES[ability] ? { by: one.by } : {}),
        };
        return [
          ...(isFree
            ? [
                {
                  ...spell,
                  perDay: freeTimes ?? 1,
                  ...(freeLevel === undefined ? {} : { level: freeLevel }),
                  ...(isShort ? { shortRest: true as const } : {}),
                  ...(one.isSure ? { sure: true as const } : {}),
                },
              ]
            : []),
          ...(isAtWill ? [spell] : []),
          ...(isOnlyFree ? [] : [level > 0 ? { ...spell, slot: level } : spell]),
        ];
      }
    ),
    slots: { ...slots },
    ...(readies ? { readies } : {}),
    ...(changes.length > 0 ? { changes } : {}),
  };
}
