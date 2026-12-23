import { type Beat, type Fighter, fighterFrom } from '@axe/domain/rules5e/battle';
import { bestPlan, temperOf } from '@axe/domain/rules5e/choose';
import { isFitFor, isInured, isPrey } from '@axe/domain/rules5e/fit-for';
import { handReach, prospectsOf } from '@axe/domain/rules5e/hand';
import { die } from '@axe/domain/rules5e/harm';
import type { Need } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { breakLoose, perform } from '@axe/domain/rules5e/uses';
import { rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { brought, does, doesTo, HIT, type Met, met, ONE, TWENTY, under, useOf } from '@axe/testing/rules5e-met';

const hurtBy = (beats: readonly Beat[]): boolean => beats.some(({ is }) => is === 'hurt');
const askedOf = (beats: readonly Beat[]): string[] => beats.flatMap((beat) => (beat.is === 'save' ? [beat.who] : []));
/** Whom a hand is offered something of the monster's on, out of those it met. */
const offered = ({ battle, foe }: Met, key: string): string[] =>
  prospectsOf(battle, foe, key, handReach(battle, foe)).map(({ who }) => who);
/** How the d20 of an attack was rolled. */
const modesOf = (beats: readonly Beat[]): string[] =>
  beats.flatMap((beat) => (beat.is === 'attack' ? [beat.roll.mode] : []));
const landed = (at: Met, target: Fighter, name: string, ...dice: (readonly [number, number])[]): boolean =>
  hurtBy(doesTo(at, target, name, ...dice));

describe('what a creature may do to one alone that is as its words ask', () => {
  it('is done to one it holds, or to one it does not, and to nobody else', () => {
    const at = met('5.1', 'giant-crocodile');
    expect(landed(at, at.a, 'Tail', HIT)).toBe(true);
    does(at, 'Bite', HIT);
    expect(landed(at, at.a, 'Tail', HIT)).toBe(false);
    expect(landed(at, at.friend, 'Tail', HIT)).toBe(true);
    const chuul = met('5.1', 'chuul');
    expect(askedOf(does(chuul, 'Tentacles', ONE))).toEqual([]);
    does(chuul, 'Pincer', HIT);
    expect(askedOf(doesTo(chuul, chuul.friend, 'Tentacles', ONE))).toEqual([]);
    expect(askedOf(does(chuul, 'Tentacles', ONE))).toEqual(['a']);
  });

  it('is done by a vampire to one it holds, one that is helpless or bound, or one it has charmed', () => {
    for (const [condition, bitten] of [
      ['grappled', true],
      ['restrained', true],
      ['incapacitated', true],
      ['charmed', true],
      ['poisoned', false],
    ] as const) {
      const at = brought(met('5.1', 'vampire'), condition);
      expect(landed(at, at.a, 'Bite', HIT), condition).toBe(bitten);
    }
    const spawn = brought(met('5.1', 'vampire-spawn'), 'charmed');
    expect(landed(spawn, spawn.a, 'Bite', HIT)).toBe(false);
  });

  it('is for one of its own side alone that it has charmed into fighting for it, where it asks for one charmed', () => {
    const at = brought(met('5.1', 'aboleth'), 'charmed');
    const prey = (needs: Need[] = ['charmed']) => isPrey(at.battle, at.foe, at.a, { needs });
    expect(prey()).toBe(true);
    at.a.side = 'foes';
    expect(prey()).toBe(false);
    at.a.home = 'party';
    expect([prey(), prey([])]).toEqual([true, false]);
    at.a.effects[0].from = 'friend';
    expect(prey()).toBe(false);
  });

  it('is not asked again of one it lies on by the same one, or by anybody at all', () => {
    const { battle, foe, a } = brought(met('5.1', 'harpy'), 'charmed');
    const fits = (notTwice: boolean | 'any') => isFitFor(battle, foe, a, { name: 'x', notTwice });
    expect([fits(false), fits(true), fits('any')]).toEqual([true, false, false]);
    a.effects[0].from = 'friend';
    expect([fits(true), fits('any')]).toEqual([true, false]);
  });

  it('counts only one held or charmed by the creature itself', () => {
    for (const condition of ['grappled', 'charmed'] as const) {
      const at = met('5.1', 'vampire');
      at.a.effects.push({ name: 'x', from: 'friend', condition });
      expect(landed(at, at.a, 'Bite', HIT), condition).toBe(false);
    }
  });

  it('is done to one that is down alone where the words have it so, and kills it as it fails', () => {
    const at = met('5.1', 'will-o-wisp');
    at.foe.hp = 1;
    expect(askedOf(does(at, 'Consume Life', ONE))).toEqual([]);
    at.a.hp = 0;
    does(at, 'Consume Life', ONE);
    expect([at.a.dead, at.foe.hp > 1]).toEqual([true, true]);
    const saved = met('5.1', 'will-o-wisp');
    saved.a.hp = 0;
    saved.foe.hp = 1;
    does(saved, 'Consume Life', TWENTY);
    expect([saved.a.dead, saved.foe.hp]).toEqual([undefined, 1]);
  });

  it('is offered to a hand on none but such a one', () => {
    const at = met('5.1', 'giant-crocodile');
    beginTurn(at.battle, at.foe, rolls());
    expect(offered(at, 'action/blow/Tail')).toEqual(['a', 'friend']);
    does(at, 'Bite', HIT);
    at.foe.spent.action = false;
    expect(offered(at, 'action/blow/Tail')).toEqual(['friend']);
    const wisp = met('5.1', 'will-o-wisp');
    wisp.a.hp = 0;
    beginTurn(wisp.battle, wisp.foe, rolls());
    expect(offered(wisp, 'bonus/deed/Consume Life')).toEqual(['a']);
    expect(offered(wisp, 'action/blow/Shock')).toEqual(['friend']);
  });
});

describe('a creature with only so many grips', () => {
  it('bites nobody but the one it holds with a grip that takes the whole of its mouth', () => {
    const at = met('5.1', 'giant-crocodile');
    does(at, 'Bite', HIT);
    expect(landed(at, at.friend, 'Bite', HIT)).toBe(false);
    expect(landed(at, at.a, 'Bite', HIT)).toBe(true);
    breakLoose(at.battle, at.a, rolls(TWENTY));
    expect(landed(at, at.friend, 'Bite', HIT)).toBe(true);
    expect(under(at.friend)).toEqual(['grappled', 'restrained']);
  });

  it('takes hold of no more than it has grips for, and strikes on with what holds nobody', () => {
    const at = met('5.1', 'chain-devil');
    does(at, 'Chain', HIT);
    expect(under(at.a)).toEqual(['grappled', 'restrained']);
    expect(landed(at, at.friend, 'Chain', HIT)).toBe(true);
    expect(at.friend.effects).toEqual([]);
    const newer = met('5.2.1', 'chain-devil');
    does(newer, 'Chain', HIT);
    doesTo(newer, newer.friend, 'Chain', HIT);
    expect(under(newer.friend)).toEqual(['grappled', 'restrained']);
  });

  it('has the grip again as the one in it dies', () => {
    const at = met('5.1', 'chain-devil');
    does(at, 'Chain', HIT);
    die(at.battle, at.a, rolls());
    doesTo(at, at.friend, 'Chain', HIT);
    expect(under(at.friend)).toEqual(['grappled', 'restrained']);
  });

  it('smothers nobody more while it smothers one, not even that one, where the words say so', () => {
    const at = met('5.2.1', 'animated-rug-of-smothering');
    does(at, 'Smother (Grapple)', HIT);
    expect(under(at.a)).toEqual(['blinded', 'grappled', 'restrained']);
    at.foe.spent.action = false;
    expect([useOf(at, 'Smother'), useOf(at, 'Smother (Grapple)')]).toEqual([undefined, undefined]);
    breakLoose(at.battle, at.a, rolls(TWENTY));
    expect(landed(at, at.friend, 'Smother', HIT)).toBe(true);
  });

  it('counts one that is large for two where it holds one of those or two of the smaller', () => {
    const whelm = (at: Met, target: Fighter): string[] => {
      at.foe.used = {};
      target.at = at.foe.at;
      doesTo(at, target, 'Whelm', ...Array.from({ length: 4 }, () => [1, 8] as const), ONE);
      return under(target);
    };
    const small = met('5.2.1', 'water-elemental');
    expect([whelm(small, small.a), whelm(small, small.friend)]).toEqual([
      ['grappled', 'restrained'],
      ['grappled', 'restrained'],
    ]);
    const large = met('5.2.1', 'water-elemental', { size: 'large' });
    expect([whelm(large, large.a), whelm(large, large.friend)]).toEqual([['grappled', 'restrained'], []]);
    const second = met('5.2.1', 'water-elemental', { size: 'large' });
    second.a.at += 100;
    expect([whelm(second, second.friend), whelm(second, second.a)]).toEqual([['grappled', 'restrained'], []]);
    const huge = met('5.2.1', 'water-elemental', { size: 'huge' });
    expect([whelm(huge, huge.a), huge.a.hp < 500]).toEqual([[], true]);
  });

  it('strikes the one it holds surely where the words have it so, and with advantage where they have that', () => {
    const marilith = met('5.1', 'marilith');
    does(marilith, 'Tail', HIT);
    const again = does(marilith, 'Tail', ONE, ONE);
    expect([modesOf(again), hurtBy(again)]).toEqual([[], true]);
    const ankheg = met('5.1', 'ankheg');
    expect(modesOf(does(ankheg, 'Bite', HIT))).toEqual(['plain']);
    expect(modesOf(does(ankheg, 'Bite', HIT))).toEqual(['advantage']);
  });

  it('spits no acid while it holds one, and does again once it holds nobody', () => {
    const at = met('5.1', 'ankheg');
    expect(useOf(at, 'Acid Spray')).toBeDefined();
    does(at, 'Bite', HIT);
    at.foe.spent.action = false;
    expect(useOf(at, 'Acid Spray')).toBeUndefined();
    die(at.battle, at.a, rolls());
    expect(useOf(at, 'Acid Spray')).toBeDefined();
  });
});

describe('a blow that goes by whom it is struck at', () => {
  it('is struck with advantage at one that is hurt where a shark smells its blood', () => {
    const at = met('5.2.1', 'giant-shark');
    expect(modesOf(does(at, 'Bite', HIT))).toEqual(['plain']);
    expect(modesOf(does(at, 'Bite', HIT))).toEqual(['advantage']);
  });

  it('is struck at none larger than it may be', () => {
    const at = met('5.1', 'couatl', { size: 'large' });
    expect(landed(at, at.a, 'Constrict', HIT)).toBe(false);
    expect(landed(at, at.friend, 'Constrict', HIT)).toBe(true);
  });

  it('is struck at one and another where the blows of one attack may not both be at the same one', () => {
    const at = met('5.1', 'tyrannosaurus-rex');
    beginTurn(at.battle, at.foe, rolls());
    perform(at.battle, at.foe, useOf(at, 'Multiattack') ?? expect.fail('no Multiattack'), {}, rolls());
    const blow = (name: string, target: Fighter): Beat[] =>
      perform(
        at.battle,
        at.foe,
        useOf(at, name) ?? expect.fail(`no ${name}`),
        { targets: [target.id], at: target.at },
        rolls(HIT)
      );
    expect(hurtBy(blow('Bite', at.a))).toBe(true);
    expect(offered(at, 'action/blow/Tail')).toEqual(['friend']);
    expect(bestPlan(at.battle, at.foe, 'action', 0, temperOf(at.foe))?.aim.targets).toEqual(['friend']);
    expect(hurtBy(blow('Tail', at.a))).toBe(false);
  });
});

describe('one inured to what a creature does', () => {
  it('is so for a day once it has made the save, where the words say so, and to that alone', () => {
    const at = met('5.1', 'cloaker');
    does(at, 'Moan', TWENTY, ONE);
    expect([under(at.a), under(at.friend)]).toEqual([[], ['frightened']]);
    expect(askedOf(does(at, 'Moan', ONE))).toEqual(['friend']);
    expect(at.a.inured).toEqual([expect.objectContaining({ name: 'Moan', by: 'foe' })]);
    expect(['Moan', 'Phantasms'].map((name) => isInured(at.a, name, at.foe))).toEqual([true, false]);
  });

  it('is so once it is over it, too, where the words say so', () => {
    const at = met('5.1', 'adult-black-dragon');
    does(at, 'Frightful Presence', ONE, ONE);
    expect(under(at.a)).toEqual(['frightened']);
    endTurn(at.battle, at.a, rolls(TWENTY));
    expect(under(at.a)).toEqual([]);
    expect(askedOf(does(at, 'Frightful Presence', ONE, ONE))).toEqual(['friend']);
  });

  it('is so to all of the kind of a mummy, and not to a lord of theirs', () => {
    const at = met('5.1', 'mummy');
    does(at, 'Dreadful Glare', TWENTY);
    const glared = (id: string): string[] => {
      const other = met('5.1', id);
      other.a.inured = at.a.inured;
      other.foe.id = 'foe2';
      return askedOf(does(other, 'Dreadful Glare', ONE));
    };
    expect([glared('mummy'), glared('mummy-lord')]).toEqual([[], ['a']]);
  });

  it('is not breathed weak twice by one dragon at a time', () => {
    const at = met('5.2.1', 'adult-gold-dragon', {}, { friend: { saves: [9, 0, 0, 0, 0, 0] } });
    at.friend.at = at.a.at - 1;
    expect(askedOf(does(at, 'Weakening Breath', ONE, TWENTY))).toEqual(['a', 'friend']);
    expect(askedOf(does(at, 'Weakening Breath', TWENTY, TWENTY))).toEqual(['friend']);
  });
});

describe('what a creature sounds or shows', () => {
  it('goes louder each time, the three of them out of one store', () => {
    for (const [edition, monster] of [
      ['5.1', 'androsphinx'],
      ['5.2.1', 'sphinx-of-valor'],
    ] as const) {
      const at = met(edition, monster);
      const open = (): string[] =>
        ['First Roar', 'Second Roar', 'Third Roar'].filter((name) => {
          at.foe.spent.action = false;
          return useOf(at, name) !== undefined;
        });
      const heard = [open()];
      for (const name of ['First Roar', 'Second Roar', 'Third Roar']) {
        does(at, name, ONE, ONE);
        heard.push(open());
      }
      expect(heard).toEqual([['First Roar'], ['Second Roar'], ['Third Roar'], []]);
    }
  });

  it('is nothing to one that does not hear it, or does not see it', () => {
    const at = met('5.1', 'androsphinx');
    at.a.effects.push({ name: 'x', from: 'friend', condition: 'deafened' });
    expect(askedOf(does(at, 'First Roar', ONE, ONE))).toEqual(['friend']);
    const glare = brought(met('5.1', 'sea-hag'), 'frightened');
    glare.a.effects.push({ name: 'y', from: 'friend', condition: 'blinded' });
    expect(askedOf(does(glare, 'Death Glare', ONE))).toEqual([]);
  });

  it('is made surely by the kinds the words name', () => {
    const at = met('5.2.1', 'vrock');
    const quasit = fighterFrom('foe2', 'foes', rulesShelf('5.2.1').monster('quasit'), at.a.at - 1, 1);
    at.battle.fighters.push(quasit);
    const beats = does(at, 'Stunning Screech', ONE, ONE, ONE);
    expect(beats.find(({ is }) => is === 'use')).toMatchObject({ targets: ['a', 'friend', 'foe2'] });
    expect([askedOf(beats), under(quasit)]).toEqual([['a', 'friend'], []]);
  });
});
