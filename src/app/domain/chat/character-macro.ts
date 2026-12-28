import { aimedAtBonusesOf } from '@axe/domain/character/aimed-at-buff';
import { GameCharacter } from '@axe/domain/character/game-character';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import { AimMarks, aimSetsAsMarked, readLineAimMarks } from '@axe/domain/chat/aim-set';
import { ChatMessageTargetContext } from '@axe/domain/chat/chat-message';
import {
  aimsAtOnce,
  evaluateCharacterReferences,
  PaletteEvaluationResult,
  textTargetsCharacter,
  withoutAimMarks,
} from '@axe/domain/chat/chat-palette';
import { DiceBot } from '@axe/domain/dice/dice-bot';
import { TOGETHER_SEPARATOR } from '@axe/domain/dice/roll-target-suffix';

export interface MacroMessage {
  text: string;
  targetContexts: ChatMessageTargetContext[];
  attachmentImageIdentifiers: string[];
}

/**
 * How a line is aimed, read with the speaker's own references in it filled in and every other one
 * left as typed: a `{name}` of the speaker's can stand for words aimed at the targets, as `{項目C}`
 * does for a field reading `{項目A}+t{項目B}`.
 */
export interface AimedLine {
  /** Whether it goes to the pieces marked on the table. */
  targeted: boolean;
  /** Whether it goes to them all at once, rolled once for them all, as `t:範囲` sends it. */
  atOnce: boolean;
  /**
   * The line filled in from the speaker, for each target to fill in the rest of, so that every one
   * of them reads it alike.
   */
  filled: string;
  /**
   * The filled line for every target after the first, with the commands acting on the speaker
   * taken out, those a reference brought in among them, or the speaker would be acted on once per
   * target.
   */
  repeated: string;
  /** The pictures the speaker's references stand for, taken out of the filled line to go alongside it. */
  attachmentImageIdentifiers: string[];
}

/**
 * Reads how a line is aimed; see {@link AimedLine}. The marks of a set or a draw are read as the `t`
 * mark they stand for, as typed and as a reference brings them in (see `readAimMarks`). The
 * speaker's references named in `leftForTargets` are left for each target to fill in, with what its
 * buffs give whoever aims at it (see {@link aimedAtNamesOf}).
 */
export function aimLine(
  line: string,
  speaker: GameCharacter | null,
  leftForTargets: ReadonlySet<string> = new Set()
): AimedLine {
  const typed = aimSetsAsMarked(line);
  const holdsReference = /[{｛]/.test(typed);
  const whole = holdsReference
    ? evaluateCharacterReferences(typed, speaker, undefined, 'always')
    : { text: typed, attachmentImageIdentifiers: [] };
  const filled =
    holdsReference && leftForTargets.size > 0
      ? evaluateCharacterReferences(typed, speaker, undefined, 'always', leftForTargets)
      : whole;
  const filledText = aimSetsAsMarked(filled.text);
  const targeted = textTargetsCharacter(typed) || textTargetsCharacter(whole.text);
  const said = targeted ? withoutAimMarks(filledText) : filledText;
  return {
    targeted,
    atOnce: targeted && (aimsAtOnce(typed) || aimsAtOnce(filledText)),
    filled: said,
    repeated: targeted ? DiceBot.deleteMyselfResourceBuff(said) : said,
    attachmentImageIdentifiers: filled.attachmentImageIdentifiers,
  };
}

/**
 * How the marks of a line aim it, read as typed and as the speaker's references fill it in, where a
 * `{全体攻撃}` may read `2d6 ta:範囲` (see `readLineAimMarks`).
 */
export function aimMarksOfLine(line: string, speaker: GameCharacter | null): AimMarks {
  const filled = /[{｛]/.test(line) ? evaluateCharacterReferences(line, speaker, undefined, 'always').text : line;
  return readLineAimMarks(line, filled);
}

/**
 * The names of the speaker's references that the buffs of any of the pieces marked give whoever aims
 * at them something for, `相手の物理特攻+2` naming 物理特攻: left for each of them to fill in.
 */
export function aimedAtNamesOf(targets: readonly GameCharacter[]): Set<string> {
  const names = new Set<string>();
  for (const target of targets) {
    for (const name of aimedAtBonusesOf(target.buffs.list()).keys()) names.add(name);
  }
  return names;
}

/**
 * What a line aimed at the pieces marked says, and what goes to each of them: the line filled in
 * once for each, its name after it, and from the second onwards with the commands acting on the
 * speaker taken out, or the speaker would be acted on once per target. A line aimed at them all at
 * once is said once, filled in against the first of them, with all their names after it, and goes
 * to each of them as the one line, to be rolled once for them all. A piece whose name is hidden is
 * named as {@link saidNameOf} names it, as everyone reads the line.
 */
export function aimedAt(
  aimed: AimedLine,
  targets: readonly GameCharacter[],
  fill: (text: string, target: GameCharacter) => string
): { text: string; contexts: ChatMessageTargetContext[] } {
  if (aimed.atOnce && targets.length > 0) {
    const said = fill(aimed.filled, targets[0]);
    const together = targets.map((target) => saidNameOf(target));
    const contexts = targets.map((target, index) => ({
      text: index === 0 ? said : fill(aimed.repeated, target),
      object: target,
      together,
    }));
    return { text: `${said} [${together.join(TOGETHER_SEPARATOR)}]`, contexts };
  }
  const lines: string[] = [];
  const contexts: ChatMessageTargetContext[] = [];
  targets.forEach((target, index) => {
    const filled = fill(index === 0 ? aimed.filled : aimed.repeated, target);
    lines.push(`${filled} [${saidNameOf(target)}]`);
    contexts.push({ text: filled, object: target });
  });
  return { text: lines.join('\n'), contexts };
}

/**
 * What one macro line becomes once the references in it are filled in.
 *
 * A line aimed at the pieces marked on the table, as typed or through a reference of the
 * speaker's (see {@link aimLine}), is filled in from the speaker and then worked out once for each
 * of them, and from the second onwards the commands that would act on the speaker are taken out,
 * or the speaker would take the same damage once per target.
 *
 * A line set off as a macro is written to be filled in, so a reference nothing answers is emptied out
 * of it. One written or put in a chat box, a palette's line among them, has it `kept` as typed, for
 * the reader to see what went unanswered. Said by no piece, a line aimed at nobody is left as typed.
 */
export function buildMacroMessage(
  character: GameCharacter | null,
  line: string,
  targets: readonly GameCharacter[],
  noTargetText: string,
  unanswered: 'emptied' | 'kept' = 'emptied'
): MacroMessage {
  const keepsUnanswered = unanswered === 'kept' || !character?.chatPalette;
  const attachmentImageIdentifiers: string[] = [];
  const targetContexts: ChatMessageTargetContext[] = [];

  const collect = (identifiers: readonly string[]) => {
    for (const identifier of identifiers) {
      if (!attachmentImageIdentifiers.includes(identifier)) attachmentImageIdentifiers.push(identifier);
    }
  };
  const evaluate = (text: string, target?: GameCharacter): PaletteEvaluationResult =>
    character || target
      ? evaluateCharacterReferences(text, character, target, keepsUnanswered)
      : { text, attachmentImageIdentifiers: [] };

  const aimed = aimLine(line, character, aimedAtNamesOf(targets));
  if (!aimed.targeted) {
    const evaluated = evaluate(line);
    collect(evaluated.attachmentImageIdentifiers);
    targetContexts.push({ text: evaluated.text, object: null });
    return { text: evaluated.text, targetContexts, attachmentImageIdentifiers };
  }

  if (targets.length < 1) return { text: noTargetText, targetContexts, attachmentImageIdentifiers };

  collect(aimed.attachmentImageIdentifiers);
  const sent = aimedAt(aimed, targets, (text, target) => {
    const evaluated = evaluate(text, target);
    collect(evaluated.attachmentImageIdentifiers);
    return evaluated.text;
  });
  return { text: sent.text, targetContexts: sent.contexts, attachmentImageIdentifiers };
}
