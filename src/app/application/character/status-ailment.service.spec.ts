import { TestBed } from '@angular/core/testing';
import { StatusAilmentService } from '@axe/application/character/status-ailment.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { buffColorOf, buffIconOf } from '@axe/domain/character/buff-badge';
import { buffTimingOf } from '@axe/domain/character/buff-timing';
import { GameCharacter } from '@axe/domain/character/game-character';
import { newStatusAilment, StatusAilment } from '@axe/domain/character/status-ailment';
import { StatusAilmentCatalog } from '@axe/domain/character/status-ailment-catalog';
import { DataElement } from '@axe/domain/data/data-element';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('StatusAilmentService', () => {
  let service: StatusAilmentService;
  const created: GameCharacter[] = [];

  function character(name: string): GameCharacter {
    const made = GameCharacter.create(name, 1, '');
    created.push(made);
    return made;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    service = TestBed.inject(StatusAilmentService);
    service.save([]);
  });

  afterEach(() => {
    PeerCursor.myCursor = null!;
    for (const made of created.splice(0)) ObjectStore.instance.remove(made);
    service.save([]);
    StatusAilmentCatalog.forget();
  });

  describe('whether putting a state on plays its effect', () => {
    afterEach(() => {
      StatusAilmentCatalog.instance.playsEffectOnPlant = false;
    });

    it('is off until the room asks, and follows what the room asks', () => {
      expect(service.playsEffectOnPlant()).toBe(false);

      service.setPlaysEffectOnPlant(true);
      expect(service.playsEffectOnPlant()).toBe(true);
      expect(StatusAilmentCatalog.instance.playsEffectOnPlant).toBe(true);

      service.setPlaysEffectOnPlant(false);
      expect(service.playsEffectOnPlant()).toBe(false);
    });

    it('is not to be asked by a seat that may not edit the table', () => {
      PeerCursor.myCursor = { role: PeerRole.Guest, identifier: 'guest-cursor' } as PeerCursor;

      service.setPlaysEffectOnPlant(true);

      expect(service.playsEffectOnPlant()).toBe(false);
    });
  });

  describe('whether the pictures show the looks of the states', () => {
    afterEach(() => {
      StatusAilmentCatalog.instance.showsLooksOnPictures = false;
    });

    it('is off until the master asks, and follows what the master asks', () => {
      PeerCursor.myCursor = { role: PeerRole.GameMaster, identifier: 'gm-cursor' } as PeerCursor;
      expect(service.showsLooksOnPictures()).toBe(false);
      expect(service.mayChangeLooksOnPictures()).toBe(true);

      service.setShowsLooksOnPictures(true);
      expect(service.showsLooksOnPictures()).toBe(true);
      expect(StatusAilmentCatalog.instance.showsLooksOnPictures).toBe(true);

      service.setShowsLooksOnPictures(false);
      expect(service.showsLooksOnPictures()).toBe(false);
    });

    it.each([PeerRole.Player, PeerRole.Guest])(
      'is not to be asked by the seat of role %s, which only the master may',
      (role) => {
        PeerCursor.myCursor = { role, identifier: 'cursor' } as PeerCursor;
        expect(service.mayChangeLooksOnPictures()).toBe(false);

        service.setShowsLooksOnPictures(true);

        expect(service.showsLooksOnPictures()).toBe(false);
        expect(StatusAilmentCatalog.instance.showsLooksOnPictures).toBe(false);
      }
    );
  });

  describe('the catalogue', () => {
    it('takes a state and gives it back', () => {
      service.add('毒');

      expect(service.ailments().map((entry) => entry.name)).toEqual(['毒']);
    });

    it('refuses a second state of the same name, which would be a second column', () => {
      service.add('毒');
      service.add('毒');

      expect(service.ailments()).toHaveLength(1);
    });

    it('refuses one with nothing to call it', () => {
      expect(service.add('   ')).toBeNull();
      expect(service.ailments()).toEqual([]);
    });

    it('refuses a name of more than one word or with a colon, which could not be read back, and says why', () => {
      expect([service.nameRefusal('行動 不能'), service.nameRefusal('毒:強'), service.nameRefusal(' 毒 ')]).toEqual([
        'notOneWord',
        'notOneWord',
        null,
      ]);
      expect(service.add('行動 不能')).toBeNull();
      expect(service.add('毒:強')).toBeNull();
      expect(service.ailments()).toEqual([]);

      service.add(' 毒 ');
      expect(service.nameRefusal('毒')).toBe('taken');
      expect(service.ailments().map((entry) => entry.name)).toEqual(['毒']);
    });

    it('writes a change only where every field but the effect is one word', () => {
      const poison = service.add('毒')!;

      expect(service.change('毒', { ...poison, icon: '☠ ☠' })).toBe(false);
      expect(service.change('毒', { ...poison, icon: '☠', effect: '毎ラウンド HP-1' })).toBe(true);

      expect(service.ailments()[0]).toMatchObject({ icon: '☠', effect: '毎ラウンド HP-1' });
    });

    it('lets a seat that may not edit the table add, change, move, take away or replace nothing', () => {
      service.add('毒');
      service.add('麻痺');
      PeerCursor.myCursor = { role: PeerRole.Guest, identifier: 'guest-cursor' } as PeerCursor;

      expect(service.add('気絶')).toBeNull();
      expect(service.change('毒', { ...newStatusAilment('毒'), color: 'red' })).toBe(false);
      service.move('麻痺', -1);
      service.remove('毒');
      service.save([]);

      expect(service.ailments().map((entry) => [entry.name, entry.color])).toEqual([
        ['毒', ''],
        ['麻痺', ''],
      ]);
    });

    it('moves one along the order the columns stand in', () => {
      service.add('毒');
      service.add('麻痺');
      service.add('気絶');

      service.move('気絶', -1);

      expect(service.ailments().map((entry) => entry.name)).toEqual(['毒', '気絶', '麻痺']);
    });

    it('leaves the order alone at either end', () => {
      service.add('毒');
      service.add('麻痺');

      service.move('毒', -1);
      service.move('麻痺', 1);

      expect(service.ailments().map((entry) => entry.name)).toEqual(['毒', '麻痺']);
    });

    it('takes one away', () => {
      service.add('毒');
      service.add('麻痺');

      service.remove('毒');

      expect(service.ailments().map((entry) => entry.name)).toEqual(['麻痺']);
    });
  });

  describe('putting one on a piece', () => {
    it('writes it down as a buff, dressed the way the catalogue says', () => {
      const goblin = character('ゴブリン');
      service.add('毒');
      service.save([{ ...service.ailments()[0], color: 'green', icon: '☠', effect: '毎ラウンド HP-1' }]);

      service.plant(goblin, service.ailments()[0]);

      const buff = goblin.buffs.find('毒')!;
      expect(buff).toBeTruthy();
      expect(buffColorOf(buff)).toBe('green');
      expect(buffIconOf(buff)).toBe('☠');
      expect(`${buff.currentValue}`).toBe('毎ラウンド HP-1');
    });

    it('holds a state with no rounds until it is taken away', () => {
      const goblin = character('ゴブリン');
      service.add('毒');

      service.plant(goblin, service.ailments()[0]);

      expect(buffTimingOf(goblin.buffs.find('毒')!)).toBe('none');
    });

    it('counts a state with rounds down with them', () => {
      const goblin = character('ゴブリン');
      service.add('加護');
      service.save([{ ...service.ailments()[0], rounds: 3, timing: 'roundEnd' }]);

      service.plant(goblin, service.ailments()[0]);

      const buff = goblin.buffs.find('加護')!;
      expect(parseInt(`${buff.value}`)).toBe(3);
      expect(buffTimingOf(buff)).toBe('roundEnd');
    });

    it('puts on a state the piece has nothing of its own for', () => {
      const rock = character('岩');
      service.add('燃焼');

      service.plant(rock, service.ailments()[0]);

      expect(service.isOn(rock, '燃焼')).toBe(true);
    });

    it('leaves one of it, however often it is put on', () => {
      const goblin = character('ゴブリン');
      service.add('毒');

      service.plant(goblin, service.ailments()[0]);
      service.plant(goblin, service.ailments()[0]);

      const container = goblin.buffDataElement!.children[0];
      expect(container.children.filter((buff) => buff.name === '毒')).toHaveLength(1);
    });

    it('takes it off again', () => {
      const goblin = character('ゴブリン');
      service.add('毒');
      service.plant(goblin, service.ailments()[0]);

      service.pull(goblin, '毒');

      expect(service.isOn(goblin, '毒')).toBe(false);
    });

    it('puts one on and takes it off from a tick, for a seat that may edit the table', () => {
      PeerCursor.myCursor = { role: PeerRole.Player, identifier: 'player-cursor' } as PeerCursor;
      const goblin = character('ゴブリン');
      service.add('毒');
      const poison = service.ailments()[0];

      service.toggle(goblin, poison, true);
      expect(service.isOn(goblin, '毒')).toBe(true);
      service.toggle(goblin, poison, false);
      expect(service.isOn(goblin, '毒')).toBe(false);
    });

    it('puts nothing on and takes nothing off from a tick of a guest', () => {
      const goblin = character('ゴブリン');
      service.add('毒');
      const poison = service.ailments()[0];
      service.add('麻痺');
      service.plant(goblin, service.ailments()[1]);
      PeerCursor.myCursor = { role: PeerRole.Guest, identifier: 'guest-cursor' } as PeerCursor;

      service.toggle(goblin, poison, true);
      service.toggle(goblin, service.ailments()[1], false);

      expect(service.isOn(goblin, '毒')).toBe(false);
      expect(service.isOn(goblin, '麻痺')).toBe(true);
    });

    it('says nothing is on a piece that was never given one', () => {
      expect(service.isOn(character('通行人'), '毒')).toBe(false);
    });

    it('leaves a state already put on where it is when the catalogue drops it', () => {
      const goblin = character('ゴブリン');
      service.add('毒');
      service.plant(goblin, service.ailments()[0]);

      service.remove('毒');

      expect(service.isOn(goblin, '毒')).toBe(true);
    });
  });
});

describe('StatusAilmentService and the statuses a state moves', () => {
  let service: StatusAilmentService;
  const created: GameCharacter[] = [];

  function walker(move: number): GameCharacter {
    const made = GameCharacter.create('歩き手', 1, '');
    DataElement.findElementByReference(made.rootDataElement!, '移動')!.value = move;
    created.push(made);
    return made;
  }

  const moveOf = (piece: GameCharacter) =>
    Number(DataElement.findElementByReference(piece.rootDataElement!, '移動')!.value);

  const binding = (over: Partial<StatusAilment> = {}): StatusAilment => ({
    ...newStatusAilment('拘束'),
    stat: '移動',
    op: '=',
    amount: '0',
    ...over,
  });

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    service = TestBed.inject(StatusAilmentService);
    service.save([]);
  });

  afterEach(() => {
    for (const made of created.splice(0)) ObjectStore.instance.remove(made);
    service.save([]);
    StatusAilmentCatalog.forget();
  });

  it('holds the status where the state says while it is worn', () => {
    const piece = walker(8);

    service.plant(piece, binding());

    expect(moveOf(piece)).toBe(0);
  });

  it('gives back exactly what it took when the state comes off', () => {
    const piece = walker(8);
    service.plant(piece, binding());

    service.pull(piece, '拘束');

    expect(moveOf(piece)).toBe(8);
  });

  it('moves a status by an amount where the state asks for that instead', () => {
    const piece = walker(8);

    service.plant(piece, binding({ name: '鈍足', op: '-', amount: '3' }));

    expect(moveOf(piece)).toBe(5);
  });

  it('leaves the sheet alone for a state that names no status', () => {
    const piece = walker(8);

    service.plant(piece, newStatusAilment('毒'));

    expect(moveOf(piece)).toBe(8);
  });

  it('goes on as a plain mark where the sheet has no such status', () => {
    const piece = walker(8);

    service.plant(piece, binding({ stat: '飛行' }));

    expect(service.isOn(piece, '拘束')).toBe(true);
    expect(moveOf(piece)).toBe(8);
  });
});
