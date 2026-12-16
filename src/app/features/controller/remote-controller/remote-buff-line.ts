import { WritableSignal } from '@angular/core';
import { StatusAilmentService } from '@axe/application/character/status-ailment.service';
import { CharacterMacroService } from '@axe/application/chat/character-macro.service';
import { TranslateFn } from '@axe/application/i18n/translate.token';
import { resolveBuffColor } from '@axe/domain/character/buff-appearance';
import { type BuffKind } from '@axe/domain/character/buff-kind';
import { GameCharacter } from '@axe/domain/character/game-character';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ControllerInputComponent } from '@axe/features/controller/controller-input/controller-input.component';
import { RemoteLineLook } from '@axe/features/controller/remote-controller/remote-changes';
import {
  addBuffRound,
  buffRemovalLineOf,
  chosenKindMark,
  parseBuffInput,
  type ParsedBuffInput,
  pileBuffRound,
} from '@axe/features/controller/remote-controller/remote-controller-buff';
import GameSystemClass from 'bcdice/lib/game_system';

/** What the remote's buff field acts with and speaks through. */
export interface RemoteBuffLineSources {
  readonly t: TranslateFn;
  readonly statusAilments: StatusAilmentService;
  readonly characterMacro: CharacterMacroService;
  /** The line typed into the buff field, which an act empties. */
  readonly text: WritableSignal<string>;
  /** The colour picked in the panel for the next buff, or empty for none. */
  readonly colorId: () => string;
  /** The kind picked in the panel by hand, or null while the choice is left as it came. */
  readonly kindPicked: () => BuffKind | null;
  /** The characters in the selected tab: the ticked ones, or every one this reader may view. */
  readonly targets: (checkedOnly: boolean) => GameCharacter[];
  /** The panel's own input, whose face and colour the lines are said with. */
  readonly input: () => ControllerInputComponent;
  /** Says a line worked out already in the panel's tab, as the panel's character. */
  readonly announce: (text: string, look: RemoteLineLook) => ChatMessage | null;
  /** The tab the panel speaks in, where this seat may speak in it. */
  readonly sendableTab: () => ChatTab | undefined;
  /** The character the panel works for. */
  readonly character: () => GameCharacter | null;
  /** The dice bot loaded for the panel. */
  readonly gameSystem: () => GameSystemClass;
  /** Whom the panel speaks as. */
  readonly speakingAs: () => string;
  /** Shows why the line was not acted on, or clears the reason. */
  readonly setError: (message: string) => void;
}

/** The remote's buff field: the buff typed there put on the pieces aimed at, or taken off them. */
export class RemoteBuffLine {
  constructor(private readonly from: RemoteBuffLineSources) {}

  /**
   * Puts the buff typed into the buff field on every ticked target and announces it in the chat,
   * from Enter or the add button.
   *
   * A colour chosen in the panel is added unless the typed line names one, and so is the kind picked
   * there, as {@link chosenKindMark} reads it. A `+` in front of the
   * name adds the line's number to a buff of that name already standing, and `++` lengthens it by
   * the rounds as well. Empty text does nothing, and with no ticked target an error is shown
   * instead.
   */
  add(event: KeyboardEvent | null): void {
    if (event) event.preventDefault();
    const typed = this.typedBuffAndTargets();
    if (!typed) return;
    const { t } = this.from;
    const { parsed, targets: gameCharacters } = typed;
    const ci = this.from.input();
    const parts = gameCharacters.map((o) => `[${saidNameOf(o)}]`).join('');
    const appearance = { ...parsed.appearance };
    let bufftext = parsed.bufftext;
    if (appearance.color === undefined && this.from.colorId().length > 0) {
      appearance.color = resolveBuffColor(this.from.colorId());
      bufftext += `/${this.from.colorId()}`;
    }
    const kind = chosenKindMark(
      appearance,
      this.from.kindPicked(),
      parsed.buffname,
      this.from.statusAilments.ailments()
    );
    if (kind) {
      appearance.kind = kind;
      bufftext += `/${t(`feature.character.buff.kind_${kind}`)}`;
    }
    if (parsed.piles === 'none') addBuffRound(gameCharacters, parsed.buffname, parsed.sub, parsed.round, appearance);
    else pileBuffRound(gameCharacters, parsed.piles, parsed.buffname, parsed.sub, parsed.round, appearance);
    const message =
      parsed.piles === 'none'
        ? 'feature.controller.remote.addBuffMessage'
        : 'feature.controller.remote.stackBuffMessage';
    this.from.announce(t(message, { buff: bufftext, targets: parts }), {
      portraitIndex: ci.portraitIndex(),
      color: ci.selectChatColor,
    });
    this.from.setError('');
    this.from.text.set('');
  }

  /**
   * Takes the buff named in the buff field off every ticked target, from the remove button.
   *
   * The panel's character says `t&name-` aimed at the targets, into the panel's tab, through the
   * same sending a palette line goes through, so the chat's own command takes the buff off, puts
   * back what it moved and reports it, a name none of them wears included, just as the command typed
   * into the chat does. The name is the first word of the field, read as the add button reads
   * it; a name the chat would read as another command (see {@link buffRemovalLineOf}) is refused
   * with the reason shown. The button may be pressed as the add button may: empty text does
   * nothing, and with no ticked target an error is shown instead.
   */
  remove(): void {
    const typed = this.typedBuffAndTargets();
    if (!typed) return;
    const name = typed.parsed.buffname;
    const line = buffRemovalLineOf(name);
    if (!line) {
      this.from.setError(this.from.t('feature.controller.remote.removeNotAName', { name }));
      return;
    }
    const tab = this.from.sendableTab();
    const speaker = this.from.character();
    if (!tab || !speaker) return;
    const ci = this.from.input();
    this.from.characterMacro.send(speaker, line, {
      tab,
      gameSystem: this.from.gameSystem(),
      sendFrom: this.from.speakingAs(),
      portraitIndex: ci.portraitIndex(),
      color: ci.selectChatColor,
      bubbles: null,
      targets: typed.targets,
    });
    this.from.setError('');
    this.from.text.set('');
  }

  /**
   * The line typed into the buff field, read as a buff, and the ticked targets the add and remove
   * buttons act on; null where there is nothing to act with, having shown an error where it is the
   * targets that are missing.
   */
  private typedBuffAndTargets(): { parsed: ParsedBuffInput; targets: GameCharacter[] } | null {
    const parsed = parseBuffInput(this.from.text().trim());
    if (!parsed) return null;
    const targets = this.from.targets(true);
    if (targets.length <= 0) {
      this.from.setError(this.from.t('feature.controller.remote.noTarget'));
      return null;
    }
    return { parsed, targets };
  }
}
