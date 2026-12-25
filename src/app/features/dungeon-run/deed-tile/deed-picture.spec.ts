import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { TOUCHED_KINDS } from '@axe/domain/adventure/run-things';
import { ADVENTURER_ROLES, adventurerOf, MOST_LEVEL } from '@axe/domain/rules5e/adventurers';
import { ownBlowsOf, RARITIES } from '@axe/domain/rules5e/gear-kit';
import { type HandUse, handUsesOf } from '@axe/domain/rules5e/hand';
import { CALLING_GEAR } from '@axe/domain/rules5e/magic-called';
import { GEAR } from '@axe/domain/rules5e/magic-gear';
import { clothesAmong, gearOf, isMagicArm, potionsOf, withGear } from '@axe/domain/rules5e/magic-items';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { SNARE_KINDS, type SnareKind } from '@axe/domain/rules5e/snares';
import {
  deedPicture,
  deedSlugOf,
  exploringPicture,
  isPicturedDeed,
  PICTURED,
  pictureOfUse,
  SAME,
  THINGS,
  TOLD,
} from '@axe/features/dungeon-run/deed-tile/deed-picture';
import { APP_LANGUAGES } from '@axe/testing/app-words';
import { battleOf, dummy, fighterIn, rulesShelf } from '@axe/testing/rules5e-fights';

const HOME = join(process.cwd(), 'src/assets/images/deeds');
const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
/** What a tile is told of by its sort, whatever it goes by, rather than by a name of its own. */
const TOLD_BY_SORT = ['pickUp', 'draw', 'stow', 'gather', 'release', 'mount', 'poise', 'dismiss', 'anoint', 'dress'];
/** The levels an adventurer is looked at: as it begins, half way, and with all that its calling ever gives it. */
const LEVELS = [3, 11, MOST_LEVEL];

const picturesIn = (folder: string): string[] =>
  readdirSync(join(HOME, folder))
    .filter((file) => file.endsWith('.webp'))
    .map((file) => file.slice(0, -'.webp'.length))
    .sort();
const blow = (name: string, more: Partial<HandUse> = {}): string =>
  pictureOfUse({ key: '', as: 'action', sort: 'blow', name, asks: 'foe', most: 1, times: 1, isReady: true, ...more });

/** How many magic things one has on and holds at once, for all there are to be looked at in few turns. */
const AT_ONCE = 12;

function inSome<T>(all: readonly T[], many: number): T[][] {
  return Array.from({ length: Math.ceil(all.length / many) }, (_, at) => all.slice(at * many, (at + 1) * many));
}

describe('the pictures of what a turn offers', () => {
  it('are there for every weapon and deed told of, and for nothing else', () => {
    expect(picturesIn('weapons')).toEqual([...PICTURED.weapons].sort());
    expect(picturesIn('')).toEqual([...PICTURED.deeds].sort());
  });

  it('are there for all there is to do between fights: for every kind of thing to put a hand to, of trap to see to, and of rest', () => {
    const opened = TOUCHED_KINDS.map((kind) => exploringPicture('open', kind));
    const isSeenTo = (kind: SnareKind): boolean => !['keg', 'fissure', 'opening', 'filth'].includes(kind);
    const seenTo = SNARE_KINDS.filter(isSeenTo).map((kind) => exploringPicture('disarm', kind));
    const rests = [exploringPicture('rest', 'short'), exploringPicture('rest', 'long')];
    const breakings = [exploringPicture('burst'), exploringPicture('batter')];
    const once = [exploringPicture('ambush'), exploringPicture('descend'), exploringPicture('shop')];
    const wanted = [...once, ...opened, ...seenTo, ...breakings, ...rests];
    expect(picturesIn('explore').map((name) => deedPicture(`explore/${name}`))).toEqual([...wanted].sort());
  });

  it('are there for every spell of either edition, and for every potion', () => {
    const spells = EDITIONS.flatMap((edition) => rulesShelf(edition).spells).map(({ id }) => id);
    expect(picturesIn('spells')).toEqual([...new Set(spells)].sort());
    const potions = EDITIONS.flatMap((edition) => RARITIES.flatMap((rarity) => potionsOf(rarity, edition)));
    expect(picturesIn('potions')).toEqual([...new Set(potions.map((id) => id.split('/')[0]))].sort());
    expect(picturesIn('items')).toEqual([...Object.keys(CALLING_GEAR), ...THINGS].sort());
    expect(THINGS.filter((base) => !Object.hasOwn(GEAR, base))).toEqual([]);
  });

  it.each(EDITIONS.flatMap((edition) => ADVENTURER_ROLES.map((role) => [role, edition] as const)))(
    'are of the very thing for all a %s may do as it grows, %s',
    (role, edition) => {
      const general = ['deed', 'blow-near', 'blow-far'].map(deedPicture);
      for (const level of LEVELS) {
        const battle = battleOf(
          [
            ['me', adventurerOf(role, level, edition), 1, 1],
            ['foe1', dummy(), 2, 1],
          ],
          { edition }
        );
        const uses = handUsesOf(battle, fighterIn(battle, 'me'));
        expect(uses.filter((use) => general.includes(pictureOfUse(use))).map(({ name }) => name)).toEqual([]);
      }
    }
  );

  it.each(EDITIONS)(
    'are there for all that is done with anything magic one has on or holds, by the %s rules',
    (edition) => {
      const known = new Map<string, boolean>([[deedPicture('items'), false]]);
      const isThere = (use: HandUse): boolean => {
        const picture = pictureOfUse(use);
        const isIn = known.get(picture) ?? existsSync(join(process.cwd(), 'src', picture));
        known.set(picture, isIn);
        return isIn;
      };
      const missing = new Set<string>();
      const seen = new Set<string>();
      const { spells } = rulesShelf(edition);
      for (const role of ['fighter', 'wizard', 'druid'] as const) {
        const wearing = (clothes: ReturnType<typeof clothesAmong>) =>
          adventurerOf(role, 11, edition, { spells, clothes });
        const plain = wearing({});
        const blows = ownBlowsOf(plain).slice(0, 1);
        const all = RARITIES.flatMap((rarity) => gearOf(rarity, edition, [plain])).filter(
          (id) => !seen.has(id.split('/')[0]) && (!isMagicArm(id) || blows.some((blow) => id.endsWith(`/${blow}`)))
        );
        const usesWith = (ids: readonly string[]): readonly HandUse[] => {
          const clothes = clothesAmong(ids);
          const bare = Object.keys(clothes).length > 0 ? wearing(clothes) : plain;
          const battle = battleOf(
            [
              ['me', withGear(bare, [...ids], edition), 1, 1],
              ['foe1', dummy(), 2, 1],
            ],
            { edition }
          );
          return handUsesOf(battle, fighterIn(battle, 'me'));
        };
        for (const ids of inSome(all, AT_ONCE)) {
          const uses = usesWith(ids);
          for (const id of ids)
            if (uses.some(({ name }) => name.startsWith(id.split('/')[0]))) seen.add(id.split('/')[0]);
          for (const use of uses) if (!isThere(use)) missing.add(use.name);
        }
      }
      expect([...missing]).toEqual([]);
    }
  );

  it('are of something there is one of, for what is done just as something else is', () => {
    const isThere = (name: string): boolean => existsSync(join(HOME, `${name}.webp`));
    expect(Object.entries(SAME).filter(([name, other]) => isThere(name) || !isThere(other))).toEqual([]);
  });
});

describe('the words of its own a deed is told of in', () => {
  it.each(APP_LANGUAGES)('are there for those said to have some, and for no other: %s', (language) => {
    const words = JSON.parse(readFileSync(join(process.cwd(), `src/assets/i18n/${language}.json`), 'utf8'));
    const about = Object.keys(words.feature.dungeonRun.hand.about);
    const others = [...TOLD_BY_SORT, 'stand'];
    expect(about.filter((name) => !others.includes(name)).sort()).toEqual([...TOLD].sort());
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
    ['weapon-1 Shortsword', 'shortsword'],
    ['Off-Hand weapon-1 Dagger', 'dagger'],
    ['Power of javelin-of-lightning Javelin', 'javelin'],
    ['sword-of-sharpness Greatsword', 'greatsword'],
    ['?mace-of-terror Mace', 'mace'],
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
    expect(deed('Retract Wings')).toBe(deedPicture('dismiss-dragon-wings'));
    expect(deed('wand-of-magic-missiles')).toBe(deedPicture('items/wand-of-magic-missiles'));
    expect([deedSlugOf('Second Wind'), isPicturedDeed('second-wind'), isPicturedDeed('end')]).toEqual([
      'second-wind',
      true,
      false,
    ]);
  });

  it('is of the spell for a scroll, of the kind of potion whatever it wards from, and of what is carried for gear', () => {
    const item = (name: string, scroll?: string) => blow(name, { sort: 'item', ...(scroll ? { scroll } : {}) });
    expect(item('spell-scroll/fireball', 'fireball')).toBe(deedPicture('spells/fireball'));
    expect(item('potion-of-resistance/fire')).toBe(deedPicture('potions/potion-of-resistance'));
    expect(item('elemental-gem-of-fire')).toBe(deedPicture('potions/elemental-gem-of-fire'));
    expect(item('gear/net/throw')).toBe(deedPicture('weapons/net'));
    expect(item('gear/caltrops/lay')).toBe(deedPicture('gear-caltrops'));
    expect(item('gear/purple-worm-poison/coat')).toBe(deedPicture('gear-basic-poison'));
    expect(item('gear/strewn/hurry')).toBe(deedPicture('items'));
    expect(blow('staff-of-the-python', { sort: 'spell' })).toBe(deedPicture('items/staff-of-the-python'));
    expect(blow('fireball', { sort: 'spell' })).toBe(deedPicture('spells/fireball'));
  });
});
