import type { Fighter } from '@axe/domain/rules5e/battle';
import { haunt } from '@axe/domain/rules5e/demon-possession';
import { tollOfRest } from '@axe/domain/rules5e/rest-toll';
import { feverOn } from '@axe/domain/rules5e/sicknesses';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

describe('the toll of a long rest', () => {
  it('goes by all that ails somebody: what wastes it, its sicknesses, and what is in it', () => {
    const battle = battleOf([['me', dummy({ hp: 40, type: 'humanoid' }), 1, 1]], { edition: '5.2.1' });
    battle.turn = '';
    const me: Fighter = fighterIn(battle, 'me');
    haunt(battle, me, rolls([1, 20]));
    me.effects.push(...feverOn('me', '5.2.1'));
    const saves = tollOfRest(battle, me, rolls([20, 20], [20, 20])).filter(({ is }) => is === 'save');

    expect(saves.map((beat) => 'name' in beat && beat.name)).toEqual(['Cackle Fever', 'Demonic Possession']);
  });
});
