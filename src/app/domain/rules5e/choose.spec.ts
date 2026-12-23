import { ADVENTURER_ROLES, adventurerOf } from '@axe/domain/rules5e/adventurers';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { feetBetween, footprintOf, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { outlookOf, takeLegendary, takeStep, temperOf } from '@axe/domain/rules5e/choose';
import { bring } from '@axe/domain/rules5e/harm';
import { type AttackAction, type Creature, RULES_EDITIONS, type SpellsAction } from '@axe/domain/rules5e/rules-data';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { battleOf, dummy, fighterIn, fightOut, rulesShelf, seededDraw } from '@axe/testing/rules5e-fights';

/** A whole turn somebody takes by itself. */
function turnOf(battle: Battle, id: string, seed = 1): Beat[] {
  const draw = seededDraw(seed);
  const fighter = fighterIn(battle, id);
  const beats = beginTurn(battle, fighter, draw);
  for (let step = takeStep(battle, fighter, draw); step; step = takeStep(battle, fighter, draw)) beats.push(...step);
  return beats;
}

/** Somebody under the armour of magic it casts on itself of a morning, so that it has no need of that in the fight. */
function guardedForTheDay(battle: Battle, id: string): Fighter {
  const fighter = fighterIn(battle, id);
  fighter.effects.push({ name: 'mage-armor', from: id, boon: { acBase: 13 } });
  return fighter;
}

describe('what somebody does left to itself', () => {
  const { monster } = rulesShelf('5.2.1');

  it('walks up to somebody and strikes with everything it has', () => {
    const battle = battleOf([
      ['foe', monster('ghoul'), 8, 5],
      ['a', dummy({ hp: 60 }), 4, 5],
    ]);
    const beats = turnOf(battle, 'foe');
    expect(beats.filter((beat) => beat.is === 'attack')).toHaveLength(2);
  });

  it('sees no reach for a shot through what keeps that kind of shot out, and reach for one of the other kind', () => {
    const bow: AttackAction = {
      kind: 'attack',
      name: 'Shortbow',
      text: '',
      to: 'ranged',
      bonus: 4,
      range: [80, 320],
      hit: { damage: [{ dice: '1d6+2', type: 'piercing' }] },
    };
    const battle = battleOf([
      ['a', dummy(), 2, 5],
      ['foe', dummy(), 10, 5],
    ]);
    for (let row = 0; row < 20; row++) battle.ground.cells[row * 20 + 6] = GROUND.noShots;
    const [a, foe] = [fighterIn(battle, 'a'), fighterIn(battle, 'foe')];
    expect(outlookOf(battle, a, bow, foe).reaches).toBe(false);
    expect(outlookOf(battle, a, { ...bow, magical: true }, foe).reaches).toBe(true);
  });

  it('casts at nobody past what keeps spells out from where it stands', () => {
    const spells: SpellsAction['spells'] = [{ spell: 'magic-missile', slot: 1 }];
    const casting: SpellsAction = {
      kind: 'spells',
      name: 'Spellcasting',
      text: '',
      dc: 13,
      bonus: 5,
      spells,
      slots: { 1: 2 },
    };
    const caster: Creature = dummy({ actions: [casting] });
    const battle = battleOf([
      ['foe', caster, 2, 5],
      ['a', dummy({ hp: 60 }), 12, 5],
    ]);
    for (let row = 0; row < 20; row++) battle.ground.cells[row * 20 + 6] = GROUND.noSpells;
    const beats = turnOf(battle, 'foe');
    const cast = beats.findIndex((beat) => beat.is === 'use' && beat.who === 'foe');
    expect(cast < 0 || beats.slice(0, cast).some((beat) => beat.is === 'walk')).toBe(true);
  });

  it('runs toward somebody too far to strike, with its action', () => {
    const battle = battleOf([
      ['foe', monster('wolf'), 19, 19],
      ['a', dummy(), 0, 0],
    ]);
    const from = fighterIn(battle, 'foe').at;
    const beats = turnOf(battle, 'foe');
    expect(beats.some((beat) => beat.is === 'use' && beat.name === 'Dash')).toBe(true);
    expect(fighterIn(battle, 'foe').at).not.toBe(from);
    expect(fighterIn(battle, 'foe').spent.feet).toBeGreaterThan(40);
  });

  it('breathes on as many as it can at once, and not on its own', () => {
    const battle = battleOf([
      ['foe', monster('adult-red-dragon'), 10, 10],
      ['foe2', dummy(), 6, 10],
      ['a', dummy(), 2, 4],
      ['b', dummy(), 2, 5],
      ['c', dummy(), 3, 5],
    ]);
    const beats = turnOf(battle, 'foe');
    const breath = beats.find((beat) => beat.is === 'use' && beat.name === 'Fire Breath');
    expect(breath).toMatchObject({ targets: ['a', 'b', 'c'] });
  });

  it('heals a friend who is down before it strikes', () => {
    const battle = battleOf([
      ['a', adventurerOf('cleric', 1, '5.2.1'), 4, 5],
      ['b', adventurerOf('rogue', 1, '5.2.1'), 5, 5],
      ['foe', dummy({ hp: 60 }), 7, 5],
    ]);
    const b = fighterIn(battle, 'b');
    b.hp = 0;
    bring(battle, b, { is: 'unconscious' }, { name: 'fallen', by: 'b' });
    turnOf(battle, 'a');
    expect(b.hp).toBeGreaterThan(0);
  });

  it.each([
    ['nothing while nobody is down', 44, { 'potion-of-healing': 1 }],
    ['only what gives hit points back once somebody is', 0, {}],
  ])('spends of what the party carries %s', (_told, hp, kept) => {
    const strong = { 'spell-scroll/fireball': 1, 'potion-of-heroism': 1, 'potion-of-speed': 1 };
    const battle = battleOf(
      [
        ['a', adventurerOf('wizard', 5, '5.2.1'), 3, 5],
        ['b', adventurerOf('fighter', 5, '5.2.1'), 4, 5],
        ['foe', dummy({ hp: 200 }), 12, 5],
      ],
      { pouch: { ...strong, 'potion-of-healing': 1 } }
    );
    const b = fighterIn(battle, 'b');
    b.hp = hp;
    if (hp === 0) bring(battle, b, { is: 'unconscious' }, { name: 'fallen', by: 'b' });
    turnOf(battle, 'a');
    turnOf(battle, 'b');
    expect(battle.pouch).toEqual({ ...strong, ...kept });
  });

  it('opens a door between it and somebody, where it has the wits for it', () => {
    const ground = openGround(20, 20);
    for (let row = 0; row < 20; row++) ground.cells[row * 20 + 6] = GROUND.solid | GROUND.opaque;
    ground.cells[5 * 20 + 6] = GROUND.door | GROUND.opaque;
    const meet = (id: string): Beat[] =>
      turnOf(
        battleOf(
          [
            ['foe', monster(id), 8, 5],
            ['a', dummy(), 3, 5],
          ],
          { ground: { grid: ground.grid, cells: ground.cells.slice() } }
        ),
        'foe'
      );
    expect(meet('bandit').some((beat) => beat.is === 'open')).toBe(true);
    expect(meet('wolf').some((beat) => beat.is === 'open')).toBe(false);
  });

  it('does not turn on whoever has charmed it', () => {
    const battle = battleOf([
      ['foe', monster('ogre'), 5, 5],
      ['a', dummy(), 4, 5],
    ]);
    bring(battle, fighterIn(battle, 'foe'), { is: 'charmed' }, { name: 'charm-person', by: 'a' });
    expect(turnOf(battle, 'foe').some((beat) => beat.is === 'attack')).toBe(false);
  });

  it('keeps its distance where its strength is from afar, and closes in where it is not', () => {
    expect(temperOf(fighterIn(battleOf([['foe', monster('mage'), 1, 1]]), 'foe')).keepsAway).toBe(true);
    expect(temperOf(fighterIn(battleOf([['foe', monster('ogre'), 1, 1]]), 'foe')).keepsAway).toBe(false);
    expect(temperOf(fighterIn(battleOf([['foe', monster('skeleton'), 1, 1]]), 'foe')).keepsAway).toBe(false);
  });

  it('goes on round to somebody out of sight, though its strength is from afar, and stops short of them', () => {
    const ground = openGround(20, 20);
    for (let row = 0; row < 19; row++) ground.cells[row * 20 + 10] = GROUND.solid | GROUND.opaque;
    const battle = battleOf(
      [
        ['a', adventurerOf('wizard', 1, '5.2.1'), 2, 0],
        ['foe', dummy({ hp: 60 }), 18, 0],
      ],
      { ground }
    );
    const wizard = guardedForTheDay(battle, 'a');
    const isStriking = (beats: readonly Beat[]): boolean => beats.some(({ is }) => is === 'attack' || is === 'save');
    const gone: number[] = [];
    let turns = 0;
    for (let strikes = false; !strikes && turns < 6; turns++) {
      const beats = turnOf(battle, 'a', turns);
      strikes = isStriking(beats);
      if (!strikes) gone.push(wizard.spent.feet);
    }
    expect(turns).toBeLessThan(6);
    expect(gone.slice(0, -1).every((feet) => feet === 60)).toBe(true);
    expect(feetBetween(ground.grid, wizard, fighterIn(battle, 'foe'))).toBeGreaterThanOrEqual(30);
  });

  it('comes round to somebody no nearer than it has to, where its strength is from afar', () => {
    const ground = openGround(20, 20);
    for (let row = 0; row < 9; row++) ground.cells[row * 20 + 10] = GROUND.solid | GROUND.opaque;
    const battle = battleOf(
      [
        ['a', adventurerOf('wizard', 1, '5.2.1'), 9, 2],
        ['foe', dummy({ hp: 60 }), 12, 2],
      ],
      { ground }
    );
    const wizard = guardedForTheDay(battle, 'a');
    turnOf(battle, 'a');
    expect(feetBetween(ground.grid, wizard, fighterIn(battle, 'foe'))).toBe(30);
    expect(wizard.spent.feet).toBeLessThan(60);
  });

  it('draws off from somebody in sight once it has struck, where its strength is from afar', () => {
    const battle = battleOf([
      ['a', adventurerOf('wizard', 1, '5.2.1'), 8, 5],
      ['foe', dummy({ hp: 60 }), 10, 5],
    ]);
    turnOf(battle, 'a');
    expect(feetBetween(battle.ground.grid, fighterIn(battle, 'a'), fighterIn(battle, 'foe'))).toBeGreaterThan(10);
  });

  it('neither ends nor goes on over somebody about who is no part of the fight', () => {
    const ground = openGround(20, 3);
    for (const row of [0, 2]) for (let col = 0; col < 20; col++) ground.cells[row * 20 + col] = GROUND.solid;
    const battle = battleOf(
      [
        ['a', dummy(), 2, 1],
        ['foe', dummy(), 8, 1],
      ],
      { ground }
    );
    battle.about = battleOf([['foe2', dummy(), 4, 1]], { ground }).fighters;
    const beats = turnOf(battle, 'a');
    expect(beats.some((beat) => beat.is === 'walk')).toBe(false);
    expect(fighterIn(battle, 'a').at).toBe(22);
  });

  it('turns no area on somebody about who is no part of the fight', () => {
    const wizard = adventurerOf('wizard', 5, '5.2.1');
    const actions = wizard.actions!.map((one) =>
      one.kind === 'spells' ? { ...one, spells: one.spells.filter(({ spell }) => spell === 'fireball') } : one
    );
    const fight = (about: boolean): Beat[] => {
      const battle = battleOf([
        ['a', { ...wizard, actions }, 1, 10],
        ['foe', dummy({ hp: 60 }), 12, 10],
        ['foe2', dummy({ hp: 60 }), 13, 10],
      ]);
      if (about) battle.about = battleOf([['foe3', dummy(), 12, 11]]).fighters;
      return turnOf(battle, 'a');
    };
    const isThrown = (beats: Beat[]): boolean => beats.some((beat) => beat.is === 'use' && beat.spell === 'fireball');
    expect([isThrown(fight(false)), isThrown(fight(true))]).toEqual([true, false]);
  });

  it('ends no walk where it would bring others upon its side, unless there is nowhere else to go', () => {
    const battle = battleOf([
      ['a', dummy(), 2, 5],
      ['foe', dummy({ hp: 60 }), 18, 5],
    ]);
    battle.rouses = (_fighter, cell) => cell % 20 === 8 || cell % 20 === 14;
    turnOf(battle, 'a');
    expect(fighterIn(battle, 'a').at % 20).not.toBe(14);
    expect(fighterIn(battle, 'a').at % 20).toBeGreaterThan(8);

    const other = battleOf([
      ['a', dummy(), 2, 5],
      ['foe', dummy({ hp: 60 }), 18, 5],
    ]);
    other.rouses = () => true;
    turnOf(other, 'a');
    expect(fighterIn(other, 'a').at % 20).toBe(8);
  });

  it('takes a legendary action at the end of somebody else’s turn, three and no more', () => {
    const battle = battleOf([
      ['a', dummy({ hp: 999 }), 2, 10],
      ['foe', monster('adult-red-dragon'), 4, 10],
    ]);
    const dragon = fighterIn(battle, 'foe');
    const draw = seededDraw(3);
    const taken = Array.from({ length: 5 }, () => takeLegendary(battle, dragon, draw)).filter(
      (beats) => beats.length > 0
    );
    expect(taken).toHaveLength(3);
    beginTurn(battle, dragon, draw);
    expect(takeLegendary(battle, dragon, draw).length).toBeGreaterThan(0);
  });
});

describe('a fight fought out by itself', () => {
  const FOES = ['ogre', 'mage', 'ghast', 'owlbear', 'medusa', 'troll', 'young-red-dragon', 'vampire-spawn'];
  const PARTY = 2;
  const COLS = 16;
  const ROWS = 12;

  it.each(RULES_EDITIONS.flatMap((edition) => FOES.map((id, at) => [id, edition, at] as const)))(
    'comes to an end with nobody out of place, against a %s, %s',
    (id, edition, at) => {
      const { monsters, monster } = rulesShelf(edition);
      const ground = openGround(COLS, ROWS);
      for (let row = 0; row < ROWS; row++)
        if (row < 4 || row > 7) ground.cells[row * COLS + 8] = GROUND.solid | GROUND.opaque;
      const party = Array.from({ length: PARTY }, (_, seat) => {
        const role = ADVENTURER_ROLES[(at * PARTY + seat) % ADVENTURER_ROLES.length];
        return [role, adventurerOf(role, 5, edition), 2, 2 + seat * 3] as const;
      });
      const extra = monsters.filter((one) => one.cr === 0.5 && (one.actions?.length ?? 0) > 0)[at];
      const battle = battleOf([...party, ['foe1', monster(id), 12, 5], ['foe2', extra, 12, 9]], {
        ground,
        edition,
        pouch: { 'potion-of-healing': 4 },
      });
      const beats = fightOut(battle, seededDraw(at + 1));
      expect(battle.round).toBeLessThan(30);
      expect(beats.length).toBeGreaterThan(10);
      for (const one of battle.fighters) {
        expect(one.hp, one.id).toBeGreaterThanOrEqual(0);
        expect(one.hp, one.id).toBeLessThanOrEqual(one.maxHp);
        const isOpen = (cell: number): boolean => (ground.cells[cell] & GROUND.solid) === 0;
        expect(footprintOf(ground.grid, one).some(isOpen), one.id).toBe(true);
      }
      const standing = battle.fighters.filter((one) => !one.dead && one.hp > 0 && one.span === 1).map((one) => one.at);
      expect(new Set(standing).size).toBe(standing.length);
    }
  );

  it('goes the same way for the same dice', () => {
    const { monster } = rulesShelf('5.2.1');
    const fight = (): Beat[] =>
      fightOut(
        battleOf([
          ['a', adventurerOf('fighter', 3, '5.2.1'), 2, 2],
          ['b', adventurerOf('wizard', 3, '5.2.1'), 2, 4],
          ['foe', monster('ogre'), 12, 3],
        ]),
        seededDraw(7),
        3
      );
    expect(fight()).toEqual(fight());
  });
});
