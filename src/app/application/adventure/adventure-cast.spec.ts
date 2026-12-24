import { TestBed } from '@angular/core/testing';
import { type CastTools, makeFoes } from '@axe/application/adventure/adventure-cast';
import { AdventureFloorService } from '@axe/application/adventure/adventure-floor.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { readRulesKey } from '@axe/domain/adventure/rules-key';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { ADVENTURE_PROVIDERS } from '@axe/testing/adventure-room';

describe('the foes a floor is given', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS }));

  afterEach(() => {
    const store = TestBed.inject(ObjectStore);
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  const toolsOf = (edition: RulesEdition): Promise<CastTools> => TestBed.inject(AdventureFloorService).toolsOf(edition);

  /** Makes so many foes of a kind for a party, and tells what each of them is by the rules. */
  function kindsOf(tools: CastTools, id: string, count: number, party = 'party'): (string | undefined)[] {
    const creature = tools.shelf.monsters.find((one) => one.id === id)!;
    const foes = Array.from({ length: count }, (_, at) => ({ creature, at, span: 1 }));
    const [made] = makeFoes([{ foes }], 20, 50, party, tools);
    return made.map(({ rulesKey }) => {
      const key = readRulesKey(rulesKey);
      if (!key || !('monster' in key) || key.monster !== id) throw new Error(`no ${id} in ${rulesKey}`);
      expect(tools.shelf.creatureOf(key)?.variant).toBe(key.variant);
      return key.variant;
    });
  }

  it.each([
    ['5.2.1', 'half-dragon', 5],
    ['5.2.1', 'swarm-of-insects', 2],
    ['5.1', 'swarm-of-insects', 5],
  ] as const)(
    'are each of one of the kinds the book leaves to pick from, and stay so (%s %s)',
    async (edition, id, of) => {
      const tools = await toolsOf(edition);
      const kinds = kindsOf(tools, id, 40);
      expect(new Set(kinds).size).toBe(of);
      expect(kinds).not.toContain(undefined);
      expect(kindsOf(tools, id, 40)).toEqual(kinds);
      expect(kindsOf(tools, id, 40, 'other')).not.toEqual(kinds);
    }
  );

  it('are of no kind where the book tells of none', async () => {
    expect(kindsOf(await toolsOf('5.2.1'), 'goblin-warrior', 2)).toEqual([undefined, undefined]);
  });
});
