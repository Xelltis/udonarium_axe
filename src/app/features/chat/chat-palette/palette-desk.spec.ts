import { TestBed } from '@angular/core/testing';
import { DisclosureService } from '@axe/application/permission/disclosure.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DataElement } from '@axe/domain/data/data-element';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { PaletteDesk } from '@axe/features/chat/chat-palette/palette-desk';
import { keepPlayersToOwnPieces, sitAsPlayerInRoom } from '@axe/testing/play-limits-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('PaletteDesk', () => {
  const made: GameCharacter[] = [];
  let desk: PaletteDesk;
  let goblin: GameCharacter;
  let golem: GameCharacter;
  let knight: GameCharacter;

  function piece(name: string): GameCharacter {
    const character = GameCharacter.create(name, 1, '');
    made.push(character);
    return character;
  }

  beforeEach(() => {
    PeerCursor.createMyCursor();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    [goblin, golem, knight] = ['ゴブリン', 'ゴーレム', '騎士'].map(piece);
    desk = TestBed.runInInjectionContext(() => new PaletteDesk());
  });

  afterEach(() => {
    keepPlayersToOwnPieces(false);
    vi.restoreAllMocks();
    for (const character of made.splice(0)) ObjectStore.instance.remove(character);
  });

  it('keeps the palettes of the pieces got out, turned to the last, and back to one without moving it', () => {
    for (const one of [goblin, golem, knight]) desk.open(one.identifier);
    expect(desk.current()).toBe(knight);

    desk.open(goblin.identifier);

    expect(desk.current()).toBe(goblin);
    expect(desk.pieces()).toEqual([goblin, golem, knight]);
  });

  it('has a palette stand where it is moved to, there and on every desk, and the next time', () => {
    for (const one of [goblin, golem, knight]) desk.open(one.identifier);
    desk.moveTo(desk.out()[2], 0);
    expect(desk.pieces()).toEqual([knight, goblin, golem]);
    expect(desk.current()).toBe(knight);

    const other = TestBed.runInInjectionContext(() => new PaletteDesk());
    for (const one of [golem, goblin, piece('新顔'), knight]) other.open(one.identifier);
    expect(other.pieces().map(({ name }) => name)).toEqual(['騎士', 'ゴブリン', 'ゴーレム', '新顔']);

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    const later = TestBed.runInInjectionContext(() => new PaletteDesk());
    for (const one of [goblin, knight]) later.open(one.identifier);
    expect(later.pieces()).toEqual([knight, goblin]);
  });

  it('moves a crowd as one, and one more of its kind stands with it', () => {
    const [a, b] = ['オークA', 'オークB'].map(piece);
    for (const one of [a, b]) one.chatPalette!.setPalette('2d6 斧');
    for (const one of [goblin, a, golem]) desk.open(one.identifier);

    desk.moveTo(desk.out()[1], 2);

    expect(desk.pieces()).toEqual([goblin, golem, a, b]);
  });

  it('takes in what stood on another desk, at a place among its own, and turns to it', () => {
    for (const one of [goblin, golem]) desk.open(one.identifier);
    const other = TestBed.runInInjectionContext(() => new PaletteDesk());
    other.open(knight.identifier);

    expect(desk.takeIn(other.out()[0], 1)).toBe(true);

    expect(desk.pieces()).toEqual([goblin, knight, golem]);
    expect(desk.current()).toBe(knight);
  });

  it('turns to the one after a palette put away, or else before it', () => {
    for (const one of [goblin, golem, knight]) desk.open(one.identifier);
    desk.open(golem.identifier);

    desk.putAway(golem.identifier);
    expect(desk.current()).toBe(knight);
    desk.putAway(knight.identifier);
    expect(desk.current()).toBe(goblin);
    desk.putAway(goblin.identifier);
    expect([desk.current(), desk.pieces()]).toEqual([null, []]);
  });

  it('gets out no palette this seat may not see into, or not speak from', () => {
    sitAsPlayerInRoom('me');
    knight.owner = 'me';
    golem.owner = 'someone';
    keepPlayersToOwnPieces(true);
    vi.spyOn(TestBed.inject(DisclosureService), 'canView').mockImplementation((one) => one !== goblin);

    expect([goblin, golem, knight].map((one) => desk.open(one.identifier))).toEqual([false, false, true]);
    expect(desk.pieces()).toEqual([knight]);
  });

  it('gives a player the voice of a piece of theirs or nobody’s whose palette is turned to, and a game master none', () => {
    sitAsPlayerInRoom('me');
    knight.owner = 'me';
    golem.owner = 'someone';
    const voices = [knight, golem, goblin].map((one) => {
      desk.open(one.identifier);
      return desk.voice();
    });
    expect(voices).toEqual([knight.identifier, null, goblin.identifier]);

    PeerCursor.myCursor.role = PeerRole.GameMaster;
    TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);
    expect(desk.voice()).toBeNull();
  });

  it('hands what it holds to another desk, which goes on from there', () => {
    for (const one of [goblin, golem]) desk.open(one.identifier);
    desk.open(goblin.identifier);
    const other = TestBed.runInInjectionContext(() => new PaletteDesk());

    other.takeOver(desk.state());

    expect(other.pieces()).toEqual([goblin, golem]);
    expect(other.current()).toBe(goblin);
  });

  it('uses the number to beat where a line of the palettes out holds one, a variable or a line under another tab among them', () => {
    const caster = piece('術者');
    caster.chatPalette!.setPalette('2d6+3 攻撃\n◆◆抵抗\n2d6+{生命抵抗} 生命抵抗');
    desk.open(caster.identifier);
    expect(desk.usesTargetNumber()).toBe(false);

    caster.chatPalette!.setPalette('//抵抗=2d6>={目標値}\n2d6+3 攻撃');
    TestBed.inject(ObjectChangeService).notifyChanged(caster.chatPalette!.identifier);
    expect(desk.usesTargetNumber()).toBe(true);

    caster.chatPalette!.setPalette('2d6+3 攻撃\n◆◆抵抗\n2d6>={目標値} 生命抵抗');
    TestBed.inject(ObjectChangeService).notifyChanged(caster.chatPalette!.identifier);
    expect(desk.usesTargetNumber()).toBe(true);
  });

  it('tells of a piece among those out with portraits to choose from, as it is given another', () => {
    const portraits = knight.imageDataElement!;
    desk.open(goblin.identifier);
    desk.open(knight.identifier);
    expect(desk.usesPortraits()).toBe(false);

    for (const face of ['笑顔', '怒り']) portraits.appendChild(DataElement.create(face, face, { type: 'image' }));
    TestBed.inject(ObjectChangeService).notifyChanged(portraits.identifier);
    expect(desk.usesPortraits()).toBe(true);

    desk.putAway(knight.identifier);
    expect(desk.usesPortraits()).toBe(false);
  });

  describe('with a crowd played from one palette', () => {
    let crowd: GameCharacter[];

    /** What is out as its row shows it: what each is called, and the marks of a crowd. */
    const out = () =>
      desk.out().map(({ piece: one, crowd: kind }) => {
        return kind ? `${kind.name} ${kind.members.map(({ mark }) => mark).join('')}` : one.name;
      });

    beforeEach(() => {
      crowd = ['オークB', 'オークA', 'オークC'].map(piece);
      for (const one of crowd) one.chatPalette!.setPalette('2d6+5 棍棒');
    });

    it('stands them on the desk as one, whichever is got out, in the order of their marks', () => {
      desk.open(knight.identifier);
      desk.open(crowd[0].identifier);

      expect(out()).toEqual(['騎士', 'オーク ABC']);
      expect(desk.current()).toBe(crowd[0]);
      expect(desk.sayers()).toEqual([crowd[0].identifier]);
      expect(desk.has(crowd[2].identifier)).toBe(true);
    });

    it('has a line said by all of them until one is picked, kept while another palette is turned to', () => {
      desk.open(knight.identifier);
      desk.open(crowd[0].identifier);
      desk.sayAsAll('オーク', true);
      const all = [crowd[1], crowd[0], crowd[2]].map((one) => one.identifier);
      expect(desk.sayers()).toEqual(all);

      desk.turnTo(desk.out()[0]);
      expect(desk.sayers()).toEqual([knight.identifier]);
      desk.turnTo(desk.out()[1]);
      expect(desk.sayers()).toEqual(all);

      desk.open(crowd[2].identifier);
      expect(desk.sayers()).toEqual([crowd[2].identifier]);
    });

    it('stays said by all of them as the box comes to speak as the one turned to', () => {
      desk.open(crowd[0].identifier);
      desk.sayAsAll('オーク', true);

      expect(desk.turnToSpeaker(crowd[0].identifier)).toBe(true);
      expect(desk.saysAsAll()).toBe(true);
      expect(desk.turnToSpeaker(crowd[1].identifier)).toBe(true);
      expect([desk.saysAsAll(), desk.current()]).toEqual([false, crowd[1]]);
      expect(desk.turnToSpeaker(PeerCursor.myCursor.identifier)).toBe(false);
      expect(desk.current()).toBe(crowd[1]);
    });

    it('puts them away together, and leaves the rest of them out as one is gone', () => {
      desk.open(crowd[1].identifier);
      crowd[1].setLocation('graveyard');
      TestBed.inject(ObjectChangeService).notifyChanged(crowd[1].identifier);

      expect(out()).toEqual(['オーク BC']);
      expect(desk.current()).toBe(crowd[0]);

      desk.putAway(crowd[2].identifier);
      expect(desk.pieces()).toEqual([]);
    });

    it('parts one from them as its palette is written anew', () => {
      desk.open(crowd[1].identifier);
      crowd[2].chatPalette!.setPalette('2d6+9 斧');
      TestBed.inject(ObjectChangeService).notifyChanged(crowd[2].chatPalette!.identifier);

      expect(out()).toEqual(['オーク AB', 'オークC']);
    });
  });
});
