import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { LightSource } from '@axe/domain/tabletop/light-source';
import { lightSourcesOn } from '@axe/domain/tabletop/table-lights';

describe('lightSourcesOn()', () => {
  const made: { destroy: () => void }[] = [];

  function table(identifier: string): GameTable {
    const created = new GameTable(identifier);
    created.initialize();
    made.push(created);
    return created;
  }

  function light(identifier: string, standingOn?: GameTable): LightSource {
    const created = new LightSource(identifier);
    created.initialize();
    created.location.name = 'table';
    if (standingOn) standingOn.appendChild(created);
    made.push(created);
    return created;
  }

  afterEach(() => {
    for (const object of made.splice(0)) object.destroy();
  });

  it('shows the lights standing on the table being looked at', () => {
    const here = table('table-here');
    const mine = light('light-mine', here);

    expect(lightSourcesOn(here)).toEqual([mine]);
  });

  it('leaves the lights of another table on that table', () => {
    const here = table('table-here');
    const elsewhere = table('table-elsewhere');
    light('light-elsewhere', elsewhere);

    expect(lightSourcesOn(here)).toEqual([]);
  });

  /**
   * A room saved before lights belonged to a table carries lights outside any table, the way a
   * piece still sits. They are shown wherever the reader is looking, which is how they were
   * shown when the room was saved.
   */
  it('carries a light saved before lights belonged to a table onto every table', () => {
    const here = table('table-here');
    const there = table('table-there');
    const old = light('light-from-an-old-save');
    ObjectStore.instance.add(old);

    expect(lightSourcesOn(here)).toContain(old);
    expect(lightSourcesOn(there)).toContain(old);
    expect(lightSourcesOn(null)).toContain(old);
  });

  it('leaves out a light that is not standing on the table at all', () => {
    const here = table('table-here');
    const put = light('light-in-a-bag', here);
    put.location.name = 'somewhere-else';

    expect(lightSourcesOn(here)).toEqual([]);
  });

  describe('a light following a piece', () => {
    function piece(place: string): GameCharacter {
      const created = new GameCharacter();
      created.initialize();
      created.setLocation(place);
      made.push(created);
      return created;
    }

    it.each([CONCEALED_LOCATION, 'graveyard', 'common'])('is off the table while its piece is in %s', (place) => {
      const here = table('table-here');
      const carried = light('light-carried', here);
      const carrier = piece(place);
      carried.followingCharacterIdentifier = carrier.identifier;

      expect(lightSourcesOn(here)).toEqual([]);

      carrier.setLocation('table');

      expect(lightSourcesOn(here)).toEqual([carried]);
    });

    it('stays where it lies once its piece is gone from the room', () => {
      const here = table('table-here');
      const left = light('light-left', here);
      left.followingCharacterIdentifier = 'a-piece-deleted-since';

      expect(lightSourcesOn(here)).toEqual([left]);
    });
  });
});
