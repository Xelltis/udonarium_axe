import { seeToAfter } from '@axe/domain/rules5e/aftermath';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { saveOddsOf } from '@axe/domain/rules5e/battle-rolls';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { checkModeOf } from '@axe/domain/rules5e/conditions';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { bring, grant, hurt } from '@axe/domain/rules5e/harm';
import { LAY_ON_HANDS_POOL } from '@axe/domain/rules5e/roles/paladin';
import type { Ability, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { under } from '@axe/testing/rules5e-met';

type Face = readonly [face: number, sides: number];

const MADE: Face = [20, 20];
const FAILED: Face = [1, 20];
/** The dice of the damage of the newer book, thrown before the save is. */
const ELEVEN: Face[] = Array.from({ length: 11 }, () => [5, 8]);
const SICK_FOR = 100800;

/** One that casts contagion beside a foe, and a friend of the foe's that casts what cures it. */
function fight(edition: RulesEdition, theirs: Partial<Creature> = {}) {
  const cures = casterOf({ 'lesser-restoration': 2, 'protection-from-poison': 2, 'dispel-magic': 5, heal: 6 });
  const battle = battleOf(
    [
      ['me', casterOf({ contagion: 5 }), 5, 10],
      ['foe', dummy({ hp: 300, ...theirs }), 6, 10],
      ['foes-friend', cures, 7, 10],
    ],
    { edition }
  );
  const [me, foe, healer] = ['me', 'foe', 'foes-friend'].map((id) => fighterIn(battle, id));
  return { battle, me, foe, healer };
}

/** Has one take its turn casting a spell at the foe, the dice coming up as told. */
function casts(battle: Battle, who: Fighter, spell: string, ...faces: Face[]): Beat[] {
  battle.turn = who.id;
  beginTurn(battle, who, rolls());
  const { key } = handUsesOf(battle, who).find((use) => use.key.endsWith(`/spell/${spell}`))!;
  return doByHand(battle, who, { key, targets: ['foe'] }, rolls(...faces))!;
}

/** A fight in which the foe has caught a contagion one way. */
function caught(edition: RulesEdition, way: string, theirs: Partial<Creature> = {}) {
  const at = fight(edition, theirs);
  casts(at.battle, at.me, `contagion/5/${way}`, ...(edition === '5.1' ? [[15, 20] as const] : [...ELEVEN, FAILED]));
  return at;
}

const AGAINST = { name: 'x', by: 'me' };
const turnsEnd = (battle: Battle, foe: Fighter, ...saves: Face[]): Beat[] =>
  saves.flatMap((face) => endTurn(battle, foe, rolls(face)));
const modes = (battle: Battle, foe: Fighter, ...of: Ability[]) =>
  of.map((ability) => [checkModeOf(battle, foe, ability), saveOddsOf(battle, foe, ability, AGAINST).mode]);
/** What casting contagion each way comes to for one that acts by itself. */
function worthsOf(battle: Battle, me: Fighter): Record<string, number> {
  beginTurn(battle, me, rolls());
  const uses = usesOf(battle, me, 'action').filter(({ cast }) => cast?.spell.id === 'contagion');
  return Object.fromEntries(uses.map((use) => [use.cast!.way!, bestAim(battle, me, use, temperOf(me)).worth]));
}
const holdOn = (foe: Fighter) => foe.effects.find(({ name }) => name === 'contagion')?.hold;

describe('contagion by the older rules', () => {
  const WAYS = ['blinding-sickness', 'filth-fever', 'flesh-rot', 'mindfire', 'seizure', 'slimy-doom'];

  it('is a touch, with a disease of six to choose from', () => {
    const { battle, me, foe } = fight('5.1');
    battle.turn = 'me';
    beginTurn(battle, me, rolls());
    expect(handUsesOf(battle, me).flatMap(({ key }) => (key.includes('contagion') ? [key.split('/')[4]] : []))).toEqual(
      WAYS
    );
    expect(casts(battle, me, 'contagion/5/flesh-rot', [2, 20]).map(({ is }) => is)).not.toContain('boon');
    expect(foe.effects).toEqual([]);
  });

  it.each(WAYS)('lays the disease chosen at once, for seven days (%s)', (way) => {
    const { foe } = caught('5.1', way);
    expect(foe.effects.filter(({ ails }) => ails === 'disease')).toEqual([
      expect.objectContaining({ name: 'contagion', from: 'me', turns: SICK_FOR }),
    ]);
    expect(under(foe)).toEqual(way === 'blinding-sickness' ? ['blinded'] : []);
  });

  it('dulls what each of them dulls', () => {
    const dulled = (way: string, ability: Ability) => {
      const { battle, foe } = caught('5.1', way);
      return modes(battle, foe, ability)[0];
    };
    expect(dulled('blinding-sickness', 'wis')).toEqual(['disadvantage', 'disadvantage']);
    expect(dulled('filth-fever', 'str')).toEqual(['disadvantage', 'disadvantage']);
    expect(dulled('flesh-rot', 'cha')).toEqual(['disadvantage', 'plain']);
    expect(dulled('mindfire', 'int')).toEqual(['disadvantage', 'disadvantage']);
    expect(dulled('seizure', 'dex')).toEqual(['disadvantage', 'disadvantage']);
    expect(dulled('slimy-doom', 'con')).toEqual(['disadvantage', 'disadvantage']);
  });

  it('has flesh that rots take twice the damage of every kind, half of it where it resists that', () => {
    const { battle, foe } = caught('5.1', 'flesh-rot', { resists: ['fire'] });
    const parts = [
      { type: 'cold' as const, amount: 10 },
      { type: 'fire' as const, amount: 10 },
    ];
    expect(dealtTo(hurt(battle, foe, parts, { by: 'me', name: 'x' }, rolls()), 'foe')).toEqual({ cold: 20, fire: 10 });
  });

  it('stuns one that bleeds each time it takes damage, till the end of its next turn', () => {
    const { battle, foe } = caught('5.1', 'slimy-doom');
    const cut = () => hurt(battle, foe, [{ type: 'slashing', amount: 1 }], { by: 'me', name: 'x' }, rolls());
    battle.turn = 'me';
    cut();
    expect(under(foe)).toEqual(['stunned']);
    battle.turn = 'foe';
    turnsEnd(battle, foe, FAILED);
    expect(under(foe)).toEqual([]);
    cut();
    turnsEnd(battle, foe, FAILED);
    expect(under(foe)).toEqual(['stunned']);
    hurt(battle, foe, [{ type: 'slashing', amount: 1 }], { by: 'me', name: 'x', loss: true }, rolls());
    turnsEnd(battle, foe, FAILED);
    expect(under(foe)).toEqual([]);
  });

  it('is over as three saves at the ends of its turns are made, however many were failed between', () => {
    const { battle, foe } = caught('5.1', 'blinding-sickness');
    turnsEnd(battle, foe, MADE, FAILED, MADE, FAILED);
    expect([under(foe), holdOn(foe)]).toEqual([['blinded'], expect.objectContaining({ made: 2, failed: 2 })]);
    turnsEnd(battle, foe, MADE);
    expect(foe.effects).toEqual([]);
  });

  it('goes on for all its time as three are failed, and is saved against no more', () => {
    const { battle, foe } = caught('5.1', 'blinding-sickness');
    const beats = turnsEnd(battle, foe, FAILED, MADE, FAILED, FAILED);
    expect(beats.at(-1)).toEqual({ is: 'settled', who: 'foe', name: 'contagion' });
    expect(turnsEnd(battle, foe, MADE, MADE, MADE)).toEqual([]);
    expect([under(foe), holdOn(foe)]).toEqual([['blinded'], undefined]);
    expect(foe.effects.map(({ turns }) => turns ?? SICK_FOR)).toEqual([SICK_FOR, SICK_FOR]);
  });

  it('is cured as any disease is, before three are failed or after', () => {
    for (const saves of [0, 3]) {
      const { battle, foe, healer } = caught('5.1', 'blinding-sickness');
      turnsEnd(battle, foe, ...Array.from({ length: saves }, () => FAILED));
      casts(battle, healer, 'lesser-restoration/2/disease');
      expect(foe.effects).toEqual([]);
    }
  });

  it('takes the place of the one it was sick with before, with all that did', () => {
    const { battle, me, foe } = caught('5.1', 'blinding-sickness');
    casts(battle, me, 'contagion/5/flesh-rot', [15, 20]);
    expect(under(foe)).toEqual([]);
    expect(foe.effects.map(({ boon }) => boon?.vulnerable)).toEqual([true]);
  });

  it('does nothing to one no disease takes, whom nobody by itself would turn it on', () => {
    const traits = [{ name: 'Divine Health', text: '', does: 'noDisease' as const }];
    const { battle, me, foe } = caught('5.1', 'blinding-sickness', { traits });
    expect(foe.effects).toEqual([]);
    expect(Object.values(worthsOf(battle, me)).filter((worth) => worth > 0)).toEqual([]);
  });

  it('is turned by itself on one that has it not already, the gravest of the diseases first', () => {
    const { battle, me } = fight('5.1');
    const worths = worthsOf(battle, me);
    expect(Object.entries(worths).sort((a, b) => b[1] - a[1])[0][0]).toBe('slimy-doom');
    expect(worths['flesh-rot']).toBeGreaterThan(worths['filth-fever']);
    casts(battle, me, 'contagion/5/slimy-doom', [15, 20]);
    expect(worthsOf(battle, me)['slimy-doom']).toBeLessThan(0);
  });
});

describe('contagion by the newer rules', () => {
  it('deals 11d8 and poisons one that fails a save, whose saves of one ability it spoils', () => {
    const { battle, me, foe } = fight('5.2.1');
    battle.turn = 'me';
    beginTurn(battle, me, rolls());
    expect(handUsesOf(battle, me).flatMap(({ key }) => (key.includes('contagion') ? [key.split('/')[4]] : []))).toEqual(
      ['str', 'dex', 'con', 'int', 'wis', 'cha']
    );
    expect(dealtTo(casts(battle, me, 'contagion/5/wis', ...ELEVEN, FAILED), 'foe')).toEqual({ necrotic: 55 });
    expect(under(foe)).toEqual(['poisoned']);
    const saves = (['str', 'wis'] as const).map((ability) => saveOddsOf(battle, foe, ability, AGAINST).mode);
    expect(saves).toEqual(['plain', 'disadvantage']);
    expect(foe.effects.every(({ turns, while: tied }) => tied === 'poisoned' || turns === SICK_FOR)).toBe(true);
  });

  it('does nothing to one that makes it, and no more than the damage to one nothing poisons', () => {
    const { battle, me, foe } = fight('5.2.1');
    expect(dealtTo(casts(battle, me, 'contagion/5/wis', ...ELEVEN, MADE), 'foe')).toEqual({});
    expect(foe.effects).toEqual([]);
    const proof = caught('5.2.1', 'wis', { conditionImmune: ['poisoned'] });
    expect([proof.foe.effects, proof.foe.hp]).toEqual([[], 245]);
  });

  it('is over as three saves are made, and goes on for all its time as three are failed', () => {
    const made = caught('5.2.1', 'wis');
    turnsEnd(made.battle, made.foe, FAILED, FAILED, MADE, MADE, MADE);
    expect(made.foe.effects).toEqual([]);
    const failed = caught('5.2.1', 'wis');
    turnsEnd(failed.battle, failed.foe, FAILED, FAILED, FAILED);
    expect([under(failed.foe), turnsEnd(failed.battle, failed.foe, MADE)]).toEqual([['poisoned'], []]);
  });

  it('is ended by what ends the poisoned condition only where its save is made', () => {
    const { battle, foe, healer } = caught('5.2.1', 'wis');
    const beats = casts(battle, healer, 'lesser-restoration/2/poisoned', FAILED);
    expect(beats).toContainEqual(
      expect.objectContaining({ is: 'save', who: 'foe', ability: 'con', dc: 13, made: false })
    );
    expect(under(foe)).toEqual(['poisoned']);
    casts(battle, healer, 'heal/6', FAILED);
    expect(under(foe)).toEqual(['poisoned']);
    casts(battle, healer, 'lesser-restoration/2/poisoned', MADE);
    expect(foe.effects).toEqual([]);
  });

  it('asks that save of what else would end it: hands laid on, and what keeps one from being poisoned at all', () => {
    const paladin = {
      kind: 'heal' as const,
      name: 'Lay on Hands',
      text: '',
      range: 5,
      pool: LAY_ON_HANDS_POOL,
      perDay: 50,
      pooled: { cures: ['poisoned' as const], cost: 5 },
    };
    for (const [save, left] of [
      [FAILED, ['poisoned']],
      [MADE, []],
    ] as const) {
      const { battle, foe, healer } = caught('5.2.1', 'wis');
      healer.creature = { ...healer.creature, actions: [paladin] };
      battle.turn = healer.id;
      beginTurn(battle, healer, rolls());
      const order = { key: 'action/deed/Lay on Hands', targets: ['foe'], amount: 0, cures: ['poisoned' as const] };
      expect(doByHand(battle, healer, order, rolls(save))).not.toBeNull();
      expect([under(foe), healer.used[LAY_ON_HANDS_POOL]]).toEqual([left, 5]);
      const feast = caught('5.2.1', 'wis');
      const from = { name: 'heroes-feast', by: 'foes-friend' };
      grant(feast.battle, feast.foe, { proofAgainst: ['poisoned'] }, from, rolls(save));
      expect(under(feast.foe)).toEqual(left);
    }
  });

  it('is a poison to hold out against, for one who holds out against poison the better', () => {
    const traits = [{ name: 'Dwarven Resilience', text: '', does: 'dwarvenResilience' as const }];
    const { battle, foe, healer } = caught('5.2.1', 'wis', { traits });
    const eased = expect.objectContaining({ is: 'save', roll: expect.objectContaining({ mode: 'advantage' }) });
    expect(endTurn(battle, foe, rolls(FAILED, FAILED))).toEqual([eased]);
    expect(casts(battle, healer, 'lesser-restoration/2/poisoned', FAILED, FAILED)).toContainEqual(eased);
  });

  it('is worth no more than its damage on one nothing poisons, whose saves it does not spoil either', () => {
    const { battle, me, foe } = fight('5.2.1', { conditionImmune: ['poisoned'] });
    const { wis } = worthsOf(battle, me);
    foe.effects.push({ name: 'x', from: 'me', boon: { savesBadly: ['wis'], while: 'poisoned' } });
    expect(worthsOf(battle, me)['wis']).toBe(wis);
  });

  it('is dispelled as any spell is', () => {
    const { battle, foe, healer } = caught('5.2.1', 'wis');
    casts(battle, healer, 'dispel-magic/5');
    expect(foe.effects).toEqual([]);
  });

  it('is seen through after the fight, till three are made or failed', () => {
    const { battle, me, foe } = caught('5.2.1', 'wis');
    foe.side = 'party';
    me.dead = true;
    const { rounds } = seeToAfter(battle, rolls(FAILED, FAILED, FAILED));
    expect([rounds > 0, holdOn(foe), under(foe)]).toEqual([true, undefined, ['poisoned']]);
  });
});

describe('protection from poison', () => {
  /** What is left on one poisoned by two things as the spell is laid on it. */
  const protectedOf = (edition: RulesEdition) => {
    const { battle, foe, healer } = fight(edition);
    for (const name of ['Sting', 'Bite']) bring(battle, foe, { is: 'poisoned', until: 'hour' }, { name, by: 'me' });
    casts(battle, healer, 'protection-from-poison/2');
    return { battle, foe };
  };

  it('ends one poison by the older rules, and all there is by the newer', () => {
    const poisons = ({ foe }: { foe: Fighter }) => foe.effects.filter(({ condition }) => condition === 'poisoned');
    expect([poisons(protectedOf('5.1')).length, poisons(protectedOf('5.2.1')).length]).toEqual([1, 0]);
  });

  it.each(['5.1', '5.2.1'] as const)('eases the saves against being poisoned alone, for an hour (%s)', (edition) => {
    const { battle, foe } = protectedOf(edition);
    const modeOf = (...brings: ('poisoned' | 'frightened')[]) =>
      saveOddsOf(battle, foe, 'con', { ...AGAINST, brings }).mode;
    expect([modeOf('poisoned'), modeOf('frightened'), modeOf()]).toEqual(['advantage', 'plain', 'plain']);
    expect(foe.effects.find(({ boon }) => boon)).toMatchObject({ turns: 600, boon: { resists: ['poison'] } });
  });

  it('is turned by itself on a friend that is poisoned before one that is not', () => {
    const { battle, foe, healer } = fight('5.1');
    bring(battle, foe, { is: 'poisoned', until: 'hour' }, { name: 'Sting', by: 'me' });
    const use = usesOf(battle, healer, 'action').find(({ cast }) => cast?.spell.id === 'protection-from-poison')!;
    expect(bestAim(battle, healer, use, temperOf(healer)).aim.targets).toEqual(['foe']);
  });

  it('is worth laying again on one it is on, as long as that one is poisoned', () => {
    const { battle, foe, healer } = fight('5.1');
    casts(battle, healer, 'protection-from-poison/2');
    const targetsOf = () => {
      beginTurn(battle, healer, rolls());
      const use = usesOf(battle, healer, 'action').find(({ cast }) => cast?.spell.id === 'protection-from-poison')!;
      return bestAim(battle, healer, use, temperOf(healer)).aim.targets;
    };
    expect(targetsOf()).not.toEqual(['foe']);
    bring(battle, foe, { is: 'poisoned', until: 'hour' }, { name: 'Sting', by: 'me' });
    expect(targetsOf()).toEqual(['foe']);
  });
});
