import { TestBed } from '@angular/core/testing';
import { NpcDragService } from '@axe/application/tabletop/npc-drag.service';
import { NpcBarService } from '@axe/application/ui/npc-bar.service';
import { GameCharacter } from '@axe/domain/character/game-character';

function makeCharacter(name: string, isNpc = false): GameCharacter {
  const character = GameCharacter.create(name, 1, '');
  character.isNpc = isNpc;
  return character;
}

describe('NpcDragService', () => {
  let service: NpcDragService;

  beforeEach(() => {
    service = TestBed.inject(NpcDragService);
  });

  it('holds the character through a drag', () => {
    const npc = makeCharacter('A');
    service.begin(npc);
    expect(service.character()).toBe(npc);
  });

  it('registers the character on a drop and lets go', () => {
    const npc = makeCharacter('B', false);
    service.begin(npc);
    service.end(true);
    expect(npc.isNpc).toBe(true);
    expect(service.character()).toBeNull();
  });

  it('registers nothing on a cancel and lets go all the same', () => {
    const npc = makeCharacter('C', false);
    service.begin(npc);
    service.end(false);
    expect(npc.isNpc).toBe(false);
    expect(service.character()).toBeNull();
  });

  describe('the part of the NPCs the bar lists', () => {
    function carriedFrom(location: string, isNpc = false): GameCharacter {
      const piece = makeCharacter('D', isNpc);
      piece.location.name = location;
      service.begin(piece);
      return piece;
    }

    it('turns to all of them where it would leave out the piece just let go over the bar', () => {
      const bar = TestBed.inject(NpcBarService);
      bar.setScope('away');

      carriedFrom('table');
      service.end(true);

      expect(bar.scope()).toBe('all');
    });

    it('stays as picked where it lists the piece, and where the piece was let go elsewhere', () => {
      const bar = TestBed.inject(NpcBarService);
      bar.setScope('table');

      carriedFrom('table');
      service.end(true);
      expect(bar.scope()).toBe('table');

      carriedFrom('common');
      service.end(false);
      expect(bar.scope()).toBe('table');
    });

    it('stays as picked for a piece the bar lists under no scope, as one in the graveyard', () => {
      const bar = TestBed.inject(NpcBarService);
      bar.setScope('table');
      bar.search.set('ゴブリン');

      carriedFrom('graveyard');
      service.end(true);

      expect([bar.scope(), bar.search()]).toEqual(['table', 'ゴブリン']);
    });

    it('searches for nothing where the words searched for would leave the piece just let go out, and keeps them where they would not', () => {
      const bar = TestBed.inject(NpcBarService);
      bar.search.set('ゴブリン');

      const orc = carriedFrom('table');
      orc.name = 'オーク';
      service.end(true);
      expect(bar.search()).toBe('');

      bar.search.set('ＯＲＣ');
      const again = carriedFrom('table');
      again.name = 'ORC';
      service.end(true);
      expect(bar.search()).toBe('ＯＲＣ');
    });

    it('turns for a piece already an NPC too, which the reader let go over the bar to find', () => {
      const bar = TestBed.inject(NpcBarService);
      bar.setScope('table');

      carriedFrom('common', true);
      service.end(true);

      expect(bar.scope()).toBe('all');
    });
  });
});
