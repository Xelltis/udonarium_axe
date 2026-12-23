import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { rollSave } from '@axe/domain/rules5e/battle-rolls';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import { turnWild } from '@axe/domain/rules5e/madness';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/** What a demon without a body having somebody goes by, as the newer book calls that curse of a place. */
export const DEMONIC_POSSESSION = 'Demonic Possession';

/** How hard it is not to be possessed, to have hold of oneself again, and to be rid of the demon after a rest. */
const DC = 15;

function isHeld({ effects }: Fighter): boolean {
  return effects.some(({ name, ails }) => name === DEMONIC_POSSESSION && ails === 'curse');
}

function isTaken({ effects }: Fighter): boolean {
  return effects.some(({ name, wild }) => name === DEMONIC_POSSESSION && wild === true);
}

/** Has a demon try to come into somebody at a place, or of a thing, that is one’s, which a save keeps it from. */
export function haunt(battle: Battle, who: Fighter, draw: Draw): Beat[] {
  if (battle.edition === '5.1' || who.dead || who.gone || isHeld(who)) return [];
  const { beat, made } = rollSave(
    battle,
    who,
    'cha',
    DC,
    { name: DEMONIC_POSSESSION, by: undefined, grave: true },
    draw
  );
  if (made) return [beat];
  const boon = { curedBy: ['dispel-evil-and-good'] };
  who.effects.push({ name: DEMONIC_POSSESSION, from: who.id, until: 'cured', ails: 'curse', boon });
  return [beat, { is: 'boon', who: who.id, name: DEMONIC_POSSESSION, ails: 'curse', on: true }];
}

/** The face of a twenty-sided die somebody rolled, by what it came to and all that was added to it; 0 for no roll. */
function faceIn(beat: Beat, who: string): number {
  if (!('roll' in beat) || !('who' in beat) || beat.who !== who || typeof beat.roll !== 'object') return 0;
  const { total, bonus, faces } = beat.roll;
  return faces.length > 0 ? total - bonus : 0;
}

/**
 * Has the demon take whoever it is in as that one rolls a 1 for an attack, a save or a check: it goes for whoever is
 * nearest from then on, till it has hold of itself again by a save at the end of a later turn of its own.
 */
export function takenBy(battle: Battle, beats: readonly Beat[]): Beat[] {
  if (battle.edition === '5.1') return [];
  return battle.fighters.flatMap((who) => {
    if (who.dead || who.gone || !isHeld(who) || isTaken(who)) return [];
    if (!beats.some((beat) => faceIn(beat, who.id) === 1)) return [];
    return take(battle, who);
  });
}

function take(battle: Battle, who: Fighter): Beat[] {
  const later = battle.turn === who.id ? { later: true as const } : {};
  const save = { ability: 'cha' as const, dc: DC, ...later };
  who.effects.push({ name: DEMONIC_POSSESSION, from: who.id, while: 'ailing', wild: true, save });
  return turnWild(who, DEMONIC_POSSESSION);
}

/** Has somebody a demon is in save to be rid of it as it finishes a long rest. */
export function castOut(battle: Battle, who: Fighter, draw: Draw): Beat[] {
  if (who.dead || !isHeld(who)) return [];
  const { beat, made } = rollSave(
    battle,
    who,
    'cha',
    DC,
    { name: DEMONIC_POSSESSION, by: undefined, grave: true },
    draw
  );
  return made ? [beat, ...dropEffects(who, ({ name }) => name === DEMONIC_POSSESSION)] : [beat];
}
