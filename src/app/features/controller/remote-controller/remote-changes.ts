import { BattleLaunchService } from '@axe/application/battle/battle-launch.service';
import { TranslateFn } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { emitPiecesDefeated } from '@axe/core/event/domain-events';
import { watchFalls } from '@axe/domain/battle/battle-falls';
import { BattleTake } from '@axe/domain/battle/battle-take';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ControllerInputComponent } from '@axe/features/controller/controller-input/controller-input.component';
import {
  decreaseBuffRound,
  deleteZeroRoundBuffs,
  RemoteControllerSelect,
} from '@axe/features/controller/remote-controller/remote-controller-buff';
import { shownChangeDetail } from '@axe/features/controller/remote-controller/remote-controller-helpers';

/** How the remote speaks a line in the chat: the colour and the face it is said with. */
export interface RemoteLineLook {
  portraitIndex: number;
  color?: string;
}

/** What the remote's changes to the pieces are made from and told through. */
export interface RemoteChangesSources {
  readonly t: TranslateFn;
  readonly battle: BattleLaunchService;
  readonly rolePermission: RolePermissionService;
  /** The character the panel works for. */
  readonly character: () => GameCharacter | null;
  /** The tab the panel speaks in. */
  readonly chatTab: () => ChatTab | null | undefined;
  /** The characters in the selected tab: the ticked ones, or every one this reader may view. */
  readonly targets: (checkedOnly: boolean) => GameCharacter[];
  /** The item the change buttons point at and the part of it they move. */
  readonly chosen: () => RemoteControllerSelect;
  /** The amount the change button adds. */
  readonly amount: () => number;
  /** Whether a change stops at the item's maximum. */
  readonly stopsAtMax: () => boolean;
  /** Whether a change stops at the item's minimum. */
  readonly stopsAtMin: () => boolean;
  /** Whether a change made from here is played on the battle stage too. */
  readonly playsBattle: () => boolean;
  /** The panel's own input, whose face and colour the lines are said with. */
  readonly input: () => ControllerInputComponent;
  /** Says a line worked out already in the panel's tab, as the panel's character. */
  readonly announce: (text: string, look: RemoteLineLook) => ChatMessage | null;
  /** Tells those who may see what the pieces keep back what a line said to everyone says in full. */
  readonly tellThoseWhoMaySee: (said: ChatMessage, text: string, pieces: readonly GameCharacter[]) => void;
  /** Shows why a change was not made, or clears the reason. */
  readonly setError: (message: string) => void;
}

/** The remote's changes to the pieces aimed at: their items moved, and their buffs stepped down or cleared. */
export class RemoteChanges {
  constructor(private readonly from: RemoteChangesSources) {}

  /**
   * Adds the panel's amount to the chosen part of the chosen item on every ticked character, and
   * announces the result in the chat.
   *
   * The recovery limit options stop a value at its maximum or minimum. An error is shown instead
   * when no item is chosen or when no ticked character carries it.
   */
  changeValue(): void {
    const { t } = this.from;
    const gameCharacters = this.from.targets(true);
    const chosen = this.from.chosen();
    if (chosen.name === '') {
      this.from.setError(t('feature.controller.remote.noChangeTarget'));
      return;
    }
    const take = this.takeBattle(gameCharacters);
    const fallen = watchFalls(gameCharacters);
    const parts: string[] = [];
    const shownParts: string[] = [];
    const name = chosen.name;
    const nowOrMax = chosen.nowOrMax;
    const addValue = this.from.amount();
    for (const object of gameCharacters) {
      const report = object.status.changeValue(
        name,
        nowOrMax,
        addValue,
        this.from.stopsAtMin(),
        this.from.stopsAtMax()
      );
      parts.push(report);
      shownParts.push(shownChangeDetail(object, report, name, nowOrMax));
    }
    const text = parts.join('');
    if (text === '') {
      this.from.setError(t('feature.controller.remote.noTargetCharacter'));
      return;
    }
    const sign = this.from.amount() < 0 ? '' : '+';
    const messageOf = (detail: string) =>
      t('feature.controller.remote.changeValueMessage', {
        name: chosen.dispName,
        sign,
        value: this.from.amount(),
        detail,
      });
    const shown = shownParts.join('');
    const said = this.from.announce(messageOf(shown), {
      portraitIndex: this.from.input().portraitIndex(),
      color: this.from.input().selectChatColor,
    });
    if (said && shown !== text) {
      const kept = gameCharacters.filter((piece, index) => parts[index] !== shownParts[index]);
      this.from.tellThoseWhoMaySee(said, messageOf(text), kept);
    }
    if (take) this.from.battle.finish(take);
    const brought = fallen();
    if (brought.length > 0) {
      emitPiecesDefeated({
        messageIdentifier: said?.identifier ?? '',
        tabIdentifier: said?.tabIdentifier ?? '',
        pieces: brought,
      });
    }
    this.from.setError('');
  }

  /**
   * Steps every buff on the characters in the selected tab down a round and announces which
   * characters it touched.
   *
   * With `checkedOnly` only ticked characters are affected. Nothing happens without a chat tab or
   * without any character to act on.
   */
  decBuffRound(checkedOnly: boolean): void {
    if (!this.from.chatTab()) return;
    const targets = decreaseBuffRound(this.from.targets(checkedOnly));
    if (!targets) return;
    this.from.announce(this.from.t('feature.controller.remote.decBuffRoundMessage', { targets }), {
      portraitIndex: this.from.input().portraitIndex(),
    });
  }

  /**
   * Clears the buffs that have run out on the characters in the selected tab and announces which
   * characters it touched.
   *
   * With `checkedOnly` only ticked characters are affected. Nothing happens without a chat tab or
   * without any character to act on.
   */
  deleteZeroRoundBuffs(checkedOnly: boolean): void {
    if (!this.from.chatTab()) return;
    const targets = deleteZeroRoundBuffs(this.from.targets(checkedOnly));
    if (!targets) return;
    this.from.announce(this.from.t('feature.controller.remote.deleteZeroBuffMessage', { targets }), {
      portraitIndex: this.from.input().portraitIndex(),
    });
  }

  /**
   * The targets read before a change is made to them, for the battle stage, while changes are
   * played there and there is a character to strike them. Null otherwise.
   */
  private takeBattle(targets: readonly GameCharacter[]): BattleTake | null {
    const attacker = this.from.character();
    if (!this.from.playsBattle() || !attacker || !this.from.rolePermission.canEditTabletop()) return null;
    const defenders = targets.filter((target) => target !== attacker);
    return defenders.length > 0 ? this.from.battle.take({ attacker, defenders }) : null;
  }
}
