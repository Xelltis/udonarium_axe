import { inject, Injectable, Injector } from '@angular/core';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { StatusAilmentService } from '@axe/application/character/status-ailment.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { NamedCueService } from '@axe/application/media/named-cue.service';
import { TableHistoryService } from '@axe/application/tabletop/history/table-history.service';
import { SwitchFlagService } from '@axe/application/tabletop/switch-flag.service';
import type { TriggerFiring } from '@axe/application/tabletop/trigger-fire.service';
import { TriggerRollOutcome, TriggerRollService } from '@axe/application/tabletop/trigger-roll.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { writeElementField } from '@axe/domain/character/alias-mate-follow';
import { GameCharacter } from '@axe/domain/character/game-character';
import { newStatusAilment } from '@axe/domain/character/status-ailment';
import { DataElement } from '@axe/domain/data/data-element';
import { findReferencedElement } from '@axe/domain/data/element-reference';
import { switchSheetValueOf } from '@axe/domain/tabletop/board-switch/switch-sheet';
import { asMoveMode } from '@axe/domain/tabletop/move/move-mode';
import { TableTrigger } from '@axe/domain/tabletop/table-trigger';
import { triggerConditionsMet } from '@axe/domain/tabletop/trigger-conditions';
import { rollTriggerAmount, triggerPassTake } from '@axe/domain/tabletop/trigger-event';
import { fillTriggerFormula, mayBeTriggerBotRoll, readTriggerTarget } from '@axe/domain/tabletop/trigger-formula';
import { fillTriggerLine, TriggerLineValues } from '@axe/domain/tabletop/trigger-line';
import { triggerReduceFormula, triggerResultFor } from '@axe/domain/tabletop/trigger-rules';

/** What a firing changed where no resource was changed, or none yet. */
const UNCHANGED: Pick<TriggerFiring, 'taken' | 'from' | 'left' | 'most' | 'reduced'> = {
  taken: 0,
  from: '',
  left: null,
  most: null,
  reduced: null,
};

/**
 * What a piece of ground does once it goes off under a piece: what it asks of the piece weighed, the
 * dice thrown or asked for, the resource changed, the state left, the show played and the room told.
 *
 * Fetched apart from {@link TriggerFireService}, which finds the ground under a piece and carries the
 * piece where the ground sends it, once the table is up rather than with the app: most rooms never set
 * a piece of ground off.
 */
@Injectable({ providedIn: 'root' })
export class TriggerSpringService {
  private readonly chat = inject(ChatMessageService);
  private readonly ailments = inject(StatusAilmentService);
  private readonly cues = inject(NamedCueService);
  private readonly objectStore = inject(ObjectStore);
  private readonly names = inject(PieceNameService);
  private readonly history = inject(TableHistoryService);
  private readonly flags = inject(SwitchFlagService);
  private readonly injector = inject(Injector);

  /** Whether everything the ground asks of the piece walking in holds, so that it goes off. */
  meets(trigger: TableTrigger, piece: GameCharacter): boolean {
    const conditions = trigger.ruleBook.conditions;
    if (conditions.length < 1) return true;
    return triggerConditionsMet(conditions, {
      sheet: (name) => switchSheetValueOf(piece, name)?.amount ?? null,
      carries: (name) => name.length > 0 && piece.buffs.find(name) !== null,
      moveMode: asMoveMode(piece.moveMode),
      flag: (name) => this.flags.valueOf(name),
    });
  }

  /**
   * Says the line the ground was given for a piece it did not go off under, if any. Nothing else
   * happens: the piece keeps what it has, and the ground keeps its goes.
   */
  passOver(trigger: TableTrigger, piece: GameCharacter): void {
    const said = trigger.ruleBook.unmetSay.trim();
    if (said.length < 1) return;
    try {
      this.tell(
        trigger,
        fillTriggerLine(said, {
          piece: this.names.said(piece),
          resource: '',
          amount: 0,
          reduced: null,
          left: null,
          most: null,
        })
      );
    } catch {
      // Unsaid, the ground has still let the piece by.
    }
  }

  /**
   * Sets the ground off under the piece, spending the go it had for the piece this round. Where it asks
   * for a roll the dice bot makes, the roll is made as the piece and the resource is left alone until the
   * dice are in (`rollThenChange`); everything else the ground does is done at once. Where the ground
   * carries the piece away is left to whoever set it off, after this.
   */
  spring(trigger: TableTrigger, piece: GameCharacter, round: number): TriggerFiring {
    const sheet = this.sheetOf(piece);
    const asked = this.botRollOf(trigger);
    const thrown = asked === null ? this.throwFor(trigger, sheet.fill) : null;
    const change = asked === null ? this.change(trigger, piece, sheet.fill, thrown?.made ?? false) : UNCHANGED;
    this.leave(trigger, piece);
    trigger.spend(piece.identifier, round);
    // Ground that was to give itself away does so by being seen, which is the one change to it
    // the room is allowed to notice.
    if (trigger.reveals && !trigger.found) trigger.found = true;
    const firing: TriggerFiring = {
      trigger,
      ...change,
      rolled: thrown ? thrown.rolled : null,
      formula: thrown ? thrown.formula : '',
      bar: thrown ? thrown.bar : null,
      made: thrown ? thrown.made : false,
    };
    // Neither the show nor the telling is what the ground is for, so neither is allowed to
    // stop it: a room with no chat tab yet, or an effect that will not play, still takes the
    // damage it was walked into.
    try {
      this.play(firing, piece);
    } catch {
      // The effect is a flourish; the ground did its work either way.
    }
    try {
      this.announce(firing, piece, asked !== null);
    } catch {
      // Said or unsaid, the resource has already changed.
    }
    if (asked === null) this.followUp(firing, piece);
    this.tellMissing(trigger, piece, sheet.missing);
    if (asked !== null) void this.rollThenChange(trigger, piece, asked);
    return firing;
  }

  /**
   * Reads numbers off the piece's sheet by name into what the ground writes in braces, noting each
   * name the sheet holds none under.
   */
  private sheetOf(piece: GameCharacter): { fill: (formula: string) => string; missing: string[] } {
    const missing: string[] = [];
    const fill = (formula: string): string => {
      const filled = fillTriggerFormula(formula, (name) => switchSheetValueOf(piece, name)?.amount ?? null);
      for (const name of filled.missing) if (!missing.includes(name)) missing.push(name);
      return filled.text;
    };
    return { fill, missing };
  }

  /**
   * Changes the resource the ground names by what it takes, or by what it takes where the roll was
   * made, and answers with what changed. Damage has what the ground takes off it for the piece taken
   * off first, and is never brought below nought by it; what is given back has nothing taken off.
   */
  private change(
    trigger: TableTrigger,
    piece: GameCharacter,
    fill: (formula: string) => string,
    made: boolean
  ): Pick<TriggerFiring, 'taken' | 'from' | 'left' | 'most' | 'reduced'> {
    const full = rollTriggerAmount(fill(trigger.amount));
    const landing = made ? triggerPassTake(fill(trigger.passAmount), full) : full;
    const reduced = landing > 0 ? this.reductionOf(trigger, fill) : null;
    const taken = reduced === null ? landing : Math.max(0, landing - reduced);
    const held = this.resourceOf(piece, trigger.element);
    if (!held) return { ...UNCHANGED, taken, reduced };
    const current = Number(held.currentValue);
    const start = Number.isFinite(current) ? current : 0;
    const most = Number(held.value);
    const next = start - taken;
    // Given back rather than taken, a resource stops at the full it was written with, and one already
    // past it is not brought down.
    writeElementField(
      held,
      'currentValue',
      taken < 0 && Number.isFinite(most) ? Math.max(start, Math.min(most, next)) : next
    );
    const now = Number(held.currentValue);
    return {
      taken,
      reduced,
      from: held.name,
      left: Number.isFinite(now) ? now : null,
      most: String(held.value).trim().length > 0 && Number.isFinite(most) ? most : null,
    };
  }

  /**
   * What the ground takes off damage for the piece: a number, or a value on its sheet, read as nought
   * where the sheet holds none. Null where the ground takes nothing off.
   */
  private reductionOf(trigger: TableTrigger, fill: (formula: string) => string): number | null {
    const formula = triggerReduceFormula(trigger.ruleBook.reduce);
    if (formula.length < 1) return null;
    return readTriggerTarget(fill(formula)) ?? 0;
  }

  /** Does what follows the change, as `follow` tells, without letting it stop the ground. */
  private followUp(firing: TriggerFiring, piece: GameCharacter): void {
    try {
      this.follow(firing, piece);
    } catch {
      // What follows is told and shown; the ground did its work either way.
    }
  }

  /**
   * The line the ground asks the piece to roll through the dice bot, or null where it asks no such
   * thing: where it asks nothing, throws for itself, or asks in words no dice bot rolls.
   */
  private botRollOf(trigger: TableTrigger): string | null {
    const asked = trigger.check.trim();
    if (asked.length < 1 || this.throwsItself(trigger)) return null;
    return mayBeTriggerBotRoll(asked) ? asked : null;
  }

  /** Whether the ground throws its own dice against a number, rather than asking for a roll. */
  private throwsItself(trigger: TableTrigger): boolean {
    return trigger.checkRoll.trim().length > 0 && trigger.checkTarget.trim().length > 0;
  }

  /**
   * Rolls what the ground asks as the piece through its dice bot, secretly where the ground is quiet,
   * and once the dice are in changes the resource by how the roll came out: by what is taken where the
   * roll was made, and by the whole amount otherwise. A roll nothing answers in time counts as missed,
   * and the master alone is told so; a line the dice bot will not roll after all is asked for as words
   * are, the whole amount being taken. The change is taken back on its own, and is not made to a piece
   * no longer in the room.
   */
  private async rollThenChange(trigger: TableTrigger, piece: GameCharacter, line: string): Promise<void> {
    let outcome: TriggerRollOutcome;
    try {
      outcome = await this.injector.get(TriggerRollService).roll(piece, trigger.silent ? `S${line}` : line);
    } catch {
      outcome = 'unanswered';
    }
    if (this.objectStore.get(piece.identifier) !== piece) return;
    this.history.recordApart(() => {
      const sheet = this.sheetOf(piece);
      const made = outcome === 'made';
      const firing: TriggerFiring = {
        trigger,
        ...this.change(trigger, piece, sheet.fill, made),
        rolled: null,
        formula: '',
        bar: null,
        made,
      };
      try {
        const called = this.calledOf(trigger);
        if (outcome === 'unanswered') this.tellMaster(this.said('unanswered', trigger, piece));
        if (outcome === 'unrolled') this.ask(trigger, piece, called);
        this.announceChange(firing, piece, called);
      } catch {
        // Said or unsaid, the resource has already changed.
      }
      this.followUp(firing, piece);
      this.tellMissing(trigger, piece, sheet.missing);
    });
  }

  /** Tells the master alone which names the ground wrote that the piece's sheet holds no number under. */
  private tellMissing(trigger: TableTrigger, piece: GameCharacter, missing: readonly string[]): void {
    if (missing.length < 1) return;
    try {
      this.tellMaster(
        encodeI18nMessage('feature.tabletop.trigger.missingValue', {
          trigger: this.calledOf(trigger),
          piece: this.names.said(piece),
          names: missing.map((name) => `{${name}}`).join(' '),
        })
      );
    } catch {
      // Untold, the names were still read as nought.
    }
  }

  /** A line naming the ground and the piece, under one of the ground's keys. */
  private said(key: string, trigger: TableTrigger, piece: GameCharacter): string {
    return encodeI18nMessage(`feature.tabletop.trigger.${key}`, {
      trigger: this.calledOf(trigger),
      piece: this.names.said(piece),
    });
  }

  /** What the ground is called in the chat: its name, or the word for an unnamed one. */
  private calledOf(trigger: TableTrigger): string {
    const name = trigger.name.trim();
    return name.length > 0 ? name : encodeI18nMessage('feature.tabletop.trigger.unnamed');
  }

  /** Writes one line the master alone reads, sent from nobody, as a quiet trap's lines are. */
  private tellMaster(text: string): void {
    this.chat.sendSystemNotice('trigger', text, { secret: true });
  }

  /**
   * The roll the ground makes for itself, or nothing where it asks for one instead.
   *
   * Thrown only where the ground has both dice to throw and a number to reach: a throw with
   * nothing to clear settles nothing, and the ground is better off asking for it.
   */
  private throwFor(
    trigger: TableTrigger,
    fill: (formula: string) => string
  ): { rolled: number; made: boolean; formula: string; bar: number } | null {
    if (!this.throwsItself(trigger)) return null;
    const bar = readTriggerTarget(fill(trigger.checkTarget));
    if (bar === null) return null;
    const formula = fill(trigger.checkRoll.trim());
    const rolled = rollTriggerAmount(formula);
    return { rolled, made: rolled >= bar, formula, bar };
  }

  /**
   * Leaves the piece in whatever state the ground was told to leave it in.
   *
   * The state is looked up in the room's list so that a poison painted once is the same poison
   * everywhere. A name the room has never heard of is put on all the same, as a plain mark: a
   * master who types one in is naming a state rather than asking the room for one.
   */
  private leave(trigger: TableTrigger, piece: GameCharacter): void {
    const named = trigger.ailment.trim();
    if (named.length < 1) return;
    const known = this.ailments.ailments().find((held) => held.name === named);
    const held = known ?? newStatusAilment(named);
    const rounds = Math.max(0, Math.floor(trigger.ailmentRounds));
    this.ailments.plant(piece, rounds > 0 ? { ...held, rounds } : held);
  }

  /**
   * Sets off whatever the ground was told to play, on the piece that set it off.
   *
   * Each of the three is tried on its own, so a cut-in nobody has made does not take the sound
   * down with it.
   */
  private play(firing: TriggerFiring, piece: GameCharacter): void {
    const trigger = firing.trigger;
    this.cues.playEffect(trigger.effect, [piece]);
    this.cues.playSound(trigger.sound);
    this.cues.launchCutIn(trigger.cutIn);
  }

  /**
   * Says in the room that the ground went off.
   *
   * Ground that nobody was shown is still ground that took something, and a table that is not
   * told has no way of knowing whether anything happened at all. What is said is what was
   * taken and from whom, never where the ground was: a trap that announces its own cell is a
   * trap the party has found.
   *
   * Ground given a line of its own says that instead of saying merely that it went off, and
   * still says what it took on a line after it: the description is the master's telling, and
   * what a piece lost is the table's reckoning (`announceChange`).
   *
   * Ground rolling through the dice bot asks for nothing and does not say it was walked into, the
   * roll saying both; what it took is said once the dice are in.
   */
  private announce(firing: TriggerFiring, piece: GameCharacter, rolling: boolean): void {
    const trigger = firing.trigger;
    const called = this.calledOf(trigger);
    const said = trigger.say.trim();
    if (said.length > 0)
      this.tell(trigger, encodeI18nMessage('feature.tabletop.trigger.said', { trigger: called, say: said }));
    if (firing.rolled !== null) {
      this.tell(
        trigger,
        encodeI18nMessage('feature.tabletop.trigger.rolled', {
          trigger: called,
          piece: this.names.said(piece),
          formula:
            firing.formula.length > 0
              ? encodeI18nMessage('feature.tabletop.trigger.rolledFormula', { formula: firing.formula })
              : '',
          rolled: firing.rolled,
          target: firing.bar ?? '',
          outcome: encodeI18nMessage(firing.made ? 'feature.tabletop.trigger.made' : 'feature.tabletop.trigger.missed'),
        })
      );
    }
    if (!rolling) this.ask(trigger, piece, called);
    if (this.announceChange(firing, piece, called)) return;
    // Ground that took nothing and described nothing still says it was walked into, or a table
    // would have no way of telling a trap that did nothing from ground that is not trapped.
    if (said.length < 1 && !rolling)
      this.tell(
        trigger,
        encodeI18nMessage('feature.tabletop.trigger.sprang', { trigger: called, piece: this.names.said(piece) })
      );
  }

  /**
   * Says what the ground took from or gave back to the resource, ending with what is left of it, or
   * the line the ground was given for that (`tookSay`), its words in braces filled in. Answers whether
   * it said anything, which it does not where no resource was changed.
   */
  private announceChange(firing: TriggerFiring, piece: GameCharacter, called: string): boolean {
    if (firing.from.length < 1) return false;
    const written = firing.trigger.tookSay.trim();
    this.tell(
      firing.trigger,
      written.length > 0
        ? fillTriggerLine(written, this.lineValues(firing, piece))
        : encodeI18nMessage('feature.tabletop.trigger.tookFrom', {
            trigger: called,
            piece: this.names.said(piece),
            amount: Math.abs(firing.taken),
            element: firing.from,
            verb: encodeI18nMessage(
              firing.taken < 0 ? 'feature.tabletop.trigger.gave' : 'feature.tabletop.trigger.took'
            ),
            cut:
              firing.reduced === null
                ? ''
                : encodeI18nMessage('feature.tabletop.trigger.reducedBy', { amount: firing.reduced }),
            after: this.leftLine(firing),
          })
    );
    return true;
  }

  /**
   * What is left of the resource the ground changed, as the room's own line ends with it: the full
   * after it where the resource has one. Nothing where nothing was changed.
   */
  private leftLine(firing: TriggerFiring): string {
    if (firing.left === null) return '';
    const key = firing.most === null ? 'feature.tabletop.trigger.leftOnly' : 'feature.tabletop.trigger.leftOf';
    return encodeI18nMessage(key, { element: firing.from, left: firing.left, most: firing.most });
  }

  /** What a line written for the ground fills its words in braces with. */
  private lineValues(firing: TriggerFiring, piece: GameCharacter): TriggerLineValues {
    return {
      piece: this.names.said(piece),
      resource: firing.from,
      amount: Math.abs(firing.taken),
      reduced: firing.reduced,
      left: firing.left,
      most: firing.most,
    };
  }

  /**
   * Does the first of the ground's results, from the top, that the piece now passes: says its line,
   * plays its sound and its cut-in. What is weighed is the piece as the ground left it.
   */
  private follow(firing: TriggerFiring, piece: GameCharacter): void {
    const result = triggerResultFor(firing.trigger.ruleBook.results, {
      left: firing.left,
      most: firing.most,
      sheet: (name) => switchSheetValueOf(piece, name)?.amount ?? null,
    });
    if (!result) return;
    const said = result.say.trim();
    if (said.length > 0) this.tell(firing.trigger, fillTriggerLine(said, this.lineValues(firing, piece)));
    this.cues.playSound(result.sound);
    this.cues.launchCutIn(result.cutIn);
  }

  /**
   * Asks whoever walked in for the roll the ground wants of them.
   *
   * Asked for rather than rolled. Which dice a table throws, and what counts as making it, are
   * the game's business: a piece of ground that rolled for itself would have to know one game's
   * terms, and a room playing another would be handed an answer in the wrong language.
   */
  private ask(trigger: TableTrigger, piece: GameCharacter, called: string): void {
    const asked = trigger.check.trim();
    if (asked.length < 1) return;
    // Ground that threw for itself has already said what it rolled; asking as well would have
    // the room roll for something already settled.
    if (this.throwsItself(trigger)) return;
    const target = trigger.checkTarget.trim();
    const key = target.length > 0 ? 'feature.tabletop.trigger.asksFor' : 'feature.tabletop.trigger.asks';
    this.tell(
      trigger,
      encodeI18nMessage(key, { trigger: called, piece: this.names.said(piece), check: asked, target })
    );
  }

  /**
   * Writes one line for a piece of ground, held back from the room where the ground is quiet.
   *
   * A held-back line is sent whole and kept from the room by the view, so the master reads it
   * and nobody else does. It is sent from nobody in particular on purpose: sent from the seat
   * that moved, the very player who was not to notice would be the one who could read it.
   */
  private tell(trigger: TableTrigger, text: string): void {
    this.chat.sendSystemNotice('trigger', text, { secret: trigger.silent });
  }

  private resourceOf(piece: GameCharacter, name: string): DataElement | null {
    const root = piece.rootDataElement;
    if (!root || name.length < 1) return null;
    const held = findReferencedElement(root, name);
    return held && held.isNumberResource ? held : null;
  }
}
