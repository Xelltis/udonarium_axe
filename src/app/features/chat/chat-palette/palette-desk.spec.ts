import { TestBed } from '@angular/core/testing';
import { DisclosureService } from '@axe/application/permission/disclosure.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PaletteDesk, palettesSideBySide } from '@axe/features/chat/chat-palette/palette-desk';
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

  it('hands what it holds to another desk, which goes on from there', () => {
    for (const one of [goblin, golem]) desk.open(one.identifier);
    desk.open(goblin.identifier);
    desk.sideBySide.set(true);
    const other = TestBed.runInInjectionContext(() => new PaletteDesk());

    other.takeOver(desk.state());

    expect(other.pieces()).toEqual([goblin, golem]);
    expect(other.current()).toBe(goblin);
    expect(other.sideBySide()).toBe(true);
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
});

describe('palettesSideBySide', () => {
  it('stands as many as there is room for, the one turned to always among them', () => {
    expect(palettesSideBySide(['a', 'b', 'c'], 'a', 762)).toEqual(['a', 'b', 'c']);
    expect(palettesSideBySide(['a', 'b', 'c'], 'a', 500)).toEqual(['a', 'b']);
    expect(palettesSideBySide(['a', 'b', 'c'], 'c', 500)).toEqual(['a', 'c']);
    expect(palettesSideBySide(['a', 'b', 'c'], 'c', 200)).toEqual(['c']);
    expect(palettesSideBySide([], null, 500)).toEqual([]);
  });
});
