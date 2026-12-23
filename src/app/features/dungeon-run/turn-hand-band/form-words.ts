import type { RulesWords } from '@axe/application/adventure/rules-words';
import type { HandUse } from '@axe/domain/rules5e/hand';
import { inOwnShape, isOfShape } from '@axe/domain/rules5e/own-shapes';
import type { Creature } from '@axe/domain/rules5e/rules-data';
import { TRUE_SHAPE } from '@axe/domain/rules5e/rules-data';
import type { SayOfHand } from '@axe/features/dungeon-run/turn-hand-band/hand-tiles';

/** The ways a creature moves, in the order they are told in. */
const GAITS = ['walk', 'fly', 'swim', 'climb', 'burrow'] as const;

/** Whose the hit points of a shape are: its own, temporary ones whoever takes it gains, or none. */
export type FormHp = 'own' | 'temp' | 'none';

/** Whose the hit points of the shape are that a use has whoever it turns take. */
export function hpOfForm({ keepsHp, lendsHp }: HandUse): FormHp {
  return lendsHp ? 'temp' : keepsHp ? 'none' : 'own';
}

/**
 * What the shape of a creature is good for, in a line to choose it by: its name, its armour class, its hit points where
 * whoever takes it has any of those, how it moves, and the blows it strikes.
 */
export function formLine(
  form: Creature,
  hp: FormHp,
  words: RulesWords,
  say: SayOfHand,
  name = words.creature(form)
): string {
  const blows = (form.actions ?? []).flatMap((one) =>
    one.kind === 'attack'
      ? [
          say('form.blow', {
            name: words.action(one.name),
            plus: one.bonus,
            harm: (one.hit?.damage ?? []).map((harm) => words.harm(harm)).join(' + '),
          }),
        ]
      : []
  );
  const told = [
    say('form.ac', { ac: form.ac }),
    ...(hp === 'none' ? [] : [say(hp === 'temp' ? 'form.tempHp' : 'form.hp', { hp: form.hp })]),
    ...GAITS.flatMap((gait) => {
      const feet = Number(form.speed[gait] ?? 0);
      return feet > 0 ? [say(`form.${gait}`, { feet })] : [];
    }),
    ...blows,
  ];
  return say('form.line', { name, what: told.join(say('form.comma')) });
}

/** What a shape of a creature's own is good for, or its true one, in a line to choose it by (see `formLine`). */
export function ownShapeLine(own: Creature, id: string, words: RulesWords, say: SayOfHand): string {
  const shift = id === TRUE_SHAPE ? undefined : id;
  const shape = inOwnShape(own, shift);
  const actions = (shape.actions ?? []).filter((one) => isOfShape(one, shift));
  return formLine({ ...shape, actions }, 'none', words, say, words.way(id));
}
