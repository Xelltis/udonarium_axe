import { ROOM_SETTINGS, type RoomSettingSources } from '@axe/application/tabletop/room-settings';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card, CardState } from '@axe/domain/card/card';
import { handLocationOf } from '@axe/domain/card/hand-location';
import { Config } from '@axe/domain/peer/config';
import {
  resolveRoomRules,
  ROOM_RULE_DEFAULTS,
  ROOM_RULE_GROUPS,
  type RoomRules,
} from '@axe/domain/tabletop/room-rules';
import { resolveZoneRules } from '@axe/domain/tabletop/zone/zone-rules';

describe('ROOM_SETTINGS', () => {
  /** What the settings are read from: the room's config, and a table that rules a reach of 3. */
  function sources(): RoomSettingSources {
    return {
      config: () => Config.instance,
      rules: (): RoomRules => resolveRoomRules(Config.instance.roomRuleAnswers, { zocRange: 3 }),
      zone: () => resolveZoneRules(Config.instance.zoneRuleAnswers),
      cards: () => ObjectStore.instance.getObjects<Card>(Card),
    };
  }

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    Config.forget();
  });

  it('files every setting under the config field it keeps', () => {
    const misfiled = Object.entries(ROOM_SETTINGS).filter(([key, setting]) => setting.key !== key);

    expect(misfiled.map(([key]) => key)).toEqual([]);
  });

  it('reads every rule of play a table may answer as it is in force, as the room settings show it', () => {
    const rules = Object.keys(ROOM_RULE_DEFAULTS);
    const readRaw = Object.values(ROOM_SETTINGS).filter(
      (setting) => rules.includes(setting.key) && setting.source !== 'rule'
    );

    expect(readRaw.map((setting) => setting.key)).toEqual([]);
  });

  it('lets whoever may edit the table write every rule of movement', () => {
    const movement: readonly string[] = ROOM_RULE_GROUPS.moveRange;
    const offered = Object.values(ROOM_SETTINGS).filter((setting) => movement.includes(setting.key));
    const kept = offered.filter((setting) => setting.writer !== 'table');

    expect(offered.map((setting) => setting.key)).toContain('moveRounding');
    expect(kept.map((setting) => setting.key)).toEqual([]);
  });

  it('reads a rule still left to the table as the table has it, and writing it is the room answering', () => {
    const from = sources();

    expect(ROOM_SETTINGS.zocRange.read(from)).toBe(3);

    ROOM_SETTINGS.zocRange.write(from, 4.6);

    expect([Config.instance.zocRange, ROOM_SETTINGS.zocRange.read(from)]).toEqual([4, 4]);
  });

  it('reads a setting no table answers as the room keeps it', () => {
    const from = sources();

    ROOM_SETTINGS.moveStrict.write(from, true);

    expect([ROOM_SETTINGS.moveStrict.source, ROOM_SETTINGS.moveStrict.read(from)]).toEqual(['config', true]);
  });

  it('keeps the resources every piece shows as bars in the room, for the master to write as typed', () => {
    const from = sources();

    ROOM_SETTINGS.pieceGaugeNames.write(from, 'HP, MP');

    expect([
      ROOM_SETTINGS.pieceGaugeNames.writer,
      ROOM_SETTINGS.pieceGaugeNames.source,
      ROOM_SETTINGS.pieceGaugeNames.read(from),
    ]).toEqual(['shared', 'config', 'HP, MP']);
  });

  it('keeps whether guests may react in the room, off until the master turns it on', () => {
    const from = sources();
    const read = () => [ROOM_SETTINGS.guestReactions.read(from), Config.playLimitsInRoom().guestReactions];
    expect([ROOM_SETTINGS.guestReactions.writer, ROOM_SETTINGS.guestReactions.source]).toEqual(['shared', 'config']);
    expect(read()).toEqual([false, false]);

    ROOM_SETTINGS.guestReactions.write(from, true);
    expect(read()).toEqual([true, true]);

    ROOM_SETTINGS.guestReactions.write(from, false);
    expect(read()).toEqual([false, false]);
  });

  it('keeps each limit on the players in the room, off until the master turns it on', () => {
    const from = sources();
    for (const key of ['plOwnPiecesOnly', 'boardByMaster', 'plMakesNothing'] as const) {
      const read = () => [ROOM_SETTINGS[key].read(from), Config.playLimitsInRoom()[key]];
      expect([key, ROOM_SETTINGS[key].writer, ROOM_SETTINGS[key].source]).toEqual([key, 'shared', 'config']);
      expect([key, ...read()]).toEqual([key, false, false]);

      ROOM_SETTINGS[key].write(from, true);
      expect([key, ...read()]).toEqual([key, true, true]);

      ROOM_SETTINGS[key].write(from, false);
      expect([key, ...read()]).toEqual([key, false, false]);
    }
  });

  it('keeps being in a zone by standing in it, and how its tokens are stood, for the master to write', () => {
    const from = sources();
    const { zoneJoinOnEnter, zoneArrange } = ROOM_SETTINGS;
    expect([zoneJoinOnEnter.writer, zoneArrange.writer]).toEqual(['shared', 'shared']);
    expect([zoneJoinOnEnter.read(from), zoneArrange.read(from)]).toEqual([false, 'ring']);

    zoneJoinOnEnter.write(from, true);
    zoneArrange.write(from, 'columns');
    expect([zoneJoinOnEnter.read(from), zoneArrange.read(from)]).toEqual([true, 'columns']);

    zoneJoinOnEnter.write(from, false);
    zoneArrange.write(from, 'ring');
    expect([Config.instance.zoneJoinOnEnter, Config.instance.zoneArrange]).toEqual([null, null]);
  });

  it('starts a table turned over to cells again at one cell a cell', () => {
    const from = sources();
    ROOM_SETTINGS.cellDistanceUnit.write(from, 'metre');
    ROOM_SETTINGS.cellDistance.write(from, 1.5);

    ROOM_SETTINGS.cellDistanceUnit.write(from, 'cell');

    expect([Config.instance.cellDistanceUnit, Config.instance.cellDistance]).toEqual(['cell', 1]);
  });

  describe('how the room shows the cards held in hands', () => {
    function cardAt(location: string, state: CardState): Card {
      const card = Card.create('カード', 'front.webp', 'back.webp');
      card.setLocation(location);
      card.state = state;
      return card;
    }

    it('is the master’s to change, and each holder chooses until the room says otherwise', () => {
      expect([ROOM_SETTINGS.handReveal.writer, ROOM_SETTINGS.handReveal.read(sources())]).toEqual(['shared', 'each']);
    });

    it('turns every card already held to match the way taken, and leaves the table alone', () => {
      const from = sources();
      const mine = cardAt(handLocationOf('me'), CardState.BACK);
      const shown = cardAt(handLocationOf('other'), CardState.FRONT);
      const onTable = cardAt('table', CardState.BACK);
      const faces = () => [mine.isFront, shown.isFront, onTable.isFront];

      ROOM_SETTINGS.handReveal.write(from, 'all');
      expect([ROOM_SETTINGS.handReveal.read(from), ...faces()]).toEqual(['all', true, true, false]);

      ROOM_SETTINGS.handReveal.write(from, 'each');
      expect([ROOM_SETTINGS.handReveal.read(from), ...faces()]).toEqual(['each', true, true, false]);

      ROOM_SETTINGS.handReveal.write(from, 'none');
      expect([ROOM_SETTINGS.handReveal.read(from), ...faces()]).toEqual(['none', false, false, false]);
    });
  });
});
