import { portraitChosen$ } from '@axe/core/event/domain-events';
import { ImageFile } from '@axe/core/storage/image-file';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { Attributes } from '@axe/core/sync/attributes';
import { SyncObject, SyncVar } from '@axe/core/sync/decorator';
import { GameObject, type ObjectContext } from '@axe/core/sync/game-object';
import { type SavedAttributes } from '@axe/core/sync/object-serializer';
import { ObjectStore } from '@axe/core/sync/object-store';
import {
  isReadingRoom,
  takePersistedIdentifierOut,
  takeUpPersistedIdentifier,
} from '@axe/core/sync/persisted-identifier';
import { clamp } from '@axe/core/util/clamp';
import { generateUuid } from '@axe/core/util/uuid';
import { BuffManager } from '@axe/domain/character/buff-manager';
import { CharacterTemplateFactory } from '@axe/domain/character/character-template-factory';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import { portraitFolderInUse, portraitPlacesIn } from '@axe/domain/character/portrait-folders';
import { shownImageIdentifier } from '@axe/domain/character/shown-image';
import { StatusAccessor } from '@axe/domain/character/status-accessor';
import { BuffPalette, ChatPalette, SubPalette } from '@axe/domain/chat/chat-palette';
import { DEFAULT_CHAT_BUBBLE_CODES, DEFAULT_CHAT_COLOR_CODES } from '@axe/domain/chat/constants';
import { paletteRowsOf } from '@axe/domain/chat/palette-rows';
import { convertLegacyCheckTableElements } from '@axe/domain/data/check-table-converter';
import {
  DataElement,
  DataElementAttribute,
  DataElementRole,
  type DataElementRoleValue,
  DataElementType,
} from '@axe/domain/data/data-element';
import { knowsOfOutOfSight, waitsOutOfSight } from '@axe/domain/tabletop/board-switch/concealed-place';
import { mySightSeat } from '@axe/domain/tabletop/board-switch/my-sight-seat';
import { OwnedTabletopObject } from '@axe/domain/tabletop/owned-tabletop-object';
import { inPartOrder, isPartOf } from '@axe/domain/tabletop/ride/ride-rules';
import { benchIdOf } from '@axe/domain/tabletop/table-surface';
import { moveToBottommost, moveToTopmost } from '@axe/domain/tabletop/tabletop-object-util';
import {
  asVisionShape,
  facingBearing,
  VISION_SHAPE_DEFAULTS,
  VisionShape,
  VisionSpec,
} from '@axe/domain/tabletop/vision-shape';
import {
  DEFAULT_LIGHT_COLOR,
  LightAnimation,
  LightCategory,
  LightPreset,
  LightSpec,
  VisionType,
} from '@axe/domain/tabletop/vision-types';
import {
  toPortraitSlot,
  VN_PORTRAIT_POS_UNSET,
  VN_PORTRAIT_SLOT_COUNT,
} from '@axe/domain/visual-novel/vn-portrait-position';

/** The name the memo kept with a piece goes by, as another fork names it. */
const INNER_NOTE_NAME = 'inner-note';

/**
 * How wide a cell of the table being viewed is, in table pixels: read off the room's table selecter
 * and the table it names, or the first table where it names none, as the selecter reads it, by their
 * identifiers and names, without the classes, which would make the piece depend on the table and the
 * table, through its lights, on the piece. 50 where there is no table yet.
 */
function viewedCellPx(): number {
  const selecter = ObjectStore.instance.get('TableSelecter') as { viewTableIdentifier?: unknown } | null;
  const named = ObjectStore.instance.get(`${selecter?.viewTableIdentifier ?? ''}`) as { gridSize?: unknown } | null;
  const table = named ?? (ObjectStore.instance.getObjects('game-table')[0] as { gridSize?: unknown } | undefined);
  const cell = Number(table?.gridSize);
  return cell > 0 ? cell : 50;
}

/** How far a piece's middle is from its corner, in table pixels, across and down alike. */
function middleOffsetPx(piece: GameCharacter, cellPx: number): number {
  const size = Number(piece.size);
  return ((size > 0 ? size : 0) * cellPx) / 2;
}

/** Whether a piece in the room goes by a mark scenes name one by. */
function isSceneKeyTaken(key: string): boolean {
  return ObjectStore.instance.getObjects(GameCharacter).some((piece) => piece.sceneKey === key);
}

/** Stands a part on its body, middle on middle, as a move of the body stands its parts. */
function standOnBody(part: GameCharacter, body: GameCharacter): void {
  const cellPx = viewedCellPx();
  const offset = middleOffsetPx(body, cellPx) - middleOffsetPx(part, cellPx);
  part.location.x = body.location.x + offset;
  part.location.y = body.location.y + offset;
}

/** How far apart two middles may be, in table pixels, for one piece to be taken as standing on another. */
const STOOD_ON_PX = 1;

/**
 * Binds the parts and the riders that a room saved before pieces kept their identifiers brings to what
 * they were saved on. Each names its body or its mount by an identifier nothing goes by any more, but
 * stands where that stands, middle on middle, in the same place: the piece found there that may be a
 * body, or that is a mount, is taken for it. Where several might be the body, one neither held on to nor a
 * mount comes first, as a held piece and a ridden mount stand there too. One that stands on none is left
 * as it is.
 */
export function bindToWhatIsStoodOn(): void {
  const pieces = ObjectStore.instance.getObjects(GameCharacter);
  const cellPx = viewedCellPx();
  const middle = (piece: GameCharacter, along: 'x' | 'y') => piece.location[along] + middleOffsetPx(piece, cellPx);
  const isPart = (piece: GameCharacter) =>
    isPartOf({ id: piece.identifier, ridingOn: piece.ridingOn, rideSeat: piece.rideSeat });
  const bodiesFirst = [...pieces].sort((a, b) => bodyRank(a) - bodyRank(b));
  for (const piece of pieces) {
    if (piece.ridingOn === '' || ObjectStore.instance.get(piece.ridingOn)) continue;
    const under = bodiesFirst.find(
      (one) =>
        one !== piece &&
        (isPart(piece) ? !isPart(one) : one.mountable === '1') &&
        one.location.name === piece.location.name &&
        Math.abs(middle(one, 'x') - middle(piece, 'x')) <= STOOD_ON_PX &&
        Math.abs(middle(one, 'y') - middle(piece, 'y')) <= STOOD_ON_PX
    );
    if (under) piece.ridingOn = under.identifier;
  }
}

/** How late a piece is taken for the body of a part standing on it, among others standing there. */
function bodyRank(piece: GameCharacter): number {
  return (piece.grabbedBy !== '' ? 2 : 0) + (piece.mountable === '1' ? 1 : 0);
}

/** The name of the sheet section that holds where a character's portrait stands. */
export const PORTRAIT_POSITION_SECTION = '立ち絵位置';
/** The name of the sheet section that holds which of a character's pictures its piece shows. */
export const KOMA_IMAGE_SECTION = 'コマ画像';

@SyncObject('character')
export class GameCharacter extends OwnedTabletopObject {
  @SyncVar() owner: string = '';
  @SyncVar() partyIdentifier: string = '';
  @SyncVar() folderName: string = '';
  @SyncVar() vnPortraitPos: number = VN_PORTRAIT_POS_UNSET;
  private static readonly MAX_DETAIL_GROUP_DEPTH = 2;

  constructor(identifier: string = generateUuid()) {
    super(identifier);
    this.isAltitudeIndicate = true;
  }

  @SyncVar() isLock: boolean = false;
  @SyncVar() zindex: number = 0;

  @SyncVar() rotate: number = 0;
  @SyncVar() roll: number = 0;
  @SyncVar() isDropShadow: boolean = false;

  @SyncVar() hideInventory: boolean = false;
  /** Kept out of the order of turns. The piece is still listed, and still carries its buffs. */
  @SyncVar() noTurn: boolean = false;
  @SyncVar() nonTalkFlag: boolean = false;
  @SyncVar() hideName: boolean = false;
  @SyncVar() hideBuff: boolean = false;
  @SyncVar() isNpc: boolean = false;
  /** The engagement zone the piece is in, as its identifier, or empty for none. */
  @SyncVar() engagementZone: string = '';
  /** `1` while the piece is taken out of the fight, so nothing counts it; empty otherwise. */
  @SyncVar() offField: string = '';
  /** The round the piece said it would leave its zone in, empty where it has not; `0` while no round is kept. */
  @SyncVar() zoneLeaveRound: string = '';
  /**
   * `1` while nobody can see the piece: no move of it can be stopped, and a move it stops makes a zone
   * there and then; empty otherwise.
   */
  @SyncVar() unseen: string = '';
  /**
   * `1` while the piece keeps out of sight of the table: only the game master, its owner and its
   * party see it; empty otherwise.
   */
  @SyncVar() stealth: string = '';
  /**
   * `1` while the piece holds a hand of cards of its own, the cards in which name it by its identifier
   * (`hand:@<identifier>`); empty otherwise, as on a piece saved before there were such hands.
   */
  @SyncVar() handHeld: string = '';
  /**
   * `1` while the piece takes no aim from anybody, as one kept for notes or for counting resources:
   * no line aimed at targets reaches it and nothing marks it as aimed at; empty otherwise, as on a
   * piece saved before there was the setting.
   */
  @SyncVar() untargetable: string = '';
  /**
   * The mark the scenes and an adventure name the piece by, given it as one of them first takes it
   * down; empty before that. It goes with the piece through a save, as its identifier does not, and no
   * copy of the piece has it.
   */
  @SyncVar() sceneKey: string = '';
  /** What the piece is by the rules an adventure is played by, as `readRulesKey` reads it; empty for any other. */
  @SyncVar() rulesKey: string = '';
  /**
   * What somebody wrote for an adventure to play the piece by besides what its sheet says, as
   * `readOwnSheet` reads it; empty for a piece nobody has said anything of.
   */
  @SyncVar() rulesOwn: string = '';
  /**
   * Whether the piece takes its turns in an adventure by itself: `1` where it does, `0` where somebody
   * plays it by hand, and empty where nobody has said, which a foe reads as the first and one of the
   * party as the second.
   */
  @SyncVar() autoPlay: string = '';
  /** `1` while the piece is down and cannot act, which keeps it out of every zone; empty otherwise. */
  @SyncVar() downed: string = '';
  /** `1` while the piece is held fast where it stands and cannot move; empty otherwise. */
  @SyncVar() heldFast: string = '';
  /** `1` while the move being worked out for the piece is one nobody may stop; empty otherwise. */
  @SyncVar() unstoppableMove: string = '';
  /**
   * The piece holding on to this one, as its identifier, or empty: one held on to cannot move of its
   * own will, and goes where the one holding it goes.
   */
  @SyncVar() grabbedBy: string = '';
  /** The mount the piece rides, as its identifier, or empty: it stands on that mount and goes where it goes. */
  @SyncVar() ridingOn: string = '';
  /**
   * Where the piece rides its mount: empty in front, `passenger` behind, `cargo` carried as a load,
   * or `part` where it is a part of the piece it rides, as a head is of a creature of many parts.
   */
  @SyncVar() rideSeat: string = '';
  /**
   * For a body, how its parts take their turns, as `readPartTurns` reads it: `own` where each takes a
   * turn of its own, empty where they act in the body's.
   */
  @SyncVar() partTurns: string = '';
  /** For a part, its place among the parts of its body as they are listed, the lowest first; 0 where nobody set one. */
  @SyncVar() partOrder: number = 0;
  /**
   * For a part, where its own picture is laid over its body's, as `partLayerOf` reads it: empty for
   * none. The body is drawn with the picture of each of its parts laid over its own, but a lost one.
   */
  @SyncVar() partLayer: string = '';
  /**
   * For a part, the piece of its body's picture it stands for, as `partMaskOf` reads it: empty for
   * none. A lost part's piece is cut out of the body's picture.
   */
  @SyncVar() partMask: string = '';
  /**
   * For a part, the faces of its body's model it stands for, as `keptPartFaces` keeps them with the
   * model they were picked on: empty for none. A lost part's faces are left out of the body's model.
   */
  @SyncVar() partFaces: string = '';
  /** `1` while the piece is a mount others may ride; empty otherwise. */
  @SyncVar() mountable: string = '';
  /** `1` where a mount takes a second rider behind the one in front; empty otherwise. */
  @SyncVar() mountPassenger: string = '';
  /** How many a mount may carry as a load, empty for none. A mount that carries any takes no second rider. */
  @SyncVar() mountCargo: string = '';
  /** `1` where anybody may ride a mount in front, skilled at steering or not; empty otherwise. */
  @SyncVar() mountAnyone: string = '';
  /**
   * Where a mount's riders stand above its base: a number of cells, a part of its height such as
   * `75%`, or empty for the top of its picture where it is given a height and half its size where not.
   */
  @SyncVar() mountSeatHeight: string = '';
  /** `1` while the piece lies where it fell, empty otherwise: it gets on no mount and no mount takes it. */
  @SyncVar() prone: string = '';
  /** The mark of the turn the piece fell in, where it was its own: it gets up no sooner than the next. */
  @SyncVar() proneTurn: string = '';
  /** The mark of the turn the piece last got on or off a mount in, or empty: it does so once a turn. */
  @SyncVar() rideChangedTurn: string = '';
  /** The mount the piece last got off, as its identifier, until it gets on one again; empty otherwise. */
  @SyncVar() rideLeftFrom: string = '';
  /** Where the piece sat on the mount it last got off, written as {@link rideSeat} is. */
  @SyncVar() rideLeftSeat: string = '';
  /** The mount whose buff for riding two up the piece was given, as its identifier, or empty. */
  @SyncVar() rideTwoUpFrom: string = '';
  /** The buff for riding two up the piece was given, as its identifier, or empty where none was. */
  @SyncVar() rideTwoUpBuff: string = '';
  /** The mark of the turn a mount last set out on a move in, or empty. */
  @SyncVar() rideMoveTurn: string = '';
  /** How far, in metres, a mount set out to move in that turn, or empty. */
  @SyncVar() rideMoveM: string = '';
  @SyncVar() disclosureMode: string = '';
  @SyncVar() disclosureUserIds: string[] = [];
  @SyncVar() overViewWidth: number = 270;
  @SyncVar() overViewMaxHeight: number = 250;

  @SyncVar() specifyKomaImageFlag: boolean = false;
  @SyncVar('komaImageHeignt') komaImageHeight: number = 100;
  /**
   * The width the picture is drawn at apart from its height, in pixels, while its height is set; 0,
   * or anything but a positive number, keeps the picture's own proportions.
   */
  @SyncVar() komaImageWidth: number = 0;
  /**
   * The 3D model the piece is drawn as on a table drawn on a canvas, in place of its picture, by the
   * identifier it is kept under; empty for none. Read it, with those after it, through
   * `pieceModelOf`, as a peer that has never heard of models sends none of them.
   */
  @SyncVar() modelIdentifier: string = '';
  /** How many times larger than the piece's footprint its model is drawn; empty for the footprint itself. */
  @SyncVar() modelScale: string = '';
  /** How far its model is turned from the way the piece faces, in degrees clockwise; empty for not at all. */
  @SyncVar() modelTurn: string = '';
  /** The motion its model plays standing still, by name; empty for the model's own. */
  @SyncVar() modelIdle: string = '';
  /** The motion its model plays walking, by name; empty for the model's own. */
  @SyncVar() modelWalk: string = '';
  /** How the materials of its model are drawn, as `writeModelLook` writes it; empty for the model as it was made. */
  @SyncVar() modelLook: string = '';
  /** The motions its model plays in a fight, as `writeModelMotions` writes them; empty for the model's own. */
  @SyncVar() modelMotions: string = '';
  /** What its model does with the shapes it can be blended towards, as `writeModelFace` writes it; empty for the model's own. */
  @SyncVar() modelFace: string = '';
  /**
   * The effects kept on the piece's picture, as `writePictureEffects` writes them; empty for none,
   * which draws the picture as it is. Read it through `readPictureEffects`, as a peer of a version
   * that has never heard of them sends the piece without it. A part shows its body's.
   */
  @SyncVar() pictureEffects: string = '';
  /**
   * The voice bound to the piece in the voice call, as `writeBoundVoice` writes it: whoever speaks as
   * the piece goes out with it. Empty for none, where they keep their own. Kept by every build, the
   * call or not, so a room saved where there is no call keeps it.
   */
  @SyncVar() voiceEffect: string = '';

  @SyncVar() chatColorCode: string[] = [...DEFAULT_CHAT_COLOR_CODES];
  /** The bubble each colour is shown on, per theme. An empty entry is worked out instead. */
  @SyncVar() chatBubbleLight: string[] = [...DEFAULT_CHAT_BUBBLE_CODES];
  @SyncVar() chatBubbleDark: string[] = [...DEFAULT_CHAT_BUBBLE_CODES];
  /**
   * Which of the three the piece speaks in, from 0, kept on it as the portrait it is shown by is: wherever its lines
   * are written, and whoever else is spoken as from there. Read it through `chatColorSlotOf`.
   */
  @SyncVar() chatColorSlot: number = 0;
  @SyncVar() overViewDataTags: string[] = [];
  /**
   * How each of the character's portraits sits in a cut-in's portrait slot, as
   * `cut-in-portrait-fit.ts` writes it. Empty leaves every portrait to the cut-in's own framing.
   */
  @SyncVar() cutInPortraitFits: string = '';
  /**
   * The side of the battle stage the master has put the piece on, `left` or `right`. Empty stands it
   * where its party does, and out of the lineup where its party stands on neither; `none` keeps it
   * out though its party stands on a side.
   */
  @SyncVar() battleSide: string = '';
  /**
   * Which way the picture of the piece faces, `left` or `right`, so the battle stage turns it to
   * face the one across from it; empty to stand it as drawn.
   */
  @SyncVar() battleFacing: string = '';
  /** The effect the piece strikes with on the battle stage, by name. Empty strikes with the stage's own. */
  @SyncVar() battleEffect: string = '';

  /**
   * How the piece is getting about, as one of MOVE_MODES. Empty walks.
   *
   * Held on the piece rather than asked each time it is moved: a dragon in the air stays in
   * the air until somebody says otherwise, and a reach worked out for it has to know.
   */
  @SyncVar() moveMode: string = '';

  @SyncVar() visionType: string = VisionType.NORMAL;
  @SyncVar() visionRange: number = 0;
  @SyncVar() castsShadow: boolean = true;

  @SyncVar() visionShape: string = VisionShape.DOME;
  @SyncVar() visionConeAngle: number = VISION_SHAPE_DEFAULTS[VisionShape.CONE].coneAngle;
  @SyncVar() visionConeCount: number = VISION_SHAPE_DEFAULTS[VisionShape.CONE_MULTI].coneCount;
  @SyncVar() visionBackAngle: number = VISION_SHAPE_DEFAULTS[VisionShape.CONE_BACK].backAngle;
  @SyncVar() visionBackScale: number = VISION_SHAPE_DEFAULTS[VisionShape.CONE_BACK].backScale;
  @SyncVar() visionPeripheralScale: number = VISION_SHAPE_DEFAULTS[VisionShape.CONE_PERIPHERAL].peripheralScale;
  @SyncVar() visionDirection: number = 0;
  @SyncVar() visionLobes: string = '';
  @SyncVar() showVisionRange: boolean = false;

  @SyncVar() lightEnabled: boolean = false;
  @SyncVar() lightPreset: string = LightPreset.CUSTOM;
  @SyncVar() lightBrightRadius: number = 0;
  @SyncVar() lightDimRadius: number = 0;
  @SyncVar() lightColor: string = DEFAULT_LIGHT_COLOR;
  @SyncVar() lightAngle: number = 360;
  @SyncVar() lightDirection: number = 0;
  @SyncVar() lightPitch: number = 0;
  @SyncVar() lightAnimation: string = LightAnimation.NONE;

  /** Where the portrait stands in chat. Null when the character has no such field yet. */
  get portraitPosition(): number | null {
    return toPortraitSlot(this.detailDataElement?.getFirstElementByName('POS')?.currentValue);
  }
  set portraitPosition(pos: number) {
    this.addExtendData();
    const element = this.detailDataElement?.getFirstElementByName('POS');
    if (!element) return;
    element.currentValue = clamp(Math.round(pos), 0, VN_PORTRAIT_SLOT_COUNT - 1);
    this.update();
  }

  /**
   * Which of its pictures the piece shows on the table, counted from 0 as its `ICON` value is. 0 for
   * a piece that keeps no such value; `shownImageIdentifier` reads the picture it stands for.
   */
  get shownPicture(): number {
    const shown = Math.floor(Number(this.detailDataElement?.getFirstElementByName('ICON')?.currentValue));
    return Number.isFinite(shown) && shown > 0 ? shown : 0;
  }

  /**
   * Has the piece show another of its pictures on the table, counted from 0, held within the
   * pictures it has: its `ICON` value picks it, and the value's maximum is kept at the last picture.
   * Nothing is said in chat, as a change written there would be. False where the piece has no
   * pictures to choose among.
   */
  showPicture(index: number): boolean {
    const count = this.imageDataElement?.children.length ?? 0;
    if (count < 1) return false;
    this.addExtendData();
    const icon = this.detailDataElement?.getFirstElementByName('ICON');
    if (!icon) return false;
    icon.currentValue = clamp(Math.floor(index), 0, count - 1);
    icon.value = count - 1;
    this.update();
    return true;
  }

  /**
   * The shape of this piece's field of view, gathered from its vision settings. Its direction is
   * worked out from the piece's rotation and the facing set for its vision, so turning the piece
   * turns what it sees.
   */
  get visionSpec(): VisionSpec {
    return {
      shape: asVisionShape(this.visionShape),
      coneAngle: this.visionConeAngle,
      coneCount: this.visionConeCount,
      backAngle: this.visionBackAngle,
      backScale: this.visionBackScale,
      peripheralScale: this.visionPeripheralScale,
      direction: facingBearing(this.rotate, this.visionDirection),
      lobes: this.visionLobes,
    };
  }

  /**
   * The light this piece carries, as the vision renderer reads it.
   *
   * Its direction turns with the piece, and it is always a physical light that walls block and that
   * casts shadows.
   */
  get lightSpec(): LightSpec {
    return {
      enabled: this.lightEnabled,
      preset: this.lightPreset as LightPreset,
      brightRadius: this.lightBrightRadius,
      dimRadius: this.lightDimRadius,
      color: this.lightColor,
      angle: this.lightAngle,
      direction: this.rotate + this.lightDirection,
      pitch: this.lightPitch,
      animation: this.lightAnimation as LightAnimation,
      category: LightCategory.PHYSICAL,
      ignoreOcclusion: false,
      revealToAll: false,
      castShadows: true,
    };
  }

  chatBubbleAltitude: number = 0;

  private _targeted: boolean = false;
  /**
   * Whether this piece is ticked as a target in the remote controller. Kept in this browser alone
   * and never synced. A piece that takes no aim (see {@link isUntargetable}) is never one, and is
   * not made one.
   */
  get targeted(): boolean {
    return this._targeted && !this.isUntargetable;
  }
  set targeted(flag: boolean) {
    this._targeted = flag && !this.isUntargetable;
  }

  /**
   * The portrait chosen to speak with, by the folder in use as it was chosen: the picture itself, and
   * where it stood in the list, for the one after it to be spoken with once it is taken off.
   */
  private readonly chosenPortraits = new Map<string, { readonly picture: string; readonly place: number }>();

  /**
   * Which of the piece's pictures is chosen to speak with in chat, kept in this browser alone, one for
   * each folder of its portraits: taking a folder into use has the piece speak with what was last chosen
   * in it, and with its first picture before anything was.
   *
   * What is chosen is the picture and not its number, so it stays chosen as the pictures are put in
   * another order, by this seat or by any other. An index past either end of the picture list is
   * pulled back to the nearest picture. Choosing one is told of on `portraitChosen$`, as no synced
   * field changes with it, for every screen that shows it to follow wherever it was chosen.
   */
  get selectedPortraitIndex(): number {
    const pictures = this.imageDataElement?.children ?? [];
    const folder = portraitFolderInUse(this.imageDataElement);
    const chosen = this.chosenPortraits.get(folder);
    if (!chosen) return portraitPlacesIn(this.imageDataElement, folder)[0] ?? 0;
    const stands = pictures.findIndex(({ identifier }) => identifier === chosen.picture);
    return stands >= 0 ? stands : clamp(chosen.place, 0, Math.max(0, pictures.length - 1));
  }

  set selectedPortraitIndex(num: number) {
    const pictures = this.imageDataElement?.children ?? [];
    const place = clamp(num, 0, Math.max(0, pictures.length - 1));
    const picture = pictures[place]?.identifier ?? '';
    this.chosenPortraits.set(portraitFolderInUse(this.imageDataElement), { picture, place });
    portraitChosen$.emit({ identifier: this.identifier });
  }

  /**
   * The identifier of the picture the piece shows on the table, read from its sheet alone; see
   * {@link shownImageIdentifier}. Empty when nothing is found.
   */
  get shownImageIdentifier(): string {
    return shownImageIdentifier(this.imageDataElement, this.detailDataElement);
  }

  /**
   * The picture the piece shows on the table: the image of `shownImageIdentifier` (see
   * {@link GameCharacter.pictureOf}).
   */
  override get imageFile(): ImageFile {
    return GameCharacter.pictureOf(this.shownImageIdentifier);
  }

  /** The image a piece showing the picture of this identifier shows: the empty image for none, or for one not at hand. */
  static pictureOf(identifier: string): ImageFile {
    return (identifier.length > 0 ? ImageStorage.instance.get(identifier) : null) ?? ImageFile.Empty;
  }

  /** How many cells the piece spans, kept in its common data. 1 when unset. */
  get size(): number {
    return this.getCommonValue('size', 1);
  }
  set size(value: number) {
    this.setCommonValue('size', value);
  }
  /**
   * The piece's chat palette: the first palette among its children that is not the remote
   * controller's buff palette, or null when it has none.
   */
  get chatPalette(): ChatPalette | null {
    for (const child of this.children) {
      if (child instanceof ChatPalette && !(child instanceof BuffPalette)) return child;
    }
    return null;
  }

  /**
   * The memo kept with the piece, beside its sheet rather than in it, under the name another fork
   * keeps it by so that a room saved there brings it along; null until something is written.
   */
  get innerNote(): DataElement | null {
    for (const child of this.children) {
      if (child instanceof DataElement && child.getAttribute('name') === INNER_NOTE_NAME) return child;
    }
    return null;
  }

  /** What the memo kept with the piece says, empty while nothing is written. */
  get note(): string {
    return `${this.innerNote?.value ?? ''}`;
  }

  /** Writes the memo kept with the piece, making its element on the first write that says anything. */
  set note(text: string) {
    const held = this.innerNote;
    if (held) {
      held.value = text;
      return;
    }
    if (text.length < 1) return;
    this.appendChild(DataElement.create(INNER_NOTE_NAME, text, { type: 'note' }, `innernote_${this.identifier}`));
  }

  /**
   * The palette of buff commands the remote controller offers for this piece, or null until
   * `addExtendData` has given it one.
   */
  get remoteController(): BuffPalette | null {
    for (const child of this.children) {
      if (child instanceof BuffPalette) {
        return child;
      }
    }
    return null;
  }

  /** The `buff` element in the piece's data that holds its buffs, or null when it has none yet. */
  get buffDataElement(): DataElement | null {
    return this.getElement('buff');
  }

  /**
   * Whether the piece is set out, on the table or on a bench beside it, one only the master sees among
   * them (`waitsOutOfSight`): what goes with it, as what it rides or holds and its parts, goes with it there.
   */
  get isSetOut(): boolean {
    return this.isVisibleOnTable || waitsOutOfSight(this);
  }

  /** Whether the piece is out on the table to be played with, neither put away nor waiting on a bench beside it. */
  get isOutInPlay(): boolean {
    return this.isVisibleOnTable && benchIdOf(this) === '';
  }

  /**
   * Whether the piece is written down as a part of another in the room, wherever that one is. One
   * written down as a part of a piece gone from the room is a part of nothing, and goes as a body.
   */
  get isWrittenAsPart(): boolean {
    if (!isPartOf({ id: this.identifier, ridingOn: this.ridingOn, rideSeat: this.rideSeat })) return false;
    return ObjectStore.instance.get(this.ridingOn) instanceof GameCharacter;
  }

  /**
   * The pieces written down as parts of this one that stand in the same place as it, the table, an
   * inventory, the graveyard or out of sight: those that go with it as one piece. None for a part.
   */
  partsAlong(): GameCharacter[] {
    if (this.isWrittenAsPart) return [];
    const here = this.location.name;
    return inPartOrder(
      ObjectStore.instance
        .getObjects(GameCharacter)
        .filter(
          (piece) =>
            piece !== this &&
            piece.ridingOn === this.identifier &&
            piece.isWrittenAsPart &&
            piece.location.name === here
        )
    );
  }

  /**
   * Moves the piece to a named place, and its parts that stood where it stood with it, so a creature
   * of many parts leaves the table, is put away or out of sight, and comes back, whole. A part that
   * comes to where its body stands, along with it or on its own, is stood on its body, middle on
   * middle, and so is one that came to the table ahead of it, unless held fast where it stands. All of
   * it is told together, so every seat has the parts where the body is drawn, rather than where they
   * were left.
   */
  override setLocation(location: string): void {
    GameObject.batch(() => {
      const moves = location !== this.location.name;
      const parts = moves ? this.partsAlong() : [];
      if (moves && this.isWrittenAsPart) {
        const body = ObjectStore.instance.get(this.ridingOn);
        if (body instanceof GameCharacter && body.location.name === location) standOnBody(this, body);
      }
      super.setLocation(location);
      for (const part of parts) part.setLocation(location);
      if (!moves || this.isWrittenAsPart || location !== 'table') return;
      for (const part of this.partsAlong()) {
        if (parts.includes(part) || part.heldFast === '1') continue;
        standOnBody(part, this);
        part.update();
      }
    });
  }

  /** Whether the piece holds a hand of cards of its own. */
  get holdsHand(): boolean {
    return this.handHeld === '1';
  }

  /** Whether the piece takes no aim from anybody (see {@link untargetable}). */
  get isUntargetable(): boolean {
    return this.untargetable === '1';
  }

  /**
   * Keeps the piece from every aim, or lets it be aimed at again. Keeping it so takes off the aim this
   * browser had on it, as one who sets it in another does (see {@link apply}), so letting it be aimed
   * at again brings no aim back.
   */
  setUntargetable(on: boolean): void {
    if (on) this._targeted = false;
    this.untargetable = on ? '1' : '';
  }

  /**
   * Applies a synced update. One that keeps the piece from every aim takes off the aim this browser
   * had on it, as {@link setUntargetable} does where it is set.
   */
  override apply(context: ObjectContext) {
    super.apply(context);
    if (this.isUntargetable) this._targeted = false;
  }

  /**
   * What a save writes of the piece, its identifier among it: what is bound to the piece names it by
   * that, its parts, who rides it, whom it holds on to, the ranges and lights that follow it and the
   * cards in its hand, and finds it again by that once the room is read back.
   */
  override toAttributes(): Attributes {
    return { ...super.toAttributes(), identifier: this.identifier };
  }

  /**
   * Reads the piece back from a file. In a room read back it takes up the identifier written with it.
   * Brought into a room in play on its own, only one saved holding a hand does, unless something here
   * goes by it already or it was taken away here: then it is a piece of its own, a copy or one brought
   * in again beside itself, and holds no hand. Any other brought in so is a piece of its own. Nor does
   * a piece keep the mark scenes name one by where another here has it, as the one it is a copy of does.
   */
  override parseAttributes(attributes: SavedAttributes): void {
    super.parseAttributes(attributes);
    const persisted = takePersistedIdentifierOut(this.attributes);
    if (this.sceneKey && isSceneKeyTaken(this.sceneKey)) this.attributes['sceneKey'] = '';
    if (!this.holdsHand && !isReadingRoom()) return;
    const taken = takeUpPersistedIdentifier(this, persisted, { whenTaken: 'copy' });
    if (!taken && this.holdsHand) this.attributes['handHeld'] = '';
  }

  /** Takes the piece out of the room, and its parts that stood where it stood with it. */
  override destroy(): void {
    const parts = this.partsAlong();
    super.destroy();
    for (const part of parts) part.destroy();
  }

  /**
   * Sends the chat colours on to the room after one of them was written in place. The three lists
   * are changed slot by slot rather than assigned, which on its own sends nothing.
   */
  touchChatColors(): void {
    this.update();
  }

  /** Raises the piece above the other pieces it overlaps on the table. */
  toTopmost() {
    moveToTopmost(this);
  }

  /** Lowers the piece beneath the other pieces it overlaps on the table. */
  toBottommost() {
    moveToBottommost(this);
  }

  /** Gives the piece a `buff` element to hold its buffs. Does nothing when the piece already has one. */
  addBuffDataElement() {
    if (!this.buffDataElement) {
      this.rootDataElement?.appendChild(DataElement.create('buff', '', {}, `buff_${this.identifier}`));
    }
  }

  private _buffs: BuffManager | null = null;
  private _status: StatusAccessor | null = null;

  /**
   * The buff manager for this piece, bound to its buff element, its name and identifier, and its
   * statuses. Made on first use and kept; it reads the buff element the piece holds each time, so one
   * that reaches the piece later, from another device or by `addBuffDataElement`, is seen.
   */
  get buffs(): BuffManager {
    return (this._buffs ??= new BuffManager(
      () => this.buffDataElement ?? null,
      () => ({ identifier: this.identifier, name: this.name }),
      () => this.status
    ));
  }

  /**
   * Reads and writes the piece's statuses by name, for chat commands and buffs. Made on first use and
   * kept; it reads the sheet the piece holds each time.
   */
  get status(): StatusAccessor {
    return (this._status ??= new StatusAccessor(
      () => this.detailDataElement ?? null,
      () => saidNameOf(this)
    ));
  }

  /**
   * Makes and initializes a new character filled with the default sample sheet. It is not placed on
   * any table. Each element of the sheet is told of once, as it stands when the whole is done.
   */
  static create(name: string, size: number, imageIdentifier: string): GameCharacter {
    return GameObject.batch(() => {
      const gameCharacter: GameCharacter = new GameCharacter();
      gameCharacter.createDataElements();
      gameCharacter.initialize();

      CharacterTemplateFactory.createDefault(gameCharacter, name, size, imageIdentifier);

      return gameCharacter;
    });
  }

  /**
   * Reads the piece from room data, then brings an older sheet up to the current shape: sections
   * and groups get their roles, legacy check tables are converted, and the old overview tags become
   * popup attributes.
   */
  override parseInnerXml(element: Element): void {
    super.parseInnerXml(element);
    this.normalizeDetailDataElementHierarchy();
    this.convertLegacyCheckTableData();
    this.migrateOverviewDataTagsToElementAttributes();
    this.foldSubPalettesIntoTabs();
  }

  /**
   * Folds the palettes another fork kept beside this one's, a tab apiece, into this piece's palette:
   * each goes after what is there as a `◆◆name` tab named by its first line, as that fork names it,
   * and the palettes kept beside are let go.
   */
  private foldSubPalettesIntoTabs(): void {
    const kept = this.children.filter((child): child is SubPalette => child instanceof SubPalette);
    if (kept.length < 1) return;
    const tabs: string[] = [];
    for (const sub of kept) {
      for (const child of sub.children) {
        if (!(child instanceof ChatPalette)) continue;
        const text = `${child.value ?? ''}`;
        tabs.push(`◆◆${subPaletteName(text)}\n${text}`);
      }
    }
    if (tabs.length > 0) {
      const palette = this.chatPalette ?? this.appendChatPalette();
      palette.setPalette([`${palette.value ?? ''}`, ...tabs].join('\n'));
    }
    for (const sub of kept) sub.destroy();
  }

  /** Gives the piece a palette of its own, for one that came without any. */
  private appendChatPalette(): ChatPalette {
    const palette = new ChatPalette(`ChatPalette_${this.identifier}`);
    palette.initialize();
    this.appendChild(palette);
    return palette;
  }

  /**
   * Adds what this tool expects every character to carry and an older or imported one may lack.
   *
   * That is the buff element and its container, the portrait position and piece picture fields, and
   * the buff command palette, followed by the same tidying a load does. Anything already there is
   * left as it is.
   */
  addExtendData() {
    this.addBuffDataElement();

    const detail = this.detailDataElement;
    if (!detail) return;

    this.ensureDetailSection(detail, PORTRAIT_POSITION_SECTION, null, () =>
      DataElement.create(
        'POS',
        11,
        {
          [DataElementAttribute.ROLE]: DataElementRole.FIELD,
          type: DataElementType.NUMBER_RESOURCE,
          currentValue: '0',
        },
        `POS_${this.identifier}`
      )
    );
    this.ensureDetailSection(detail, KOMA_IMAGE_SECTION, PORTRAIT_POSITION_SECTION, () =>
      DataElement.create(
        'ICON',
        (this.imageDataElement?.children.length ?? 1) - 1,
        {
          [DataElementAttribute.ROLE]: DataElementRole.FIELD,
          type: DataElementType.NUMBER_RESOURCE,
          currentValue: 0,
        },
        `ICON_${this.identifier}`
      )
    );

    const buff = this.buffDataElement;
    if (!buff) return;
    if (!buff.getFirstElementByName('バフ/デバフ')) {
      const buffElement: DataElement = DataElement.create('バフ/デバフ', '', {}, `バフ/デバフ${this.identifier}`);
      buff.appendChild(buffElement);
    }
    if (this.remoteController === null) {
      const controller: BuffPalette = new BuffPalette(`RemotController_${this.identifier}`);
      controller.setPalette(`コントローラ入力例：
マッスルベアー DB+2 3
クリティカルレイ A 18
セイクリッドウェポン 命+1攻+2 18`);
      controller.initialize();
      this.appendChild(controller);
    }
    this.normalizeDetailDataElementHierarchy();
    this.convertLegacyCheckTableData();
    this.migrateOverviewDataTagsToElementAttributes();
  }

  private convertLegacyCheckTableData(): void {
    const detail = this.detailDataElement;
    if (!detail) return;
    convertLegacyCheckTableElements(detail);
  }

  private migrateOverviewDataTagsToElementAttributes(): void {
    const detail = this.detailDataElement;
    if (!detail || this.overViewDataTags.length < 1) return;

    const targetIds = new Set(this.overViewDataTags);
    const scan = (element: DataElement): void => {
      if (targetIds.has(element.identifier)) element.setAttribute(DataElementAttribute.POPUP, 'true');
      for (const child of element.children) scan(child);
    };
    scan(detail);
    this.overViewDataTags = [];
  }

  /**
   * Makes the sheet follow the section, group and field shape the character sheet expects.
   *
   * Loose fields sitting directly in a section are wrapped in generated `基本` groups, and a group
   * nested more than two levels deep is lifted out into its section. The detail, and each section and
   * group, is told of as changed only where something under it was changed, as a sheet already in
   * shape, read again with every file of a room brought in, sends nothing to the room.
   */
  normalizeDetailDataElementHierarchy(): void {
    const detail = this.detailDataElement;
    if (!detail) return;

    let changed = false;
    for (const section of [...detail.children]) {
      if (this.ensureFieldRole(section, DataElementRole.SECTION)) changed = true;
      if (this.normalizeSectionElement(section)) changed = true;
    }
    if (changed) detail.update();
  }

  /** Puts a section in shape, telling of it as changed where anything was; whether anything was. */
  private normalizeSectionElement(section: DataElement): boolean {
    let generatedGroupCount = 0;
    let currentGeneratedGroup: DataElement | null = null;
    let changed = false;

    for (const child of [...section.children]) {
      if (this.shouldWrapSectionChildAsField(child)) {
        if (!currentGeneratedGroup) {
          currentGeneratedGroup = this.createDetailGroupElement(
            generatedGroupCount === 0 ? '基本' : `基本 ${generatedGroupCount + 1}`
          );
          section.insertBefore(currentGeneratedGroup, child);
          generatedGroupCount++;
        }
        this.ensureFieldRole(child, DataElementRole.FIELD);
        currentGeneratedGroup.appendChild(child);
        changed = true;
      } else {
        currentGeneratedGroup = null;
        if (this.ensureFieldRole(child, DataElementRole.GROUP)) changed = true;
        if (this.normalizeGroupElement(child, section)) changed = true;
      }
    }
    if (changed) section.update();
    return changed;
  }

  /** Puts a group in shape, telling of it as changed where anything was; whether anything was. */
  private normalizeGroupElement(group: DataElement, parentSection: DataElement, groupDepth: number = 1): boolean {
    let insertionTarget = group;
    let changed = false;

    for (const child of [...group.children]) {
      if (child.children.length > 0 && child.fieldRole !== DataElementRole.FIELD) {
        if (this.ensureFieldRole(child, DataElementRole.GROUP)) changed = true;
        if (this.normalizeGroupElement(child, parentSection, groupDepth + 1)) changed = true;
        if (groupDepth >= GameCharacter.MAX_DETAIL_GROUP_DEPTH) {
          this.insertElementAfter(child, insertionTarget, parentSection);
          insertionTarget = child;
          changed = true;
        }
      } else if (this.ensureFieldRole(child, DataElementRole.FIELD)) {
        changed = true;
      }
    }
    if (changed) group.update();
    return changed;
  }

  private shouldWrapSectionChildAsField(child: DataElement): boolean {
    const explicitRole = child.getAttribute(DataElementAttribute.ROLE);
    if (explicitRole === DataElementRole.SECTION || explicitRole === DataElementRole.GROUP) return false;
    return child.fieldRole === DataElementRole.FIELD || child.children.length === 0;
  }

  /**
   * Adds a section of this name to the detail, holding one group `基本` with the field `makeField`
   * makes, unless the detail already has a section of that name. The section goes at the end, or
   * right after the first section named `after` when there is one.
   */
  private ensureDetailSection(
    detail: DataElement,
    name: string,
    after: string | null,
    makeField: () => DataElement
  ): void {
    if (detail.getFirstElementByName(name)) return;
    const section = this.createDetailSectionElement(name, `${name}${this.identifier}`);
    const group = this.createDetailGroupElement('基本', `${name}基本${this.identifier}`);
    detail.appendChild(section);
    const previous = after ? detail.getFirstElementByName(after) : null;
    const parent = previous?.parent;
    const next = previous && parent ? parent.children[parent.children.indexOf(previous) + 1] : undefined;
    if (parent && next) parent.insertBefore(section, next);
    section.appendChild(group);
    group.appendChild(makeField());
  }

  private createDetailSectionElement(name: string, identifier?: string): DataElement {
    return DataElement.create(
      name,
      '',
      {
        [DataElementAttribute.ROLE]: DataElementRole.SECTION,
      },
      identifier
    );
  }

  private createDetailGroupElement(name: string, identifier?: string): DataElement {
    return DataElement.create(
      name,
      '',
      {
        [DataElementAttribute.ROLE]: DataElementRole.GROUP,
      },
      identifier
    );
  }

  /** Gives an element the role, where it has another; whether it had another. */
  private ensureFieldRole(element: DataElement, role: DataElementRoleValue): boolean {
    if (element.getAttribute(DataElementAttribute.ROLE) === role) return false;
    element.setFieldRole(role);
    return true;
  }

  private insertElementAfter(element: DataElement, targetElement: DataElement, parentElement: DataElement): void {
    const targetIndex = parentElement.children.indexOf(targetElement);
    const nextElement = parentElement.children[targetIndex + 1];
    if (nextElement) parentElement.insertBefore(element, nextElement);
    else parentElement.appendChild(element);
  }

  /**
   * Copies the piece and names the copy with the next free number, so copying `Goblin` when
   * `Goblin_2` exists makes `Goblin_3`. The copy holds no hand, as a piece read back beside the one it
   * was saved from holds none (see `parseAttributes`).
   *
   * The numbers already taken are counted across every character outside the graveyard that this seat
   * knows of: a piece the master put out of sight is counted by the master and by its owner alone, so
   * that copying never tells a player there is one by that name. The master may then come to hold two
   * pieces of one name, one of them out of sight.
   */
  override clone(): this {
    const cloneObject = super.clone();

    let objectname: string;
    const reg = new RegExp('^(.*)_([0-9]+)$');
    let res = cloneObject.name.match(reg);

    let cloneNumber: number;
    if (res !== null && res.length === 3) {
      objectname = res[1];
      cloneNumber = parseInt(res[2]) + 1;
    } else {
      objectname = cloneObject.name;
      cloneNumber = 2;
    }

    const list = ObjectStore.instance.getObjects(GameCharacter);
    const seat = mySightSeat();
    for (const character of list) {
      if (character.location.name === 'graveyard') continue;
      if (!knowsOfOutOfSight(character, seat)) continue;

      res = character.name.match(reg);
      if (res !== null && res.length === 3 && res[1] === objectname) {
        const numberChk = parseInt(res[2]) + 1;
        if (cloneNumber <= numberChk) {
          cloneNumber = numberChk;
        }
      }
    }

    cloneObject.name = `${objectname}_${cloneNumber}`;
    cloneObject.update();

    return cloneObject;
  }
}

/**
 * The name a palette kept beside a piece's own goes by as a tab: its first line, as the fork that
 * keeps it names it, without the diamonds a heading or a tab is written with, so that it opens a tab
 * of its own rather than reading as a heading.
 */
function subPaletteName(text: string): string {
  const first = paletteRowsOf(text.split('\n')).find(
    (row) => row.kind === 'command' || row.kind === 'heading' || row.kind === 'tab'
  );
  if (!first) return '';
  const name = first.kind === 'heading' ? first.headingName : first.kind === 'tab' ? first.tabName : first.text;
  return (name ?? '').replace(/^◆+/, '').trim();
}
