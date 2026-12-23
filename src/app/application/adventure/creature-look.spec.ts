import { existsSync, readdirSync } from 'node:fs';

import { foeLookOf, lookOf, rewornOf, type Worn } from '@axe/application/adventure/creature-look';
import { BUNDLED_PIECE_MODELS } from '@axe/core/storage/bundled-models';
import { CREATURE_COIN_URLS, creatureCoinUrl } from '@axe/domain/media/creature-coins';
import { ADVENTURER_ROLES, adventurerOf } from '@axe/domain/rules5e/adventurers';
import { type Creature, RULES_EDITIONS } from '@axe/domain/rules5e/rules-data';
import { turnedThingsFor } from '@axe/domain/rules5e/turned-things';
import { rulesShelf } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const FOES = 'src/assets/images/foes';
/** The pictures no creature is drawn as any more, kept for the rooms saved while one was. */
const KEPT = ['druid.webp'];

describe('lookOf', () => {
  const monsters = RULES_EDITIONS.flatMap((edition) => rulesShelf(edition).monsters);
  const adventurers = ADVENTURER_ROLES.map((role) => adventurerOf(role, 1, '5.2.1'));
  const looks = [...monsters, ...adventurers].map((one) => ({ id: one.id, look: lookOf(one) }));

  it('has a picture for every monster of both editions and for every adventurer', () => {
    const missing = looks.filter(({ look }) => !existsSync(look.url.replace('./', 'src/')));
    expect(missing.map(({ id }) => id)).toEqual([]);
  });

  it('bundles no picture that nothing is drawn as', () => {
    const used = new Set(looks.map(({ look }) => look.url.split('/').pop()));
    expect(readdirSync(FOES).filter((name) => !used.has(name))).toEqual(KEPT);
  });

  it('draws a creature as a figure of its own kind, and one without any by a picture of it', () => {
    const { monster } = rulesShelf('5.2.1');
    expect(lookOf(monster('goblin-boss')).model).toBe('goblin');
    expect(lookOf(monster('hobgoblin-captain')).model).toBeUndefined();
    expect(lookOf(monster('skeleton'))).toEqual({ url: './assets/images/foes/skeleton.webp' });
    expect(adventurers.map((one) => lookOf(one).model)).toEqual([
      'knight',
      'warrior',
      'thief',
      'wizard',
      ...ADVENTURER_ROLES.slice(4),
    ]);
  });

  it('draws a thing somebody has been turned into as something made of the same, and never as a coin', () => {
    const things = turnedThingsFor('large');
    const urls = things.map((one) => foeLookOf(one, 'coins').url);
    expect(urls.filter((url) => !existsSync(url.replace('./', 'src/')))).toEqual([]);
    expect(new Set(urls).size).toBe(7);
    expect(lookOf({ id: 'thing-small-wood' })).toEqual({ url: './assets/images/model-pictures/prop_crate.icon.webp' });
  });

  it('draws one that goes by another name in the other edition as the same', () => {
    const [older, newer] = ['5.1', '5.2.1'] as const;
    const pairs = [
      ['tough', 'thug'],
      ['bugbear-warrior', 'bugbear'],
      ['swarm-of-piranhas', 'swarm-of-quippers'],
    ];
    for (const [now, before] of pairs)
      expect(lookOf(rulesShelf(newer).monster(now))).toEqual(lookOf(rulesShelf(older).monster(before)));
  });
});

describe('the look of the foes of an adventure', () => {
  const { monster } = rulesShelf('5.2.1');
  const goblin = monster('goblin-boss');
  const skeleton = monster('skeleton');
  const own = (one: Creature): Worn => {
    const { url, model } = lookOf(one);
    return { picture: url, model: model ? BUNDLED_PIECE_MODELS[model] : '' };
  };
  const coin = (one: Creature): Worn => ({ picture: creatureCoinUrl(one.type), model: '' });

  it('has the coin of every kind bundled', () => {
    const missing = Object.values(CREATURE_COIN_URLS).filter((url) => !existsSync(`src/${url}`));
    expect(missing).toEqual([]);
  });

  it('draws a foe as the coin of its kind, with no model, where the run draws its foes so', () => {
    expect(foeLookOf(skeleton, 'coins')).toEqual({ url: 'assets/images/creatures/undead.webp' });
    expect(foeLookOf(goblin, 'coins')).toEqual({ url: 'assets/images/creatures/fey.webp' });
    expect(foeLookOf(goblin, 'pictures')).toEqual(lookOf(goblin));
  });

  it('dresses a foe the run made from the creature it is to the coin of its kind, and back', () => {
    expect(rewornOf(own(goblin), goblin, 'coins')).toEqual(coin(goblin));
    expect(rewornOf(coin(goblin), goblin, 'pictures')).toEqual(own(goblin));
    expect(rewornOf(own(skeleton), skeleton, 'coins')).toEqual(coin(skeleton));
  });

  it('leaves a foe that is drawn as the run draws it already', () => {
    expect(rewornOf(own(goblin), goblin, 'pictures')).toBeNull();
    expect(rewornOf(coin(skeleton), skeleton, 'coins')).toBeNull();
  });

  it('leaves a foe somebody gave a picture or a model of their own', () => {
    expect(rewornOf({ picture: 'a picture of mine', model: '' }, skeleton, 'coins')).toBeNull();
    expect(rewornOf({ picture: own(goblin).picture, model: 'a model of mine' }, goblin, 'coins')).toBeNull();
    expect(rewornOf({ picture: coin(goblin).picture, model: 'a model of mine' }, goblin, 'pictures')).toBeNull();
  });
});
