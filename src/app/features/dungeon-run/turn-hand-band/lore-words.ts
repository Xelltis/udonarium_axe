import type { RulesWords } from '@axe/application/adventure/rules-words';
import type { Lore } from '@axe/domain/rules5e/hunters-lore';
import { DAMAGE_KINDS } from '@axe/domain/rules5e/rules-data';
import type { SayOfHand } from '@axe/features/dungeon-run/turn-hand-band/hand-tiles';

/** What a ranger knows of whoever is under its mark in a line: what they are immune to, resist, and take worst. */
export function loreLine(lore: Lore, words: RulesWords, say: SayOfHand): string {
  const kinds = (list: Lore['resists']): string[] =>
    list.length >= DAMAGE_KINDS.length
      ? [say('lore.all')]
      : list.map((one) => (one === 'nonmagical' ? say('lore.nonmagical') : words.damage(one)));
  const { weakTo } = lore;
  const weak = weakTo
    ? [say(`lore.${weakTo.wielded}`, { kind: words.damage(weakTo.type), spell: words.spell('bless') })]
    : [];
  const parts: readonly (readonly [string, readonly string[]])[] = [
    ['immune', [...kinds(lore.immune), ...lore.proof.map((one) => words.condition(one))]],
    [
      'resists',
      [...kinds(lore.resists), ...lore.withstands.map((one) => say('lore.butMagic', { kind: words.damage(one) }))],
    ],
    ['vulnerable', [...kinds(lore.vulnerable), ...weak]],
  ];
  const told = parts.flatMap(([key, list]) =>
    list.length > 0 ? [say(`lore.${key}`, { what: list.join(say('lore.comma')) })] : []
  );
  return told.length > 0 ? told.join(say('lore.gap')) : say('lore.none');
}
