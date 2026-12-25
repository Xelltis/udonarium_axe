import { readFileSync } from 'node:fs';

import { adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import { type Battle, type Beat, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { castAhead, slotsOfLevelLeft } from '@axe/domain/rules5e/blows';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { blowNamed, finesse, type GearBook, WARDED_KINDS } from '@axe/domain/rules5e/gear-kit';
import { heldThingsOf } from '@axe/domain/rules5e/grips';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { saveAgainstDeath } from '@axe/domain/rules5e/harm';
import { glowsOf, sunOn } from '@axe/domain/rules5e/light-sources';
import { CALLING_GEMS } from '@axe/domain/rules5e/magic-called';
import { GEAR } from '@axe/domain/rules5e/magic-gear';
import { gearOf, gearRefusal, magicItemOf, takenOffFor, withGear } from '@axe/domain/rules5e/magic-items';
import { restShort } from '@axe/domain/rules5e/resting';
import {
  type AttackAction,
  type Creature,
  modifierOf,
  RULES_EDITIONS,
  type RulesEdition,
} from '@axe/domain/rules5e/rules-data';
import { diceOf, type Draw } from '@axe/domain/rules5e/rules-dice';
import { NARROWER, perform, usesOf, WIDER } from '@axe/domain/rules5e/uses';
import { blowOfItem, heldAs, itemOfBlow } from '@axe/domain/rules5e/weapons';
import { APP_LANGUAGES } from '@axe/testing/app-words';
import { battleOf, dummy, fighterIn, rolls, rulesNames } from '@axe/testing/rules5e-fights';

const hero = (role: AdventurerRole, level = 3, edition: RulesEdition = '5.2.1'): Creature =>
  adventurerOf(role, level, edition);

/** One of each thing there is, told by something the kind of it may be told by. */
const idOf = (base: string, { rarity, of, kinds }: GearBook, blow = 'Longsword'): string => {
  const plus = rarity.length > 1 ? `${base}-1` : base;
  if (of === 'blow') return `${plus}/${blow}`;
  if (of === 'dragon') return `${plus}/red`;
  if (of === 'beads') return `${plus}/blessing+curing`;
  if (of === 'ability') return `${plus}/str`;
  return of === 'harm' ? `${plus}/${(kinds ?? WARDED_KINDS)[0]}` : plus;
};

/** A draw whose first throws are the faces of a d20 given, and whose every throw after is the lowest. */
const thenLow = (...faces: number[]): Draw => {
  const left = [...faces];
  return () => {
    const next = left.shift();
    return next === undefined ? 0.01 : (next - 0.5) / 20;
  };
};

/** A fight of two, the first of them to act, and what the second lost to what the first did. */
function strike(
  mine: Creature,
  theirs: Creature,
  key: string,
  draw: Draw,
  edition: RulesEdition = '5.2.1',
  col = 6
): { battle: Battle; me: Fighter; foe: Fighter; beats: Beat[]; hurt: number } {
  const battle = battleOf(
    [
      ['me', mine, 5, 5],
      ['foe', theirs, col, 5],
    ],
    { edition }
  );
  const [me, foe] = ['me', 'foe'].map((id) => fighterIn(battle, id));
  const things = heldThingsOf(me);
  if (things.length > 0) me.grip = things;
  castAhead(battle, me, rolls());
  const before = foe.hp;
  const [sword] = mine.actions?.flatMap(({ name }) => (/\bLongsword$/.test(name) ? [name] : [])) ?? [];
  const beats = doByHand(battle, me, { key: key || `action/blow/${sword}`, targets: ['foe'] }, draw) ?? [];
  return { battle, me, foe, beats, hurt: before - foe.hp };
}

/** The first longsword somebody has, which is the magic one of those who have that. */
const SWORD = '';
const target = (over: Partial<Creature> = {}): Creature => dummy({ hp: 200, ac: 1, ...over });

describe('everything magic there is to wear and to hold', () => {
  it('has a name in Japanese and a line of what it does in each language', () => {
    const { items } = rulesNames();
    expect(Object.keys(GEAR).filter((base) => !items[base])).toEqual([]);
    const thrown = ['bead-of-force', 'necklace-of-fireballs', ...Object.keys(CALLING_GEMS)];
    expect([...thrown, 'potion-of-flying', 'restorative-ointment'].filter((base) => !items[base])).toEqual([]);
    for (const language of APP_LANGUAGES) {
      const words = JSON.parse(readFileSync(`src/assets/i18n/${language}.json`, 'utf8'));
      const does: Record<string, string> = words.feature.dungeonRun.rules.itemDoes;
      expect(
        Object.keys(GEAR).filter((base) => !does[base]),
        language
      ).toEqual([]);
      expect(
        [...thrown, 'potion-of-flying'].filter((base) => !does[base]),
        language
      ).toEqual([]);
      for (const [base, { of }] of Object.entries(GEAR)) {
        if (!['blow', 'harm', 'dragon', 'beads'].includes(of ?? ''))
          expect(does[base], `${language} ${base}`).not.toContain('{{of}}');
      }
    }
  });

  it('reads back by its name and calls what it gives by that name, whoever has it on', () => {
    const wearers = [
      ...RULES_EDITIONS.flatMap((edition) =>
        (['fighter', 'cleric', 'rogue', 'wizard'] as const).flatMap((role) =>
          [3, 11].map((level) => [hero(role, level, edition), edition] as const)
        )
      ),
      [{ ...dummy(), id: 'own' }, '5.2.1'] as const,
    ];
    const namesOf = ({ actions, bonus, reactions, traits }: Creature): string[] =>
      [...(actions ?? []), ...(bonus ?? []), ...(reactions ?? []), ...(traits ?? [])].map(({ name }) => name);
    for (const [base, book] of Object.entries(GEAR)) {
      expect(magicItemOf(idOf(base, book)), base).toMatchObject({ sort: 'gear', base });
      for (const [wearer, edition] of wearers) {
        const blow = wearer.actions?.find(({ kind }) => kind === 'attack')?.name ?? 'Club';
        const id = idOf(base, book, blow);
        const before = namesOf(wearer);
        const added = namesOf(withGear(wearer, [id], edition)).filter((name) => !before.includes(name));
        expect(
          added.filter(
            (name) => !before.includes(heldAs(name)) && magicItemOf(itemOfBlow(name) ?? name)?.base !== base
          ),
          `${id} on ${wearer.id}`
        ).toEqual([]);
      }
    }
  });

  it('is found by a party only where somebody of it has a use for it', () => {
    const found = (rarity: Parameters<typeof gearOf>[0], party: Creature[], edition: RulesEdition = '5.2.1') =>
      gearOf(rarity, edition, party);
    expect(found('veryRare', [hero('fighter', 11)])).toContain('dwarven-plate/plate');
    expect(found('veryRare', [hero('rogue', 11)]).filter((id) => id.startsWith('dwarven-plate'))).toEqual([]);
    expect(found('rare', [hero('fighter', 3)])).toContain('elven-chain/chain-mail');
    expect(found('rare', [hero('rogue', 3)])).toContain('glamoured-studded-leather/studded-leather');
    expect(found('rare', [hero('wizard', 3)]).filter((id) => id.startsWith('glamoured'))).toEqual([]);
    expect(found('rare', [hero('wizard', 5)])).toContain('wand-of-fireballs');
    expect(found('rare', [hero('fighter', 5)])).not.toContain('wand-of-fireballs');
    expect(found('veryRare', [hero('fighter', 5)])).toContain('sword-of-sharpness/Longsword');
    expect(found('rare', [hero('fighter', 5)])).toContain('sword-of-wounding/Longsword');
    expect(found('uncommon', [hero('fighter', 5)])).toContain('weapon-of-warning/Longsword');
    expect(found('uncommon', [hero('fighter', 5, '5.1')], '5.1')).not.toContain('weapon-of-warning/Longsword');
    expect(found('legendary', [hero('fighter', 5)])).not.toContain('holy-avenger/Longsword');
  });

  it('has room for two rings and for any number of stones, and for one thing anywhere else', () => {
    const stones = ['ioun-stone-of-protection', 'ioun-stone-of-strength', 'stone-of-good-luck'];
    expect(takenOffFor(stones, 'ioun-stone-of-mastery')).toEqual([]);
    expect(takenOffFor(['ring-of-evasion', 'ring-of-warmth'], 'ring-of-free-action')).toEqual(['ring-of-evasion']);
    expect(takenOffFor(['belt-of-dwarvenkind'], 'belt-of-hill-giant-strength')).toEqual(['belt-of-dwarvenkind']);
    expect(takenOffFor(['wand-of-web'], 'staff-of-fire')).toEqual(['wand-of-web']);
    expect(gearRefusal(hero('wizard'), [], 'dwarven-plate/plate', '5.2.1')).toBe('unsuited');
  });
});

describe('what makes a score another', () => {
  it('makes it so much where it was less, and betters all that goes by it', () => {
    const plain = hero('fighter');
    const strong = withGear(plain, ['gauntlets-of-ogre-power']);
    const more = modifierOf(19) - modifierOf(plain.scores[0]);
    const sword = (of: Creature): AttackAction => blowNamed(of, 'Longsword')!;
    expect(more).toBeGreaterThan(0);
    expect(strong.scores[0]).toBe(19);
    expect(strong.saves[0]).toBe(plain.saves[0] + more);
    expect(strong.skills!['athletics']).toBe(plain.skills!['athletics'] + more);
    expect(sword(strong).bonus).toBe(sword(plain).bonus + more);
    expect(strike(strong, target(), SWORD, rolls([10, 20])).hurt).toBe(
      strike(plain, target(), SWORD, rolls([10, 20])).hurt + more
    );
    expect(strong.saves[1]).toBe(plain.saves[1]);
    expect(withGear(strong, ['gauntlets-of-ogre-power'])).toEqual(strong);
    expect(withGear(plain, ['belt-of-storm-giant-strength']).scores[0]).toBe(29);
  });

  it('adds to the hit points by the level for constitution, and to what a spell asks for the mind', () => {
    const plain = hero('wizard', 5);
    const hale = withGear(plain, ['amulet-of-health']);
    expect(hale.hp).toBe(plain.hp + 5 * (modifierOf(19) - modifierOf(plain.scores[2])));
    const stone = withGear(plain, ['ioun-stone-of-fortitude']);
    expect(stone.scores[2]).toBe(Math.min(20, plain.scores[2] + 2));
    const dcOf = (of: Creature): number[] => of.actions!.flatMap((one) => (one.kind === 'spells' ? [one.dc!] : []));
    const wiser = withGear({ ...plain, scores: plain.scores.map((score, at) => (at === 3 ? 13 : score)) }, [
      'headband-of-intellect',
    ]);
    expect(dcOf(wiser)).toEqual(dcOf(plain).map((dc) => dc + 3));
    expect(withGear(plain, ['ioun-stone-of-mastery']).saves).not.toEqual(plain.saves);
  });
});

describe('a weapon that does more than strike better', () => {
  const armed = (base: string, edition: RulesEdition = '5.2.1'): Creature =>
    withGear(hero('fighter', 3, edition), [`${base}/Longsword`], edition);
  const plain = strike(hero('fighter'), target(), SWORD, rolls([10, 20])).hurt;

  it('deals more to the kind of creature it is made against, and to no other', () => {
    const slayer = armed('dragon-slayer');
    expect(strike(slayer, target(), SWORD, rolls([10, 20])).hurt).toBe(plain + 1);
    expect(strike(slayer, target({ type: 'dragon' }), SWORD, rolls([10, 20])).hurt).toBeGreaterThan(plain + 3);
    const sun = armed('sun-blade');
    expect(strike(sun, target({ resists: ['slashing'] }), SWORD, rolls([10, 20])).hurt).toBe(plain + 2);
    expect(strike(sun, target({ type: 'undead' }), SWORD, rolls([10, 20])).hurt).toBeGreaterThan(plain + 2);
  });

  it('deals more for a 20 on the die, which is not doubled, as each edition has it', () => {
    const critical = strike(hero('fighter'), target(), SWORD, rolls([20, 20])).hurt;
    expect(strike(armed('sword-of-sharpness'), target(), SWORD, rolls([20, 20])).hurt).toBe(critical + 14);
    expect(strike(armed('sword-of-sharpness'), target(), SWORD, rolls([10, 20])).hurt).toBe(plain);
    expect(strike(armed('sword-of-sharpness', '5.1'), target(), SWORD, rolls([20, 20]), '5.1').hurt).toBe(
      strike(hero('fighter', 3, '5.1'), target(), SWORD, rolls([20, 20]), '5.1').hurt + 16
    );
    expect(strike(armed('vicious-weapon', '5.1'), target(), SWORD, rolls([20, 20]), '5.1').hurt).toBe(
      strike(hero('fighter', 3, '5.1'), target(), SWORD, rolls([20, 20]), '5.1').hurt + 8
    );
    expect(strike(armed('vicious-weapon'), target(), SWORD, rolls([10, 20])).hurt).toBeGreaterThan(plain);
  });

  it('feeds whoever strikes with it on a 20, but off the living only', () => {
    const fed = strike(armed('sword-of-life-stealing'), target(), SWORD, rolls([20, 20]));
    expect(fed.me.tempHp).toBe(15);
    expect(strike(armed('sword-of-life-stealing', '5.1'), target(), SWORD, rolls([20, 20]), '5.1').me.tempHp).toBe(12);
    expect(strike(armed('sword-of-life-stealing'), target(), SWORD, rolls([19, 20])).me.tempHp).toBe(0);
    const unliving = strike(armed('sword-of-life-stealing'), target({ type: 'undead' }), SWORD, rolls([20, 20]));
    const critical = strike(hero('fighter'), target({ type: 'undead' }), SWORD, rolls([20, 20])).hurt;
    expect([unliving.me.tempHp, unliving.hurt]).toEqual([0, critical]);
  });

  it('takes the head off on a 20, of whoever has one to lose', () => {
    expect(strike(armed('vorpal-sword'), target(), SWORD, rolls([20, 20])).foe.dead).toBe(true);
    expect(strike(armed('vorpal-sword'), target(), SWORD, rolls([19, 20])).foe.dead).toBeFalsy();
    const ooze = strike(armed('vorpal-sword'), target({ type: 'ooze' }), SWORD, rolls([20, 20]));
    const critical = strike(armed('defender'), target({ type: 'ooze' }), SWORD, rolls([20, 20])).hurt;
    expect(ooze.foe.dead).toBeFalsy();
    expect(ooze.hurt).toBe(critical + 30);
  });

  it('asks a save for its life of one a 20 was rolled against, who has not too many hit points', () => {
    const slain = strike(armed('nine-lives-stealer'), target({ hp: 99 }), SWORD, rolls([20, 20]));
    expect(slain.beats).toEqual(expect.arrayContaining([expect.objectContaining({ is: 'save', dc: 15, made: false })]));
    expect(slain.foe.dead).toBe(true);
    expect(strike(armed('nine-lives-stealer'), target({ hp: 400 }), SWORD, rolls([20, 20])).foe.dead).toBeFalsy();
    const undead = target({ hp: 99, type: 'undead' });
    expect(strike(armed('nine-lives-stealer'), undead, SWORD, rolls([20, 20])).foe.dead).toBeFalsy();
  });

  it('puts one to three charges of a staff into a hit struck with it, each a die of force more', () => {
    const [club] = dummy().actions as AttackAction[];
    const holder = { ...dummy(), actions: [{ ...club, name: 'Quarterstaff', weapon: true }] } satisfies Creature;
    const STAFF = 'staff-of-striking/Quarterstaff';
    const battle = battleOf([
      ['me', withGear(holder, [STAFF]), 5, 5],
      ['foe', dummy({ hp: 200 }), 6, 5],
    ]);
    const [me, foe] = ['me', 'foe'].map((id) => fighterIn(battle, id));
    const added = () => handUsesOf(battle, me).filter(({ name, isReady }) => name === 'staff-of-striking' && isReady);
    expect(added()).toEqual([]);
    const struck = { key: `action/blow/${blowOfItem(STAFF)}`, targets: ['foe'] };
    doByHand(battle, me, struck, rolls([15, 20], [3, 6]));
    expect(added().length).toBe(3);
    const before = foe.hp;
    doByHand(battle, me, { key: added()[2].key }, rolls([6, 6], [5, 6], [4, 6]));
    expect([before - foe.hp, me.used[STAFF], added()]).toEqual([15, 3, []]);
  });

  it('gives a blow more with the bonus action', () => {
    const quick = withGear({ ...dummy(), id: 'own' }, ['scimitar-of-speed/Club']);
    expect(quick.bonus).toEqual([expect.objectContaining({ name: 'scimitar-of-speed Club', bonus: 6 })]);
  });
});

describe('what casts out of charges', () => {
  const caster = (worn: string[]): Creature => withGear(hero('wizard', 5), worn);

  it('casts as strongly as the thing has it, and takes the charges of the spell cast', () => {
    const held = strike(
      caster(['wand-of-binding']),
      hero('fighter'),
      'action/spell/hold-person/0@wand-of-binding',
      thenLow()
    );
    expect(held.beats).toEqual(expect.arrayContaining([expect.objectContaining({ is: 'save', dc: 17, made: false })]));
    expect(held.foe.effects).toEqual([expect.objectContaining({ condition: 'paralyzed' })]);
    expect(held.me.used).toEqual({ 'wand-of-binding': 2 });
  });

  it('is not ready for a spell it has too few charges left for', () => {
    const battle = battleOf([
      ['me', caster(['wand-of-binding']), 5, 5],
      ['foe', dummy(), 6, 5],
    ]);
    const me = fighterIn(battle, 'me');
    const ready = (): Record<string, boolean> =>
      Object.fromEntries(
        handUsesOf(battle, me)
          .filter(({ key }) => key.endsWith('/0@wand-of-binding'))
          .map(({ key, isReady }) => [key.split('/')[2], isReady])
      );
    expect(ready()).toEqual({ 'hold-person': true, 'hold-monster': true });
    me.used['wand-of-binding'] = 3;
    expect(ready()).toEqual({ 'hold-person': true, 'hold-monster': false });
    me.used['wand-of-binding'] = 6;
    expect(ready()).toEqual({ 'hold-person': false, 'hold-monster': false });
  });

  it('casts for one who casts nothing, with what the thing itself adds', () => {
    const rays = strike(
      withGear(hero('fighter'), ['circlet-of-blasting']),
      target(),
      'action/spell/scorching-ray/0@circlet-of-blasting',
      () => 0.5
    );
    expect(rays.beats.filter((beat) => beat.is === 'attack')).toEqual([
      expect.objectContaining({ roll: expect.objectContaining({ bonus: 5 }) }),
      expect.objectContaining({ roll: expect.objectContaining({ bonus: 5 }) }),
      expect.objectContaining({ roll: expect.objectContaining({ bonus: 5 }) }),
    ]);
    expect(rays.me.used).toEqual({ 'circlet-of-blasting': 1 });
  });
});

describe('what wards whoever has it on', () => {
  const CLUB = 'action/blow/Club';

  it('has a critical hit be a hit and no more', () => {
    const plain = strike(dummy(), hero('fighter'), CLUB, rolls([19, 20])).hurt;
    expect(strike(dummy(), hero('fighter'), CLUB, rolls([20, 20])).hurt).toBeGreaterThan(plain);
    const clad = withGear(hero('fighter'), ['adamantine-armour']);
    expect(strike(dummy(), clad, CLUB, rolls([20, 20])).hurt).toBe(plain);
  });

  it('has blows go wide of one who is never quite where they seem, until one lands', () => {
    const cloaked = withGear(hero('rogue'), ['cloak-of-displacement']);
    expect(strike(dummy(), hero('rogue'), CLUB, thenLow(20)).hurt).toBeGreaterThan(0);
    expect(strike(dummy(), cloaked, CLUB, thenLow(20)).hurt).toBe(0);
    const struck = battleOf([
      ['foe', dummy(), 6, 5],
      ['me', cloaked, 5, 5],
    ]);
    fighterIn(struck, 'me').spent.struck = true;
    const before = fighterIn(struck, 'me').hp;
    doByHand(struck, fighterIn(struck, 'foe'), { key: CLUB, targets: ['me'] }, thenLow(20));
    expect(fighterIn(struck, 'me').hp).toBeLessThan(before);
  });

  it('is the harder to hit from afar behind a shield that catches arrows', () => {
    const plain = hero('fighter');
    const bow: AttackAction = {
      kind: 'attack',
      name: 'Bow',
      text: '',
      to: 'ranged',
      bonus: 4,
      range: [80, 320],
      hit: { damage: [{ dice: '1d6', type: 'piercing' }] },
    };
    const shot = (worn: string[], face: number, blow = 'Bow', col = 12): number => {
      const battle = battleOf([
        ['foe', dummy({ actions: [bow, ...dummy().actions!] }), col, 5],
        ['me', withGear(plain, worn), 5, 5],
      ]);
      const me = fighterIn(battle, 'me');
      doByHand(battle, fighterIn(battle, 'foe'), { key: `action/blow/${blow}`, targets: ['me'] }, rolls([face, 20]));
      return me.maxHp - me.hp;
    };
    const needed = plain.ac - 4;
    expect(shot([], needed)).toBeGreaterThan(0);
    expect(shot(['arrow-catching-shield'], needed + 1)).toBe(0);
    expect(shot(['arrow-catching-shield'], needed + 2)).toBeGreaterThan(0);
    expect(shot(['arrow-catching-shield'], needed, 'Club', 6)).toBeGreaterThan(0);
  });

  it('has a spell go wide of a shield that guards against them', () => {
    const blaster = withGear(hero('fighter'), ['circlet-of-blasting']);
    const rays = 'action/spell/scorching-ray/0@circlet-of-blasting';
    expect(strike(blaster, hero('fighter'), rays, thenLow(20), '5.2.1', 10).hurt).toBeGreaterThan(0);
    expect(strike(blaster, withGear(hero('fighter'), ['spellguard-shield']), rays, thenLow(20), '5.2.1', 10).hurt).toBe(
      0
    );
  });

  it('makes a save of the kind that failed, a few times a day and with the reaction', () => {
    const blast = (worn: string[], reacted = false, slowed = false) => {
      const battle = battleOf([
        ['me', withGear(hero('wizard', 5), ['wand-of-fireballs']), 2, 5],
        ['foe', withGear(hero('rogue'), worn), 10, 5],
      ]);
      const foe = fighterIn(battle, 'foe');
      foe.reacted = reacted;
      if (slowed) foe.effects.push({ name: 'Slow', from: 'me', boon: { noReactions: true } });
      const order = { key: 'action/spell/fireball/0*1@wand-of-fireballs', at: 5 * 20 + 10 };
      const beats = doByHand(battle, fighterIn(battle, 'me'), order, thenLow()) ?? [];
      return { foe, save: beats.find((beat) => beat.is === 'save') };
    };
    expect(blast([]).save).toMatchObject({ who: 'foe', dc: 15, made: false });
    const slipped = blast(['ring-of-evasion']);
    expect(slipped.save).toMatchObject({ made: true });
    expect([slipped.foe.used, slipped.foe.reacted]).toEqual([{ 'ring-of-evasion': 1 }, true]);
    expect(blast(['ring-of-evasion'], true).save).toMatchObject({ made: false });
    expect(blast(['ring-of-evasion'], false, true).save).toMatchObject({ made: false });
  });

  it('takes no dart of force, and is not held fast by a spell', () => {
    const darts = 'action/spell/magic-missile/0*1@wand-of-magic-missiles';
    const wand = withGear(hero('fighter'), ['wand-of-magic-missiles']);
    expect(strike(wand, hero('rogue'), darts, () => 0.5).hurt).toBeGreaterThan(0);
    expect(strike(wand, withGear(hero('rogue'), ['brooch-of-shielding']), darts, () => 0.5).hurt).toBe(0);
    const free = withGear(hero('fighter'), ['ring-of-free-action']);
    const held = strike(
      withGear(hero('wizard', 5), ['wand-of-binding']),
      free,
      'action/spell/hold-person/0@wand-of-binding',
      thenLow()
    );
    expect(held.foe.effects).toEqual([]);
  });

  it('keeps one who is down from failing against death, and gets more of a hit die', () => {
    const down = (worn: string[], edition: RulesEdition): Beat[] => {
      const battle = battleOf([['me', withGear(hero('rogue', 3, edition), worn, edition), 5, 5]], { edition });
      const me = fighterIn(battle, 'me');
      me.hp = 0;
      return saveAgainstDeath(battle, me, rolls([2, 20]));
    };
    expect(down([], '5.2.1')).toEqual([expect.objectContaining({ is: 'deathSave', made: false })]);
    expect(down(['periapt-of-wound-closure'], '5.2.1')).toEqual([expect.objectContaining({ made: true, saved: 1 })]);
    expect(down(['periapt-of-wound-closure'], '5.1')).toEqual([{ is: 'steady', who: 'me' }]);
    const rested = (worn: string[]): number => {
      const battle = battleOf([['me', withGear(hero('fighter', 5), worn), 5, 5]]);
      const me = fighterIn(battle, 'me');
      me.hp = 1;
      restShort(me, rolls([1, 10]));
      return me.hp - 1;
    };
    expect(rested([])).toBeGreaterThan(0);
    expect(rested(['periapt-of-wound-closure'])).toBeGreaterThan(rested([]));
  });

  it('gives a spent slot of the level chosen back with an action, once till dawn, and none at a rest', () => {
    const PEARL = 'pearl-of-power';
    const slotsBack = (
      edition: RulesEdition,
      used: Record<string, number>
    ): [Fighter, Battle, (number | undefined)[]] => {
      const battle = battleOf([['me', withGear(hero('cleric', 9, edition), [PEARL], edition), 5, 5]], { edition });
      const me = fighterIn(battle, 'me');
      me.used = used;
      const uses = handUsesOf(battle, me).filter(({ name, isReady }) => name === PEARL && isReady);
      return [me, battle, uses.map(({ slot }) => slot)];
    };
    const [me, battle, levels] = slotsBack('5.2.1', { 'slot:4': 1, 'slot:3': 2, 'slot:1': 1 });
    expect(levels).toEqual([1, 3]);
    restShort(me, () => 0.5);
    expect(me.used).toMatchObject({ 'slot:3': 2, 'slot:1': 1 });
    doByHand(battle, me, { key: `action/deed/${PEARL}/3` }, rolls());
    expect([me.used, me.spent.action]).toEqual([{ 'slot:4': 1, 'slot:3': 1, 'slot:1': 1, [PEARL]: 1 }, true]);
    me.spent = freshTurn();
    expect(handUsesOf(battle, me).filter(({ name, isReady }) => name === PEARL && isReady)).toEqual([]);
    expect(slotsBack('5.2.1', { 'slot:4': 1 })[2]).toEqual([]);
    const [older, there, lowered] = slotsBack('5.1', { 'slot:4': 1 });
    expect(lowered).toEqual([3]);
    const before = slotsOfLevelLeft(older, 3);
    doByHand(there, older, { key: `action/deed/${PEARL}/3` }, rolls());
    expect([slotsOfLevelLeft(older, 3), older.used['slot:4']]).toEqual([before + 1, 1]);
  });

  it('is made as the armour somebody is known to wear', () => {
    expect(hero('fighter', 11).wears).toBe('plate');
    const plate = withGear(hero('fighter', 11), ['dwarven-plate']);
    expect(plate.ac).toBe(hero('fighter', 11).ac + 2);
    expect(withGear(hero('fighter', 3), ['dwarven-plate']).ac).toBe(hero('fighter', 3).ac);
    const older = withGear(hero('fighter', 11, '5.1'), ['armour-of-invulnerability'], '5.1');
    expect([older.resists ?? [], (older.traits ?? []).filter(({ boon }) => boon?.resistsPlain).length]).toEqual([
      [],
      1,
    ]);
    expect(withGear(hero('fighter', 11), ['armour-of-invulnerability']).resists).toEqual([
      'bludgeoning',
      'piercing',
      'slashing',
    ]);
  });
});

describe('the sun blade', () => {
  const SUN = 'sun-blade/Longsword';
  /** A fight of a fighter with a sun blade, its blade out as the fight begins, and those given about it. */
  const fight = (edition: RulesEdition, others: Parameters<typeof battleOf>[0] = []): Battle => {
    const battle = battleOf([['a', withGear(hero('fighter', 5, edition), [SUN], edition), 2, 2], ...others], {
      edition,
    });
    castAhead(battle, fighterIn(battle, 'a'), rolls());
    battle.turn = 'a';
    return battle;
  };
  const blade = (battle: Battle) => fighterIn(battle, 'a').effects.find((one) => one.name === 'sun-blade');
  const useOf = (battle: Battle, as: 'action' | 'bonus', way?: string) =>
    usesOf(battle, fighterIn(battle, 'a'), as).find(
      (use) => use.cast?.spell.id === 'sun-blade' && use.cast.way === way
    );

  it.each(RULES_EDITIONS)('is struck with dexterity where that is the better, its blade out alone, %s', (edition) => {
    const plain = hero('fighter', 5, edition);
    const nimble = { ...plain, scores: [plain.scores[0], 20, ...plain.scores.slice(2)] };
    const more = 5 - modifierOf(plain.scores[0]);
    const base = blowNamed(plain, 'Longsword')!;
    expect(blowNamed(withGear(nimble, [SUN], edition), blowOfItem(SUN))).toMatchObject({
      by: 'dex',
      bonus: base.bonus + 2 + more,
      plus: (base.plus ?? 0) + more,
      whileOn: 'sun-blade',
    });
    expect(blowNamed(withGear(plain, [SUN], edition), blowOfItem(SUN))).toMatchObject({
      by: 'str',
      bonus: base.bonus + 2,
    });
    const hurtOf = (creature: Creature) =>
      diceOf(blowNamed(withGear(creature, [SUN], edition), blowOfItem(SUN))?.hit?.damage?.[0]?.dice ?? '')?.plus;
    expect(hurtOf(nimble)).toBe((hurtOf(plain) ?? 0) + more);
  });

  it('leaves a blow struck with dexterity already as it was', () => {
    const plain = hero('fighter', 5);
    const nimble = { ...plain, scores: [plain.scores[0], 20, ...plain.scores.slice(2)] };
    const struck: AttackAction = { ...blowNamed(plain, 'Longsword')!, by: 'dex' };
    expect(finesse(nimble, struck)).toBe(struck);
  });

  it.each(RULES_EDITIONS)(
    'has its blade out as a fight begins, shedding sunlight no darkness of a low level puts out, %s',
    (edition) => {
      const battle = fight(edition, [
        ['foe', dummy({ hp: 200 }), 8, 2],
        ['far', dummy({ hp: 200 }), 9, 2],
      ]);
      expect(blade(battle)?.boon?.sheds).toEqual({ bright: 15, dim: 15, sun: true });
      expect(glowsOf(battle).map(({ spell, level }) => [spell, level])).toEqual([['sun-blade', undefined]]);
      expect([sunOn(battle, fighterIn(battle, 'foe'))?.from, sunOn(battle, fighterIn(battle, 'far'))]).toEqual([
        'a',
        undefined,
      ]);
    }
  );

  it('is put away and taken out with the bonus action, the sword struck with only while it is out', () => {
    const battle = fight('5.2.1', [['foe', dummy({ hp: 200 }), 3, 2]]);
    const a = fighterIn(battle, 'a');
    const swords = () => usesOf(battle, a, 'action').filter((use) => use.action.name === blowOfItem(SUN));
    expect(swords()).toHaveLength(1);
    expect(bestAim(battle, a, useOf(battle, 'bonus')!, temperOf(a)).worth).toBe(0);
    const away = perform(battle, a, useOf(battle, 'bonus')!, {}, rolls());
    expect(away).toContainEqual({ is: 'fade', who: 'a', spell: 'sun-blade' });
    expect([blade(battle), swords(), glowsOf(battle)]).toEqual([undefined, [], []]);
    a.spent = { ...a.spent, bonus: false };
    expect(bestAim(battle, a, useOf(battle, 'bonus')!, temperOf(a)).worth).toBeGreaterThan(0);
    perform(battle, a, useOf(battle, 'bonus')!, {}, rolls());
    expect([blade(battle)?.boon?.sheds, swords()]).toMatchObject([{ bright: 15, dim: 15 }, [{}]]);
  });

  it('is taken out without ending what ends as its bearer casts a spell', () => {
    const battle = fight('5.2.1', [['foe', dummy({ hp: 200 }), 3, 2]]);
    const a = fighterIn(battle, 'a');
    const unseen = { name: 'invisibility', from: 'a', boon: battle.spellOf('invisibility')?.gives };
    const warded = { name: 'sanctuary', from: 'a', boon: battle.spellOf('sanctuary')?.gives };
    perform(battle, a, useOf(battle, 'bonus')!, {}, rolls());
    a.effects.push(unseen, warded);
    a.spent = { ...a.spent, bonus: false };
    perform(battle, a, useOf(battle, 'bonus')!, {}, rolls());
    expect(a.effects.filter((one) => one === unseen || one === warded)).toEqual([unseen, warded]);
  });

  it('has its light made wider or narrower by five feet with an action, from ten feet to thirty', () => {
    const battle = fight('5.1', [['foe', dummy({ hp: 200 }), 9, 2]]);
    const a = fighterIn(battle, 'a');
    const ways = () => {
      a.spent = { ...a.spent, action: false };
      return usesOf(battle, a, 'action').flatMap((use) => (use.action.kind === 'resize' ? [use.cast?.way] : []));
    };
    const resize = (way: string, feet: number): void => {
      a.spent = { ...a.spent, action: false };
      const beats = perform(battle, a, useOf(battle, 'action', way)!, {}, rolls());
      expect(beats).toEqual([{ is: 'resize', who: 'a', spell: 'sun-blade', feet }]);
    };
    expect([ways(), sunOn(battle, fighterIn(battle, 'foe'))]).toEqual([[WIDER, NARROWER], undefined]);
    expect(bestAim(battle, a, useOf(battle, 'action', WIDER)!, temperOf(a)).worth).toBe(0);
    resize(WIDER, 20);
    expect([blade(battle)?.boon?.sheds, a.spent.action]).toEqual([{ bright: 20, dim: 20, sun: true }, true]);
    expect(sunOn(battle, fighterIn(battle, 'foe'))?.from).toBe('a');
    resize(WIDER, 25);
    resize(WIDER, 30);
    expect([blade(battle)?.boon?.sheds, ways()]).toEqual([{ bright: 30, dim: 30, sun: true }, [NARROWER]]);
    for (const feet of [25, 20, 15, 10]) resize(NARROWER, feet);
    expect([blade(battle)?.boon?.sheds, ways()]).toEqual([{ bright: 10, dim: 10, sun: true }, [WIDER]]);
  });
});
