import { ObjectStore } from '@axe/core/sync/object-store';
import { Card } from '@axe/domain/card/card';
import { GameCharacter } from '@axe/domain/character/game-character';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';
import { BoardStash } from '@axe/domain/tabletop/board-switch/concealment';
import { canHearOn } from '@axe/domain/tabletop/board-switch/heard-host';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableTrigger } from '@axe/domain/tabletop/table-trigger';
import { Terrain } from '@axe/domain/tabletop/terrain';

describe('where a switch can hear what is said', () => {
  let table: GameTable;
  let elsewhere: GameTable;

  function tableNamed(name: string): GameTable {
    const made = new GameTable();
    made.name = name;
    made.initialize();
    return made;
  }

  function held(on: { appendChild(child: BoardSwitch): unknown }): BoardSwitch {
    const made = new BoardSwitch();
    made.initialize();
    on.appendChild(made);
    return made;
  }

  function block(name = '扉'): Terrain {
    return Terrain.create(name, 1, 1, 1, '', '');
  }

  beforeEach(() => {
    table = tableNamed('here');
    elsewhere = tableNamed('there');
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('hears on what stands on the table looked at, and on what stands on whichever one is', () => {
    const here = block();
    table.appendChild(here);
    const there = block();
    elsewhere.appendChild(there);
    const piece = GameCharacter.create('村人', 1, '');
    piece.location = { name: 'table', x: 0, y: 0 } as never;
    const away = GameCharacter.create('旅人', 1, '');
    away.location = { name: 'graveyard', x: 0, y: 0 } as never;

    expect(canHearOn(held(here), table)).toBe(true);
    expect(canHearOn(held(there), table)).toBe(false);
    expect(canHearOn(held(piece), table)).toBe(true);
    expect(canHearOn(held(away), table)).toBe(false);
  });

  it('hears on what the master put out of sight there, and not out of sight on another table', () => {
    const card = Card.create('防弾盾', '', '');
    card.location = { name: CONCEALED_LOCATION, x: 0, y: 0 } as never;
    const hidden = (on: GameTable): Terrain => {
      const stash = new BoardStash();
      stash.initialize();
      on.appendChild(stash);
      const kept = block();
      stash.appendChild(kept);
      return kept;
    };

    expect(canHearOn(held(card), table)).toBe(true);
    expect(canHearOn(held(hidden(table)), table)).toBe(true);
    expect(canHearOn(held(hidden(elsewhere)), table)).toBe(false);
  });

  it('hears on painted ground of that table, and through no switch on a face or put away for good', () => {
    const ground = new TableTrigger();
    ground.moment = 'press';
    ground.initialize();
    table.appendChild(ground);
    const far = new TableTrigger();
    far.moment = 'press';
    far.initialize();
    elsewhere.appendChild(far);
    const box = block();
    table.appendChild(box);
    const onTop = held(box);
    onTop.face = 'top';
    const worn = held(box);
    worn.retired = true;

    expect(canHearOn(held(ground), table)).toBe(true);
    expect(canHearOn(held(far), table)).toBe(false);
    expect(canHearOn(onTop, table)).toBe(false);
    expect(canHearOn(worn, table)).toBe(false);
  });
});
