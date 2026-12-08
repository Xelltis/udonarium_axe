import { TestBed } from '@angular/core/testing';
import { emitResourceEditMessage } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { newStatusAilment } from '@axe/domain/character/status-ailment';
import { StatusAilmentCatalog } from '@axe/domain/character/status-ailment-catalog';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { PictureEffectChatEventHandlerService } from '@axe/features/character/picture-effect-chat/picture-effect-chat-event-handler.service';
import { keepPlayersToOwnPieces, pieceHeldBy, sitAsPlayerInRoom } from '@axe/testing/play-limits-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('PictureEffectChatEventHandlerService', () => {
  let seat: PeerCursor;
  let mine: GameCharacter;
  let theirs: GameCharacter;

  /**
   * Says a line as a piece the way the chat hands it on once it is said: aimed at the pieces given,
   * one copy for each, or at nobody.
   */
  function say(text: string, sendFrom: string, aimedAt: GameCharacter[] = [], fromSelf = true): ChatMessage {
    const message = new ChatMessage();
    message.text = text;
    message.sendFrom = sendFrom;
    message.from = fromSelf ? 'me' : 'someone';
    message.originFrom = message.from;
    message.initialize();
    emitResourceEditMessage({
      messageIdentifier: message.identifier,
      messageTargetContext: aimedAt.length > 0 ? aimedAt.map((object) => ({ text, object })) : [{ text, object: null }],
    });
    return message;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    seat = sitAsPlayerInRoom('me');
    TestBed.inject(PictureEffectChatEventHandlerService);
    mine = pieceHeldBy('me', '戦士');
    theirs = pieceHeldBy('someone', 'ゴブリン');
  });

  afterEach(() => {
    keepPlayersToOwnPieces(false);
    seat.destroy();
    PeerCursor.myCursor = null!;
    for (const piece of ObjectStore.instance.getObjects<GameCharacter>(GameCharacter)) piece.destroy();
    for (const line of ObjectStore.instance.getObjects<ChatMessage>(ChatMessage)) line.destroy();
    ObjectStore.instance.clearDeleteHistory();
  });

  it('lays the state a line names on the piece that spoke, and takes every effect off for having none', () => {
    say('うっ…… 《見た目:毒》', mine.identifier);
    expect(mine.pictureEffects).toBe('blink:flash/green');

    say('《look:color:mono motion:sway》', mine.identifier);
    expect(mine.pictureEffects).toBe('color:mono motion:sway');

    say('《외형:없음》', mine.identifier);
    expect(mine.pictureEffects).toBe('');
  });

  it('has a line that lays a look on its speaker keep that look, and one aimed at others keep the speaker’s own', () => {
    mine.pictureEffects = 'color:mono';

    const laying = say('《見た目:毒》', mine.identifier);
    expect(laying.pictureEffects).toBe('blink:flash/green');

    const aiming = say('《見た目:震える》', mine.identifier, [theirs]);
    expect(aiming.pictureEffects ?? '').toBe('');
  });

  it('changes the family of a kind a line names, and takes one family off, keeping the others', () => {
    say('《見た目:色を重ねる》', mine.identifier);
    expect(mine.pictureEffects).toBe('color:tint/green');

    say('《look:Tremble》', mine.identifier);
    expect(mine.pictureEffects).toBe('color:tint/green motion:tremble');

    say('《외형:흔들림》', mine.identifier);
    expect(mine.pictureEffects).toBe('color:tint/green motion:sway');

    say('《見た目:動き:なし》', mine.identifier);
    expect(mine.pictureEffects).toBe('color:tint/green');
  });

  it('changes one family of each piece a line is aimed at, each keeping its own others', () => {
    mine.pictureEffects = 'color:mono';
    theirs.pictureEffects = 'glow:pink motion:hop';

    say('t: 《見た目:点滅》', mine.identifier, [mine, theirs]);

    expect([mine.pictureEffects, theirs.pictureEffects]).toEqual([
      'color:mono blink:blink',
      'glow:pink motion:hop blink:blink',
    ]);
  });

  describe('naming a state the room lists', () => {
    afterEach(() => {
      StatusAilmentCatalog.instance.ailments = [];
    });

    it('lays the look the room gives it, and nothing for a state it gives none', () => {
      StatusAilmentCatalog.instance.ailments = [
        { ...newStatusAilment('猛毒'), look: 'color:tint/purple blink:flash/green' },
        newStatusAilment('呪い'),
      ];

      say('《見た目:猛毒》', mine.identifier);
      expect(mine.pictureEffects).toBe('color:tint/purple blink:flash/green');

      say('《見た目:呪い》', mine.identifier);
      expect(mine.pictureEffects).toBe('color:tint/purple blink:flash/green');
    });

    it('lays the room’s look before that of the state of the same name', () => {
      StatusAilmentCatalog.instance.ailments = [{ ...newStatusAilment('毒'), look: 'color:tint/green motion:wobble' }];

      say('《見た目:毒》', mine.identifier);

      expect(mine.pictureEffects).toBe('color:tint/green motion:wobble');
    });
  });

  it('lays it on the pieces a line is aimed at instead, and not on the piece that spoke', () => {
    const other = pieceHeldBy('', 'オーク');

    say('2d6 t:HP-3 《見た目:麻痺》', mine.identifier, [theirs, other]);

    expect([mine.pictureEffects, theirs.pictureEffects, other.pictureEffects]).toEqual([
      '',
      'color:tint/yellow motion:tremble',
      'color:tint/yellow motion:tremble',
    ]);
  });

  it('lays only the first look a line asks for, and nothing for words naming none', () => {
    say('《見た目:睡眠》《見た目:石化》', mine.identifier);
    expect(mine.pictureEffects).toBe('color:dark motion:sway');

    say('《見た目:猛毒》', mine.identifier);
    expect(mine.pictureEffects).toBe('color:dark motion:sway');
  });

  it('lays a part’s look on its body, which shows it', () => {
    const head = pieceHeldBy('me', '頭');
    head.ridingOn = mine.identifier;
    head.rideSeat = 'part';

    say('《見た目:混乱》', head.identifier);

    expect([head.pictureEffects, mine.pictureEffects]).toEqual(['', 'color:tint/purple motion:sway']);
  });

  it('lays nothing for a line another seat said, which that seat lays', () => {
    say('《見た目:毒》', mine.identifier, [], false);

    expect(mine.pictureEffects).toBe('');
  });

  describe('where the room keeps its players to their own pieces', () => {
    beforeEach(() => keepPlayersToOwnPieces(true));

    it('lays a look on another’s piece through a line aimed at it, as such a line changes its values', () => {
      say('t: 《見た目:出血》', mine.identifier, [theirs]);

      expect(theirs.pictureEffects).toBe('blink:flash/red');
    });

    it('lays none on another’s piece the line is said as, which the seat may not handle', () => {
      say('《見た目:出血》', theirs.identifier);

      expect(theirs.pictureEffects).toBe('');
    });
  });

  it('lays nothing for a guest, even through a line aimed at a piece', () => {
    seat.role = PeerRole.Guest;

    say('t: 《見た目:毒》', mine.identifier, [theirs]);
    say('《見た目:毒》', mine.identifier);

    expect([mine.pictureEffects, theirs.pictureEffects]).toEqual(['', '']);
  });
});
