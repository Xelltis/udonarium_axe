import { roomReplaced$ } from '@axe/core/event/domain-events';
import { isNetworkIsolated } from '@axe/core/network/network-isolation';
import { getAuthorityPeerId } from '@axe/core/network/peer-context-source';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { SyncObject, SyncVar } from '@axe/core/sync/decorator';
import { GameObject } from '@axe/core/sync/game-object';
import { identifiersIn, InnerXml, ObjectSerializer } from '@axe/core/sync/object-serializer';
import { ObjectStore } from '@axe/core/sync/object-store';
import { readRoom } from '@axe/core/sync/persisted-identifier';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { Card } from '@axe/domain/card/card';
import { CardStack } from '@axe/domain/card/card-stack';
import { bindToWhatIsStoodOn, GameCharacter } from '@axe/domain/character/game-character';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { ChatReaction } from '@axe/domain/chat/chat-reaction';
import { StampPack } from '@axe/domain/chat/stamp-pack';
import { Coin } from '@axe/domain/coin/coin';
import { DiceSymbol } from '@axe/domain/dice/dice-symbol';
import { DiceTable } from '@axe/domain/dice/dice-table';
import { createDefaultEffectPresets, DEFAULT_EFFECT_PRESET_SEEDS } from '@axe/domain/effect/builtin-effect-presets';
import { EffectField } from '@axe/domain/effect/effect-field';
import { EffectPreset } from '@axe/domain/effect/effect-preset';
import { HandoutRole } from '@axe/domain/handout/handout-role';
import { createDefaultCutIns, defaultCutInIdentifiers } from '@axe/domain/media/builtin-cut-ins';
import { CutIn } from '@axe/domain/media/cut-in';
import { Party } from '@axe/domain/party/party';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { ReloadCheck } from '@axe/domain/peer/reload-check';
import { markLoadedWithheld } from '@axe/domain/peer/withheld-table';
import { ProgressClock } from '@axe/domain/progress-clock/progress-clock';
import { SafetyLine } from '@axe/domain/safety/safety-line';
import { ScenarioText } from '@axe/domain/scenario-text/scenario-text';
import { BoardScene } from '@axe/domain/scene/board-scene';
import { SchedulePoll } from '@axe/domain/schedule/schedule-poll';
import { StagePlan } from '@axe/domain/stage-plan/stage-plan';
import { knownHere } from '@axe/domain/tabletop/board-switch/my-sight-seat';
import { SwitchFlag } from '@axe/domain/tabletop/board-switch/switch-flag';
import { FloorPicture } from '@axe/domain/tabletop/floor-picture';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { GameTableMask } from '@axe/domain/tabletop/game-table-mask';
import { GameTableScratchMask } from '@axe/domain/tabletop/game-table-scratch-mask';
import { LightSource } from '@axe/domain/tabletop/light-source';
import { clearOwnership, forgetChosenViewers } from '@axe/domain/tabletop/ownership';
import { RangeArea } from '@axe/domain/tabletop/range';
import { TableAmbience } from '@axe/domain/tabletop/table-ambience';
import { standsOnNoTable } from '@axe/domain/tabletop/table-lights';
import { TableRuler } from '@axe/domain/tabletop/table-ruler';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { TextNote } from '@axe/domain/tabletop/text-note';

@SyncObject('room')
export class Room extends GameObject implements InnerXml {
  /**
   * 'true' when whoever saved the room saw some of it only in the shape a room server withholds
   * from them: a note kept to the GM, a card face down to them, somebody else's die, a secret roll.
   * Loading such a save asks first, as the withheld shape would go to the whole room as it stands.
   */
  @SyncVar() withheld = '';

  // GameObject Lifecycle
  /** A room only wraps a save file, so it takes itself back out of the object store and is never synced. */
  override onStoreAdded() {
    super.onStoreAdded();
    ObjectStore.instance.remove(this); // kept out of the ObjectStore
  }

  /** The shared check that asks before a loaded room overwrites the one in play. */
  get reloadCheck(): ReloadCheck {
    return ObjectStore.instance.get<ReloadCheck>('ReloadCheck')!;
  }

  /**
   * Writes everything on the table into the save file: tables, parties, characters, ranges, rulers, lights, notes,
   * card stacks, loose cards, dice, coins, cut-ins, dice tables, effect presets and effect fields, the room's
   * own sets of stamps with their pictures, the scenes, the scenario texts, the roles handed out and the plan of the session, the flags the switches
   * keep, the adventure the room is on, the dates asked about for the next session with what was said of
   * them, what the table agreed to leave out, and the stamps put on lines of chat.
   *
   * Cards inside a stack are written with their stack. Stamps are written only for lines still in the
   * chat, since those on a line that went with its tab answer nothing. What the master has put out of
   * sight is written only where this seat knows of it (`knownHere`), at the master's seat and at its
   * owner's, so a player's or a guest's save hands out nothing the master kept from them.
   */
  innerXml(): string {
    let xml = '';
    const objects: GameObject[] = [
      ...ObjectStore.instance.getObjects(GameTable),
      ...ObjectStore.instance.getObjects(Party),
      ...ObjectStore.instance.getObjects(GameCharacter),
      ...ObjectStore.instance.getObjects(RangeArea),
      ...ObjectStore.instance.getObjects(TableRuler),
      // Only the lights that stand on no table. A light belongs to the table it is on, which has
      // written it out already along with its walls and its stash; written again here it comes back
      // as a second light standing in the first one's place. Asked the same way the table asks it,
      // so a light nobody has put on one is still saved.
      ...ObjectStore.instance.getObjects(LightSource).filter(standsOnNoTable),
      ...ObjectStore.instance.getObjects(TextNote),
      ...ObjectStore.instance.getObjects(CardStack),
      ...ObjectStore.instance.getObjects(Card).filter((obj) => {
        return obj.parent === null;
      }),
      ...ObjectStore.instance.getObjects(DiceSymbol),
      ...ObjectStore.instance.getObjects(Coin),
      ...ObjectStore.instance.getObjects(CutIn),
      ...ObjectStore.instance.getObjects(DiceTable),
      ...ObjectStore.instance.getObjects(EffectPreset),
      ...ObjectStore.instance.getObjects(EffectField),
      ...ObjectStore.instance.getObjects(StampPack),
      ...BoardScene.all(),
      ...ScenarioText.all(),
      ...HandoutRole.all(),
      ...ObjectStore.instance.getObjects(StagePlan),
      ...ObjectStore.instance.getObjects(SwitchFlag),
      ...ObjectStore.instance
        .getObjects(ProgressClock)
        .filter((clock) => !clock.masterOnly || PeerCursor.isMyselfGameMaster),
      ...ObjectStore.instance.getObjects(DungeonRun),
      ...ObjectStore.instance.getObjects(SchedulePoll),
      ...ObjectStore.instance.getObjects(SafetyLine),
      ...ObjectStore.instance
        .getObjects(ChatReaction)
        .filter((reaction) => ObjectStore.instance.get(reaction.messageIdentifier) instanceof ChatMessage),
    ];

    for (const object of objects) {
      if (knownHere(object)) xml += object.toXml();
    }
    return xml;
  }

  /**
   * Replaces the room in play with a loaded one, once the user agrees to overwrite it.
   *
   * Destroys the current tables and everything on them, then reads in the saved objects. Effect presets and
   * cut-ins are kept when the save carries none, the default sets are made when neither side has any, and every
   * peek or hold on an object is cleared. Declining leaves the room untouched. Loaded onto a recording's board
   * shown in place of the table, it leaves what the table is marked as alone, as the table comes back after.
   */
  parseInnerXml(element: Element) {
    const withheld = element.getAttribute('withheld') === 'true';
    if (withheld && !this.reloadCheck.answerWithheldCheck()) return;
    // Deleted and put back under the same identifiers, the others refuse them as the return of
    // what was deleted, and only whoever loaded the room still has them. So what is made under
    // a fixed identifier is left alone by a room that brings none of its own: the effect
    // library, which belongs to the toolbox rather than the table, and the sample cut-ins,
    // which a room saved before they existed knows nothing about. The stamps put on lines go the
    // same way: room data that brings none, such as tables dropped in on their own, leaves the
    // chat and what was put on it as they are.
    const brings = (aliasName: string): boolean =>
      Array.from(element.children).some((child) => child.nodeName === aliasName);
    const bringsPresets = brings(EffectPreset.aliasName);
    const bringsCutIns = brings(CutIn.aliasName);
    const bringsReactions = brings(ChatReaction.aliasName);
    const objects: GameObject[] = [
      ...ObjectStore.instance.getObjects(GameTable),
      ...ObjectStore.instance.getObjects(GameTableMask),
      ...ObjectStore.instance.getObjects(GameTableScratchMask),
      ...ObjectStore.instance.getObjects(Terrain),
      ...ObjectStore.instance.getObjects(TableAmbience),
      ...ObjectStore.instance.getObjects(FloorPicture),
      ...ObjectStore.instance.getObjects(Party),
      ...ObjectStore.instance.getObjects(GameCharacter),
      ...ObjectStore.instance.getObjects(RangeArea),
      ...ObjectStore.instance.getObjects(TableRuler),
      ...ObjectStore.instance.getObjects(LightSource),
      ...ObjectStore.instance.getObjects(TextNote),
      ...ObjectStore.instance.getObjects(CardStack),
      ...ObjectStore.instance.getObjects(Card),
      ...ObjectStore.instance.getObjects(DiceSymbol),
      ...ObjectStore.instance.getObjects(Coin),
      ...(bringsCutIns ? ObjectStore.instance.getObjects(CutIn) : []),
      ...ObjectStore.instance.getObjects(DiceTable),
      ...(bringsPresets ? ObjectStore.instance.getObjects(EffectPreset) : []),
      ...ObjectStore.instance.getObjects(EffectField),
      ...ObjectStore.instance.getObjects(StampPack),
      ...ObjectStore.instance.getObjects(BoardScene),
      ...ObjectStore.instance.getObjects(ScenarioText),
      ...ObjectStore.instance.getObjects(HandoutRole),
      ...ObjectStore.instance.getObjects(StagePlan),
      ...ObjectStore.instance.getObjects(SwitchFlag),
      ...ObjectStore.instance.getObjects(ProgressClock),
      ...ObjectStore.instance.getObjects(DungeonRun),
      ...ObjectStore.instance.getObjects(SchedulePoll),
      ...ObjectStore.instance.getObjects(SafetyLine),
      ...(bringsReactions ? ObjectStore.instance.getObjects(ChatReaction) : []),
    ];

    const reLoadOk = this.reloadCheck.answerCheck();
    if (reLoadOk) {
      if (!isNetworkIsolated()) {
        markLoadedWithheld(withheld, getAuthorityPeerId() !== null && !PeerCursor.isMyselfGameMaster);
      }
      roomReplaced$.emit();
      for (const object of objects) {
        object.destroy();
      }
      this.announceWhatIsComingBack(element);
      readRoom(() => {
        for (let i = 0; i < element.children.length; i++) {
          ObjectSerializer.instance.parseXml(element.children[i]);
        }
      });
      const pieces = Array.from(element.children).filter((child) => child.nodeName === GameCharacter.aliasName);
      if (pieces.some((piece) => !piece.hasAttribute('identifier'))) bindToWhatIsStoodOn();
      // The usual set is made only when there are none here and none brought in.
      if (ObjectStore.instance.getObjects(EffectPreset).length < 1) {
        ObjectStore.instance.announceComingBack(DEFAULT_EFFECT_PRESET_SEEDS.map((seed) => seed.identifier));
        createDefaultEffectPresets();
      }
      if (ObjectStore.instance.getObjects(CutIn).length < 1) {
        ObjectStore.instance.announceComingBack(defaultCutInIdentifiers());
        createDefaultCutIns(ImageStorage.instance);
      }
      clearOwnership(ObjectStore.instance.getObjects());
      forgetChosenViewers(ObjectStore.instance.getObjects());
    }
  }

  /**
   * Says which names the room is bringing back, having just taken them away.
   *
   * Most of what a room carries is made afresh under a name of its own, and nobody minds. What
   * it carries under a name of its own keeping - the effect library, the sample cut-ins - was
   * deleted a moment ago in front of everybody, and a seat that watched that answers the first
   * word of it by having the loader delete it again. Naming them first is what stops that.
   */
  private announceWhatIsComingBack(element: Element): void {
    ObjectStore.instance.announceComingBack(identifiersIn(element));
  }
}
