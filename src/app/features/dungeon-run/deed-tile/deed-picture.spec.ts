import { readdirSync } from 'node:fs';
import { join } from 'node:path';

import { TOUCHED_KINDS } from '@axe/domain/adventure/run-things';
import { ADVENTURER_ROLES, adventurerOf, MOST_LEVEL } from '@axe/domain/rules5e/adventurers';
import { RARITIES } from '@axe/domain/rules5e/gear-kit';
import { type HandUse, handUsesOf } from '@axe/domain/rules5e/hand';
import { CALLING_GEAR } from '@axe/domain/rules5e/magic-called';
import { potionsOf } from '@axe/domain/rules5e/magic-items';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { SNARE_KINDS } from '@axe/domain/rules5e/snares';
import {
  deedPicture,
  deedSlugOf,
  exploringPicture,
  isPicturedDeed,
  PICTURED,
  pictureOfUse,
} from '@axe/features/dungeon-run/deed-tile/deed-picture';
import { battleOf, dummy, fighterIn, rulesShelf } from '@axe/testing/rules5e-fights';

const HOME = join(process.cwd(), 'src/assets/images/deeds');
const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
/** The kinds of spell a fight leaves to be told in words, or asks nobody for. */
const UNPICTURED = ['text', 'dispel', 'counter'];

const picturesIn = (folder: string): string[] =>
  readdirSync(join(HOME, folder))
    .filter((file) => file.endsWith('.webp'))
    .map((file) => file.slice(0, -'.webp'.length))
    .sort();
const blow = (name: string, more: Partial<HandUse> = {}): string =>
  pictureOfUse({ key: '', as: 'action', sort: 'blow', name, asks: 'foe', most: 1, times: 1, isReady: true, ...more });

describe('the pictures of what a turn offers', () => {
  it('are there for every weapon and deed told of, and for nothing else', () => {
    expect(picturesIn('weapons')).toEqual([...PICTURED.weapons].sort());
    expect(picturesIn('')).toEqual([...PICTURED.deeds].sort());
  });

  it('are there for all there is to do between fights: for every kind of thing to put a hand to, of trap to see to, and of rest', () => {
    const opened = TOUCHED_KINDS.map((kind) => exploringPicture('open', kind));
    const seenTo = SNARE_KINDS.filter((kind) => kind !== 'keg').map((kind) => exploringPicture('disarm', kind));
    const rests = [exploringPicture('rest', 'short'), exploringPicture('rest', 'long')];
    const wanted = [exploringPicture('ambush'), exploringPicture('descend'), ...opened, ...seenTo, ...rests];
    expect(picturesIn('explore').map((name) => deedPicture(`explore/${name}`))).toEqual([...wanted].sort());
  });

  it('are there for every spell a fight does of either edition, and for every potion', () => {
    const spells = EDITIONS.flatMap((edition) => rulesShelf(edition).spells)
      .filter(({ kind }) => !UNPICTURED.includes(kind))
      .map(({ id }) => id);
    expect(picturesIn('spells')).toEqual([...new Set(spells)].sort());
    const potions = EDITIONS.flatMap((edition) => RARITIES.flatMap((rarity) => potionsOf(rarity, edition)));
    expect(picturesIn('potions')).toEqual([...new Set(potions.map((id) => id.split('/')[0]))].sort());
    expect(picturesIn('items')).toEqual(Object.keys(CALLING_GEAR).sort());
  });

  it('are of the very thing for all an adventurer may do at any level', () => {
    for (const edition of EDITIONS) {
      for (const role of ADVENTURER_ROLES) {
        for (let level = 1; level <= MOST_LEVEL; level++) {
          const battle = battleOf(
            [
              ['me', adventurerOf(role, level, edition), 1, 1],
              ['foe1', dummy(), 2, 1],
            ],
            { edition }
          );
          const pictures = handUsesOf(battle, fighterIn(battle, 'me')).map(pictureOfUse);
          const general = ['deed', 'blow-near', 'blow-far'].map(deedPicture);
          expect(pictures.filter((picture) => general.includes(picture))).toEqual([]);
        }
      }
    }
  });
});

describe('the weapon a blow is taken for', () => {
  it.each([
    ['Longsword', 'longsword'],
    ['ロングソード+1', 'longsword'],
    ['炎の大剣', 'greatsword'],
    ['Off-Hand Dagger', 'dagger'],
    ['ハンドクロスボウ', 'hand-crossbow'],
    ['クロスボウ', 'light-crossbow'],
    ['流星の弓', 'longbow'],
    ['短弓', 'shortbow'],
    ['鬼切りの刀', 'longsword'],
    ['ウォーハンマー（両手）', 'warhammer'],
  ])('is the one whose longest word is in its name: %s', (name, weapon) => {
    expect(blow(name)).toBe(deedPicture(`weapons/${weapon}`));
  });

  it('is none for a name with no such word in it, which shows a blow from near or from afar', () => {
    expect(blow('必殺の一撃')).toBe(deedPicture('blow-near'));
    expect(blow('気弾', { isFar: true })).toBe(deedPicture('blow-far'));
  });
});

describe('the picture of anything else', () => {
  it('is of what a rogue does fast as of what anybody does, and one for all that is not known', () => {
    const deed = (name: string) => blow(name, { sort: 'deed' });
    expect(deed('Cunning Action: Dash')).toBe(deedPicture('dash'));
    expect(deed('Divine Spark (Harm)')).toBe(deedPicture('divine-spark-harm'));
    expect(deed('覚醒')).toBe(deedPicture('deed'));
    expect(deed("Land's Aid")).toBe(deedPicture('lands-aid'));
    expect(blow('wild-shape-0.5', { sort: 'spell' })).toBe(deedPicture('wild-shape'));
    expect(blow('Stunning Strike')).toBe(deedPicture('weapons/unarmed'));
    expect([deedSlugOf('Second Wind'), isPicturedDeed('second-wind'), isPicturedDeed('end')]).toEqual([
      'second-wind',
      true,
      false,
    ]);
  });

  it('is of the spell for a scroll, and of the kind of potion whatever it wards from', () => {
    const item = (name: string, scroll?: string) => blow(name, { sort: 'item', ...(scroll ? { scroll } : {}) });
    expect(item('spell-scroll/fireball', 'fireball')).toBe(deedPicture('spells/fireball'));
    expect(item('potion-of-resistance/fire')).toBe(deedPicture('potions/potion-of-resistance'));
    expect(item('elemental-gem-of-fire')).toBe(deedPicture('potions/elemental-gem-of-fire'));
    expect(blow('staff-of-the-python', { sort: 'spell' })).toBe(deedPicture('items/staff-of-the-python'));
    expect(blow('fireball', { sort: 'spell' })).toBe(deedPicture('spells/fireball'));
  });
});
