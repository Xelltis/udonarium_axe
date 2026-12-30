import { DestroyRef, inject, Injectable } from '@angular/core';
import { PictureEffectService } from '@axe/application/character/picture-effect.service';
import { CharacterMacroService } from '@axe/application/chat/character-macro.service';
import { ChatSpeakerService } from '@axe/application/chat/chat-speaker.service';
import { CharacterDiceService } from '@axe/application/dice/character-dice.service';
import { DiceRollService } from '@axe/application/dice/dice-roll.service';
import { EffectCastService } from '@axe/application/effect/effect-cast.service';
import { EffectFieldService } from '@axe/application/effect/effect-field.service';
import { EffectLibraryService } from '@axe/application/effect/effect-library.service';
import { EffectTargetingService } from '@axe/application/effect/effect-targeting.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { CutInService } from '@axe/application/media/cut-in.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { BoardSceneLoader } from '@axe/application/tabletop/board-scene-loader';
import { FirstPersonService } from '@axe/application/tabletop/first-person.service';
import { PiecePlaceService } from '@axe/application/tabletop/piece-place.service';
import { RangeShapeInvokeService } from '@axe/application/tabletop/range-shape-invoke.service';
import { TableFocusService } from '@axe/application/tabletop/table-focus.service';
import { TabletopActionService } from '@axe/application/tabletop/tabletop-action.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { UiSignalService } from '@axe/application/ui/ui-signal.service';
import { Logger } from '@axe/core/logging/logger';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { portraitPlaceKept, usePortraitFolder } from '@axe/domain/character/character-portrait';
import { GameCharacter } from '@axe/domain/character/game-character';
import { hasPortraitFolder } from '@axe/domain/character/portrait-folders';
import { canSpeakInTab } from '@axe/domain/chat/chat-tab-permission';
import { decodeRangeShapeField } from '@axe/domain/data/range-shape-field';
import { EffectField } from '@axe/domain/effect/effect-field';
import { EffectPreset } from '@axe/domain/effect/effect-preset';
import { Hotbar } from '@axe/domain/hotbar/hotbar';
import {
  HotbarStep,
  KEEP_INDEX,
  KEEP_SIZE,
  pictureEffectChangeOf,
  RangeSlotOptions,
} from '@axe/domain/hotbar/hotbar-payload';
import { findByReference } from '@axe/domain/hotbar/hotbar-reference';
import { HotbarCell } from '@axe/domain/hotbar/hotbar-size';
import { HotbarSlot } from '@axe/domain/hotbar/hotbar-slot';
import { hotbarSlotNeedsCharacter } from '@axe/domain/hotbar/hotbar-slot-kind';
import { hotbarSlotTag } from '@axe/domain/hotbar/hotbar-tag';
import { CutIn } from '@axe/domain/media/cut-in';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { BoardScene } from '@axe/domain/scene/board-scene';
import { RangeArea } from '@axe/domain/tabletop/range';
import { menuCommandOf } from '@axe/domain/ui/menu-command';
import { DEFAULT_CHARACTER_PANEL } from '@axe/domain/ui/room-panel';
import { findSlotActor } from '@axe/features/hotbar/hotbar-actor';
import { MenuCommandService } from '@axe/features/menu/menu-command.service';
import { ChatPaletteShowService } from '@axe/features/panels/chat-palette-show.service';
import { ObjectPanelService } from '@axe/features/panels/object-panel.service';

/** Why a slot would not run. The bar says these to the reader, so each one has a word of its own. */
export const HOTBAR_FAILURES = [
  'noCharacter',
  'notFound',
  'noTab',
  'offTable',
  'empty',
  'noDice',
  'notAllowed',
  'unavailable',
] as const;

export type HotbarFailure = (typeof HOTBAR_FAILURES)[number];

export type HotbarRunResult = { ok: true } | { ok: false; reason: HotbarFailure };

const OK: HotbarRunResult = { ok: true };

function failed(reason: HotbarFailure): HotbarRunResult {
  return { ok: false, reason };
}

@Injectable({ providedIn: 'root' })
export class HotbarRunnerService {
  private readonly objectStore = inject(ObjectStore);
  private readonly piecePlace = inject(PiecePlaceService);
  private readonly audioStorage = inject(AudioStorage);
  private readonly macro = inject(CharacterMacroService);
  private readonly speakers = inject(ChatSpeakerService);
  private readonly permissions = inject(RolePermissionService);
  private readonly pictureEffects = inject(PictureEffectService);
  private readonly effectLibrary = inject(EffectLibraryService);
  private readonly effectCast = inject(EffectCastService);
  private readonly effectTargeting = inject(EffectTargetingService);
  private readonly effectField = inject(EffectFieldService);
  private readonly rangeShapeInvoke = inject(RangeShapeInvokeService);
  private readonly tabletopAction = inject(TabletopActionService);
  private readonly characterDice = inject(CharacterDiceService);
  private readonly diceRoll = inject(DiceRollService);
  private readonly paletteShow = inject(ChatPaletteShowService);
  private readonly objectPanels = inject(ObjectPanelService);
  private readonly panelService = inject(PanelService);
  private readonly tableFocus = inject(TableFocusService);
  private readonly uiSignal = inject(UiSignalService);
  private readonly cutInService = inject(CutInService);
  private readonly boardScenes = inject(BoardSceneLoader);
  private readonly turnOrder = inject(TurnOrderService);
  private readonly firstPerson = inject(FirstPersonService);
  private readonly menuCommands = inject(MenuCommandService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    this.destroyRef.onDestroy(() => {
      for (const timer of this.pending) clearTimeout(timer);
      this.pending.clear();
    });
  }

  /**
   * Fires a slot as the given character, and says whether it ran or why it did not.
   *
   * The cell is where the slot sits. What the slot lays on the table is marked with it, so a second
   * press takes that away again. A kind of slot that acts through a character fails without one.
   */
  run(slot: HotbarSlot, character: GameCharacter | null, cell: HotbarCell): HotbarRunResult {
    const kind = slot.slotKind;
    if (hotbarSlotNeedsCharacter(kind) && !character) return failed('noCharacter');
    const actor = character as GameCharacter;

    switch (kind) {
      case 'chat':
        return this.runChat(slot, actor);
      case 'effect':
        return this.runEffect(slot, actor, cell);
      case 'range':
        return this.runRange(slot, actor, cell);
      case 'diceDeploy':
        return this.runDice(actor);
      case 'diceRoll':
        return this.rollDice(actor);
      case 'panel':
        return this.runPanel(slot, actor);
      case 'menu':
        return this.runMenu(slot);
      case 'focus':
        return this.runFocus(actor);
      case 'firstPerson':
        return this.runFirstPerson(actor);
      case 'sound':
        return this.runSound(slot);
      case 'cutIn':
        return this.runCutIn(slot);
      case 'scene':
        return this.runScene(slot);
      case 'prefill':
        return this.runPrefill(slot);
      case 'turn':
        return this.runTurn(slot);
      case 'appearance':
        return this.runAppearance(slot, actor);
      case 'group':
        return this.runGroup(slot, character);
    }
  }

  /**
   * Presses an entry of the menu, as the menu itself would: the reader's role is asked again, so
   * a slot set up while game master does nothing for a player.
   */
  private runMenu(slot: HotbarSlot): HotbarRunResult {
    const options = slot.options;
    const key = options.kind === 'menu' ? options.command.trim() : '';
    if (!key) return failed('empty');
    const command = menuCommandOf(key);
    if (!command) return failed('notFound');

    switch (this.menuCommands.run(command)) {
      case 'done':
        return OK;
      case 'notOffered':
        return failed('notAllowed');
      default:
        return failed('unavailable');
    }
  }

  /**
   * Speaks the slot's line as the piece, into the tab the slot names or the one being read. A tab the
   * reader's role may not speak in is refused as the chat input refuses it, whoever set the slot up,
   * and so is a piece the room does not let the reader speak as.
   */
  private runChat(slot: HotbarSlot, character: GameCharacter): HotbarRunResult {
    const line = slot.argument;
    if (!line.trim()) return failed('empty');

    const options = slot.options;
    const tab = this.macro.currentTab(options.kind === 'chat' ? options.tab : '');
    if (!tab) return failed('noTab');
    if (!canSpeakInTab(tab, PeerCursor.mySeat)) return failed('notAllowed');
    if (!this.speakers.maySpeakAs(character.identifier)) return failed('notAllowed');

    this.macro
      .sendAsCharacter(character, line.replace(/\\n/g, '\n'), {
        tab,
        gameType: options.kind === 'chat' && options.gameType ? options.gameType : undefined,
        colorIndex: (options.kind === 'chat' && options.colorIndex) || undefined,
      })
      .catch((reason: unknown) => Logger.warn('[Hotbar] スロットの発言を送れませんでした', reason));
    return OK;
  }

  /**
   * Runs a slot that holds an effect: tries it out, lays it on the ground, or casts it from the piece.
   * A cast at nobody aimed at, of an effect that needs somebody else, holds the effect ready from the
   * piece instead, which counts as run.
   */
  private runEffect(slot: HotbarSlot, character: GameCharacter, cell: HotbarCell): HotbarRunResult {
    const preset = this.effectLibrary.findByName(slot.argument);
    if (!preset) return failed('notFound');

    const options = slot.options;
    const mode = options.kind === 'effect' ? options.mode : 'cast';
    if (mode === 'preview') return this.effectCast.preview(preset) ? OK : failed('notFound');
    if (mode === 'field') return this.layField(preset, character, cell);
    // Told to pay no heed to what is targeted, the effect plays on the piece that pressed it,
    // so a guard put up in the middle of a fight does not fly at whoever happens to be marked.
    if (options.kind === 'effect' && options.onSelf) {
      return this.effectCast.fire(preset, [character], null) ? OK : failed('notFound');
    }
    return this.effectTargeting.castFrom(preset, character) ? OK : failed('notFound');
  }

  /**
   * Puts the effect on the ground, or takes away the one this slot put there for this piece.
   *
   * The same press does both, as it does for a range: what a slot lays out is the slot's to
   * take away again, and there is nowhere else to reach a field from once it is down. A seat that may
   * not make things on the table (`RolePermissionService.canMake`) lays none, and may still take away
   * what it laid before.
   */
  private layField(preset: EffectPreset, character: GameCharacter, cell: HotbarCell): HotbarRunResult {
    const tag = hotbarSlotTag(Hotbar.ownerId, cell, character.identifier);
    if (this.takeAwayField(tag)) return OK;
    if (!this.permissions.canMake('thing')) return failed('notAllowed');

    const corner = this.piecePlace.fieldCornerOf(character);
    const field = this.effectField.place(preset, corner.x, corner.y, corner.z);
    field.laidByHotbarSlot = tag;
    field.update();
    return OK;
  }

  private takeAwayField(tag: string): boolean {
    const laid = this.objectStore
      .getObjects<EffectField>(EffectField)
      .filter((field) => field.laidByHotbarSlot === tag && field.isVisibleOnTable);
    if (laid.length < 1) return false;

    for (const field of laid) this.effectField.remove(field);
    SoundEffect.play(PresetSound.sweep);
    return true;
  }

  /** Lays the range out, or takes down the one this slot laid for this character. */
  private runRange(slot: HotbarSlot, character: GameCharacter, cell: HotbarCell): HotbarRunResult {
    const tag = hotbarSlotTag(Hotbar.ownerId, cell, character.identifier);
    if (this.takeDownRange(tag)) return OK;

    const options = slot.options;
    const docks = options.kind !== 'range' || options.dock;

    const custom = decodeRangeShapeField(slot.argument);
    const range = custom
      ? this.rangeShapeInvoke.spawnForCharacter(character, custom)
      : this.namedRange(slot.argument.trim(), character);
    if (!range) return failed('empty');

    if (options.kind === 'range') this.dressRange(range, options);
    // What aiming takes in of the piece followed is the slot's to say only for a range it has follow one.
    range.takesInFollowed = docks && options.kind === 'range' && options.takesInCaster;
    if (docks) {
      range.followingCharacterIdentifier = character.identifier;
      this.piecePlace.follow(range);
    }
    range.laidByHotbarSlot = tag;
    range.update();
    return OK;
  }

  /**
   * The range wears what the slot describes: a name and a size, its colours, how it paints, and what
   * it stands up as.
   */
  private dressRange(range: RangeArea, options: RangeSlotOptions): void {
    const name = options.name.trim();
    if (name) range.name = name;
    if (options.length > 0) range.length = options.length;
    if (options.width > 0) range.width = options.width;

    if (options.borderColor) range.rangeColor = options.borderColor;
    if (options.fillColor) range.gridColor = options.fillColor;
    range.setOpacityPercent(options.opacity);
    range.fillOutLine = options.fillOutline;
    range.subDivisionSnapPolygonal = options.rotateSnap;
    range.offSetX = options.shiftX;
    range.offSetY = options.shiftY;
    range.solidKind = options.solid;
    range.columnHeight = options.solidHeight;
    range.reachSquares = options.solidReach;
    range.aimPitch = options.pitch;
  }

  private namedRange(typeName: string, character: GameCharacter): RangeArea | null {
    if (!typeName) return null;
    return this.tabletopAction.createRangeArea(this.piecePlace.floorCornerOf(character), typeName);
  }

  /** Takes down whatever a trial in the editor laid on the table, its cell belonging to no slot. */
  takeDownRehearsal(cell: HotbarCell, character: GameCharacter | null): boolean {
    if (!character) return false;

    const tag = hotbarSlotTag(Hotbar.ownerId, cell, character.identifier);
    const range = this.takeDownRange(tag);
    return this.takeAwayField(tag) || range;
  }

  /**
   * Takes down the ranges this slot laid, and says whether there were any.
   *
   * The mark is on the ranges themselves, so a slot finds its own again after a reload, in
   * another window of the same reader, and however many it managed to leave lying about. One the
   * master has put out of sight is left as it is, as the reader cannot see it to take it down.
   */
  private takeDownRange(tag: string): boolean {
    const laid = this.objectStore
      .getObjects<RangeArea>(RangeArea)
      .filter((range) => range.laidByHotbarSlot === tag && range.isVisibleOnTable);
    if (laid.length < 1) return false;

    for (const range of laid) range.destroy();
    SoundEffect.play(PresetSound.sweep);
    return true;
  }

  /** Lays the dice out, or takes back the ones already on the table. */
  private runDice(character: GameCharacter): HotbarRunResult {
    if (this.characterDice.putAway(character) > 0) return OK;
    return this.characterDice.deploy(character).length > 0 ? OK : failed('empty');
  }

  /**
   * Throws again, as one throw, the dice of the character that are out on the table; those kept on
   * its sheet show no face to throw. What a die shows only to its owner is thrown for them alone,
   * and one the reader may not read stays as it is, as when the dice are thrown by hand.
   */
  private rollDice(character: GameCharacter): HotbarRunResult {
    const onTable = this.characterDice.laidOut(character).filter((die) => die.isVisibleOnTable);
    if (onTable.length < 1) return failed('noDice');
    this.diceRoll.roll(onTable);
    return OK;
  }

  /** A slot that opens a panel closes it again, so the one key does both. */
  private runPanel(slot: HotbarSlot, character: GameCharacter): HotbarRunResult {
    const options = slot.options;
    const panel = options.kind === 'panel' ? options.panel : DEFAULT_CHARACTER_PANEL;
    if (panel === 'chatPalette') {
      this.paletteShow.toggle(character);
      return OK;
    }

    const single = `hotbar-${panel}-${character.identifier}`;
    if (this.panelService.closeSingle(single)) return OK;

    if (panel === 'sheet') this.objectPanels.openCharacterSheet(character, { single });
    else this.objectPanels.openRemoteController(character, { single });
    return OK;
  }

  private runFocus(character: GameCharacter): HotbarRunResult {
    if (character.location.name !== 'table') return failed('offTable');

    this.tableFocus.focusOn(character);
    return OK;
  }

  private runFirstPerson(character: GameCharacter): HotbarRunResult {
    if (!this.firstPerson.canLookOutOf(character)) return failed('offTable');

    const looking = this.firstPerson.piece()?.identifier === character.identifier;
    if (looking && !this.firstPerson.forced()) {
      this.firstPerson.exitSeat();
      return OK;
    }

    this.firstPerson.enterSeat(character.identifier);
    return OK;
  }

  private runSound(slot: HotbarSlot): HotbarRunResult {
    const identifier = slot.argument.trim();
    if (!identifier) return failed('empty');
    if (!this.audioStorage.get(identifier)) return failed('notFound');

    const options = slot.options;
    if (options.kind === 'sound' && options.local) SoundEffect.playLocal(identifier);
    else SoundEffect.play(identifier);
    return OK;
  }

  /**
   * Puts a scene on, leaving the music as it is, or every piece where it stands, where the slot says so. Only the game master puts
   * scenes on, so the slot does nothing for anybody else.
   */
  private runScene(slot: HotbarSlot): HotbarRunResult {
    const options = slot.options;
    if (options.kind !== 'scene') return failed('notFound');
    if (!PeerCursor.isMyselfGameMaster) return failed('notAllowed');
    const scene = findByReference(BoardScene.all(), options.scene, options.sceneName)?.thing;
    if (!scene) return failed('notFound');
    void this.boardScenes
      .load()
      .then((scenes) => scenes?.apply(scene, { bgm: !options.keepBgm, cast: !options.keepCast }));
    return OK;
  }

  private runCutIn(slot: HotbarSlot): HotbarRunResult {
    const found = findByReference(this.objectStore.getObjects<CutIn>(CutIn), slot.argument, slot.valueName);
    if (!found) return failed('notFound');

    const cutIn = found.thing;

    const options = slot.options;
    const played =
      options.kind === 'cutIn' && options.soundOnly
        ? this.cutInService.launchSoundOnly(cutIn)
        : this.cutInService.launch(cutIn);
    return played ? OK : failed('notFound');
  }

  private runPrefill(slot: HotbarSlot): HotbarRunResult {
    const text = slot.argument;
    if (!text.trim()) return failed('empty');

    this.uiSignal.requestChatInputText(text.replace(/\\n/g, '\n'));
    return OK;
  }

  /** What a group has left to do. A step never runs after the room it was pressed in is gone. */
  private readonly pending = new Set<ReturnType<typeof setTimeout>>();

  /**
   * Runs the slots this one names, in the order they were chosen.
   *
   * A step names the slot itself, so the group follows it when the reader moves it, and the
   * cell it sat in finds it again in a bar read from a file. A step acts as the piece it
   * names for itself, and as whoever the group is running as where it names none. A step
   * that is itself a group is passed over: one slot standing for several is worth having,
   * and a chain of them is a way to hang the room.
   *
   * What runs at once is answered for; what waits for its turn is taken as fired, since the
   * answer would arrive long after the reader has looked away.
   */
  private runGroup(slot: HotbarSlot, character: GameCharacter | null): HotbarRunResult {
    const options = slot.options;
    if (options.kind !== 'group' || options.steps.length < 1) return failed('empty');

    const hotbar = Hotbar.mine();
    if (!hotbar) return failed('empty');

    const steps = options.steps
      .map((step) => ({ step, slot: this.stepSlot(hotbar, step) }))
      .filter((held): held is { step: HotbarStep; slot: HotbarSlot } => held.slot !== null);
    if (steps.length < 1) return failed('empty');

    let ran = 0;
    let waiting = 0;
    let firstFailure: HotbarFailure | null = null;

    // Each step waits for itself, one after another, so the run keeps the shape it was given.
    let waitedFor = 0;
    steps.forEach(({ step }, order) => {
      waitedFor += order > 0 ? Math.max(0, step.delayMs) : 0;
      if (waitedFor > 0) {
        waiting += 1;
        // The slot is looked for again when its turn comes: the bar may have changed by then,
        // and so may the piece - one that has left the table takes the rest of the run with it.
        const timer = setTimeout(() => {
          this.pending.delete(timer);
          if (character && !this.objectStore.get(character.identifier)) return;
          this.fireStep(hotbar, step, character);
        }, waitedFor);
        this.pending.add(timer);
        return;
      }

      const result = this.fireStep(hotbar, step, character);
      if (result?.ok) ran += 1;
      else if (result) firstFailure ??= result.reason;
    });

    if (ran > 0 || waiting > 0) return OK;
    return failed(firstFailure ?? 'empty');
  }

  /**
   * Runs one step of a group, at the cell its slot sits in now.
   *
   * A slot moved since the group was written is run where it is, so what it lays on the
   * table is marked for the slot's own cell and the slot can take it down again. A step
   * whose slot has gone in the meantime is passed over rather than run on a stray object.
   */
  private fireStep(hotbar: Hotbar, step: HotbarStep, character: GameCharacter | null): HotbarRunResult | null {
    const slot = this.stepSlot(hotbar, step);
    if (!slot) return null;

    return this.run(slot, this.actorFor(slot) ?? character, { page: slot.pageNo, slotIndex: slot.slotNo });
  }

  /** The slot a step names, by the slot itself and then by where it sat. */
  private stepSlot(hotbar: Hotbar, step: HotbarStep): HotbarSlot | null {
    const held = hotbar.slotOfStep(step);
    return held && held.slotKind !== 'group' ? held : null;
  }

  /** The piece a step names for itself, where it names one the reader may work. */
  private actorFor(slot: HotbarSlot): GameCharacter | null {
    if (!slot.characterIdentifier.trim() && !slot.characterName.trim()) return null;

    return (
      findSlotActor(slot, this.objectStore.getObjects<GameCharacter>(GameCharacter), (piece) =>
        this.permissions.canTakeUp(piece)
      )?.character ?? null
    );
  }

  /**
   * A piece changing what it looks like: its picture, the portrait it speaks with, its size, and the
   * effects on its picture.
   *
   * Each part is left alone unless the slot names one, so a slot that only grows the piece
   * leaves the picture as the reader last set it. Put in a multi-action beside an effect, this
   * is a transformation. The effects change only where the reader may change them
   * (`PictureEffectService.mayChange`); the other parts change all the same, and the slot says it was
   * not allowed.
   */
  private runAppearance(slot: HotbarSlot, character: GameCharacter): HotbarRunResult {
    const options = slot.options;
    if (options.kind !== 'appearance') return failed('empty');

    const pictures = character.imageDataElement?.children.length ?? 0;
    const wantsPicture = options.image > KEEP_INDEX && pictures > 0;
    const wantsPortrait = options.portrait > KEEP_INDEX && pictures > 0;
    const wantsSize = options.size > KEEP_SIZE;
    const effects = pictureEffectChangeOf(options);
    const { folder } = options;
    if (!wantsPicture && !wantsPortrait && !wantsSize && !effects && folder === null) return failed('empty');

    // The folder goes first: it brings a picture of its own, and which portrait is chosen is kept for each.
    const missedFolder = folder !== null && !hasPortraitFolder(character, folder);
    if (folder !== null && !missedFolder) usePortraitFolder(character, folder);
    // The rest of the slot has nothing to do with a picture that is missing. Asking first means a
    // piece that cannot change its face still changes its size.
    const image = portraitPlaceKept(character, options.image, options.imagePicture);
    const missedPicture = wantsPicture && !character.showPicture(image);
    // The portrait a reader speaks with is theirs alone, so this one reaches no further.
    if (wantsPortrait) {
      character.selectedPortraitIndex = portraitPlaceKept(character, options.portrait, options.portraitPicture);
    }
    if (wantsSize) character.size = options.size;
    const refusedEffects = effects !== null && !this.pictureEffects.mayChange(character);
    if (effects && !refusedEffects) this.pictureEffects.apply(character, effects);

    character.update();
    if (missedPicture || missedFolder) return failed('notFound');
    return refusedEffects ? failed('notAllowed') : OK;
  }

  private runTurn(slot: HotbarSlot): HotbarRunResult {
    const options = slot.options;
    const action = options.kind === 'turn' ? options.action : 'next';
    if (action === 'prev') this.turnOrder.prev();
    else if (action === 'reset') this.turnOrder.reset();
    else this.turnOrder.next();
    return OK;
  }
}
