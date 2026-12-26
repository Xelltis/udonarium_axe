import { TestBed } from '@angular/core/testing';
import { CarryOutService } from '@axe/application/tabletop/carry-out.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card } from '@axe/domain/card/card';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DiceSymbol, DiceType } from '@axe/domain/dice/dice-symbol';
import { DisclosureMode } from '@axe/domain/disclosure/disclosure';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { TextNote } from '@axe/domain/tabletop/text-note';
import { beMyself } from '@axe/testing/peer-context-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('CarryOutService', () => {
  let service: CarryOutService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    beMyself('me');
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.userId = 'me';
    PeerCursor.myCursor.role = PeerRole.Player;
    service = TestBed.inject(CarryOutService);
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('lets out what this seat sees the whole of', () => {
    expect(service.refusalOf(GameCharacter.create('ミナ', 1, ''))).toBeNull();
    expect(service.refusalOf(TextNote.create('覚え', '本文', 5, 4, 3))).toBeNull();
  });

  it('keeps in a piece or a note not disclosed to this seat, and a piece whose name is kept back, but from its owner', () => {
    const goblin = GameCharacter.create('ゴブリン', 1, '');
    goblin.disclosureMode = DisclosureMode.GameMaster;
    const note = TextNote.create('秘密', '本文', 5, 4, 3);
    note.disclosureMode = DisclosureMode.GameMaster;
    const stranger = GameCharacter.create('黒幕', 1, '');
    stranger.hideName = true;

    expect([goblin, note, stranger].map((one) => service.refusalOf(one))).toEqual([
      'undisclosed',
      'undisclosed',
      'undisclosed',
    ]);

    goblin.owner = 'me';
    stranger.owner = 'me';
    expect([goblin, stranger].map((one) => service.refusalOf(one))).toEqual([null, null]);
  });

  it('keeps in a piece with a part that is kept back', () => {
    const dragon = GameCharacter.create('竜', 1, '');
    dragon.setLocation('table');
    const core = GameCharacter.create('核', 1, '');
    core.setLocation('table');
    core.ridingOn = dragon.identifier;
    core.rideSeat = 'part';
    expect(service.refusalOf(dragon)).toBeNull();

    core.disclosureMode = DisclosureMode.GameMaster;
    expect(service.refusalOf(dragon)).toBe('undisclosed');
  });

  it('keeps in a card face down and a die somebody else keeps, but from the game master', () => {
    const card = Card.create('切り札', 'front', 'back');
    card.faceDown();
    const die = DiceSymbol.create('ダイス', DiceType.D6, 1);
    die.owner = 'other';

    expect([card, die].map((one) => service.refusalOf(one))).toEqual(['faceHidden', 'faceHidden']);

    PeerCursor.myCursor.role = PeerRole.GameMaster;
    expect([card, die].map((one) => service.refusalOf(one))).toEqual([null, null]);
  });
});
