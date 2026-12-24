import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ChatTabNameService } from '@axe/application/chat/chat-tab-name.service';
import { VisibleChatTabsService } from '@axe/application/chat/visible-chat-tabs.service';
import { DiceBotCatalogService } from '@axe/application/dice/dice-bot-catalog.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { Network } from '@axe/core/network/network';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { matchesDiceBotSearch } from '@axe/domain/dice/dice-bot-search';
import { answersApproach, answersWords } from '@axe/domain/tabletop/board-switch/switch-approach';
import {
  clampSwitchRange,
  everySwitchAction,
  MAX_SWITCH_ACTIONS,
  SWITCH_FLOWS,
  SWITCH_MOMENTS,
  SWITCH_SPEAKERS,
  switchActionsOf,
  switchAsksOfPresser,
  SwitchDefinition,
  SwitchMoment,
  SwitchSpeaker,
} from '@axe/domain/tabletop/board-switch/switch-definition';
import { isSwitchWordHeard, newSwitchWord } from '@axe/domain/tabletop/board-switch/switch-heard';
import { asTriggerRepeat, TRIGGER_REPEATS } from '@axe/domain/tabletop/trigger-event';
import { SwitchActionListComponent } from '@axe/features/tabletop/board-switch/switch-action-list.component';
import { SwitchFlagPanelService } from '@axe/features/tabletop/board-switch/switch-flag-panel.service';
import { SwitchHeardFieldsComponent } from '@axe/features/tabletop/board-switch/switch-heard-fields.component';
import { SwitchRequirementListComponent } from '@axe/features/tabletop/board-switch/switch-requirement-list.component';
import { NgSelectWindowDirective } from '@axe/ui/directives/ng-select-window.directive';
import { TranslocoModule } from '@jsverse/transloco';
import { NgSelectComponent } from '@ng-select/ng-select';

/** Which of a switch's two lists is shown: what turning it on does, or what turning it off does. */
type ShownList = 'on' | 'off';

let forms = 0;

/**
 * What a switch is called, who it speaks as and with which dice bot, how it goes, what it asks of
 * whoever presses it, and what it does.
 *
 * Shared by the master's panel for a block's switch and by the map editor's brush for painted
 * ground that is pressed. Each change goes out as the part that changed rather than as the whole,
 * so whoever holds the switch writes it onto what the switch says at that moment. A switch that goes
 * on and off by turns shows its two lists one at a time, under a tab for each, and one that listens
 * for words shows those before them.
 */
@Component({
  selector: 'switch-definition-fields',
  templateUrl: './switch-definition-fields.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    NgSelectComponent,
    NgSelectWindowDirective,
    SwitchActionListComponent,
    SwitchHeardFieldsComponent,
    SwitchRequirementListComponent,
    TranslocoModule,
  ],
})
export class SwitchDefinitionFieldsComponent {
  private readonly visibleTabs = inject(VisibleChatTabsService).tabs;
  private readonly diceBotCatalog = inject(DiceBotCatalogService);
  private readonly flagPanels = inject(SwitchFlagPanelService);
  private readonly t = inject(TRANSLATE_FN);
  protected readonly tabNames = inject(ChatTabNameService);

  readonly definition = input.required<SwitchDefinition>();
  /**
   * Whether the switch being written is on or off now, for one that goes on and off by turns; null
   * where there is no one switch to ask, as for the map editor's brush.
   */
  readonly state = input<ShownList | null>(null);
  /**
   * Whether the switch may go off as a piece comes near or as a line is said besides when it is
   * pressed: one on the whole of what it hangs under, never one on a face of a block, which only a
   * press sets off.
   */
  readonly approachable = input(true);
  readonly changed = output<Partial<SwitchDefinition>>();

  protected readonly speakers = SWITCH_SPEAKERS;
  protected readonly repeats = TRIGGER_REPEATS;
  protected readonly flows = SWITCH_FLOWS;
  protected readonly moments = SWITCH_MOMENTS;
  /** What ties the radio buttons of this form together, apart from those of any other form open. */
  protected readonly formName = `switch-flow-${++forms}`;
  protected readonly searchDiceBot = matchesDiceBotSearch;

  /** The dice bots a switch may roll with, after the choice of rolling as the speaker or the room does. */
  protected readonly diceBots = computed(() => [
    { id: '', name: this.t('feature.boardSwitch.gameTypeDefault') },
    ...this.diceBotCatalog.infos().map((info) => ({ id: info.id, name: info.name })),
  ]);

  /** The list the master has chosen to see, of a switch that goes on and off by turns. */
  private readonly chosenList = signal<ShownList>('on');

  /** The list shown: the one chosen, of a switch that goes on and off by turns, else its only list. */
  protected readonly shownList = computed<ShownList>(() =>
    this.definition().flow === 'toggle' ? this.chosenList() : 'on'
  );

  /** How many actions each list holds, those held inside actions included. */
  protected readonly counts = computed(() => ({
    on: everySwitchAction(this.definition().actions).length,
    off: everySwitchAction(this.definition().offActions).length,
  }));

  /** How many more actions the switch may hold, over both its lists and those of the words it listens for. */
  protected readonly spare = computed(() => MAX_SWITCH_ACTIONS - switchActionsOf(this.definition()).length);

  /** Whether the master has opened what the switch asks of its presser, or folded it; null for neither yet. */
  private readonly requirementsOpened = signal<boolean | null>(null);

  /**
   * Whether what the switch asks of its presser is shown: as the master last left it, else where the
   * switch asks anything, so that a switch asking nothing opens on what it does.
   */
  protected readonly requirementsShown = computed(
    () => this.requirementsOpened() ?? switchAsksOfPresser(this.definition())
  );

  /** What the switch asks of its presser, in a few words, for the line it is folded into. */
  protected readonly requirementsSummary = computed(() => {
    const definition = this.definition();
    const parts = [
      this.t(`feature.boardSwitch.repeatOption.${definition.repeat}`),
      definition.range === 0
        ? this.t('feature.boardSwitch.requirementsSummary.anywhere')
        : this.t('feature.boardSwitch.requirementsSummary.within', { range: definition.range }),
    ];
    if (definition.needsSight) parts.push(this.t('feature.boardSwitch.requirementsSummary.sight'));
    if (definition.guests) parts.push(this.t('feature.boardSwitch.requirementsSummary.guests'));
    if (definition.requires.length > 0) {
      parts.push(this.t('feature.boardSwitch.requirementsSummary.requires', { count: definition.requires.length }));
    }
    return parts.join(this.t('feature.boardSwitch.requirementsSummary.separator'));
  });

  protected setRequirementsShown(shown: boolean): void {
    this.requirementsOpened.set(shown);
  }

  /** The words a press turned away is told in where the master has written none. */
  protected readonly usualRefusal = computed(() => this.t('feature.boardSwitch.refused.unmet'));

  protected showList(list: ShownList): void {
    this.chosenList.set(list);
  }

  /** Whether the switch goes off as a piece comes near, which the panel says how it is set off. */
  protected readonly nearing = computed(() => answersApproach(this.definition().when));

  /** Whether the switch listens for words, which are written before what it does. */
  protected readonly listening = computed(() => this.approachable() && answersWords(this.definition().when));

  /**
   * Has the switch go off at a moment or not, leaving it at least one. One that starts listening is
   * given a word to write on where it has none, and loses those nothing was written on as it stops.
   */
  protected setMoment(moment: SwitchMoment, on: boolean): void {
    const { when: held, heard } = this.definition();
    const when = SWITCH_MOMENTS.filter((each) => (each === moment ? on : held.includes(each)));
    if (when.length < 1) return;
    const written = heard.words.filter((word) => isSwitchWordHeard(word) || word.actions.length > 0);
    const words = on && written.length < 1 ? [newSwitchWord()] : written;
    this.changed.emit(moment === 'heard' ? { when, heard: { ...heard, words } } : { when });
  }

  protected setFlow(flow: string): void {
    const found = SWITCH_FLOWS.find((held) => held === flow);
    if (found) this.emit('flow', found);
  }

  protected setGameType(gameType: string | null): void {
    this.emit('gameType', gameType ?? '');
  }

  protected openFlags(): void {
    this.flagPanels.open();
  }

  /**
   * The tabs a switch may be set to speak into: every tab this seat may read but the system's
   * noticeboard, so a tab kept from this seat's role is not named to it here either.
   */
  protected readonly tabs = computed<ChatTab[]>(() => this.visibleTabs().filter((tab) => !tab.isSystemTab));

  /** Whether a room server keeps watchers off every switch, whatever this one says. */
  protected get guestsKeptOutByServer(): boolean {
    return Network.authorityPeerId !== null;
  }

  protected emit<K extends keyof SwitchDefinition>(key: K, value: SwitchDefinition[K]): void {
    this.changed.emit({ [key]: value } as Partial<SwitchDefinition>);
  }

  protected setSpeaker(speaker: string): void {
    if ((SWITCH_SPEAKERS as readonly string[]).includes(speaker)) this.emit('speaker', speaker as SwitchSpeaker);
  }

  protected setRange(range: string): void {
    this.emit('range', clampSwitchRange(range));
  }

  protected setRepeat(repeat: string): void {
    this.emit('repeat', asTriggerRepeat(repeat));
  }
}
