import { LEAD_BARS } from '@axe/application/adventure/adventure-run.service';
import { SHOP_BARS } from '@axe/application/adventure/adventure-shop.service';
import { CHAT_OFFER_SEND_REFUSALS } from '@axe/application/chat/chat-offer.service';
import { MAP_KINDS } from '@axe/application/tabletop/map-generation/map-settings';
import { AGENT_TOOLS } from '@axe/core/agent/agent-tools';
import { ADVENTURE_ZONE_IDS } from '@axe/domain/adventure/adventure-zone';
import { RUN_PACES, RUN_TREASURES } from '@axe/domain/adventure/run-records';
import { SALE_BARS } from '@axe/domain/adventure/trade';
import {
  PICTURE_EFFECT_FAMILIES,
  PICTURE_EFFECT_KINDS,
  PICTURE_EFFECT_PRESETS,
} from '@axe/domain/character/picture-effect';
import { CHAT_OFFER_KINDS, CHAT_OFFER_REFUSALS } from '@axe/domain/chat/chat-offer';
import { CHAT_SOUND_TYPES } from '@axe/domain/chat/chat-sound';
import { AILMENT_LOOKS } from '@axe/domain/effect/ailment-looks';
import { AMBIENCE_BRIGHTNESS } from '@axe/domain/effect/ambience/ambience-brightness';
import {
  GROUND_AMBIENCE_GROUPS,
  GROUND_AMBIENCE_KINDS,
  SKY_AMBIENCE_GROUPS,
  SKY_AMBIENCE_KINDS,
} from '@axe/domain/effect/ambience/ambience-kind';
import { BEAM_LOOKS } from '@axe/domain/effect/beam-looks';
import { PROJECTILE_STYLES } from '@axe/domain/effect/effect-kind';
import { EFFECT_MOTE_OPTIONS } from '@axe/domain/effect/effect-motes';
import { PROJECTILE_STYLE_GROUPS, THROWN_TIP_TURNS } from '@axe/domain/effect/effect-preset-form';
import { THROWN_ENDS, THROWN_FLIGHTS } from '@axe/domain/effect/thrown-looks';
import { OFFERED_SLOT_REFUSALS } from '@axe/domain/hotbar/hotbar-page-offer';
import { HOTBAR_SLOT_KINDS } from '@axe/domain/hotbar/hotbar-slot-kind';
import { CUT_IN_EASING_NAMES } from '@axe/domain/media/cubic-bezier';
import { CUT_IN_ENTRANCES, CUT_IN_EXITS } from '@axe/domain/media/cut-in-animation-presets';
import { CUT_IN_CLIPS } from '@axe/domain/media/cut-in-clip';
import { CUT_IN_EFFECTS } from '@axe/domain/media/cut-in-effect';
import { CUT_IN_FILL_SHAPES } from '@axe/domain/media/cut-in-fill';
import { CUT_IN_TEXT_ALIGNS } from '@axe/domain/media/cut-in-layer';
import { CUT_IN_LAYER_PRESETS } from '@axe/domain/media/cut-in-layer-presets';
import {
  LETTER_DIRECTIONS,
  LETTER_EXITS,
  LETTER_ORDERS,
  LETTER_TILT_MODES,
} from '@axe/domain/media/cut-in-letter-detail';
import { LETTER_MOTIONS } from '@axe/domain/media/cut-in-letter-motion';
import { LETTER_PRESETS } from '@axe/domain/media/cut-in-letter-presets';
import { CUT_IN_WIPES } from '@axe/domain/media/cut-in-wipe';
import { LIGHT_SKIN_IDS } from '@axe/domain/media/light-skins';
import { DUNGEON_PROP_IDS, TEXTURE_IDS, WALL_TEXTURE_IDS } from '@axe/domain/media/texture-catalog';
import { ADVENTURER_ROLES } from '@axe/domain/rules5e/adventurers';
import { ENCOUNTER_GRADES } from '@axe/domain/rules5e/encounter-grades';
import { DEVICE_KINDS } from '@axe/domain/rules5e/gear-names';
import { ABILITIES, CONDITION_NAMES, DAMAGE_KINDS } from '@axe/domain/rules5e/rules-data';
import { WARE_SHELVES } from '@axe/domain/rules5e/wares';
import { BATTLEFIELD_THING_IDS } from '@axe/domain/tabletop/battlefield/battlefield-blocks';
import {
  BATTLEFIELD_CLIMATE_IDS,
  BATTLEFIELD_GROUND_NAMES,
} from '@axe/domain/tabletop/battlefield/battlefield-climate';
import {
  BATTLEFIELD_GROUND_IDS,
  BATTLEFIELD_TOWN_STYLE_IDS,
} from '@axe/domain/tabletop/battlefield/battlefield-ground';
import { BATTLEFIELD_COMPOSITION_IDS } from '@axe/domain/tabletop/battlefield/battlefield-request';
import { BATTLEFIELD_SIDES } from '@axe/domain/tabletop/battlefield/battlefield-sites';
import { BATTLEFIELD_COUNTED_AS } from '@axe/domain/tabletop/battlefield/battlefield-summary';
import {
  SWITCH_ACTION_KINDS,
  SWITCH_DOOR_MOVES,
  SWITCH_SECRET_READERS,
  SWITCH_SPAWN_PLACES,
  SWITCH_SPEAKERS,
  SWITCH_TOGGLES,
} from '@axe/domain/tabletop/board-switch/switch-definition';
import { SWITCH_REFUSALS } from '@axe/domain/tabletop/board-switch/switch-press-rules';
import {
  DUNGEON_ATMOSPHERE_IDS,
  DUNGEON_ATMOSPHERES,
  DUNGEON_ENTRANCE_STYLES,
  DUNGEON_ROLE_NAMINGS,
} from '@axe/domain/tabletop/dungeon/dungeon-atmosphere';
import { DUNGEON_ROOM_ROLES, FURNISHING_IDS } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { FIELD_ATMOSPHERE_IDS, FIELD_PROP_IDS } from '@axe/domain/tabletop/field/field-atmosphere';
import { TOWN_PIECE_IDS } from '@axe/domain/tabletop/field/field-blocks';
import { MILL_KINDS } from '@axe/domain/tabletop/field/settlement-layout';
import { MAP_FUNCTION_ROLES } from '@axe/domain/tabletop/function-paint';
import { HAZARD_KINDS } from '@axe/domain/tabletop/hazard-presets';
import { MOVE_MODES } from '@axe/domain/tabletop/move/move-mode';
import { MOVE_ROUNDINGS } from '@axe/domain/tabletop/move/move-rounding';
import { PIECE_PASSAGE_MODES } from '@axe/domain/tabletop/move/piece-passage';
import { HOSTILITY_BY, ZOC_MODES } from '@axe/domain/tabletop/move/zone-of-control';
import { RECOMMENDED_VIEWS, SEAT_VIEWS } from '@axe/domain/tabletop/seat-view';
import { SHOWN_TO } from '@axe/domain/tabletop/shown-to';
import { TABLE_FACING_MARKS } from '@axe/domain/tabletop/table-facing-mark';
import { TOP_DOWN_LOOK_KEYS } from '@axe/domain/tabletop/top-down-look';
import { TRAP_KINDS } from '@axe/domain/tabletop/trap-presets';
import { TRIGGER_MOMENTS, TRIGGER_REPEATS, TRIGGER_TARGETS } from '@axe/domain/tabletop/trigger-event';
import { FACTION_PHASE_MODES, TURN_ORDER_MODES } from '@axe/domain/tabletop/turn-order-mode';
import { LightPreset } from '@axe/domain/tabletop/vision-types';
import { DEFAULT_MENU_LAYOUTS } from '@axe/domain/ui/builtin-menu-layouts';
import { MENU_COMMANDS } from '@axe/domain/ui/menu-command';
import { isMenuGroup } from '@axe/domain/ui/menu-layout';
import {
  BATTLEFIELD_AMOUNT_WORDS,
  BATTLEFIELD_PARTS,
} from '@axe/features/dungeon-generator/battlefield-makeup.component';
import { SHOP_MARKETS, SHOP_WAYS } from '@axe/features/dungeon-run/run-shop/shop-rows';
import { RUN_SWITCHES } from '@axe/features/dungeon-run/run-switches/run-switches.component';
import { FIRST_PERSON_FACING_NAMES, FIRST_PERSON_PAD_LABELS } from '@axe/features/first-person/first-person-hud';
import { appWordsOf } from '@axe/testing/app-words';
const HOTBAR_FAILURES = ['noCharacter', 'notFound', 'noTab', 'offTable', 'empty', 'notAllowed', 'unavailable'] as const;

/**
 * A screen that builds its key out of a value — `'…clip' + shape` — puts that key beyond
 * the reach of the check that reads the templates, because there is nothing to read until
 * it runs. So the values are taken from where they are declared and matched against the
 * dictionaries here. A new shape with no name to show is then a failing test rather than
 * a raw key on someone's screen.
 */
const CHOICES: Record<string, readonly string[]> = {
  'feature.effect.mote.': [...EFFECT_MOTE_OPTIONS.filter((mote) => mote.length > 0), ...AILMENT_LOOKS, ...BEAM_LOOKS],
  'feature.firstPerson.facing.': FIRST_PERSON_FACING_NAMES,
  'feature.firstPerson.hud.': FIRST_PERSON_PAD_LABELS,
  'common.textures.': [...TEXTURE_IDS, ...WALL_TEXTURE_IDS, ...DUNGEON_PROP_IDS],
  'feature.light.skin.': LIGHT_SKIN_IDS,
  'feature.light.preset.': Object.values(LightPreset),
  'feature.tabletop.dungeonGenerator.atmosphere.': DUNGEON_ATMOSPHERE_IDS,
  'feature.tabletop.dungeonGenerator.entrance.': DUNGEON_ENTRANCE_STYLES,
  'feature.tabletop.dungeonGenerator.role.': DUNGEON_ROOM_ROLES,
  'feature.tabletop.dungeonGenerator.field.': FIELD_ATMOSPHERE_IDS,
  'feature.tabletop.dungeonGenerator.prop.': [...FIELD_PROP_IDS, 'building'],
  'feature.tabletop.dungeonGenerator.piece.': [
    ...BATTLEFIELD_THING_IDS,
    ...FIELD_PROP_IDS,
    ...TOWN_PIECE_IDS,
    ...FURNISHING_IDS,
    ...MILL_KINDS,
    'hiddenDoor',
  ],
  ...Object.fromEntries(
    DUNGEON_ROLE_NAMINGS.map((naming) => [
      `feature.tabletop.dungeonGenerator.roleIn.${naming}.`,
      [
        ...DUNGEON_ROOM_ROLES,
        ...DUNGEON_ATMOSPHERE_IDS.map((id) => DUNGEON_ATMOSPHERES[id])
          .filter((atmosphere) => atmosphere.roleNames === naming)
          .flatMap((atmosphere) => Object.values(atmosphere.roomSets ?? {}).flat()),
      ],
    ])
  ),
  'feature.tabletop.dungeonGenerator.kind.': MAP_KINDS,
  'feature.tabletop.dungeonGenerator.trap.': TRAP_KINDS,
  'feature.tabletop.dungeonGenerator.battlefield.climate.': BATTLEFIELD_CLIMATE_IDS,
  'feature.tabletop.dungeonGenerator.battlefield.composition.': [...BATTLEFIELD_COMPOSITION_IDS, 'own'],
  'feature.tabletop.dungeonGenerator.battlefield.part.': BATTLEFIELD_PARTS.map(({ part }) => part),
  'feature.tabletop.dungeonGenerator.battlefield.amount.': BATTLEFIELD_AMOUNT_WORDS,
  'feature.tabletop.dungeonGenerator.battlefield.townStyle.': BATTLEFIELD_TOWN_STYLE_IDS,
  'feature.tabletop.dungeonGenerator.battlefield.ground.': [
    ...BATTLEFIELD_GROUND_IDS.filter((ground) => !(ground in BATTLEFIELD_COUNTED_AS)),
    ...BATTLEFIELD_GROUND_NAMES,
  ],
  'feature.tabletop.dungeonGenerator.battlefield.side.': BATTLEFIELD_SIDES,
  'feature.dungeonRun.zone.': ADVENTURE_ZONE_IDS,
  'feature.dungeonRun.grade.': ENCOUNTER_GRADES,
  'feature.dungeonRun.gradeNote.': ENCOUNTER_GRADES,
  'feature.dungeonRun.role.': ADVENTURER_ROLES,
  'feature.dungeonRun.roleNote.': ADVENTURER_ROLES,
  'feature.dungeonRun.treasure.': RUN_TREASURES,
  'feature.dungeonRun.pace.': RUN_PACES,
  'feature.dungeonRun.switch.': ['masterExplores', ...RUN_SWITCHES],
  'feature.dungeonRun.state.': ['exploring', 'fighting', 'paused'],
  'feature.dungeonRun.barred.': LEAD_BARS,
  'feature.dungeonRun.shop.way.': ['label', ...SHOP_WAYS],
  'feature.dungeonRun.shop.shelf.': ['label', ...WARE_SHELVES],
  'feature.dungeonRun.shop.market.': SHOP_MARKETS,
  'feature.dungeonRun.shop.shut.': SHOP_BARS,
  'feature.dungeonRun.shop.bar.': SALE_BARS,
  'feature.dungeonRun.shop.': SHOP_WAYS.map((way) => `${way}For`),
  'feature.dungeonRun.rules.device.': Object.values(DEVICE_KINDS).flat(),
  'feature.dungeonRun.rules.ability.': ABILITIES,
  'feature.dungeonRun.rules.damage.': DAMAGE_KINDS,
  'feature.dungeonRun.rules.condition.': CONDITION_NAMES,
  'feature.chat.messageSetting.soundType_': CHAT_SOUND_TYPES,
  'feature.roomSettings.facingMark_': TABLE_FACING_MARKS,
  'feature.roomSettings.zocMode_': ZOC_MODES,
  'feature.roomSettings.hostilityBy_': HOSTILITY_BY,
  'feature.roomSettings.piecePassage_': PIECE_PASSAGE_MODES,
  'feature.roomSettings.moveRounding_': MOVE_ROUNDINGS,
  'feature.effect.projectileStyle.': PROJECTILE_STYLES,
  'feature.effect.projectileStyleGroup.': PROJECTILE_STYLE_GROUPS.map(({ group }) => group),
  'feature.effect.thrownFlight_': THROWN_FLIGHTS,
  'feature.effect.thrownEnd_': THROWN_ENDS,
  'feature.effect.thrownTip_': THROWN_TIP_TURNS.map(String),
  'feature.ambience.brightness_': AMBIENCE_BRIGHTNESS,
  'feature.ambience.kind.': [...SKY_AMBIENCE_KINDS, ...GROUND_AMBIENCE_KINDS],
  'feature.ambience.group.': SKY_AMBIENCE_GROUPS,
  'feature.ambience.groundGroup.': GROUND_AMBIENCE_GROUPS,
  'feature.tabletop.shownTo_': SHOWN_TO,
  'feature.character.moveMode_': MOVE_MODES,
  'feature.character.pictureEffect.family.': PICTURE_EFFECT_FAMILIES,
  'feature.character.pictureEffect.kind.': PICTURE_EFFECT_KINDS,
  'feature.character.pictureEffect.preset.': PICTURE_EFFECT_PRESETS.map((preset) => preset.id),
  'feature.mapEditor.function.role_': MAP_FUNCTION_ROLES,
  'feature.mapEditor.function.triggerMoment_': TRIGGER_MOMENTS,
  'feature.mapEditor.function.triggerRepeat_': TRIGGER_REPEATS,
  'feature.mapEditor.function.hazardKind_': HAZARD_KINDS,
  'feature.mapEditor.function.triggerTargets_': TRIGGER_TARGETS,
  'feature.roomSettings.turnOrderMode_': TURN_ORDER_MODES,
  'feature.roomSettings.factionPhaseMode_': FACTION_PHASE_MODES,
  'feature.hotbar.kind.': HOTBAR_SLOT_KINDS,
  'feature.hotbar.kindHint.': HOTBAR_SLOT_KINDS,
  'feature.hotbar.failure.': HOTBAR_FAILURES,
  'feature.hotbar.mode.': ['cast', 'field', 'preview'],
  'feature.hotbar.panelName.': ['chatPalette', 'sheet', 'remoteController'],
  'feature.hotbar.turnAction.': ['next', 'prev', 'reset'],
  'feature.chatOffer.open.': [...CHAT_OFFER_KINDS, 'unreadable'],
  'feature.chatOffer.words.': CHAT_OFFER_KINDS,
  'feature.chatOffer.refused.': [...CHAT_OFFER_REFUSALS, 'notAllowed', 'noBar', 'nothing'],
  'feature.chatOffer.sendRefused.': CHAT_OFFER_SEND_REFUSALS,
  'feature.chatOffer.hotbar.refused.': OFFERED_SLOT_REFUSALS,
  'feature.media.cutInEditor.clip': CUT_IN_CLIPS,
  'feature.media.cutInEditor.wipe': CUT_IN_WIPES,
  'feature.media.cutInEditor.effect': CUT_IN_EFFECTS,
  'feature.media.cutInEditor.fillShape': CUT_IN_FILL_SHAPES,
  'feature.media.cutInEditor.align': CUT_IN_TEXT_ALIGNS,
  'feature.media.cutInEditor.easing': CUT_IN_EASING_NAMES,
  'feature.media.cutInEditor.look': CUT_IN_LAYER_PRESETS.map((preset) => preset.id),
  'feature.media.cutInEditor.preset': [...CUT_IN_ENTRANCES, ...CUT_IN_EXITS],
  'feature.media.cutInEditor.letterMotions.': ['none', ...LETTER_MOTIONS],
  'feature.media.cutInEditor.letterPresets.': LETTER_PRESETS.map((preset) => preset.id),
  'feature.media.cutInEditor.letterOrders.': LETTER_ORDERS,
  'feature.media.cutInEditor.letterDirs.': LETTER_DIRECTIONS.map((dir) => dir || 'own'),
  'feature.media.cutInEditor.letterTiltModes.': LETTER_TILT_MODES,
  'feature.media.cutInEditor.letterExits.': LETTER_EXITS,
  'feature.tabletop.seatView.view_': SEAT_VIEWS,
  'feature.tabletop.seatView.viewHint_': SEAT_VIEWS,
  'feature.tabletop.seatView.short_': SEAT_VIEWS,
  'feature.tabletop.seatView.name_': [...SEAT_VIEWS, 'isometric'],
  'feature.tabletop.seatView.recommend_': RECOMMENDED_VIEWS,
  'feature.tabletop.seatView.look_': TOP_DOWN_LOOK_KEYS,
  'feature.tabletop.seatView.lookShort_': TOP_DOWN_LOOK_KEYS,
  'feature.boardSwitch.kind.': SWITCH_ACTION_KINDS,
  'feature.boardSwitch.speakerOption.': SWITCH_SPEAKERS,
  'feature.boardSwitch.refused.': [...SWITCH_REFUSALS, 'busy'],
  'feature.boardSwitch.repeatOption.': TRIGGER_REPEATS,
  'feature.boardSwitch.reader.': SWITCH_SECRET_READERS,
  'feature.boardSwitch.spawnPlace.': SWITCH_SPAWN_PLACES,
  'feature.boardSwitch.toggle.': SWITCH_TOGGLES,
  'feature.boardSwitch.doorMove.': SWITCH_DOOR_MOVES,
  'feature.aiLink.tools.': AGENT_TOOLS.map((tool) => tool.name),
};

function dictionary(language: string): Record<string, unknown> {
  return appWordsOf(language);
}

function lookup(tree: Record<string, unknown>, key: string): unknown {
  return key.split('.').reduce<unknown>((node, part) => {
    return typeof node === 'object' && node !== null ? (node as Record<string, unknown>)[part] : undefined;
  }, tree);
}

describe('the names shown for a choice', () => {
  for (const language of ['ja', 'en']) {
    it(`are all there in ${language}`, () => {
      const tree = dictionary(language);
      const missing: string[] = [];
      for (const [prefix, values] of Object.entries(CHOICES)) {
        for (const value of values) {
          if (typeof lookup(tree, prefix + value) !== 'string') missing.push(prefix + value);
        }
      }

      expect(missing).toEqual([]);
    });

    it(`name every command a menu can be given in ${language}`, () => {
      const tree = dictionary(language);
      const missing = MENU_COMMANDS.map((command) => command.labelKey).filter(
        (key) => typeof lookup(tree, key) !== 'string'
      );

      expect(missing).toEqual([]);
    });

    it(`name every small menu the menus come with in ${language}`, () => {
      const tree = dictionary(language);
      const keys = Object.values(DEFAULT_MENU_LAYOUTS)
        .flatMap((layout) => layout.nodes)
        .filter(isMenuGroup)
        .map((group) => group.labelKey ?? '');
      const missing = keys.filter((key) => typeof lookup(tree, key) !== 'string');

      expect(missing).toEqual([]);
    });
  }
});
