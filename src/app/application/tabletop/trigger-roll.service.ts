import { inject, Injectable } from '@angular/core';
import { CharacterMacroService } from '@axe/application/chat/character-macro.service';
import { RollAnswerService } from '@axe/application/dice/roll-answer.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DiceBot } from '@axe/domain/dice/dice-bot';

/**
 * How a roll ground asks for came out: the dice bot called it a success or better, called it
 * anything else, would not roll it at all, or did not answer in time.
 */
export type TriggerRollOutcome = 'made' | 'missed' | 'unrolled' | 'unanswered';

/**
 * Rolls what ground asks of the piece walking in, as the piece, into the chat under the piece's dice
 * bot, as a switch rolls what a branch asks, and waits for the dice.
 *
 * Kept apart from `TriggerFireService`, which a round calls to spring ground and is reached only when
 * a roll is asked for: speaking as a piece reaches the round's own commands.
 */
@Injectable({ providedIn: 'root' })
export class TriggerRollService {
  private readonly macro = inject(CharacterMacroService);
  private readonly rolls = inject(RollAnswerService);

  /**
   * Says the line as the piece, marked as the master's words, into the tab being read, and answers
   * with how the dice bot took it. A line the piece's dice bot does not roll is not said.
   */
  async roll(piece: GameCharacter, line: string): Promise<TriggerRollOutcome> {
    const gameSystem = await this.macro.gameSystemFor(piece);
    if (!DiceBot.rollsUnder(gameSystem, line)) return 'unrolled';
    const tab = this.macro.currentTab();
    if (!tab) return 'unrolled';
    const answer = await this.rolls.sendAndHear(() =>
      this.macro.sendAsCharacter(piece, line, { tab, gameSystem, mastersWords: true })
    );
    if (!answer) return 'unanswered';
    const outcome = answer.rollDetail?.outcome;
    return outcome === 'success' || outcome === 'critical' ? 'made' : 'missed';
  }
}
