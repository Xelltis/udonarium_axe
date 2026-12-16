import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import { chainMayGoOn, MAX_SWITCH_CHAIN, switchNamedBy } from '@axe/domain/tabletop/board-switch/switch-chain';
import { Terrain } from '@axe/domain/tabletop/terrain';

describe('switches setting switches going', () => {
  afterEach(() => {
    const store = ObjectStore.instance;
    for (const held of [
      ...store.getObjects(BoardSwitch),
      ...store.getObjects(Terrain),
      ...store.getObjects(GameCharacter),
    ])
      held.destroy();
  });

  function hang(host: Terrain | GameCharacter, face = ''): BoardSwitch {
    const held = new BoardSwitch();
    held.initialize();
    held.face = face;
    host.appendChild(held);
    return held;
  }

  function wall(name: string): Terrain {
    const made = Terrain.create(name, 1, 1, 1, 'stone', 'slab');
    return made;
  }

  it('goes on five deep past the switch pressed, and no further', () => {
    const chain = ['first'];
    for (let depth = 1; depth <= MAX_SWITCH_CHAIN; depth++) {
      expect(chainMayGoOn(chain, `next${depth}`), `depth ${depth}`).toBe(true);
      chain.push(`next${depth}`);
    }

    expect(chain).toHaveLength(MAX_SWITCH_CHAIN + 1);
    expect(chainMayGoOn(chain, 'one more')).toBe(false);
  });

  it('never sets a switch going twice in one press, the one pressed first among them', () => {
    expect(chainMayGoOn(['lever', 'door'], 'lever')).toBe(false);
    expect(chainMayGoOn(['lever', 'door'], 'door')).toBe(false);
    expect(chainMayGoOn(['lever', 'door'], 'gate')).toBe(true);
  });

  it('finds a switch by where its thing was chosen, else by its name, and on the face named', () => {
    const gate = wall('門');
    const whole = hang(gate);
    const north = hang(gate, 'n');
    const goblin = GameCharacter.create('ゴブリン', 1, '');
    const onGoblin = hang(goblin);
    const all = [whole, north, onGoblin];

    expect(switchNamedBy(all, { identifier: gate.identifier, name: '', face: '' })).toBe(whole);
    expect(switchNamedBy(all, { identifier: 'gone', name: '門', face: 'n' })).toBe(north);
    expect(switchNamedBy(all, { identifier: '', name: 'ゴブリン', face: '' })).toBe(onGoblin);
    expect(switchNamedBy(all, { identifier: gate.identifier, name: '', face: 'e' })).toBeNull();
  });

  it('finds none where nothing answers, or two things go by the name', () => {
    const one = hang(wall('扉'));
    const other = hang(wall('扉'));

    expect(switchNamedBy([one, other], { identifier: '', name: '扉', face: '' })).toBeNull();
    expect(switchNamedBy([one, other], { identifier: '', name: '', face: '' })).toBeNull();
    expect(switchNamedBy([one, other], { identifier: 'gone', name: '宝箱', face: '' })).toBeNull();
  });
});
