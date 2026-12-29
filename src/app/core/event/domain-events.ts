import { EventChannel, StickyEventChannel } from '@axe/core/event/event-channel';
import { readRollsShown, type RollsShownEvent } from '@axe/core/event/rolls-shown';
import { localDispatch, networkMessage$, networkSend } from '@axe/core/network/network-messaging';
import { getPeerContext } from '@axe/core/network/peer-context-source';
import { ArchiveEntries } from '@axe/core/storage/room-archive';
import type { ZipEntry } from '@axe/core/storage/zip-archive-message';

export interface SendMessageEvent {
  messageIdentifier: string;
  messageTarget: {
    text: string;
    object: { name: string; identifier?: string; hideName?: boolean } | null;
    together?: readonly string[];
    /**
     * For a line aimed at several pieces at once that comes to a different roll for some of them: the
     * line as filled in for each, to be rolled for each with the dice thrown once for them all and
     * answered on a line of its own.
     */
    alike?: readonly {
      text: string;
      object: { name: string; identifier?: string; hideName?: boolean };
    }[];
  } | null;
}

export interface DiceTableMessageEvent {
  messageIdentifier: string;
}

export interface ResourceChangeEvent {
  /** The piece whose numbers moved. */
  characterIdentifier: string;
  /** What moved and by how much, carrying only what the drawing needs. */
  changes: unknown[];
  /** Which device reported it. Your own is ignored, having drawn it already. */
  emittedBy?: string;
}

export interface ResourceEditMessageEvent {
  messageIdentifier: string;
  messageTargetContext: unknown[] | null;
}

export interface SelectGameTableEvent {
  identifier: string;
}

export interface DomainPeerDisconnectEvent {
  peerId: string;
}

export interface MessageAddedEvent {
  tabIdentifier: string;
  messageIdentifier: string;
}

export interface CutInEvent {
  cutIn: unknown;
  /** Who the cut-in is played for, where a launch says. */
  speaker?: unknown;
}

export interface VoteTally {
  choice: string;
  count: number;
}

export interface FinishVoteEvent {
  isRollCall: boolean;
  voteTitle: string;
  voted: number;
  total: number;
  abstained: number;
  unanswered: number;
  tally: VoteTally[];
  chatTabIdentifier?: string;
}

export interface AlarmTimeUpEvent {
  /** How many seconds the alarm ran. */
  seconds: number;
  /** Who the alarm was for, as the words it was set with. */
  target: string;
  /** The alarm's title. */
  title: string;
}

export interface AlarmPopEvent {
  title: string;
  time: number;
}

export interface XmlLoadedEvent {
  xmlElement: Element;
  dropPoint?: { x: number; y: number };
  /** What the save kept beside its data to go with it, as the parts of a piece saved with it. */
  along?: Element;
}

export interface ImageDroppedEvent {
  identifier: string;
  fileName: string;
  dropPoint: { x: number; y: number };
}

export interface CcfoliaRoomDroppedEvent {
  entries: ArchiveEntries;
}

/** A zip of a room's stamp set was dropped or loaded, with every entry it holds, for the set to be added. */
export interface StampPackDroppedEvent {
  entries: readonly ZipEntry[];
}

/** A zip with something in it to be picked from and added to the room, parts of a scenario or a whole room. */
export interface ScenarioPackDroppedEvent {
  entries: readonly ZipEntry[];
  fileName: string;
}

/** The most seats that may draw apart together. */
const MOST_TALKING = 30;

/** What is kept of a role of a handout, on its way to a seat that may know it: still to be read as such where it comes in. */
export interface HandoutSentEvent {
  readonly role: string;
  readonly kept: unknown;
}

/** A zip of a whole shelf of a browser's own, to be put on this one's. */
export interface ShelfDroppedEvent {
  entries: readonly ZipEntry[];
}

/** A map drawn for a virtual table was dropped or loaded, with its walls, doors and lights beside its picture. */
export interface MapFileDroppedEvent {
  readonly file: File;
}

/** A PDF was dropped or loaded, which is read here alone and never sent to the room. */
export interface PdfDroppedEvent {
  readonly file: File;
}

/** A file a load left out for being larger than its kind may be, with the limit it went over. */
export interface FileTooLarge {
  name: string;
  kind: 'image' | 'audio' | 'model';
  limitBytes: number;
  /**
   * The picture itself, for one dropped or chosen on its own rather than found inside an archive,
   * so it can be made smaller and added after all.
   */
  file?: File;
  /** Where on the table it was dropped, for one that would have been placed there. */
  dropPoint?: { x: number; y: number };
}

export interface FilesTooLargeEvent {
  files: FileTooLarge[];
  /**
   * The names of the pictures inside an archive that were over the limit and were made smaller to
   * fit, and so were taken in after all; left out where there were none.
   */
  shrunk?: readonly string[];
  /**
   * The names of the files nothing could be made of: a broken zip, or a kind the app does not read;
   * left out where there were none.
   */
  unread?: readonly string[];
}

export interface FilesLoadingEvent {
  /** Settles once the whole load is done, whichever way it went. */
  done: Promise<unknown>;
}

export interface LoadConfigEvent {
  config: unknown;
}

export interface DiceRolledEvent {
  /** The line the dice bot answered. */
  sourceMessageIdentifier: string;
  /** Its answer, which carries what the dice showed. */
  resultMessageIdentifier: string;
}

/** Whose doing a chat line is, where a switch on the table had it said. */
export interface SaidTrail {
  /** The switches that led to it, the first set off first and the one that had it said last. */
  readonly chain: readonly string[];
  /** The piece that set the last of them off, or blank where somebody did as themselves. */
  readonly presser: string;
  /** The user who set them off, who is not at the seat that says the line where it does so for another. */
  readonly seat: string;
}

export interface LineSaidEvent {
  /** The line said. */
  readonly messageIdentifier: string;
  /** Whose doing it is, or null for a line no switch had said. */
  readonly trail: SaidTrail | null;
}

/** A line a game master's seat is asked to have the switches out of sight hear, for the seat that said it. */
export interface LineToHearEvent {
  /** The line said, or the dice bot's answer to it. */
  readonly line: string;
  /** The line a dice bot's answer answers, blank for a line said. */
  readonly rolled: string;
  /** Whose doing the line is, an empty chain for a line no switch had said. */
  readonly trail: SaidTrail;
}

export interface DiceThrowEvent {
  /** The dice bot's answer whose dice are thrown. */
  messageIdentifier: string;
  /** The piece that said the line the answer answers, which the dice are thrown before on the table; blank for none. */
  speakerIdentifier?: string;
}

export interface DiceBotUnreachableEvent {
  /** The line that went unrolled. */
  messageIdentifier: string;
  /** The id of the game system whose code could not be fetched. */
  gameType: string;
}

export interface ServerRollUnansweredEvent {
  /** The line whose roll the room server did not answer. */
  messageIdentifier: string;
  /** The reason the server gave for not rolling it, or `timeout` when no answer came in time. */
  reason: string;
}

/**
 * A motion a piece's model is asked to play once: the piece, and the motion by the word it was asked
 * for by, the name of one of the model's own motions or a word for a role in a fight.
 */
export interface ModelMotionEvent {
  identifier: string;
  motion: string;
  /**
   * Whether the word is the name of one of the model's own motions outright, as one chosen from a
   * list of them, which is played though it be a word for a role as well. Left out, a word for a role,
   * as one written in chat, asks for that role.
   */
  named?: boolean;
}

/**
 * An event as it came in, with the peer that sent it: what may only be asked by a seat of some role
 * is acted on only once the seat that asked is found to hold it, as one asking from elsewhere may
 * not.
 */
export type SentEvent<T> = T & { readonly from: string };

export interface EffectCastEvent {
  cast: unknown;
}

export interface StatusAilmentPlantedEvent {
  /** The piece the state was put on. */
  characterIdentifier: string;
  /** What the state is called. */
  name: string;
}

export interface PiecesDefeatedEvent {
  /** The chat line whose resource commands brought them down. */
  messageIdentifier: string;
  /** The chat tab the line was said in. */
  tabIdentifier: string;
  /** The pieces brought down, by identifier. */
  pieces: readonly string[];
}

export interface ResetCarriedOutEvent {
  /** The chat line that reports the reset, which is where taking it back is offered. */
  messageIdentifier: string;
  /** What the reset did, piece by piece, as the domain recorded it; read by whoever keeps it. */
  record: unknown;
}

export interface BattleCutInEvent {
  /** The exchange to play, as it came over the network and before it is read. */
  scene: unknown;
}

/**
 * A step a hand took a piece on this device, dragged, walked along a way or stepped by a key: the cell
 * it came from and the cell it arrived on, counted on the move grid of the table on view, and whether
 * the walk ends there. A piece carried by what the table does takes no step.
 */
export interface PieceSteppedEvent {
  /** The piece, by identifier. */
  piece: string;
  /** The cell it came from, or -1 where it stood on none. */
  from: number;
  /** The cell it arrived on. */
  cell: number;
  /** Whether the walk ends on the cell. */
  ending: boolean;
}

/** A scene a seat asks a game master's to put on for it. */
export interface SceneAskedEvent {
  /** A word each asking is told apart by. */
  asking: string;
  /** The scene, by identifier. */
  scene: string;
  /** Whether the room's music is left as it is. */
  keepBgm: boolean;
}

/** A piece the game master calls every screen's view to at once, as a cue to look at it. */
export interface GatherViewsEvent {
  /** The piece the views are called to. */
  identifier: string;
}

/** Somebody taking aim at others, as an arrow on the floor from the one to each of the rest shows it for a moment. */
export interface AimTakenEvent {
  /** The piece that takes aim. */
  readonly by: string;
  /** The pieces it aims at. */
  readonly at: readonly string[];
  /** How long it is shown for, in ms. */
  readonly ms: number;
}

/** How a word over a piece is meant: for the good of the piece, for its harm, hard upon it, or neither. */
export const PIECE_WORD_TONES = ['plain', 'good', 'bad', 'strong'] as const;
export type PieceWordTone = (typeof PIECE_WORD_TONES)[number];

/** A word shown over a piece for a moment, such as that a blow missed it. */
export interface PieceWordEvent {
  readonly identifier: string;
  /** The word, as a message each screen puts into its own language. */
  readonly word: string;
  readonly tone: PieceWordTone;
}

/** What is asked of an adventure is numbered by with no fight on, in which nothing is counted. */
export const NO_FIGHT_NTH = -1;

/**
 * What a hand has somebody of an adventure do in their turn, asked of the seat that runs it, which alone
 * works out what comes of it.
 */
export interface HandOrderEvent {
  /** The adventure, by its identifier. */
  readonly run: string;
  /** Whose turn it is, by the mark of their piece. */
  readonly who: string;
  /** How many things had been done in the fight as it was asked for, or `NO_FIGHT_NTH` with no fight on. */
  readonly nth: number;
  /** What to do, by the name it goes by among all they can do. */
  readonly key: string;
  /** Whom it is turned on, by their marks. */
  readonly targets?: readonly string[];
  /** Those spared it of whom its area catches, by their marks, where its caster spares whom it picks. */
  readonly spared?: readonly string[];
  /** Whether it is turned on them whichever side they are of. */
  readonly whoever?: true;
  /** The cell it is turned on. */
  readonly at?: number;
  /** The cell to walk to first. */
  readonly to?: number;
  /** How many feet off the ground to be there, where they go through the air. */
  readonly aloft?: number;
  /** How many feet over the ground of the cell it is turned on to put whom it moves, where it lifts them. */
  readonly up?: number;
  /** The points drawn out of a store of healing to heal with. */
  readonly amount?: number;
  /** The hit points each of those it is turned on gets, in the order they are named, where a spell divides them. */
  readonly shares?: readonly number[];
  /** The conditions, by name, a store of healing is drawn on to end. */
  readonly cures?: readonly string[];
  /** The weapon to pull away and put at the cell, by the name of the attack made with it, where one is pulled away. */
  readonly item?: string;
  /** Where and how a wall is laid, where the spell cast raises one. */
  readonly wall?: WallOrdered;
  /** The cells of the places the spell cast is put at, where it comes in several. */
  readonly points?: readonly number[];
  /** What is asked of a spell that answers questions: some of those it knows, by name, and others in words. */
  readonly asked?: { readonly of: readonly string[]; readonly words: readonly string[] };
  /** What somebody settles on who was asked in the middle of something: which ask it is, and what they do of it. */
  readonly answer?: { readonly key: string; readonly pick: string };
}

/** The sides a wall may do on what it does on one of them alone. */
const WALL_SIDES = ['left', 'right', 'inside', 'outside'] as const;

/** The sides of a wall hung flat up off the ground. */
const WALL_LIFTS = ['under', 'over'] as const;

/** A wall as a hand asks for it to be laid. */
export interface WallOrdered {
  /** The cells pressed: where it starts, each corner and where it ends, or its middle and a cell it runs through. */
  readonly points: readonly number[];
  readonly side?: (typeof WALL_SIDES)[number];
  /** Whether it is laid flat. */
  readonly flat?: true;
  /** Whether it is a ramp down into a pit. */
  readonly slopes?: true;
  /** Whom it lets by, by their marks, where that is told. */
  readonly spares?: readonly string[];
  /** The cells those it cuts are pushed to, by their marks. */
  readonly pushes?: Readonly<Record<string, number>>;
  /** Whom a globe of it is hung about, up off the ground, by their mark. */
  readonly about?: string;
  /** How many feet up off the ground it is hung. */
  readonly up?: number;
  /** To which side of one hung flat those it cuts are put, by their marks. */
  readonly lifts?: Readonly<Record<string, (typeof WALL_LIFTS)[number]>>;
}

/** What a hand asks for of a turn, without whose turn that is. */
export type AskedOfHand = Omit<HandOrderEvent, 'run' | 'who' | 'nth' | 'answer'>;

/**
 * What the party of an adventure may be had to do while no fight is on. Inspiration alone is given, and handed on,
 * whether one is or not.
 */
export const PARTY_DOINGS = [
  'shortRest',
  'longRest',
  'sneak',
  'walkOpenly',
  'strikeFirst',
  'descend',
  'open',
  'disarm',
  'unlock',
  'burst',
  'batter',
  'light',
  'drink',
  'taste',
  'putOn',
  'takeOff',
  'coat',
  'focus',
  'cast',
  'choose',
  'recall',
  'lair',
  'bury',
  'quell',
  'settle',
  'inspire',
  'handOn',
  'trade',
] as const;
export type PartyDoing = (typeof PARTY_DOINGS)[number];

/** What the party of an adventure is to do, asked of the seat that runs it, as {@link HandOrderEvent} is. */
export interface PartyOrderEvent {
  /** The adventure, by its identifier. */
  readonly run: string;
  readonly doing: PartyDoing;
  /**
   * Who of them is to, by the mark of their piece, where it is not all of them; for a first strike the band
   * it falls on, by its name.
   */
  readonly who?: string;
  /** What they cast, end or do as they would in a turn of a fight, for `cast`. */
  readonly order?: AskedOfHand;
  /**
   * What they do it with: what of the floor is opened, which trap is seen to, which keg is lit, what they drink, put on
   * or take off, by what each goes by, what oil they put on what (see `readCoating`), what they give their next short
   * rest to, what they buy or sell (see `readTrade`), or what they choose anew after a rest or do about a book of
   * theirs; for a foe that is to have its lair on the floor or not to, whether it is; for one of which something its
   * book leaves open is settled, what is, as written (see `inVariant`); and for one that hands its inspiration on, who
   * gets it, by the mark of their piece.
   */
  readonly what?: string;
}

/**
 * Where a switch brings every screen's view: to a piece, or to a point on a table, across, down and
 * up from its top left corner in table pixels.
 */
export type FocusViewsEvent =
  { readonly piece: string } | { readonly table: string; readonly x: number; readonly y: number; readonly z: number };

export const sendMessage$ = new EventChannel<SendMessageEvent>();
export const diceTableMessage$ = new EventChannel<DiceTableMessageEvent>();
export const resourceEditMessage$ = new EventChannel<ResourceEditMessageEvent>();
export const domainPeerDisconnect$ = new EventChannel<DomainPeerDisconnectEvent>();
export const soundEffect$ = new EventChannel<string>();
/**
 * Asks for a font a chat line is drawn in, by the name the chat's decorations give it, so that
 * whatever loads the fonts loads it before the line is seen. Asking again for one already loaded
 * costs nothing.
 */
export const chatFontWanted$ = new EventChannel<string>();

/** How long the word a motion is asked for by may be. */
const MAX_MOTION_WORD = 120;
/** The longest an aim another peer tells of is shown for, in ms. */
const MAX_AIM_MS = 10_000;
/** How many pieces one aim another peer tells of may be at. */
const MAX_AIMED_AT = 40;
/** The most one thing a hand asks for may be turned on, and the longest name anything in it goes by. */
const MAX_HAND_TARGETS = 40;

/** The most points a wall asked for may be pressed at: a cell each for the longest there is. */
const MAX_WALL_POINTS = 48;
/** The most places a hand may ask to have one spell put at. */
const MAX_HAND_PLACES = 12;
/** The most questions a hand may put to a spell at once. */
const MAX_HAND_QUESTIONS = 10;
const MAX_HAND_NAME = 200;
/** The longest name an ask goes by, which three marks and a name are part of. */
const MAX_ASK_KEY = 400;
/** The most conditions one thing a hand asks for may end. */
const MAX_HAND_CURES = 20;
/** The most switches another peer may say led to a line. */
const MAX_SAID_CHAIN = 20;
/** The longest message another peer may have shown over a piece. */
const MAX_PIECE_WORD = 400;

export const effectCast$ = new EventChannel<EffectCastEvent>();
/** A piece's model is asked to play a motion once, on every screen. */
export const modelMotion$ = new EventChannel<SentEvent<ModelMotionEvent>>();
/** The seat that runs an adventure is asked to have somebody do something in their turn. */
export const handOrder$ = new EventChannel<SentEvent<HandOrderEvent>>();
/** The seat that runs an adventure is asked to have its party do something while no fight is on. */
export const partyOrder$ = new EventChannel<SentEvent<PartyOrderEvent>>();
export const battleCutIn$ = new EventChannel<BattleCutInEvent>();
/** Every screen darkens for a moment, as a scene changes under the dark. */
export const sceneFade$ = new EventChannel<void>();
/** A game master's seat is asked to put a scene on, by the peer that pressed the switch that does. */
export const sceneAsked$ = new EventChannel<SentEvent<SceneAskedEvent>>();
/** A seat that asked is told that its asking was heard, or that the scene is on. */
export const sceneAskAnswered$ = new EventChannel<{ asking: string; done: boolean }>();
/**
 * Every seat is asked to show the dice it keeps sealed, whose faces only that seat's browser has: by
 * the asking, a word each asking is told apart by, as every tab of a seat hears it.
 */
export const revealSealedDice$ = new EventChannel<SentEvent<{ asking: string }>>();
/**
 * Every screen is asked to bring its view to a piece and make it flash, by the peer that asked: only
 * the game master may ask, which each screen checks on arrival.
 */
export const gatherViews$ = new EventChannel<SentEvent<GatherViewsEvent>>();
/** The back of a role, sent to its player alone, or back to a game master who has lost it, by the peer that sent it. */
export const handoutBack$ = new EventChannel<SentEvent<HandoutSentEvent>>();
/** All that is kept of a role from everybody, sent from one game master to another, by the peer that sent it. */
export const handoutKept$ = new EventChannel<SentEvent<HandoutSentEvent>>();
/** A seat asks for what it may know of the roles and does not hold, as after its page was loaded again. */
export const handoutAsked$ = new EventChannel<SentEvent<object>>();
/** Somebody who plays takes a role left open for them, told to one game master, by the peer that takes it. */
export const handoutChosen$ = new EventChannel<SentEvent<{ readonly role: string }>>();
/** A phone that says it read the code of this seat, and by which word it is known from then on. */
export interface HandheldHelloEvent {
  readonly code: string;
  readonly pass: string;
  /** The user id the phone is here under. */
  readonly userId: string;
  readonly from: string;
}
/** What the seat that handed a code out says to the phone that read it. */
export interface HandheldAnswerEvent {
  readonly isLetIn: boolean;
  /** Why it is not, in a word the phone has a sentence for; empty where it is. */
  readonly reason: string;
  readonly from: string;
}
export const handheldHello$ = new EventChannel<HandheldHelloEvent>();
export const handheldAnswer$ = new EventChannel<HandheldAnswerEvent>();
/** How much is left of the step a session is at, in milliseconds, by the peer whose seat runs it. */
export const stageLeft$ = new EventChannel<SentEvent<{ readonly step: string; readonly left: number }>>();
/** Somebody who plays would draw apart with others, by user id, or with nobody any more, by the peer that asks. */
export const stageTalk$ = new EventChannel<SentEvent<{ readonly users: readonly string[] }>>();
/** What somebody at the table may ask for without a word of why: to stop, to be told less, or to rest. */
export const SAFETY_SIGNALS = ['stop', 'soften', 'rest'] as const;
export type SafetySignal = (typeof SAFETY_SIGNALS)[number];
/**
 * Somebody gave a signal, which every screen shows. Nothing here says who: the peer it came from stops at the
 * dispatcher, so that no screen, line or recording made from this can tell.
 */
export const safetySignaled$ = new EventChannel<{ readonly signal: SafetySignal }>();
/** The table is to go on after a signal, by the peer that says so: each screen checks on arrival whether it may. */
export const safetyResumed$ = new EventChannel<SentEvent<object>>();
/** Everybody is asked to read what the table agreed to leave out, by the peer that asks: only the game master may. */
export const safetyLinesAsked$ = new EventChannel<SentEvent<object>>();
/** Every screen is asked by a switch the master set up, whoever pressed it, to bring its view somewhere. */
export const focusViews$ = new EventChannel<FocusViewsEvent>();
/** Somebody takes aim at others, which every screen shows for a moment. */
export const aimTaken$ = new EventChannel<AimTakenEvent>();
/** A word is shown over a piece for a moment, on every screen. */
export const pieceWord$ = new EventChannel<PieceWordEvent>();
/** A piece was given another of its portraits to speak with at this device, of which the room is told nothing. */
export const portraitChosen$ = new EventChannel<{ readonly identifier: string }>();
/** The dice somebody rolled are shown for a moment, on every screen. */
export const rollsShown$ = new EventChannel<RollsShownEvent>();
export const diceRolled$ = new EventChannel<DiceRolledEvent>();
/** Somebody at this device said a line anew; a line that comes in from the room or a file is not said here. */
export const lineSaid$ = new EventChannel<LineSaidEvent>();
/** A game master's seat is asked to have the switches out of sight hear a line, by the seat that said it. */
export const lineToHear$ = new EventChannel<SentEvent<LineToHearEvent>>();
export const diceThrow$ = new EventChannel<DiceThrowEvent>();
export const diceBotCatalog$ = new EventChannel<void>();
export const diceBotUnreachable$ = new EventChannel<DiceBotUnreachableEvent>();
export const serverRollUnanswered$ = new EventChannel<ServerRollUnansweredEvent>();
export const resourceChange$ = new EventChannel<ResourceChangeEvent>();
/** A state was put on a piece from this device. Only the device that put it on hears of it. */
export const statusAilmentPlanted$ = new EventChannel<StatusAilmentPlantedEvent>();
export const resetCarriedOut$ = new EventChannel<ResetCarriedOutEvent>();
/** Resource commands sent from this device brought pieces down. Only the device that sent them hears of it. */
export const piecesDefeated$ = new EventChannel<PiecesDefeatedEvent>();
/** A hand on this device took a piece a step. Only the device that moved it hears of it. */
export const pieceStepped$ = new EventChannel<PieceSteppedEvent>();

export const selectGameTable$ = new EventChannel<SelectGameTableEvent>();
export const updateAudioResource$ = new EventChannel<void>();
export const messageAdded$ = new EventChannel<MessageAddedEvent>();
export const startCutIn$ = new EventChannel<CutInEvent>();
export const soundOnlyCutIn$ = new EventChannel<CutInEvent>();
export const stopCutIn$ = new EventChannel<CutInEvent>();
export const stopCutInByBgm$ = new EventChannel<void>();
export const finishVote$ = new EventChannel<FinishVoteEvent>();
export const endOldVote$ = new EventChannel<void>();
export const startVote$ = new EventChannel<void>();
export const alarmTimeUp$ = new EventChannel<AlarmTimeUpEvent>();
export const alarmPop$ = new EventChannel<AlarmPopEvent>();
export const fileLoaded$ = new EventChannel<void>();
/** Told on this device as the room in play is about to be taken away for one read from a file. */
export const roomReplaced$ = new EventChannel<void>();
export const xmlLoaded$ = new EventChannel<XmlLoadedEvent>();
export const imageDropped$ = new EventChannel<ImageDroppedEvent>();
export const ccfoliaRoomDropped$ = new EventChannel<CcfoliaRoomDroppedEvent>();
export const stampPackDropped$ = new EventChannel<StampPackDroppedEvent>();
export const scenarioPackDropped$ = new EventChannel<ScenarioPackDroppedEvent>();
export const shelfDropped$ = new EventChannel<ShelfDroppedEvent>();
/** A zip of a campaign's book, to be put among this browser's own. */
export const campaignDropped$ = new EventChannel<ShelfDroppedEvent>();
export const mapFileDropped$ = new EventChannel<MapFileDroppedEvent>();
export const pdfDropped$ = new EventChannel<PdfDroppedEvent>();
export const filesTooLarge$ = new EventChannel<FilesTooLargeEvent>();
export const filesLoading$ = new EventChannel<FilesLoadingEvent>();
// The configuration load can emit before the app component subscribes, so this channel is
// sticky: without it the event is missed and the peer id stays unset.
export const loadConfig$ = new StickyEventChannel<LoadConfigEvent>();
export const fileResourceUpdated$ = new EventChannel<void>();

/**
 * Announces on this device that a chat line was sent, so the dice bot can roll it.
 *
 * Emitted once per message target. Dice sounds also listen. Nothing is sent to the room.
 */
export function emitSendMessage(event: SendMessageEvent) {
  sendMessage$.emit(event);
}
/** Announces on this device that the dice bot answered a chat line with a roll. */
export function emitDiceRolled(event: DiceRolledEvent) {
  diceRolled$.emit(event);
}
/** Announces on this device that somebody here said a line anew, so the switches listening can hear it. */
export function emitLineSaid(event: LineSaidEvent) {
  lineSaid$.emit(event);
}
/** Announces on this device that a chat line was sent, so the dice bot can match it to a dice table. */
export function emitDiceTableMessage(event: DiceTableMessageEvent) {
  diceTableMessage$.emit(event);
}
/** Announces on this device that a chat line was sent, so resource edit commands in it can run. */
export function emitResourceEditMessage(event: ResourceEditMessageEvent) {
  resourceEditMessage$.emit(event);
}
/**
 * Announces on this device that it put a state on a piece. Nothing is sent to the room: the state
 * itself is synced as a buff, and whatever answers this does so once, from the device that put it on.
 */
export function emitStatusAilmentPlanted(event: StatusAilmentPlantedEvent) {
  statusAilmentPlanted$.emit(event);
}
/**
 * Announces on this device that resource commands it sent brought pieces down, as the battle stage
 * reads a fall. Nothing is sent to the room: whatever answers this does so once, from that device.
 */
export function emitPiecesDefeated(event: PiecesDefeatedEvent) {
  piecesDefeated$.emit(event);
}
/**
 * Announces on this device that a hand took a piece a step. Nothing is sent to the room: the piece is
 * synced as it moves, and whatever answers this does so once, from the device that moved it.
 */
export function emitPieceStepped(event: PieceSteppedEvent) {
  pieceStepped$.emit(event);
}
/**
 * Announces on this device that it cleared pieces of their buffs or put their values back to their
 * defaults, with what that did. Nothing is sent to the room: the record is this device's alone, kept
 * so the one who did it may take it back.
 */
export function emitResetCarriedOut(event: ResetCarriedOutEvent) {
  resetCarriedOut$.emit(event);
}
/** Makes the given table the one on view; the table selecter records it, which syncs to the room. */
export function emitSelectGameTable(event: SelectGameTableEvent) {
  selectGameTable$.emit(event);
}
/** Announces that a message joined a chat tab, whether sent here or received from a peer. */
export function emitMessageAdded(event: MessageAddedEvent) {
  messageAdded$.emit(event);
}
/** Announces on this device that a cut-in starts; open windows for the same cut-in or tag close. */
export function emitStartCutIn(event: CutInEvent) {
  startCutIn$.emit(event);
}
/** Announces on this device that a cut-in plays its sound without showing a window. */
export function emitSoundOnlyCutIn(event: CutInEvent) {
  soundOnlyCutIn$.emit(event);
}
/** Announces on this device that a cut-in stops, closing its window. */
export function emitStopCutIn(event: CutInEvent) {
  stopCutIn$.emit(event);
}
/** Announces on this device that untagged cut-ins with sound stop, closing their windows. */
export function emitStopCutInByBgm() {
  stopCutInByBgm$.emit();
}
/** Announces on this device that a vote or roll call ended, with the tally to report. */
export function emitFinishVote(event: FinishVoteEvent) {
  finishVote$.emit(event);
}
/** Announces on this device that the previous vote is over; emitted just before emitStartVote. */
export function emitEndOldVote() {
  endOldVote$.emit();
}
/** Announces on this device that a vote has started, which opens the vote widget. */
export function emitStartVote() {
  startVote$.emit();
}
/** Announces on this device that an alarm aimed at it went off, with the text posted to chat. */
export function emitAlarmTimeUp(event: AlarmTimeUpEvent) {
  alarmTimeUp$.emit(event);
}
/** Announces on this device that an alarm aimed at it went off and wants a pop-up. */
export function emitAlarmPop(event: AlarmPopEvent) {
  alarmPop$.emit(event);
}
/** Announces that a dropped or opened file has been processed; emitted once per file. */
export function emitFileLoaded() {
  fileLoaded$.emit();
}
/** Announces that an XML file was read from a drop or load, so what it describes can be restored. */
export function emitXmlLoaded(event: XmlLoadedEvent) {
  xmlLoaded$.emit(event);
}
/** Announces that an image was dropped on the table and stored, so a piece can be made of it. */
export function emitImageDropped(event: ImageDroppedEvent) {
  imageDropped$.emit(event);
}
/** Announces that a CCFOLIA room archive was dropped, with its unzipped entries, for import. */
export function emitCcfoliaRoomDropped(event: CcfoliaRoomDroppedEvent) {
  ccfoliaRoomDropped$.emit(event);
}
/** Announces that a zip of a room's stamp set was dropped or loaded, with its entries, for the set to be added. */
export function emitStampPackDropped(event: StampPackDroppedEvent) {
  stampPackDropped$.emit(event);
}
/** Announces that a zip was dropped or loaded whose things are to be picked from and added to the room. */
export function emitScenarioPackDropped(event: ScenarioPackDroppedEvent) {
  scenarioPackDropped$.emit(event);
}
/** Announces that a zip of a whole shelf was dropped or loaded, to be put on this browser's own. */
export function emitShelfDropped(event: ShelfDroppedEvent) {
  shelfDropped$.emit(event);
}
/** Announces that a zip of a campaign's book was dropped or loaded, to be put among this browser's own. */
export function emitCampaignDropped(event: ShelfDroppedEvent) {
  campaignDropped$.emit(event);
}
/** Announces that a map drawn for a virtual table was dropped or loaded, for a table to be made of it. */
export function emitMapFileDropped(event: MapFileDroppedEvent) {
  mapFileDropped$.emit(event);
}
/** Announces that a PDF was dropped or loaded, to be read on this browser alone. */
export function emitPdfDropped(event: PdfDroppedEvent) {
  pdfDropped$.emit(event);
}
/** Announces that files dropped or chosen have begun to be read, for the reader to be told where it takes a while. */
export function emitFilesLoading(event: FilesLoadingEvent) {
  filesLoading$.emit(event);
}
/** Announces the files a load left out for being too large, once the whole load is done. */
export function emitFilesTooLarge(event: FilesTooLargeEvent) {
  filesTooLarge$.emit(event);
}
/** Announces that the app config loaded; the channel is sticky, so late subscribers still get it. */
export function emitLoadConfig(event: LoadConfigEvent) {
  loadConfig$.emit(event);
}
export interface FileSelectedEvent {
  fileIdentifier: string;
}

export const selectFile$ = new EventChannel<FileSelectedEvent>();
/** Announces that a file was picked in a file selector or the file storage panel. */
export function emitSelectFile(event: FileSelectedEvent) {
  selectFile$.emit(event);
}

/**
 * Raises a change notice for the object the context names, on this device only.
 *
 * The context is not applied and nothing is sent; views that redraw on object changes, such as
 * the table grid, pick it up. An object not in the store is created from the context.
 */
export function triggerUpdateGameObject(context: unknown) {
  localDispatch('UPDATE_GAME_OBJECT', context);
}

/** Tells every device, this one included, to play the roll animation of a dice symbol. */
export function callRollDiceSymbol(identifier: string) {
  networkSend('ROLL_DICE_SYMBOL', { identifier });
}

/** Tells every device, this one included, to spin a coin to the given face. */
export function callFlipCoin(identifier: string, face: string) {
  networkSend('FLIP_COIN', { identifier, face });
}

/** Tells every device, this one included, to play the shuffle animation of a card stack. */
export function callShuffleCardStack(identifier: string) {
  networkSend('SHUFFLE_CARD_STACK', { identifier });
}

/**
 * Has the dice of a roll just answered thrown on every device, this one included, or on this
 * device alone for a roll nobody else may see yet.
 *
 * Nothing about the throw is kept: a room loaded later, or a replay, never throws it again.
 */
export function callDiceThrow(event: DiceThrowEvent, here: 'everywhere' | 'here') {
  if (here === 'here') localDispatch('DICE_THROW', event);
  else networkSend('DICE_THROW', event);
}

/** Plays a stored sound on every device, this one included, by its audio identifier. */
export function callSoundEffect(identifier: string) {
  networkSend('SOUND_EFFECT', identifier);
}

/** Sends a cast effect to every device, this one included, to be played there. */
export function callEffectCast(cast: unknown) {
  networkSend('EFFECT_CAST', cast);
}

/**
 * Has a piece's model play a motion once on every device, this one included. Nothing of it is kept:
 * a room loaded later never plays it again.
 */
export function callModelMotion(event: ModelMotionEvent) {
  networkSend('MODEL_MOTION', event);
}

/**
 * Asks every device, this one included, to show the dice it keeps sealed, the asking told apart from
 * any other by a word of its own. Nothing of it is kept.
 */
export function callRevealSealedDice() {
  networkSend('REVEAL_SEALED_DICE', { asking: crypto.randomUUID() });
}

/**
 * Asks every screen, this one included, to bring its view to a piece and make it flash. Nothing of it
 * is kept: a room saved and loaded again, or a replay, never asks it again.
 */
export function callGatherViews(identifier: string) {
  networkSend('GATHER_VIEWS', { identifier });
}

/** Sends what is kept of a role to one seat and no other: its back to its player, or all of it to a game master. */
export function callHandoutSent(event: HandoutSentEvent, isWhole: boolean, sendTo: string) {
  networkSend(isWhole ? 'HANDOUT_KEPT' : 'HANDOUT_BACK', event, sendTo);
}

/** Asks one seat for what this one may know of the roles and does not hold. */
export function callHandoutAsked(sendTo: string) {
  networkSend('HANDOUT_ASKED', {}, sendTo);
}

/** Tells one game master's seat that the reader takes a role. */
export function callHandoutChosen(role: string, sendTo: string) {
  networkSend('HANDOUT_CHOSEN', { role }, sendTo);
}

/** Tells the seat a phone read the code of that it has, and is known by a word of its own from then on. */
export function callHandheldHello(said: Omit<HandheldHelloEvent, 'from'>, sendTo: string) {
  networkSend('HANDHELD_HELLO', said, sendTo);
}

/** Tells a phone whether it is let in, or no longer. */
export function callHandheldAnswer(said: Omit<HandheldAnswerEvent, 'from'>, sendTo: string) {
  networkSend('HANDHELD_ANSWER', said, sendTo);
}

/** Tells every seat how much is left of the step a session is at, for clocks that do not agree. Nothing of it is kept. */
export function callStageLeft(step: string, left: number) {
  networkSend('STAGE_LEFT', { step, left });
}

/** Asks the seat that runs a session to have this one draw apart with others, or to end it for nobody. */
export function callStageTalk(users: readonly string[], sendTo: string) {
  networkSend('STAGE_TALK', { users }, sendTo);
}

/** Gives a signal to the whole table, this screen included. What is sent holds nothing of who gives it. */
export function callSafetySignal(signal: SafetySignal) {
  networkSend('SAFETY_SIGNAL', { signal });
}

/** Has the whole table go on after a signal, this screen included. */
export function callSafetyResumed() {
  networkSend('SAFETY_RESUME', {});
}

/** Asks everybody in the room, this seat included, to read what the table agreed to leave out. */
export function callSafetyLinesAsked() {
  networkSend('SAFETY_LINES_ASKED', {});
}

/**
 * Asks every screen, this one included, to bring its view to a piece or to a point on a table, as a
 * switch does. Nothing of it is kept.
 */
export function callFocusViews(event: FocusViewsEvent) {
  networkSend('FOCUS_VIEWS', event);
}

/** Shows every screen, this one included, who takes aim at whom. Nothing of it is kept. */
export function callAimTaken(event: AimTakenEvent) {
  networkSend('AIM_TAKEN', event);
}

/** Shows a word over a piece for a moment on every screen, this one included. Nothing of it is kept. */
export function callPieceWord(event: PieceWordEvent) {
  networkSend('PIECE_WORD', event);
}

/** Shows every screen, this one included, the dice somebody rolled as they fall. Nothing of it is kept. */
export function callRollsShown(event: RollsShownEvent) {
  networkSend('ROLLS_SHOWN', event);
}

/** Asks the seat that runs an adventure to have somebody do something in their turn; null where that is this one. */
export function callHandOrder(event: HandOrderEvent, seat: string | null) {
  if (seat === null) localDispatch('HAND_ORDER', event);
  else networkSend('HAND_ORDER', event, seat);
}

/** Asks the seat that runs an adventure to have its party do something; null where that is this one. */
export function callPartyOrder(event: PartyOrderEvent, seat: string | null) {
  if (seat === null) localDispatch('PARTY_ORDER', event);
  else networkSend('PARTY_ORDER', event, seat);
}

/** Darkens every screen for a moment, this one included, while a scene is put on under the dark. */
export function callSceneFade() {
  networkSend('SCENE_FADE', null);
}

/** Asks one game master's seat to put a scene on, as a switch whose scene moves characters does. */
export function callSceneOfMaster(event: SceneAskedEvent, master: string) {
  networkSend('SCENE_ASKED', event, master);
}

/** Tells the seat that asked for a scene that its asking was heard, or that the scene is on. */
export function answerSceneAsked(asking: string, done: boolean, sendTo: string) {
  networkSend('SCENE_ASK_ANSWERED', { asking, done }, sendTo);
}

/** Asks one game master's seat to have the switches this seat does not know of hear a line said here. */
export function callLineToHear(event: LineToHearEvent, master: string) {
  networkSend('LINE_TO_HEAR', event, master);
}

/**
 * Plays an exchange on the battle stage of every device, this one included, or of this device
 * alone to see how it looks.
 *
 * Nothing about it is kept: a room loaded later never plays it again.
 */
export function callBattleCutIn(scene: unknown, here: 'everywhere' | 'here') {
  if (here === 'here') localDispatch('BATTLE_CUT_IN', scene);
  else networkSend('BATTLE_CUT_IN', scene);
}

/**
 * Tells everyone that a resource moved.
 *
 * Watching for differences locally would count values replaced by a room load or a sync
 * as movement. Only the device that changed it reports, and everyone draws from that.
 */
export function callResourceChange(event: ResourceChangeEvent) {
  networkSend('RESOURCE_CHANGE', { ...event, emittedBy: getPeerContext().peerId });
}

/**
 * Tells others that this device is typing in a chat tab, and as which speaker when given.
 *
 * With sendTo it goes to that peer alone; otherwise to the whole room, this device included.
 */
export function callWritingAMessage(tabIdentifier: string, sendTo?: string | null, speakerIdentifier?: string | null) {
  networkSend('WRITING_A_MESSAGE', tabIdentifier, sendTo ?? undefined);
  if (speakerIdentifier) {
    networkSend('WRITING_A_MESSAGE_DETAIL', { tabIdentifier, speakerIdentifier }, sendTo ?? undefined);
  }
}

/**
 * Broadcasts a peer cursor's heartbeat, which peers use to measure clock offsets and spot silence.
 *
 * The tuple holds the timestamp, the peer id being probed, the known clock offset to that peer and
 * a running counter.
 */
export function callHeartBeat(data: [number, string, number | null, number]) {
  networkSend('HEART_BEAT', data);
}

/** Broadcasts this device's pointer position in table coordinates, so peers can draw its cursor. */
export function callCursorMove(data: [number, number, number]) {
  networkSend('CURSOR_MOVE', data);
}

networkMessage$.subscribe((msg) => {
  switch (msg.eventName) {
    case 'SEND_MESSAGE':
      sendMessage$.emit(msg.data as SendMessageEvent);
      break;
    case 'DICE_TABLE_MESSAGE':
      diceTableMessage$.emit(msg.data as DiceTableMessageEvent);
      break;
    case 'RESOURCE_EDIT_MESSAGE':
      resourceEditMessage$.emit(msg.data as ResourceEditMessageEvent);
      break;
    case 'SELECT_GAME_TABLE':
      selectGameTable$.emit({ identifier: (msg.data as { identifier: string }).identifier });
      break;
    case 'DISCONNECT_PEER':
      domainPeerDisconnect$.emit({ peerId: (msg.data as { peerId: string }).peerId });
      break;
    case 'UPDATE_AUDIO_RESOURE':
      updateAudioResource$.emit();
      break;
    case 'SOUND_EFFECT':
      soundEffect$.emit(msg.data as string);
      break;
    case 'EFFECT_CAST':
      effectCast$.emit({ cast: msg.data });
      break;
    case 'BATTLE_CUT_IN':
      battleCutIn$.emit({ scene: msg.data });
      break;
    case 'MODEL_MOTION': {
      const data = msg.data as Partial<ModelMotionEvent> | null;
      if (typeof data?.identifier !== 'string' || typeof data.motion !== 'string') break;
      modelMotion$.emit({
        identifier: data.identifier,
        motion: data.motion.slice(0, MAX_MOTION_WORD),
        ...(data.named === true ? { named: true } : {}),
        from: msg.sendFrom,
      });
      break;
    }
    case 'SCENE_FADE':
      sceneFade$.emit();
      break;
    case 'SCENE_ASKED': {
      const { asking, scene, keepBgm } = (msg.data ?? {}) as Record<string, unknown>;
      if (typeof asking !== 'string' || typeof scene !== 'string') break;
      sceneAsked$.emit({ asking: asking.slice(0, 64), scene, keepBgm: keepBgm === true, from: msg.sendFrom });
      break;
    }
    case 'LINE_TO_HEAR': {
      const asked = readLineToHear(msg.data);
      if (asked) lineToHear$.emit({ ...asked, from: msg.sendFrom });
      break;
    }
    case 'SCENE_ASK_ANSWERED': {
      const { asking, done } = (msg.data ?? {}) as Record<string, unknown>;
      if (typeof asking === 'string') sceneAskAnswered$.emit({ asking, done: done === true });
      break;
    }
    case 'REVEAL_SEALED_DICE': {
      const asking = (msg.data as { asking?: unknown } | null)?.asking;
      revealSealedDice$.emit({ asking: typeof asking === 'string' ? asking.slice(0, 64) : '', from: msg.sendFrom });
      break;
    }
    case 'GATHER_VIEWS': {
      const identifier = (msg.data as { identifier?: unknown } | null)?.identifier;
      if (typeof identifier !== 'string' || identifier.length < 1) break;
      gatherViews$.emit({ identifier, from: msg.sendFrom });
      break;
    }
    case 'HANDOUT_BACK':
    case 'HANDOUT_KEPT': {
      const { role, kept } = (msg.data ?? {}) as { role?: unknown; kept?: unknown };
      if (typeof role !== 'string' || role.length < 1) break;
      (msg.eventName === 'HANDOUT_KEPT' ? handoutKept$ : handoutBack$).emit({ role, kept, from: msg.sendFrom });
      break;
    }
    case 'HANDOUT_ASKED': {
      handoutAsked$.emit({ from: msg.sendFrom });
      break;
    }
    case 'HANDOUT_CHOSEN': {
      const role = (msg.data as { role?: unknown } | null)?.role;
      if (typeof role === 'string' && role.length > 0) handoutChosen$.emit({ role, from: msg.sendFrom });
      break;
    }
    case 'HANDHELD_HELLO': {
      const { code, pass, userId } = (msg.data ?? {}) as Record<string, unknown>;
      if (typeof code !== 'string' || typeof pass !== 'string' || typeof userId !== 'string') break;
      handheldHello$.emit({ code, pass, userId, from: msg.sendFrom });
      break;
    }
    case 'HANDHELD_ANSWER': {
      const { isLetIn, reason } = (msg.data ?? {}) as Record<string, unknown>;
      if (typeof isLetIn !== 'boolean') break;
      handheldAnswer$.emit({ isLetIn, reason: typeof reason === 'string' ? reason : '', from: msg.sendFrom });
      break;
    }
    case 'STAGE_LEFT': {
      const { step, left } = (msg.data ?? {}) as { step?: unknown; left?: unknown };
      if (typeof step !== 'string' || typeof left !== 'number' || !Number.isFinite(left)) break;
      stageLeft$.emit({ step, left, from: msg.sendFrom });
      break;
    }
    case 'STAGE_TALK': {
      const users = (msg.data as { users?: unknown } | null)?.users;
      if (!Array.isArray(users) || users.length > MOST_TALKING) break;
      stageTalk$.emit({ users: users.filter((user) => typeof user === 'string'), from: msg.sendFrom });
      break;
    }
    case 'SAFETY_SIGNAL': {
      const given = (msg.data as { signal?: unknown } | null)?.signal;
      const signal = SAFETY_SIGNALS.find((one) => one === given);
      if (signal) safetySignaled$.emit({ signal });
      break;
    }
    case 'SAFETY_RESUME': {
      safetyResumed$.emit({ from: msg.sendFrom });
      break;
    }
    case 'SAFETY_LINES_ASKED': {
      safetyLinesAsked$.emit({ from: msg.sendFrom });
      break;
    }
    case 'FOCUS_VIEWS': {
      const event = readFocusViews(msg.data);
      if (event) focusViews$.emit(event);
      break;
    }
    case 'AIM_TAKEN': {
      const { by, at, ms } = (msg.data ?? {}) as Record<string, unknown>;
      if (typeof by !== 'string' || !Array.isArray(at) || typeof ms !== 'number' || !(ms > 0)) break;
      const aimed = at.filter((one): one is string => typeof one === 'string').slice(0, MAX_AIMED_AT);
      if (aimed.length > 0) aimTaken$.emit({ by, at: aimed, ms: Math.min(ms, MAX_AIM_MS) });
      break;
    }
    case 'PIECE_WORD': {
      const { identifier, word, tone } = (msg.data ?? {}) as Record<string, unknown>;
      if (typeof identifier !== 'string' || typeof word !== 'string' || word.length < 1) break;
      const meant = PIECE_WORD_TONES.find((one) => one === tone) ?? 'plain';
      if (word.length <= MAX_PIECE_WORD) pieceWord$.emit({ identifier, word, tone: meant });
      break;
    }
    case 'ROLLS_SHOWN': {
      const shown = readRollsShown(msg.data);
      if (shown) rollsShown$.emit(shown);
      break;
    }
    case 'HAND_ORDER': {
      const order = readHandOrder(msg.data);
      if (order) handOrder$.emit({ ...order, from: msg.sendFrom });
      break;
    }
    case 'PARTY_ORDER': {
      const order = readPartyOrder(msg.data);
      if (order) partyOrder$.emit({ ...order, from: msg.sendFrom });
      break;
    }
    case 'RESOURCE_CHANGE':
      resourceChange$.emit(msg.data as ResourceChangeEvent);
      break;
    case 'DICE_THROW': {
      const data = msg.data as Partial<DiceThrowEvent> | null;
      if (typeof data?.messageIdentifier !== 'string') break;
      const speaker = typeof data.speakerIdentifier === 'string' ? data.speakerIdentifier : '';
      diceThrow$.emit({ messageIdentifier: data.messageIdentifier, speakerIdentifier: speaker });
      break;
    }
  }
});

function isName(one: unknown): one is string {
  return typeof one === 'string' && one.length > 0 && one.length <= MAX_HAND_NAME;
}

/** What the party is to do, as another peer sent it, or null for anything else. */
function readPartyOrder(data: unknown): PartyOrderEvent | null {
  const { run, doing, who, what, order: asked } = (data ?? {}) as Record<string, unknown>;
  const known = PARTY_DOINGS.find((one) => one === doing);
  const order = readAskedOfHand(asked);
  if (!isName(run) || !known) return null;
  return {
    run,
    doing: known,
    ...(isName(who) ? { who } : {}),
    ...(isName(what) ? { what } : {}),
    ...(order ? { order } : {}),
  };
}

/** A line switches are asked to hear, as another peer sent it, or null for anything else. */
function readLineToHear(data: unknown): LineToHearEvent | null {
  const { line, rolled, trail } = (data ?? {}) as Record<string, unknown>;
  const { chain, presser, seat } = (trail ?? {}) as Record<string, unknown>;
  if (!isName(line)) return null;
  return {
    line,
    rolled: isName(rolled) ? rolled : '',
    trail: {
      chain: Array.isArray(chain) ? chain.filter(isName).slice(0, MAX_SAID_CHAIN) : [],
      presser: isName(presser) ? presser : '',
      seat: isName(seat) ? seat : '',
    },
  };
}

/** What a hand asks for, as another peer sent it, or null for anything else. */
function readHandOrder(data: unknown): HandOrderEvent | null {
  const { run, who, nth, answer } = (data ?? {}) as Record<string, unknown>;
  const { key: ask, pick } = (answer ?? {}) as Record<string, unknown>;
  const asked = readAskedOfHand(data);
  if (!isName(run) || !isName(who) || !asked || !(isCell(nth) || nth === NO_FIGHT_NTH)) return null;
  return {
    run,
    who,
    nth,
    ...asked,
    ...(typeof ask === 'string' && ask !== '' && ask.length <= MAX_ASK_KEY && isName(pick)
      ? { answer: { key: ask, pick } }
      : {}),
  };
}

/** Whether something another peer sent is a cell of a board, or a count. */
function isCell(one: unknown): one is number {
  return Number.isInteger(one) && (one as number) >= 0;
}

/** What is asked for of a turn, as another peer sent it, or null for anything else. */
function readAskedOfHand(data: unknown): AskedOfHand | null {
  const { key, targets, spared, whoever, at, to, aloft, up, amount, shares, cures, item, wall, points, asked } =
    (data ?? {}) as Record<string, unknown>;
  if (!isName(key)) return null;
  const laid = readWallOrdered(wall);
  const questions = readQuestions(asked);
  return {
    key,
    ...(Array.isArray(targets) ? { targets: targets.filter(isName).slice(0, MAX_HAND_TARGETS) } : {}),
    ...(Array.isArray(spared) ? { spared: spared.filter(isName).slice(0, MAX_HAND_TARGETS) } : {}),
    ...(whoever === true ? { whoever } : {}),
    ...(isCell(at) ? { at } : {}),
    ...(isCell(to) ? { to } : {}),
    ...(isCell(aloft) ? { aloft } : {}),
    ...(isCell(up) ? { up } : {}),
    ...(isCell(amount) ? { amount } : {}),
    ...(Array.isArray(shares) ? { shares: shares.filter(isCell).slice(0, MAX_HAND_TARGETS) } : {}),
    ...(Array.isArray(cures) ? { cures: cures.filter(isName).slice(0, MAX_HAND_CURES) } : {}),
    ...(isName(item) ? { item } : {}),
    ...(laid ? { wall: laid } : {}),
    ...(Array.isArray(points) ? { points: points.filter(isCell).slice(0, MAX_HAND_PLACES) } : {}),
    ...(questions ? { asked: questions } : {}),
  };
}

/** What another peer asks of a spell that answers questions, or null for anything else. */
function readQuestions(data: unknown): AskedOfHand['asked'] | null {
  const { of, words } = (data ?? {}) as Record<string, unknown>;
  if (!Array.isArray(of) || !Array.isArray(words)) return null;
  return {
    of: of.filter(isName).slice(0, MAX_HAND_QUESTIONS),
    words: words.filter(isName).slice(0, MAX_HAND_QUESTIONS),
  };
}

/** A wall as another peer asked for it to be laid, or null for anything else. */
function readWallOrdered(data: unknown): WallOrdered | null {
  const { points, side, flat, slopes, spares, pushes, about, up, lifts } = (data ?? {}) as Record<string, unknown>;
  if (!Array.isArray(points) || points.length < 1 || points.length > MAX_WALL_POINTS || !points.every(isCell))
    return null;
  const told = WALL_SIDES.find((one) => one === side);
  const shoved = Object.entries((pushes ?? {}) as Record<string, unknown>).filter(
    (one): one is [string, number] => isName(one[0]) && isCell(one[1])
  );
  const lifted = Object.entries((lifts ?? {}) as Record<string, unknown>).flatMap(([who, one]) => {
    const lift = WALL_LIFTS.find((each) => each === one);
    return isName(who) && lift ? [[who, lift] as const] : [];
  });
  return {
    points,
    ...(told ? { side: told } : {}),
    ...(flat === true ? { flat } : {}),
    ...(slopes === true ? { slopes } : {}),
    ...(Array.isArray(spares) ? { spares: spares.filter(isName).slice(0, MAX_HAND_TARGETS) } : {}),
    ...(shoved.length > 0 ? { pushes: Object.fromEntries(shoved.slice(0, MAX_HAND_TARGETS)) } : {}),
    ...(isName(about) ? { about } : {}),
    ...(isCell(up) ? { up } : {}),
    ...(lifted.length > 0 ? { lifts: Object.fromEntries(lifted.slice(0, MAX_HAND_TARGETS)) } : {}),
  };
}

/** Where a switch brings the views, as another peer sent it, or null for anything else. */
function readFocusViews(data: unknown): FocusViewsEvent | null {
  const { piece, table, x, y, z } = (data ?? {}) as Record<string, unknown>;
  if (typeof piece === 'string' && piece.length > 0) return { piece };
  if (typeof table !== 'string' || table.length < 1) return null;
  if (typeof x !== 'number' || !Number.isFinite(x) || typeof y !== 'number' || !Number.isFinite(y)) return null;
  return { table, x, y, z: typeof z === 'number' && Number.isFinite(z) ? z : 0 };
}

/** Announces that the list of dice bots has loaded, so pickers can show it. */
export function emitDiceBotCatalogLoaded(): void {
  diceBotCatalog$.emit();
}

/** Announces on this device that a line went unrolled because its game system's code could not be fetched. */
export function emitDiceBotUnreachable(event: DiceBotUnreachableEvent): void {
  diceBotUnreachable$.emit(event);
}

/** Announces on this device that the room server will not answer a line's roll, or has not in time. */
export function emitServerRollUnanswered(event: ServerRollUnansweredEvent): void {
  serverRollUnanswered$.emit(event);
}
