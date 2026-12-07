import { TestBed } from '@angular/core/testing';
import { CharacterMacroService } from '@axe/application/chat/character-macro.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { resourceEditMessage$ } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatMessageContext, type ChatMessageTargetContext } from '@axe/domain/chat/chat-message';
import { type ChatOutgoing, composeChatOutgoing, composeStampOutgoing } from '@axe/domain/chat/chat-outgoing';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { TurnState } from '@axe/domain/tabletop/turn-state';
import { ChatSendService } from '@axe/features/chat/chat-send.service';
import { keepPlayersToOwnPieces, pieceHeldBy, sitAsPlayerInRoom } from '@axe/testing/play-limits-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

/** One way a line goes out said as a piece: what sets it off, through whichever window or tool does. */
interface WayToSay {
  readonly name: string;
  readonly say: (piece: GameCharacter) => unknown;
}

/** Whom the lines a way said went out as: the piece asked for, the reader, or nobody at all. */
type SaidAs = 'the piece' | 'the reader' | 'nothing';

describe('every way a line is said as a piece, where the room keeps a player to their own pieces', () => {
  let tab: ChatTab;
  let cursor: PeerCursor;
  const made: { destroy(): void }[] = [];

  const chat = () => TestBed.inject(ChatMessageService);
  const send = () => TestBed.inject(ChatSendService);
  const macro = () => TestBed.inject(CharacterMacroService);

  function typed(piece: GameCharacter, text: string): ChatOutgoing {
    return composeChatOutgoing({
      text,
      gameSystem: null,
      sendFrom: piece.identifier,
      sendTo: '',
      portraitIndex: 0,
      color: '',
      bubbles: { light: '', dark: '' },
      replyTo: '',
      quoteOf: '',
      toTicker: false,
    });
  }

  function stampAlone(piece: GameCharacter): ChatOutgoing {
    return composeStampOutgoing(
      { sendFrom: piece.identifier, sendTo: '', portraitIndex: 0, color: '', bubbles: { light: '', dark: '' } },
      'seal:ok',
      '［了解］'
    );
  }

  /**
   * Every way a reader says a line as a piece they chose, as the windows and tools that say lines go
   * through them: the chat window, its stream and the small screen's chat through the chat's sending,
   * the palette, the remote controller and the hotbar through the macros, novel mode straight to the
   * chat, and prepared words. A way added to say lines belongs here.
   */
  const WAYS_OF_SAYING: readonly WayToSay[] = [
    { name: 'a line typed into the chat', say: (piece) => send().send(tab, typed(piece, 'こんにちは')) },
    { name: 'a stamp sent alone from the chat', say: (piece) => send().send(tab, stampAlone(piece)) },
    {
      name: 'a stamp sent from the chat input',
      say: (piece) => chat().sendStamp(tab, 'seal:ok', '［了解］', piece.identifier),
    },
    { name: 'a line opening with a round command', say: (piece) => send().send(tab, typed(piece, '&RS 行くぞ')) },
    { name: 'a palette line', say: (piece) => macro().send(piece, 'こんにちは', { tab }) },
    {
      name: 'a line of a hotbar slot',
      say: (piece) => macro().sendAsCharacter(piece, 'こんにちは', { tab, gameSystem: null }),
    },
    { name: 'a notice of the remote controller', say: (piece) => macro().announce(piece, 'バフを付けました', { tab }) },
    {
      name: 'a line said in novel mode',
      say: (piece) => chat().sendMessage(tab, 'こんにちは', null, piece.identifier),
    },
    {
      name: 'prepared words said as a piece',
      say: (piece) => chat().sendVerbatim(tab, '覚悟しろ', { kind: 'character', character: piece }),
    },
  ];

  /** A notice of something done, said as whoever the reader last spoke as. */
  const AS_LAST_SPOKEN: WayToSay = {
    name: 'a notice said as whoever the reader last spoke as',
    say: (piece) => {
      cursor.lastControlSendFrom = piece.identifier;
      chat().sendSystemMessageAsLastSpeaker('投票を始めます', tab.identifier);
    },
  };

  /** The ways a line is said for a piece by what the master set up or the rules of play, not the reader. */
  const SAID_FOR_THE_READER: readonly WayToSay[] = [
    {
      name: 'the master’s words a switch says for whoever pressed it',
      say: (piece) => macro().sendAsCharacter(piece, '扉が開いた', { tab, gameSystem: null, mastersWords: true }),
    },
    {
      name: 'what the rules of play roll for a piece that fell',
      say: (piece) => macro().sendAsCharacter(piece, '1d6', { tab, gameSystem: null, rulesWords: true }),
    },
  ];

  /**
   * Whom each way's lines went out as, said as the piece, and the ways that sent a line as the piece
   * without asking the one place that answers whom a line may be said as.
   */
  async function saidAs(
    ways: readonly WayToSay[],
    piece: GameCharacter
  ): Promise<{ said: Record<string, SaidAs>; unasked: string[] }> {
    const said: Record<string, SaidAs> = {};
    const unasked: string[] = [];
    const asked: string[] = [];
    const lines: string[] = [];
    const maySendAs = chat().maySendAs.bind(chat());
    vi.spyOn(chat(), 'maySendAs').mockImplementation((sendFrom) => {
      asked.push(sendFrom);
      return maySendAs(sendFrom);
    });
    const addMessage = ChatTab.prototype.addMessage;
    vi.spyOn(ChatTab.prototype, 'addMessage').mockImplementation(function (this: ChatTab, context: ChatMessageContext) {
      lines.push(`${context.sendFrom ?? ''}`);
      return addMessage.call(this, context);
    });
    for (const way of ways) {
      asked.length = 0;
      lines.length = 0;
      await way.say(piece);
      said[way.name] = lines.includes(piece.identifier)
        ? 'the piece'
        : lines.includes(cursor.identifier)
          ? 'the reader'
          : 'nothing';
      if (lines.includes(piece.identifier) && !asked.includes(piece.identifier)) unasked.push(way.name);
      TestBed.inject(TurnOrderService).reset();
    }
    vi.restoreAllMocks();
    return { said, unasked };
  }

  function each(ways: readonly WayToSay[], as: SaidAs): Record<string, SaidAs> {
    return Object.fromEntries(ways.map((way) => [way.name, as]));
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    cursor = sitAsPlayerInRoom('me');
    tab = new ChatTab();
    tab.initialize();
    ObjectStore.instance.add(tab);
    made.push(tab);
    TestBed.inject(TurnOrderService).reset();
    TurnState.instance.history = '[]';
  });

  afterEach(() => {
    keepPlayersToOwnPieces(false);
    TestBed.inject(TurnOrderService).reset();
    TurnState.instance.history = '[]';
    for (const object of made.splice(0)) object.destroy();
    PeerCursor.myCursor = null!;
    vi.restoreAllMocks();
  });

  function heldBy(owner: string): GameCharacter {
    const piece = pieceHeldBy(owner);
    made.push(piece);
    return piece;
  }

  it('says nothing as another’s piece, every way, and a notice of something done as the reader', async () => {
    keepPlayersToOwnPieces(true);
    const theirs = heldBy('someone');

    const { said } = await saidAs([...WAYS_OF_SAYING, AS_LAST_SPOKEN], theirs);

    expect(said).toEqual({ ...each(WAYS_OF_SAYING, 'nothing'), [AS_LAST_SPOKEN.name]: 'the reader' });
  });

  it('tells the reader why, every way it says nothing as another’s piece, naming no piece', async () => {
    keepPlayersToOwnPieces(true);
    const theirs = heldBy('someone');
    const snackbar = TestBed.inject(SnackbarService);
    const told: Record<string, string[]> = {};

    for (const way of WAYS_OF_SAYING) {
      const show = vi.spyOn(snackbar, 'show');
      await way.say(theirs);
      told[way.name] = show.mock.calls.map(([message]) => message);
      show.mockRestore();
    }

    const why = TestBed.inject(TRANSLATE_FN)('feature.roomSettings.speakerKeptToOwnPieces');
    expect(told).toEqual(Object.fromEntries(WAYS_OF_SAYING.map((way) => [way.name, [why]])));
    expect(why).not.toContain(theirs.name);
  });

  it('tells the reader nothing of a line it says as their own piece, or of a notice it says as them', async () => {
    keepPlayersToOwnPieces(true);
    const show = vi.spyOn(TestBed.inject(SnackbarService), 'show');

    await saidAs(WAYS_OF_SAYING, heldBy('me'));
    await saidAs([AS_LAST_SPOKEN], heldBy('someone'));

    expect(show).not.toHaveBeenCalled();
  });

  it('says nothing either as a piece of the game master’s that nobody holds', async () => {
    keepPlayersToOwnPieces(true);
    const masters = heldBy('');
    masters.isNpc = true;

    const { said } = await saidAs(WAYS_OF_SAYING, masters);

    expect(said).toEqual(each(WAYS_OF_SAYING, 'nothing'));
  });

  it('says every way as the reader’s own piece and as one everyone may use', async () => {
    keepPlayersToOwnPieces(true);
    const ways = [...WAYS_OF_SAYING, AS_LAST_SPOKEN];

    const own = await saidAs(ways, heldBy('me'));
    const everyones = await saidAs(ways, heldBy(''));

    expect(own.said).toEqual(each(ways, 'the piece'));
    expect(everyones.said).toEqual(each(ways, 'the piece'));
  });

  it('says what the master set up and the rules of play say as the piece, whoever holds it', async () => {
    keepPlayersToOwnPieces(true);

    const { said } = await saidAs(SAID_FOR_THE_READER, heldBy('someone'));

    expect(said).toEqual(each(SAID_FOR_THE_READER, 'the piece'));
  });

  it('says every way as anyone’s piece where the room keeps nobody to their own, each asking first', async () => {
    keepPlayersToOwnPieces(false);
    const ways = [...WAYS_OF_SAYING, AS_LAST_SPOKEN, ...SAID_FOR_THE_READER];

    const { said, unasked } = await saidAs(ways, heldBy('someone'));

    expect(said).toEqual(each(ways, 'the piece'));
    expect(unasked).toEqual([]);
  });

  it('carries out the resources of no line said as another’s piece, and those a line of the reader’s own aims at it', () => {
    keepPlayersToOwnPieces(true);
    const theirs = heldBy('someone');
    const own = heldBy('me');
    const edits: { line: string; aimedAt: (GameCharacter | null)[] }[] = [];
    const stop = resourceEditMessage$.subscribe((event) =>
      edits.push({
        line: event.messageIdentifier,
        aimedAt: ((event.messageTargetContext as ChatMessageTargetContext[] | null) ?? []).map(
          (context) => context.object
        ),
      })
    );

    const refused = chat().sendMessage(tab, ':HP-1 &加速-', null, theirs.identifier);
    const aimed = chat().sendMessage(tab, 't:HP-1', null, own.identifier, undefined, undefined, undefined, [
      { text: 't:HP-1', object: theirs },
    ]);
    stop();

    expect(refused).toBeNull();
    expect(edits).toEqual([{ line: aimed!.identifier, aimedAt: [theirs] }]);
  });

  it('carries out no round command in a line it does not say', () => {
    keepPlayersToOwnPieces(true);
    const theirs = heldBy('someone');

    send().send(tab, typed(theirs, '&RS 行くぞ'));
    expect(TurnState.instance.round).toBe(0);

    send().send(tab, typed(heldBy('me'), '&RS 行くぞ'));
    expect(TurnState.instance.round).toBe(1);
  });
});
