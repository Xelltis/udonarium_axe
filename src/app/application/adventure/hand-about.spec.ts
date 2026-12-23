import { lineOfUse } from '@axe/application/adventure/hand-about';
import type { HandTurn } from '@axe/application/adventure/hand-turn.service';
import { RulesWords } from '@axe/application/adventure/rules-words';
import { ADVENTURER_ROLES, adventurerOf, type AdventurerRole, MOST_LEVEL } from '@axe/domain/rules5e/adventurers';
import { handUsesOf } from '@axe/domain/rules5e/hand';
import { NO_LIGHTS } from '@axe/domain/rules5e/lamps';
import { withGear } from '@axe/domain/rules5e/magic-items';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { battleOf, dummy, fighterIn, rulesNames, rulesShelf } from '@axe/testing/rules5e-fights';
import { createSyncTranslate } from '@axe/testing/transloco-testing';

const ja = createSyncTranslate('ja');

function turnOf(role: AdventurerRole, level: number, edition: RulesEdition, pouch?: Record<string, number>): HandTurn {
  const battle = battleOf(
    [
      ['me', adventurerOf(role, level, edition), 5, 5],
      ['foe1', dummy(), 6, 5],
    ],
    { edition, ...(pouch ? { pouch } : {}) }
  );
  const fighter = fighterIn(battle, 'me');
  const words = new RulesWords(ja, rulesNames(), rulesShelf(edition).spellOf);
  return { board: { words }, battle, current: { fighter }, uses: handUsesOf(battle, fighter) } as unknown as HandTurn;
}

const lineIn = (turn: HandTurn, key: string): string =>
  lineOfUse(
    turn,
    turn.uses.find((use) => use.key === key)!
  );

describe('what something a turn offers does, in a line', () => {
  it('has the numbers of whoever would do it', () => {
    expect(lineIn(turnOf('fighter', 1, '5.2.1'), 'action/blow/Longsword')).toBe(
      '近接命中+5、間合い5フィート、1d8+3斬撃、両手で使うと代わりに1d10+3斬撃、相手は次の攻撃が不利、使い手の次の手番の始めまで'
    );
    const wizard = turnOf('wizard', 3, '5.2.1');
    expect(lineIn(wizard, 'action/spell/fire-bolt/0')).toContain('1d10火');
  });

  it('tells of a spell at the level it is cast at', () => {
    const wizard = turnOf('wizard', 3, '5.2.1');
    expect(lineIn(wizard, 'action/spell/magic-missile/1')).toContain('3本');
    expect(lineIn(wizard, 'action/spell/magic-missile/2')).toContain('4本');
  });

  it('adds what the caster adds to a blow of a spell, and to nothing a spell does not say to', () => {
    const cleric = turnOf('cleric', 3, '5.2.1');
    expect(lineIn(cleric, 'bonus/spell/spiritual-weapon/2')).toMatch(/1d8\+\d/);
    expect(lineIn(cleric, 'action/spell/guiding-bolt/1')).toMatch(/4d6(?!\+)/);
  });

  it('tells of what is carried by what it does, and of a scroll by its spell', () => {
    const turn = turnOf('wizard', 3, '5.2.1', { 'potion-of-healing': 1, 'spell-scroll/magic-missile': 1 });
    turn.current.fighter.hp = 1;
    const lines = handUsesOf(turn.battle, turn.current.fighter)
      .filter(({ sort }) => sort === 'item')
      .map((use) => [use.name, lineOfUse(turn, use)]);
    expect(lines).toEqual([
      ['spell-scroll/magic-missile', expect.stringContaining('3本')],
      ['potion-of-healing', '5フィート以内の1体、2d4+2回復'],
    ]);
  });

  it('tells of what is no magic by what it is for, and of a light by how far and how long it shines', () => {
    const turn = turnOf('fighter', 3, '5.2.1');
    turn.battle.goods = { caltrops: 1, torch: 2, tinderbox: 1 };
    turn.battle.lights = NO_LIGHTS;
    const { fighter } = turn.current;
    const uses = new Map(handUsesOf(turn.battle, fighter).map((use) => [use.name, use]));
    const line = (name: string): string => lineOfUse(turn, uses.get(name)!);
    expect(line('gear/caltrops/lay')).toBe(turn.board.words.goodDoes('caltrops'));
    expect(line('gear/torch/light')).toMatch(/20.*20.*1時間/);
    expect([uses.get('gear/torch/light')?.sort, uses.get('gear/torch/light')?.left]).toEqual(['item', 2]);
  });

  it('tells of what a thing does by the line of the thing, thrown out of the pouch or cast by it', () => {
    const turn = turnOf('fighter', 3, '5.2.1', { 'necklace-of-fireballs': 1 });
    const { fighter } = turn.current;
    fighter.creature = withGear(fighter.creature, ['staff-of-the-python']);
    fighter.grip = ['staff-of-the-python'];
    const lines = Object.fromEntries(handUsesOf(turn.battle, fighter).map((use) => [use.key, lineOfUse(turn, use)]));
    expect(lines['action/pouch/necklace-of-fireballs']).toContain('戦闘中にアクションで玉を60フィート先へ投げる');
    expect(lines['action/spell/staff-of-the-python/0']).toContain('巨大締めつけ蛇');
  });

  it('leaves no spell any of the party knows without a line, whichever the edition', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      for (const role of ADVENTURER_ROLES) {
        const turn = turnOf(role, MOST_LEVEL, edition);
        const silent = turn.uses.filter((use) => use.sort === 'spell' && lineOfUse(turn, use) === '');
        expect(silent.map(({ name }) => name)).toEqual([]);
      }
    }
  });
});
