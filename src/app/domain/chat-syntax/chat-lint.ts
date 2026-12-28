import { isAimedAtStatus } from '@axe/domain/character/aimed-at-buff';
import {
  buffCommandKind,
  halfWidthBuffCommand,
  readBuffStacking,
  readCalculatedBuff,
  removedBuffName,
  splitBuffRounds,
} from '@axe/domain/character/buff-command';
import type { ParsedBuffModifierRequest } from '@axe/domain/character/buff-modifier';
import { isBuffEffectTimingField, resolveBuffEffectTiming } from '@axe/domain/character/buff-timing';
import { countDefaults, type DefaultPick, holdsItemNamed } from '@axe/domain/character/default-value';
import { GameCharacter } from '@axe/domain/character/game-character';
import { type BuffRequestOutcome, buffRequestOutcome } from '@axe/domain/character/item-landing';
import { pictureEffectAskedInRoom } from '@axe/domain/character/picture-look-of';
import { findStatusAilment } from '@axe/domain/character/status-ailment';
import { StatusAilmentCatalog } from '@axe/domain/character/status-ailment-catalog';
import { type GatheredAim, isAimMarkProblem, readLineAimMarks } from '@axe/domain/chat/aim-set';
import { takeBubbleNotation } from '@axe/domain/chat/chat-bubble-notation';
import { decoratedRunsOf } from '@axe/domain/chat/chat-decoration';
import { emptiesUnanswered, type PaletteVariable, textTargetsCharacter } from '@axe/domain/chat/chat-palette';
import {
  findImageIdentifierByName,
  type ImageNameEntry,
  type PortraitCommand,
} from '@axe/domain/chat/chat-portrait-command';
import type { ReferenceSite } from '@axe/domain/chat/chat-reference';
import { stampOf } from '@axe/domain/chat/stamp-catalog';
import { holdsTargetCount, isTargetCountReference } from '@axe/domain/chat/target-count';
import { isTargetNumberReference } from '@axe/domain/chat/target-number';
import {
  type ChatSyntaxScan,
  scanChatSyntax,
  scanMessageAt,
  type SyntaxSpan,
  type TextRange,
} from '@axe/domain/chat-syntax/chat-syntax';
import {
  lintPaletteDefinitions,
  type PaletteDefinitionFinding,
  variableRoundFrom,
  writtenVariables,
} from '@axe/domain/chat-syntax/palette-variable-lint';
import {
  hasSecretEditMark,
  readDefaultResetCommand,
  resourceCommandParts,
  resourceCommandSites,
} from '@axe/domain/data/resource-command-words';
import {
  commandLanding,
  parseResourceEditOption,
  readModifierLayout,
  readsOptions,
  statusNamedIn,
} from '@axe/domain/data/resource-edit-helpers';
import { readNamedResourceSlot } from '@axe/domain/data/resource-slot';
import {
  firstWordOf,
  meantAsRollWord,
  readRollLine,
  rollableText,
  type RollCheck,
  rollLimitBreaches,
  rollWordSite,
} from '@axe/domain/dice/dice-roll-line';
import { isKeptFromAnyone } from '@axe/domain/disclosure/disclosure';
import type { TurnChatCommand, TurnChatRefusal } from '@axe/domain/tabletop/turn-chat-command';

/** How much a finding matters: it will not work, it may not work as meant, or it is worth knowing. */
export type ChatDiagnosticSeverity = 'error' | 'warning' | 'info';

/** Every kind of finding; its message is the translation under `feature.chat.lint.` and its code. */
export const CHAT_LINT_CODES = [
  'dice.plainText',
  'dice.unrollable',
  'dice.failed',
  'dice.tooMany',
  'dice.noRepeat',
  'dice.cannotCheck',
  'dice.tooManyDice',
  'dice.tooManySides',
  'dice.tooManyRepeats',
  'target.none',
  'target.noneOnTable',
  'target.noSpeakerPiece',
  'target.speakerOnNoSide',
  'target.noneOnSide',
  'target.noneInParty',
  'target.mixed',
  'target.picks',
  'target.count',
  'target.repeatsAtOnce',
  'ref.unknownKept',
  'ref.targetNumberNone',
  'ref.targetCountNone',
  'ref.unknownEmptied',
  'ref.noSpeaker',
  'call.round',
  'call.rollNotAtHead',
  'call.lineBreak',
  'var.duplicate',
  'var.round',
  'var.noValue',
  'var.badName',
  'var.shadowsItem',
  'edit.noSpeaker',
  'edit.keptOffTable',
  'res.noOperator',
  'res.noAmount',
  'res.unknownStatus',
  'res.badOption',
  'res.notAChoice',
  'res.noSlot',
  'buff.noName',
  'buff.unreadable',
  'buff.missingStatus',
  'buff.makesStatus',
  'buff.notAChoice',
  'buff.notWords',
  'buff.lastingWords',
  'buff.unwritable',
  'buff.noNumber',
  'buff.notFound',
  'buff.roundsDefault',
  'buff.badEffectTiming',
  'buff.idleEffectTiming',
  'sweep.gmOnly',
  'reset.gmOnly',
  'reset.noDefaults',
  'reset.shadowsBuff',
  'turn.take',
  'turn.end',
  'turn.wait',
  'turn.stepIn',
  'turn.back',
  'turn.roundStart',
  'turn.roundNext',
  'turn.roundBack',
  'turn.roundReset',
  'turn.no.watching',
  'turn.no.noPiece',
  'turn.no.fixedOrder',
  'turn.no.notUnderWay',
  'turn.no.notInOrder',
  'turn.no.acted',
  'turn.no.otherSide',
  'turn.no.alreadyUp',
  'turn.no.waiting',
  'turn.no.nobodyUp',
  'turn.no.cannotWait',
  'turn.no.notWaiting',
  'turn.no.nothingToUndo',
  'turn.no.underWay',
  'turn.no.notStarted',
  'portrait.unknown',
  'portrait.lostByTarget',
  'cutIn.secret',
  'cutIn.lostByTarget',
  'effect.blank',
  'effect.unknown',
  'effect.extra',
  'battle.noSpeaker',
  'battle.noTarget',
  'effect.noTarget',
  'look.unknown',
  'look.noLook',
  'look.roomFirst',
  'look.roomShadowed',
  'look.dropped',
  'look.sameFamily',
  'look.extra',
  'look.noPiece',
  'diceToken.unknown',
  'diceToken.keptOffTable',
  'deco.unpaired',
  'deco.hidesCommand',
  'vn.dropped',
  'vn.duplicate',
  'stamp.unknown',
  'stamp.denied',
  'bubble.unknownColor',
  'bubble.nothingSaid',
] as const;

/** What a finding is about. */
export type ChatLintCode = (typeof CHAT_LINT_CODES)[number];

/** Something found in the text, where it stands, and what it is. */
export interface ChatDiagnostic extends TextRange {
  readonly severity: ChatDiagnosticSeverity;
  readonly code: ChatLintCode;
  readonly params?: Readonly<Record<string, string | number>>;
  /**
   * The name of the reference the finding is in what it brings in, the finding standing where the
   * reference does; none for one in the text as written.
   */
  readonly via?: string;
  /** The name the speaker answers that a name nothing answers was most likely meant as. */
  readonly nearName?: string;
}

/** What the text is checked against: who speaks it, whom it is aimed at, and what the room holds. */
export interface ChatLintContext {
  /** The piece the line is spoken as, or null for a speaker who is no piece. */
  readonly speaker: GameCharacter | null;
  /** The pieces marked on the table, which a line aimed with a `t` mark is sent to. */
  readonly targets: readonly GameCharacter[];
  /**
   * The pieces a message aimed at targets is sent to, by the set and the draw its marks name (see
   * `readAimMarks`), the draw left undrawn, or why it goes to none; {@link targets} where this is
   * not told.
   */
  aimOf?(text: string): GatheredAim;
  readonly isGameMaster: boolean;
  /**
   * Whether the reader may see what a piece keeps, as the game master and its owner always may. A
   * piece kept from the reader is checked against nothing, so the lint tells nothing of its items or
   * its buffs. Left out, a piece whose contents are kept from anyone is kept from the reader.
   */
  mayView?(piece: GameCharacter): boolean;
  /** Whether the reader watches a room on a room server, where their commands are not carried out. */
  readonly keptOffTable: boolean;
  /** What a reference is filled in with, or null where nothing answers it. */
  referenceValue(site: ReferenceSite): string | null;
  /**
   * A text with the speaker's references filled in and every other one left as typed, which tells
   * whether a reference of theirs aims the line at the targets, as sending it does; the text as
   * typed where this is not told.
   */
  speakerFilled?(text: string): string;
  /**
   * What a line is checked against once the speaker's references in it are filled in, as it is
   * sent: the same speaker, the same pieces and the same way of sending it, with the line filled in
   * for its text. Left out, what a reference brings into a line is not checked.
   */
  filledIn?(scan: ChatSyntaxScan): ChatLintContext;
  /** Whether the text is a line the speaker's references are already filled into, which bring nothing more in. */
  readonly filled?: boolean;
  /** The palette's variables the speaker's references read before the sheet, in the order they are written. */
  variables?(): readonly PaletteVariable[];
  /** Whether the speaker's sheet has an item a reference of that name would read, were no variable named so. */
  sheetHolds?(name: string): boolean;
  /** The name the speaker answers that a name nothing answers was most likely meant as, or null where none is close. */
  nearName?(name: string): string | null;
  /** The speaker's portraits, by label; an identifier is empty where its picture is missing. */
  portraits(): readonly ImageNameEntry[];
  /** Whether a cut-in of that name starts from chat. */
  isChatCutIn(name: string): boolean;
  hasEffect(name: string): boolean;
  hasPieceNamed(name: string): boolean;
  /** What the game system makes of a message, or null while that is not known yet. */
  rollCheck(message: TextRange): RollCheck | null;
  /** What a message is rolled as, its references filled in; the message as typed where this is not told. */
  rolledText?(message: TextRange): string;
  /** Whether a message goes out as a secret roll, its references filled in; not where this is not told. */
  secretRoll?(message: TextRange): boolean;
  /** Whether the room lets a stamp be sent in a line; every stamp where this is not told. */
  stampAllowed?(stampId: string): boolean;
  /**
   * Whether an effect from a line not aimed at targets has a piece to play on: one targeted, or else
   * one selected. A line of chat plays no effect without one; taken to have one where this is not told.
   */
  readonly hasEffectTarget?: boolean;
  /**
   * Whether a battle from a line not aimed at targets has a piece to fight other than the speaker,
   * which fights nobody; taken to have one where this is not told.
   */
  readonly hasBattleDefender?: boolean;
  /**
   * Whether the text is written to be sent later, as a palette's lines are as the palette is
   * written, aimed at the targets and the pieces an effect plays on as each is sent; a line typed
   * to be sent now, in the palette's own box among them, is not.
   */
  readonly sentLater?: boolean;
  /**
   * Whether every reference nothing answers is emptied out as the text is sent, as out of a line of a
   * palette; only those standing where `emptiesUnanswered` says where this is not told, as out of one typed.
   */
  readonly emptiesUnanswered?: boolean;
  /**
   * The pieces on the table, which a reset of the whole table reaches; what such a reset would find
   * there is not checked where this is not told.
   */
  piecesOnTable?(): readonly GameCharacter[];
  /** The name a piece is told by in what is found; its own where this is not told. */
  nameOf?(piece: GameCharacter): string;
  /**
   * Why a round command said now would move nothing, as the seat may not use it or the round does
   * not stand where it applies; null where it would be carried out, as it is taken to be where this
   * is not told.
   */
  turnCommandRefusal?(command: TurnChatCommand): TurnChatRefusal | null;
}

/**
 * Checks what was read out of a text against what the room holds, the way sending each message
 * would go, and answers what will not work, or not as it looks, in the order it stands.
 */
export function lintChatSyntax(scan: ChatSyntaxScan, context: ChatLintContext): ChatDiagnostic[] {
  const found: ChatDiagnostic[] = [];
  const spans = [...scan.spans].sort((a, b) => a.from - b.from);
  let first = 0;
  for (const message of scan.messages) {
    const text = scan.text.slice(message.from, message.to);
    while (first < spans.length && spans[first].from < message.from) first++;
    const inside: SyntaxSpan[] = [];
    for (let at = first; at < spans.length && spans[at].from <= message.to; at++) {
      if (spans[at].to <= message.to) inside.push(spans[at]);
    }
    lintMessage(text, message, inside, context, found);
  }
  if (scan.mode === 'palette') lintPaletteVariables(scan, context, found);
  return found.sort((a, b) => a.from - b.from || a.to - b.to);
}

const DEFINITION_SEVERITIES: Record<PaletteDefinitionFinding['kind'], ChatDiagnosticSeverity> = {
  duplicate: 'warning',
  round: 'error',
  noValue: 'warning',
  badName: 'warning',
  shadowsItem: 'info',
};

/**
 * Checks how a palette being written sets its variables (see `lintPaletteDefinitions`), and each
 * variable's value as a line said from the palette by the speaker, as wherever a reference brings it
 * in it is: a value set again later is never read, and one on a round never comes out, which is told
 * at its name, so neither is checked as said.
 */
function lintPaletteVariables(scan: ChatSyntaxScan, context: ChatLintContext, found: ChatDiagnostic[]): void {
  const unsaid = new Set<number>();
  for (const finding of lintPaletteDefinitions(scan, (name) => context.sheetHolds?.(name) ?? false)) {
    const params: Record<string, string> = { name: finding.name };
    if (finding.route) params['route'] = finding.route;
    found.push({
      from: finding.from,
      to: finding.to,
      severity: DEFINITION_SEVERITIES[finding.kind],
      code: `var.${finding.kind}`,
      params,
    });
    if (finding.kind === 'round') unsaid.add(finding.from);
  }
  for (const variable of writtenVariables(scan)) {
    if (variable.repeated || unsaid.has(variable.nameAt.from)) continue;
    lintMessage(variable.value, variable.valueAt, scanMessageAt(scan.text, variable.valueAt), context, found);
  }
}

/**
 * Whether a decoration keeps a roll or a change from being read: the line with its decorations
 * taken off starts with a roll, or holds a change of a status or a buff, that the line as written
 * does not, the marks of a decoration standing in the words the commands are read from.
 */
function decorationHidesCommand(text: string): boolean {
  const bare = decoratedRunsOf(text)
    .map((run) => run.text)
    .join('');
  if (bare === text) return false;
  const rolls = (line: string) => meantAsRollWord(firstWordOf(readRollLine(rollableText(line)).rollText));
  const changes = (line: string) => {
    const words = resourceCommandSites(line);
    return words.resources.length + words.buffs.length;
  };
  return (rolls(bare) && !rolls(text)) || changes(bare) > changes(text);
}

/**
 * Checks one message. A line aimed at targets is checked against the pieces its marks gather (see
 * `ChatLintContext.aimOf`); where they gather none, or cannot be read as one way to aim it, what
 * aims it is found at fault, with why. A text written to be sent later, as a palette's lines are, is
 * aimed at the targets and the pieces an effect plays on as each line is sent, so nothing in it
 * that turns on the pieces picked out now is found at fault where none are, though marks that
 * cannot be read as one way to aim it are, nor is a round command for where the round stands now. What follows a round command is rolled as the line of its own it is said as. A
 * `{対象数}` the speaker's own data leaves is filled in as the line is sent, so it is no unknown name;
 * that it comes to nought in a line aimed at nobody is told, as a `{目標値}` with nothing to fill it is.
 */
function lintMessage(
  text: string,
  message: TextRange,
  spans: readonly SyntaxSpan[],
  context: ChatLintContext,
  found: ChatDiagnostic[]
): void {
  const speakerFilled = (typed: string) => context.speakerFilled?.(typed) ?? typed;
  const targeting = textTargetsCharacter(text) || textTargetsCharacter(speakerFilled(text));
  const marks = readLineAimMarks(text, speakerFilled(text));
  const aimed: GatheredAim = marks.problem
    ? { pieces: [], refusal: marks.problem }
    : (context.aimOf?.(text) ?? { pieces: context.targets, refusal: context.targets.length > 0 ? null : 'none' });
  const noTarget = targeting && aimed.refusal !== null;
  const refused = (span: TextRange) => {
    if (!aimed.refusal || (later && !isAimMarkProblem(aimed.refusal))) return;
    const party = marks.set?.kind === 'party' ? { params: { name: marks.set.name } } : {};
    add(span, 'error', `target.${aimed.refusal}`, party);
  };
  const piecesFor = (targeted: boolean) =>
    seenBy(context, targeted ? aimed.pieces : context.speaker ? [context.speaker] : []);
  const aimsThrough = (site: ReferenceSite) =>
    textTargetsCharacter(speakerFilled(text.slice(site.from - message.from, site.to - message.from)));
  const countsTargets = (site: ReferenceSite) =>
    !site.targeted &&
    isTargetCountReference(site.name) &&
    holdsTargetCount(speakerFilled(text.slice(site.from - message.from, site.to - message.from)));
  const later = context.sentLater === true;
  const nameOf = (piece: GameCharacter) => context.nameOf?.(piece) ?? piece.name;
  const add = (span: TextRange, severity: ChatDiagnosticSeverity, code: ChatLintCode, extra = {}) =>
    found.push({ from: span.from, to: span.to, severity, code, ...extra });
  const round = spans.find((span) => span.kind === 'turn');
  const said = round?.kind === 'turn' ? round.rest : message;
  const portrait = spans.find((span) => span.kind === 'portrait');
  const portraitFound = portrait?.kind === 'portrait' && portraitResolves(portrait.command, context);
  let effectsStopped = false;
  let looksBefore = 0;
  let hidesCommandFound = false;
  let hidesCommand: boolean | undefined;

  for (const span of spans) {
    switch (span.kind) {
      case 'roll':
        if (!(later && noTarget)) {
          const rolled = text.slice(span.message.from - message.from, span.message.to - message.from);
          lintRoll(rolled, span.message, span, context, add);
        }
        break;
      case 'turn': {
        const refusal = later ? null : (context.turnCommandRefusal?.(span.command) ?? null);
        if (refusal) add(span, 'error', `turn.no.${refusal}`);
        else add(span, 'info', `turn.${span.command}`);
        break;
      }
      case 'reference': {
        const round = span.site.targeted ? null : roundFrom(span.site.name, context);
        if (noTarget && (span.site.targeted || aimsThrough(span.site))) {
          refused(span);
        } else if (
          !span.site.targeted &&
          !context.speaker &&
          !targeting &&
          !isTargetNumberReference(span.site.name) &&
          !isTargetCountReference(span.site.name)
        )
          add(span, 'warning', 'ref.noSpeaker');
        else if (round) add(span, 'error', 'call.round', { params: { name: span.site.name, route: round } });
        else if (
          context.referenceValue(span.site) == null &&
          !span.site.targeted &&
          isTargetNumberReference(span.site.name)
        )
          add(span, 'info', 'ref.targetNumberNone');
        else if (countsTargets(span.site)) {
          if (!targeting) add(span, 'info', 'ref.targetCountNone');
        } else if (context.referenceValue(span.site) == null) {
          const emptied = context.emptiesUnanswered || emptiesUnanswered(text, span.site.from - message.from);
          const near = span.site.targeted ? null : (context.nearName?.(span.site.name) ?? null);
          add(span, 'warning', emptied ? 'ref.unknownEmptied' : 'ref.unknownKept', {
            params: { name: span.site.name },
            ...(near ? { nearName: near } : {}),
          });
        }
        break;
      }
      case 'aim':
        if (noTarget) refused(span);
        break;
      case 'resource':
      case 'buff':
        if (span.kind === 'resource' && !meantAsResourceCommand(span.command, piecesFor(span.targeted))) break;
        if (span.targeted && noTarget) {
          refused(span);
        } else if (context.keptOffTable) add(span, 'warning', 'edit.keptOffTable');
        else if (!span.targeted && !context.speaker) add(span, 'warning', 'edit.noSpeaker');
        else if (span.kind === 'resource') lintResource(span.command, span, piecesFor(span.targeted), add, nameOf);
        else lintBuff(span.command, span, piecesFor(span.targeted), add, nameOf);
        break;
      case 'sweep':
        if (context.keptOffTable) add(span, 'warning', 'edit.keptOffTable');
        else if (!context.isGameMaster) add(span, 'error', 'sweep.gmOnly');
        break;
      case 'reset':
        if (span.targeted && noTarget) {
          refused(span);
        } else if (context.keptOffTable) add(span, 'warning', 'edit.keptOffTable');
        else if (span.reach === 'table' && !context.isGameMaster)
          add(span, 'error', span.takes === 'both' ? 'reset.gmOnly' : 'sweep.gmOnly');
        else if (span.reach === 'piece' && !span.targeted && !context.speaker) add(span, 'warning', 'edit.noSpeaker');
        else lintReset(span, context, add, nameOf, piecesFor);
        break;
      case 'portrait':
        if (targeting) add(span, 'warning', 'portrait.lostByTarget');
        else if (!portraitFound && !playsCutInSound(span.command, context)) add(span, 'warning', 'portrait.unknown');
        break;
      case 'cutIn':
        if (portraitFound || !context.isChatCutIn(span.name)) break;
        if (context.keptOffTable) add(span, 'warning', 'edit.keptOffTable');
        else if (targeting) add(span, 'warning', 'cutIn.lostByTarget', { params: { name: span.name } });
        else if (hasSecretEditMark(text) || context.secretRoll?.(said)) {
          add(span, 'info', 'cutIn.secret', { params: { name: span.name } });
        }
        break;
      case 'effect':
        if (span.name.length < 1) {
          if (!effectsStopped) add(span, 'warning', 'effect.blank');
          effectsStopped = true;
        } else if (context.keptOffTable) {
          if (!effectsStopped) add(span, 'warning', 'edit.keptOffTable');
        } else if (span.motion !== undefined) {
          break;
        } else if (span.look !== undefined) {
          lintLook(span, span.look, looksBefore++ > 0, !targeting && !context.speaker, add);
        } else if (span.battle) {
          if (!context.speaker) add(span, 'info', 'battle.noSpeaker');
          else if (!later && !targeting && context.hasBattleDefender === false) add(span, 'warning', 'battle.noTarget');
        } else if (effectsStopped) break;
        else if (span.order > 0) add(span, 'info', 'effect.extra');
        else if (!context.hasEffect(span.name)) add(span, 'warning', 'effect.unknown', { params: { name: span.name } });
        else if (!later && !targeting && context.hasEffectTarget === false)
          add(span, 'warning', 'effect.noTarget', { params: { name: span.name } });
        break;
      case 'diceToken':
        if (context.keptOffTable) add(span, 'warning', 'diceToken.keptOffTable');
        else if (span.name.length > 0 && !context.hasPieceNamed(span.name))
          add(span, 'warning', 'diceToken.unknown', { params: { name: span.name } });
        break;
      case 'decoration':
        if (!span.mark.paired && span.mark.kind !== 'escape') add(span, 'warning', 'deco.unpaired');
        else if (span.mark.paired && !hidesCommandFound && (hidesCommand ??= decorationHidesCommand(text))) {
          hidesCommandFound = true;
          add(message, 'warning', 'deco.hidesCommand');
        }
        break;
      case 'stamp':
        if (!stampOf(span.id)) add(span, 'info', 'stamp.unknown', { params: { name: span.label } });
        else if (context.stampAllowed && !context.stampAllowed(span.id))
          add(span, 'warning', 'stamp.denied', { params: { name: span.label } });
        break;
      case 'bubble':
        if (span.unknown !== null) add(span, 'warning', 'bubble.unknownColor', { params: { color: span.unknown } });
        else if (takeBubbleNotation(text).color === null) add(span, 'info', 'bubble.nothingSaid');
        break;
      case 'vnSuffix':
        if (!span.site.read) {
          const unknown = span.site.words.filter((word) => !word.known);
          if (unknown.length < 1) add(span, 'warning', 'vn.duplicate');
          else {
            const words = unknown
              .map((word) => text.slice(word.from - message.from, word.to - message.from))
              .join('・');
            add(span, 'warning', 'vn.dropped', { params: { words } });
          }
        }
        break;
    }
  }
  lintCalls(text, message, spans, context, add);
}

type Report = (
  span: TextRange,
  severity: ChatDiagnosticSeverity,
  code: ChatLintCode,
  extra?: { params?: Readonly<Record<string, string | number>>; via?: string; nearName?: string }
) => void;

/**
 * The round of the palette's variables a name of the speaker's leads into, told as the names it goes
 * through, `A → B → A`, or null where it leads into none (see `variableRoundFrom`).
 */
function roundFrom(name: string, context: ChatLintContext): string | null {
  if (!context.variables) return null;
  return variableRoundFrom(name, context.variables())?.join(' → ') ?? null;
}

/** Whether a text starts with a word meant as a roll, dice thrown or a target compared to, as `2d6` or `CC<=50`. */
function startsWithRoll(text: string): boolean {
  const site = rollWordSite(text);
  return meantAsRollWord(rollableText(text).slice(site.from, site.to));
}

/** The syntaxes a reference inside of is read as part of, its value with them, not as a line of its own. */
const COMMAND_KINDS: ReadonlySet<SyntaxSpan['kind']> = new Set<SyntaxSpan['kind']>([
  'roll',
  'resource',
  'buff',
  'reset',
  'sweep',
  'portrait',
  'effect',
  'diceToken',
  'stamp',
]);

/**
 * Checks what the speaker's references bring into a message, as sending it would read it: the
 * message is filled in with them and checked as typed, and what is found in a stretch one brought in
 * is told where that reference stands, by its name. A finding on the targets is left to the message
 * as typed, which reads its aim through the references already, and a finding on a roll to it
 * where it rolls as typed. A reference whose value starts with a roll is told of where that roll
 * does not stand first in the message, and so is not rolled, unless it is part of a command; and one
 * whose value holds a `\n` written, which a palette breaks a line it says at but not a value it fills
 * in. A reference leading into a round of variables is told of where it stands and kept as typed.
 */
function lintCalls(
  text: string,
  message: TextRange,
  spans: readonly SyntaxSpan[],
  context: ChatLintContext,
  add: Report
): void {
  if (context.filled || !context.filledIn || !context.speakerFilled) return;
  const calls: { span: TextRange; name: string; value: string; at: TextRange }[] = [];
  let filled = '';
  let at = 0;
  for (const span of spans) {
    if (span.kind !== 'reference' || span.site.targeted || roundFrom(span.site.name, context)) continue;
    const typed = text.slice(span.from - message.from, span.to - message.from);
    const value = context.speakerFilled(typed);
    if (value === typed) continue;
    filled += text.slice(at, span.from - message.from);
    calls.push({ span, name: span.site.name, value, at: { from: filled.length, to: filled.length + value.length } });
    filled += value;
    at = span.to - message.from;
  }
  if (calls.length < 1) return;
  filled += text.slice(at);
  const scan = scanChatSyntax(filled);
  const rollsAsTyped = spans.some((span) => span.kind === 'roll');
  const told = new Set<string>();
  for (const found of lintChatSyntax(scan, context.filledIn(scan))) {
    if (found.code.startsWith('target.')) continue;
    const isRoll = found.code.startsWith('dice.');
    if (isRoll && rollsAsTyped) continue;
    const call = calls.find((call) =>
      isRoll
        ? call.at.from <= found.from && found.from < call.at.to
        : call.at.from <= found.from && found.to <= call.at.to
    );
    if (!call) continue;
    const key = [call.span.from, found.code, JSON.stringify(found.params ?? {})].join('\u0000');
    if (told.has(key)) continue;
    told.add(key);
    add(call.span, found.severity, found.code, {
      ...(found.params ? { params: found.params } : {}),
      via: call.name,
      ...(found.nearName ? { nearName: found.nearName } : {}),
    });
  }
  for (const call of calls) {
    if (call.value.includes('\\n')) add(call.span, 'warning', 'call.lineBreak', { params: { name: call.name } });
    if (spans.some((span) => COMMAND_KINDS.has(span.kind) && span.from <= call.span.from && call.span.to <= span.to)) {
      continue;
    }
    if (!startsWithRoll(call.value)) continue;
    if (scan.spans.some((span) => span.kind === 'roll' && call.at.from <= span.from && span.from < call.at.to))
      continue;
    add(call.span, 'warning', 'call.rollNotAtHead', { params: { name: call.name } });
  }
}

const ROLL_CHECK_FINDINGS: Partial<Record<RollCheck['kind'], [ChatDiagnosticSeverity, ChatLintCode]>> = {
  plainText: ['warning', 'dice.plainText'],
  unrollable: ['error', 'dice.unrollable'],
  failed: ['error', 'dice.failed'],
  tooMany: ['error', 'dice.tooMany'],
  noRepeat: ['warning', 'dice.noRepeat'],
  cannotCheck: ['info', 'dice.cannotCheck'],
};

const LIMIT_FINDINGS = {
  dice: 'dice.tooManyDice',
  sides: 'dice.tooManySides',
  repeats: 'dice.tooManyRepeats',
} as const;

function lintRoll(text: string, message: TextRange, span: TextRange, context: ChatLintContext, add: Report): void {
  const check = context.rollCheck(message);
  if (!check) return;
  const finding = ROLL_CHECK_FINDINGS[check.kind];
  if (finding) {
    add(span, finding[0], finding[1]);
    return;
  }
  if (check.kind !== 'rolled') return;
  const breaches = rollLimitBreaches(text);
  for (const breach of breaches) {
    add({ from: message.from + breach.from, to: message.from + breach.to }, 'warning', LIMIT_FINDINGS[breach.limit]);
  }
  const rolled = context.rolledText?.(message) ?? text;
  if (breaches.length > 0 || rolled === text) return;
  for (const limit of new Set(rollLimitBreaches(rolled).map((breach) => breach.limit))) {
    add(span, 'warning', LIMIT_FINDINGS[limit]);
  }
}

/**
 * The pieces a command reaches that the reader may see the contents of, which alone it is checked
 * against (see {@link ChatLintContext.mayView}).
 */
function seenBy(context: ChatLintContext, pieces: readonly GameCharacter[]): readonly GameCharacter[] {
  return pieces.filter((piece) => (context.mayView ? context.mayView(piece) : !isKeptFromAnyone(piece)));
}

/**
 * Whether a word that starts with a colon was meant as a resource command: one with an operator,
 * or one naming a status of the pieces it is aimed at that only lacks it. A face such as `:)` or
 * `:D` is no command, and sending it does nothing.
 */
function meantAsResourceCommand(command: string, pieces: readonly GameCharacter[]): boolean {
  if (resourceCommandParts(command)) return true;
  const name = readNamedResourceSlot(command.replace(/^[tTｔＴ]?[:：]/, '')).name;
  return name.length > 0 && pieces.some((piece) => statusNamedIn(piece, name) !== null);
}

/** Whether a command holds a reference, filled in before the command is read, so that what it names is not known yet. */
function holdsReference(command: string): boolean {
  return /[{｛]/.test(command);
}

/**
 * Checks a `:` command the way it is read into an edit, in the same order, for each piece it is aimed
 * at. The status and the amount of one holding a reference are read only once it is filled in.
 */
function lintResource(
  command: string,
  span: TextRange,
  pieces: readonly GameCharacter[],
  add: Report,
  nameOf: (piece: GameCharacter) => string
): void {
  const parts = resourceCommandParts(command);
  if (!parts) return add(span, 'error', 'res.noOperator');
  if (parts.operator !== '>' && parts.amount === '') return add(span, 'error', 'res.noAmount');
  if (holdsReference(command)) return;
  const named = readNamedResourceSlot(parts.name);
  const name = named.name;
  const aimed = pieces.map((piece) => ({ piece, target: statusNamedIn(piece, name) }));
  const missing = aimed.filter(({ target }) => target === null).map(({ piece }) => piece);
  if (missing.length > 0) {
    return add(span, 'error', 'res.unknownStatus', {
      params: { name, piece: missing.map(nameOf).join('・') },
    });
  }
  const landings = aimed.map(({ piece, target }) =>
    commandLanding(piece, target!, named.slot, parts.operator, parts.amount)
  );
  const unchosen = landings.find((landing) => landing.kind === 'notAChoice');
  if (unchosen?.kind === 'notAChoice') {
    return add(span, 'error', 'res.notAChoice', { params: { name, choices: unchosen.choices.join('・') } });
  }
  if (landings.some((landing) => landing.kind === 'noSlot'))
    return add(span, 'error', 'res.noSlot', { params: { name } });
  if (landings.some(readsOptions) && parseResourceEditOption(parts.amount).isErr) add(span, 'error', 'res.badOption');
}

/**
 * Checks one status a `&!` buff moves or writes into, for each piece it is aimed at, by what laying it
 * comes to on each (see {@link buffRequestOutcome}), as the report of laying it says: words that are
 * none of a choice's, go into an item that holds numbers, or are a value written in that `:` asks to
 * leave, first, whichever piece they are for; then
 * an item nothing is written into; then an item a piece lacks and none is made for; then an item with
 * no number to move; and an item made for the buff.
 */
function lintBuffStatus(
  request: ParsedBuffModifierRequest,
  span: TextRange,
  pieces: readonly GameCharacter[],
  add: Report
): void {
  const params = { params: { name: request.target } };
  const outcomes = pieces.map((piece) => buffRequestOutcome(piece.status, request, true));
  const unchosen = outcomes.find((outcome) => outcome.kind === 'notAChoice');
  if (unchosen?.kind === 'notAChoice') {
    return add(span, 'error', 'buff.notAChoice', {
      params: { name: request.target, choices: unchosen.choices.join('・') },
    });
  }
  const any = (kind: BuffRequestOutcome['kind']) => outcomes.some((outcome) => outcome.kind === kind);
  if (any('notWords')) return add(span, 'error', 'buff.notWords', params);
  if (any('lastingWords')) return add(span, 'error', 'buff.lastingWords', params);
  if (any('unwritable')) return add(span, 'warning', 'buff.unwritable', params);
  if (any('missing')) return add(span, 'warning', 'buff.missingStatus', params);
  if (any('noNumber')) add(span, 'warning', 'buff.noNumber', params);
  if (any('makes')) add(span, 'info', 'buff.makesStatus', params);
}

/**
 * Checks a `&` command the way laying it would go, for each piece it is aimed at. The buff and the
 * statuses one holding a reference names are read only once it is filled in.
 */
function lintBuff(
  source: string,
  span: TextRange,
  pieces: readonly GameCharacter[],
  add: Report,
  nameOf: (piece: GameCharacter) => string
): void {
  const { command } = readBuffStacking(halfWidthBuffCommand(source));
  const kind = buffCommandKind(command);
  if (holdsReference(command) && (kind === 'remove' || kind === 'calculated')) return;
  if (kind === 'remove') {
    const name = removedBuffName(command);
    const without = pieces.filter((piece) => piece.buffs.find(name) == null);
    if (without.length > 0) {
      add(span, 'warning', 'buff.notFound', { params: { name, piece: without.map(nameOf).join('・') } });
    }
    return;
  }
  if (kind === 'calculated') {
    const read = readCalculatedBuff(command);
    if (read.name.length < 1) return add(span, 'error', 'buff.noName');
    if (!read.requests) return add(span, 'error', 'buff.unreadable');
    for (const request of read.requests) {
      if (isAimedAtStatus(request.target)) continue;
      lintBuffStatus(request, span, pieces, add);
    }
    const movesAtCounts = read.requests.some((request) => request.step !== undefined);
    lintEffectTiming(read.rest, movesAtCounts, span, add);
    return;
  }
  if (kind === 'plain') {
    const parts = readModifierLayout(command.replace(/^[tTｔＴ]?&/i, '').split('/'));
    const named = findStatusAilment(StatusAilmentCatalog.instance.ailments, parts[0]);
    const { rounds } = splitBuffRounds(parts.slice(2));
    if (!named && rounds && Number.isNaN(parseInt(rounds))) add(span, 'info', 'buff.roundsDefault');
    lintEffectTiming(parts.slice(2), named != null, span, add);
  }
}

type ResetSpan = Extract<SyntaxSpan, { kind: 'reset' }>;

/** The name a reset written as a buff command or a sweep would once have taken a buff off by. */
function nameShadowedBy(span: ResetSpan): string {
  if (span.reach === 'table') return span.command.match(/^[sSｓＳ]?[&＆]{2}(.+)[-－]$/)?.[1].trim() ?? '';
  return removedBuffName(readBuffStacking(halfWidthBuffCommand(span.command)).command);
}

/**
 * Checks a reset against the pieces it reaches: the speaker's, those aimed at, or those on the
 * table where they are told. A buff that goes by the very name the command is written with can no
 * longer be taken off by it, and values go back only where an item keeps a default: an item named
 * that a piece has not is found as for any change of one, and where nothing asked for keeps a default
 * the command changes no value.
 */
function lintReset(
  span: ResetSpan,
  context: ChatLintContext,
  add: Report,
  nameOf: (piece: GameCharacter) => string,
  piecesFor: (targeted: boolean) => readonly GameCharacter[]
): void {
  const pieces = span.reach === 'table' ? seenBy(context, context.piecesOnTable?.() ?? []) : piecesFor(span.targeted);
  if (pieces.length < 1) return;
  if (span.takes !== 'values') {
    const name = nameShadowedBy(span);
    if (name.length > 0 && pieces.some((piece) => piece.buffs.find(name) != null)) {
      add(span, 'info', 'reset.shadowsBuff', { params: { name } });
    }
  }
  if (span.takes === 'buffs' || holdsReference(span.command)) return;
  const pick: DefaultPick = (span.takes === 'values' ? readDefaultResetCommand(span.command) : null) ?? { kind: 'all' };
  if (pick.kind === 'item') {
    const missing = pieces.filter((piece) => !holdsItemNamed(piece, pick.name));
    if (missing.length > 0) {
      return add(span, 'error', 'res.unknownStatus', {
        params: { name: pick.name, piece: missing.map(nameOf).join('・') },
      });
    }
  }
  if (pieces.every((piece) => countDefaults(piece, pick) < 1)) {
    add(span, span.takes === 'both' ? 'info' : 'warning', 'reset.noDefaults');
  }
}

/**
 * Checks the moment a buff's effect is told to move at, `発生:手番終了`: one that cannot be read is
 * left out as the buff is laid, and one on a buff that moves nothing at every count has nothing to
 * time.
 */
function lintEffectTiming(fields: readonly string[], movesAtCounts: boolean, span: TextRange, add: Report): void {
  const written = fields.filter((field) => isBuffEffectTimingField(field));
  if (written.length < 1) return;
  if (written.some((field) => resolveBuffEffectTiming(field) === null)) add(span, 'error', 'buff.badEffectTiming');
  else if (!movesAtCounts) add(span, 'info', 'buff.idleEffectTiming');
}

/**
 * Checks a token asking a piece's picture for a look the way the line lays it, read against the
 * states the room lists: a line lays its first alone, on the pieces it is aimed at, or else on the
 * piece that speaks. Words that name nothing it lays are told, and so is the name of a state the room
 * gives no look. Where a state of the room shares its name with a word read alike in every room, which
 * of them is laid is told. So are the words of a code it passes over: those naming nothing it knows,
 * and a second of a family, which is what keeps two blinks off one picture.
 */
function lintLook(span: TextRange, words: string, later: boolean, noPiece: boolean, add: Report): void {
  if (later) return add(span, 'info', 'look.extra');
  const asked = pictureEffectAskedInRoom(words);
  if (asked.kind === 'unknown') return add(span, 'warning', 'look.unknown', { params: { name: words } });
  if (asked.kind === 'lookless') return add(span, 'warning', 'look.noLook', { params: { name: words } });
  if (noPiece) return add(span, 'warning', 'look.noPiece');
  if (asked.sharedName === 'room') add(span, 'info', 'look.roomFirst', { params: { name: words } });
  if (asked.sharedName === 'fixed') add(span, 'info', 'look.roomShadowed', { params: { name: words } });
  if (asked.unread.length > 0) add(span, 'warning', 'look.dropped', { params: { words: asked.unread.join('・') } });
  if (asked.repeated.length > 0) {
    add(span, 'warning', 'look.sameFamily', { params: { words: asked.repeated.join('・') } });
  }
}

/** Whether an `@name` no portrait answers plays the sound of the cut-in of that name instead, as it is meant to. */
function playsCutInSound(command: PortraitCommand, context: ChatLintContext): boolean {
  return command.type === 'name' && context.isChatCutIn(command.name);
}

/** Whether a portrait command finds a picture of the speaker's, so that it is taken off the line. */
function portraitResolves(command: PortraitCommand, context: ChatLintContext): boolean {
  if (command.type === 'hide') return true;
  if (!context.speaker) return false;
  const portraits = context.portraits();
  if (command.type === 'index') return (portraits[command.position - 1]?.identifier ?? '').length > 0;
  if (command.type === 'name') return findImageIdentifierByName([...portraits], command.name).identifier.length > 0;
  return false;
}
