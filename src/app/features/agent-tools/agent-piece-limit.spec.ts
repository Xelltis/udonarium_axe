import { TestBed } from '@angular/core/testing';
import { AgentEventLog } from '@axe/application/agent/agent-event-log.service';
import { AgentToolError } from '@axe/core/agent/agent-error';
import { Network } from '@axe/core/network/network';
import type { IPeerContext } from '@axe/core/network/peer-context';
import { resetPeerContextProvider } from '@axe/core/network/peer-context-source';
import { ObjectStore } from '@axe/core/sync/object-store';
import { delay } from '@axe/core/util/delay';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PICTURE_EFFECT_PRESETS } from '@axe/domain/character/picture-effect';
import { DataElement } from '@axe/domain/data/data-element';
import { DataSummarySetting, SortOrder } from '@axe/domain/data/data-summary-setting';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TurnState } from '@axe/domain/tabletop/turn-state';
import { AgentChatTools } from '@axe/features/agent-tools/agent-chat-tools.service';
import { AgentKindTools } from '@axe/features/agent-tools/agent-kind-tools.service';
import { AgentPieceTools } from '@axe/features/agent-tools/agent-piece-tools.service';
import { AgentReadTools } from '@axe/features/agent-tools/agent-read-tools.service';
import { keepPlayersToOwnPieces, sitAsPlayerInRoom } from '@axe/testing/play-limits-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const GRID = 50;
const signal = new AbortController().signal;

/** Whether a tool went ahead, or the seat was refused it. */
type Outcome = 'done' | 'refused';

/**
 * Every tool of the AI's that moves a piece or writes to it, each with what it is given to do so to
 * the piece named. A tool added that changes a piece belongs here; one that changes none belongs in
 * {@link CHANGING_NO_PIECE}, and a tool in neither fails the spec.
 */
const WAYS_TO_CHANGE: Readonly<Record<string, (piece: GameCharacter) => Record<string, unknown>>> = {
  move_piece: (piece) => ({ piece: piece.identifier, col: 3, row: 3 }),
  change_resource: (piece) => ({ piece: piece.identifier, name: '体力', by: -1 }),
  set_sheet_value: (piece) => ({ piece: piece.identifier, name: '体力', value: '5' }),
  set_piece_picture: (piece) => ({ piece: piece.identifier, number: 2 }),
  set_piece_effects: (piece) => ({ piece: piece.identifier, preset: PICTURE_EFFECT_PRESETS[0].id }),
  add_buff: (piece) => ({ piece: piece.identifier, name: '毒', rounds: 2 }),
  remove_buff: (piece) => ({ piece: piece.identifier, name: '加速' }),
  advance_turn: (piece) => ({ action: 'to_piece', piece: piece.identifier }),
  set_turn_order: (piece) => ({ pieces: [piece.identifier] }),
  remove_piece: (piece) => ({ piece: piece.identifier }),
};

/** The tools here that change no piece: aiming at pieces, and making one of the seat's own. */
const CHANGING_NO_PIECE: readonly string[] = ['set_targets', 'create_piece'];

describe('every AI tool that changes a piece, where the room keeps a player to their own pieces', () => {
  let count = 0;

  /** A piece on the table held as given, with a resource, an order value, two pictures and a buff. */
  function pieceOf(owner: string, isNpc = false): GameCharacter {
    count += 1;
    const piece = GameCharacter.create(`駒${count}`, 1, '');
    piece.owner = owner;
    piece.isNpc = isNpc;
    piece.location = { name: 'table', x: count * GRID, y: 0 };
    piece.detailDataElement!.appendChild(DataElement.create('体力', 10, { type: 'numberResource', currentValue: 10 }));
    piece.detailDataElement!.appendChild(DataElement.create('先制値', count));
    piece.imageDataElement!.appendChild(DataElement.create('imageIdentifier', 'picture-other', { type: 'image' }, ''));
    piece.buffs.addRound('加速', '', 3);
    piece.update();
    return piece;
  }

  /** What a tool may have changed about a piece: the piece itself, its sheet among it, and whose turn it is. */
  function stateOf(piece: GameCharacter): string {
    return `${piece.toXml()}|${TurnState.instance.toXml()}`;
  }

  async function outcomeOf(tool: string, piece: GameCharacter): Promise<Outcome> {
    try {
      await TestBed.inject(AgentPieceTools).handlers[tool](WAYS_TO_CHANGE[tool](piece), { signal });
      return 'done';
    } catch (error) {
      if (error instanceof AgentToolError && error.code === 'not_allowed') return 'refused';
      throw error;
    }
  }

  /** What each tool did to a piece of its own, made afresh for it, and the tools that changed it all the same where refused. */
  async function outcomes(
    owner: string,
    isNpc = false
  ): Promise<{ outcome: Record<string, Outcome>; changedRefused: string[] }> {
    const outcome: Record<string, Outcome> = {};
    const changedRefused: string[] = [];
    for (const tool of Object.keys(WAYS_TO_CHANGE)) {
      const piece = pieceOf(owner, isNpc);
      await delay();
      const before = stateOf(piece);
      outcome[tool] = await outcomeOf(tool, piece);
      if (outcome[tool] === 'refused' && stateOf(piece) !== before) changedRefused.push(tool);
    }
    return { outcome, changedRefused };
  }

  function each(outcome: Outcome): Record<string, Outcome> {
    return Object.fromEntries(Object.keys(WAYS_TO_CHANGE).map((tool) => [tool, outcome]));
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    sitAsPlayerInRoom('me');
    const table = new GameTable();
    table.width = 20;
    table.height = 8;
    table.gridSize = GRID;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    Config.instance.turnOrderMode = 'initiative';
    DataSummarySetting.instance.sortTag = '先制値';
    DataSummarySetting.instance.sortOrder = SortOrder.DESC;
    vi.spyOn(TestBed.inject(AgentChatTools), 'say').mockImplementation(async (_text, from) => {
      const piece = ObjectStore.instance.get<GameCharacter>(from);
      const resource = piece?.detailDataElement?.children.find((item) => (item as DataElement).name === '体力');
      if (resource instanceof DataElement) resource.currentValue = 9;
      return { lines: [], dice: [] };
    });
  });

  afterEach(() => {
    keepPlayersToOwnPieces(false);
    TestBed.inject(AgentEventLog).stop();
    PeerCursor.myCursor = null!;
    resetPeerContextProvider();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    Config.forget();
    vi.restoreAllMocks();
  });

  it('lists every tool that may change a piece, and every other tool as changing none', () => {
    const tools = Object.keys(TestBed.inject(AgentPieceTools).handlers).sort();

    expect(tools).toEqual([...Object.keys(WAYS_TO_CHANGE), ...CHANGING_NO_PIECE].sort());
  });

  it('refuses every tool another seat’s piece, changing nothing', async () => {
    keepPlayersToOwnPieces(true);

    const { outcome, changedRefused } = await outcomes('someone');

    expect(outcome).toEqual(each('refused'));
    expect(changedRefused).toEqual([]);
  });

  it('refuses every tool a piece of the game master’s that nobody holds, changing nothing', async () => {
    keepPlayersToOwnPieces(true);

    const { outcome, changedRefused } = await outcomes('', true);

    expect(outcome).toEqual(each('refused'));
    expect(changedRefused).toEqual([]);
  });

  it('lets every tool change the seat’s own piece and one everyone may use', async () => {
    keepPlayersToOwnPieces(true);

    expect((await outcomes('me')).outcome).toEqual(each('done'));
    expect((await outcomes('')).outcome).toEqual(each('done'));
  });

  it('lets every tool change anyone’s piece where the room keeps nobody to their own', async () => {
    keepPlayersToOwnPieces(false);

    expect((await outcomes('someone')).outcome).toEqual(each('done'));
  });

  it('tells in get_piece whether the seat may change a piece, as the tools answer it', async () => {
    const mayChange = (piece: GameCharacter) =>
      (
        TestBed.inject(AgentReadTools).handlers['get_piece']({ piece: piece.identifier }, { signal }) as Record<
          string,
          unknown
        >
      )['may_change'];
    keepPlayersToOwnPieces(true);

    expect([pieceOf('someone'), pieceOf('', true), pieceOf('me'), pieceOf('')].map(mayChange)).toEqual([
      false,
      false,
      true,
      true,
    ]);
    keepPlayersToOwnPieces(false);
    expect(mayChange(pieceOf('someone'))).toBe(true);
  });

  it('names a piece whose name is hidden from the seat only as it is shown, in refusing it', async () => {
    keepPlayersToOwnPieces(true);
    const hidden = pieceOf('someone');
    hidden.name = '黒幕';
    hidden.hideName = true;
    await delay();

    const refusal = await (async () =>
      TestBed.inject(AgentPieceTools).handlers['move_piece'](
        { piece: hidden.identifier, col: 2, row: 2 },
        { signal }
      ))().catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(AgentToolError);
    expect((refusal as AgentToolError).message).toMatch(/may not change/);
    expect((refusal as AgentToolError).message).not.toContain('黒幕');
  });

  describe('who the AI says a piece belongs to', () => {
    let other: PeerCursor;

    function owner(piece: GameCharacter, to: string): Outcome {
      try {
        TestBed.inject(AgentKindTools).handlers['change_object'](
          { kind: GameCharacter.aliasName, id: piece.identifier, fields: { owner: to } },
          { signal }
        );
        return 'done';
      } catch (error) {
        if (error instanceof AgentToolError && error.code === 'not_allowed') return 'refused';
        throw error;
      }
    }

    beforeEach(() => {
      PeerCursor.myCursor.name = 'わたし';
      other = new PeerCursor('cursor-other');
      other.initialize();
      other.peerId = 'other-peer';
      other.userId = 'other';
      other.name = 'となり';
      vi.spyOn(Network.instance, 'peerContexts', 'get').mockReturnValue([{ peerId: 'other-peer' } as IPeerContext]);
    });

    it('lets a player kept to their own pieces take one everyone may use, and hand on only their own', () => {
      keepPlayersToOwnPieces(true);
      const everyones = pieceOf('');
      const own = pieceOf('me');
      const theirs = pieceOf('other');

      expect(owner(everyones, 'となり')).toBe('refused');
      expect(everyones.owner).toBe('');
      expect(owner(everyones, 'わたし')).toBe('done');
      expect(everyones.owner).toBe('me');
      expect(owner(own, 'となり')).toBe('done');
      expect(own.owner).toBe('other');
      expect(owner(theirs, 'わたし')).toBe('refused');
      expect(theirs.owner).toBe('other');
    });
  });
});
