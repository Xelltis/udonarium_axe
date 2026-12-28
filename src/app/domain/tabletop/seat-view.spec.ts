import {
  choosingSeatView,
  choosingWhereFlat,
  followingRecommendation,
  followingView,
  forgettingFine,
  gatheredSeatView,
  hasFine,
  ISOMETRIC_RECOMMENDATION,
  keepingSeenView,
  lookFromAboveOf,
  readSeatViewChoice,
  ScatteredSeatView,
  SEAT_VIEWS,
  SeatViewChoice,
  seatViewDisplay,
  seenViewOf,
  settingFine,
  settingSeenLook,
  UNCHOSEN_SEAT_VIEW,
  ViewRecommendation,
  viewRecommendationOf,
  writtenSeatViewChoice,
} from '@axe/domain/tabletop/seat-view';
import {
  DEFAULT_TABLETOP_DISPLAY_SETTINGS,
  TABLETOP_MODE_SETTINGS,
  TabletopDisplayOwn,
} from '@axe/domain/tabletop/tabletop-display';
import { PLAIN_TOP_DOWN_LOOK, TopDownLook, wordsOfTopDownLook } from '@axe/domain/tabletop/top-down-look';

const NORTH: TopDownLook = { northUp: true, bare: false, labelsBelow: false };
const BARE: TopDownLook = { northUp: false, bare: true, labelsBelow: false };
const ALONG: ViewRecommendation = { view: 'perspective', isometric: false, look: PLAIN_TOP_DOWN_LOOK, advised: null };
const DOWN: ViewRecommendation = { view: 'flat', isometric: false, look: NORTH, advised: NORTH };
const AS_ALONG = { view: 'perspective', isometric: false, look: PLAIN_TOP_DOWN_LOOK, lookFollows: false } as const;
const AS_DOWN = { view: 'flat', isometric: false, look: NORTH, lookFollows: false } as const;

describe('how a seat looks at the table', () => {
  it('goes by what each table recommends until the seat chooses', () => {
    expect(seenViewOf(UNCHOSEN_SEAT_VIEW, ALONG)).toEqual({ ...AS_ALONG, follows: true });
    expect(seenViewOf(UNCHOSEN_SEAT_VIEW, DOWN)).toEqual({ ...AS_DOWN, follows: true });
    expect(seenViewOf(UNCHOSEN_SEAT_VIEW, ISOMETRIC_RECOMMENDATION)).toMatchObject({ isometric: true, follows: true });
  });

  it('holds to the way chosen on every table, whatever it recommends', () => {
    const chosen = choosingSeatView(UNCHOSEN_SEAT_VIEW, 'tabletop', seenViewOf(UNCHOSEN_SEAT_VIEW, ALONG));

    for (const recommendation of [ALONG, DOWN, ISOMETRIC_RECOMMENDATION]) {
      expect(seenViewOf(chosen, recommendation)).toEqual({
        view: 'tabletop',
        isometric: false,
        look: PLAIN_TOP_DOWN_LOOK,
        follows: false,
        lookFollows: false,
      });
    }
    expect(seenViewOf(followingRecommendation(chosen), DOWN)).toEqual({ ...AS_DOWN, follows: true });
  });

  it('keeps the table as it was seen when the way it was recommended is the one chosen', () => {
    const seen = seenViewOf(UNCHOSEN_SEAT_VIEW, DOWN);

    expect(seenViewOf(choosingSeatView(UNCHOSEN_SEAT_VIEW, 'flat', seen), ALONG)).toEqual({
      ...AS_DOWN,
      follows: false,
    });
  });

  it('takes the look for its own once it sets anything of it, and goes on by the view each table recommends', () => {
    const seen = seenViewOf(UNCHOSEN_SEAT_VIEW, DOWN);
    const set = settingSeenLook(UNCHOSEN_SEAT_VIEW, seen, { ...NORTH, bare: true });

    expect(seenViewOf(set, DOWN)).toEqual({ ...AS_DOWN, look: { ...NORTH, bare: true }, follows: false });
    expect(seenViewOf(set, ALONG)).toEqual({ ...AS_ALONG, follows: true });
  });

  it('sets the look of the way it next looks down by while it looks along the table', () => {
    const along = seenViewOf(UNCHOSEN_SEAT_VIEW, ALONG);
    const following = settingSeenLook(UNCHOSEN_SEAT_VIEW, along, BARE);
    expect(seenViewOf(following, ALONG)).toMatchObject({ view: 'perspective', follows: true });
    expect(seenViewOf(following, DOWN)).toMatchObject({ view: 'flat', look: BARE });

    const laid = settingSeenLook(choosingWhereFlat(UNCHOSEN_SEAT_VIEW, 'tabletop', true), along, BARE);
    expect(seenViewOf(laid, DOWN)).toMatchObject({ view: 'tabletop', look: BARE });
    expect(lookFromAboveOf(laid, along)).toEqual(BARE);

    const pinned = settingSeenLook({ ...UNCHOSEN_SEAT_VIEW, chosen: 'perspective' }, along, BARE);
    expect(seenViewOf(pinned, DOWN)).toMatchObject({ view: 'perspective', follows: false });
    expect(pinned.fine.flat.look).toEqual(BARE);
  });

  it('gives a map of its own way to what is recommended once what was set of it is put back', () => {
    const own = settingSeenLook(UNCHOSEN_SEAT_VIEW, seenViewOf(UNCHOSEN_SEAT_VIEW, DOWN), BARE);
    expect(seenViewOf(forgettingFine(own, 'flat'), DOWN)).toEqual({ ...AS_DOWN, follows: true });

    const laid = choosingWhereFlat(UNCHOSEN_SEAT_VIEW, 'tabletop', true);
    expect(seenViewOf(forgettingFine(laid, 'tabletop'), DOWN)).toMatchObject({ view: 'tabletop' });
  });

  it('sets how the table is drawn without coming off what is recommended', () => {
    const set = settingFine(UNCHOSEN_SEAT_VIEW, 'flat', {}, { orthographicProjection: true });

    expect(seenViewOf(set, DOWN)).toEqual({ ...AS_DOWN, follows: true });
    expect(seatViewDisplay(set, 'flat', null).orthographicProjection).toBe(true);
  });

  it('looks down by its own choice and goes by the look a table says, along whichever it recommends', () => {
    let choice = choosingSeatView(UNCHOSEN_SEAT_VIEW, 'tabletop', seenViewOf(UNCHOSEN_SEAT_VIEW, ALONG));
    choice = settingFine(choice, 'tabletop', { look: BARE, followsLook: true });

    expect(seenViewOf(choice, { ...ALONG, advised: NORTH })).toMatchObject({ look: NORTH, lookFollows: true });
    expect(seenViewOf(choice, ALONG)).toMatchObject({ look: BARE, lookFollows: false });
    const seen = seenViewOf(choice, DOWN);
    expect(seenViewOf(settingSeenLook(choice, seen, { ...NORTH, bare: true }), DOWN)).toMatchObject({
      view: 'tabletop',
      look: { ...NORTH, bare: true },
      lookFollows: false,
    });
  });

  it('goes by the view recommended again as it did before it chose one, and by the whole of it once it asks to', () => {
    const own = settingSeenLook(UNCHOSEN_SEAT_VIEW, seenViewOf(UNCHOSEN_SEAT_VIEW, DOWN), BARE);
    for (const view of SEAT_VIEWS) {
      const chosen = choosingSeatView(own, view, seenViewOf(own, ALONG));
      expect(seenViewOf(chosen, DOWN)).toMatchObject({ view, follows: false });
      const back = followingView(chosen);
      expect(seenViewOf(back, DOWN), view).toMatchObject({ view: 'flat', look: BARE });
      expect(seenViewOf(back, ALONG), view).toMatchObject({ view: 'perspective', follows: true });
      expect(seenViewOf(followingRecommendation(back), DOWN)).toEqual({ ...AS_DOWN, follows: true });
    }
  });

  it('looks down only on the tables that recommend it, and on every one again', () => {
    const only = choosingWhereFlat(UNCHOSEN_SEAT_VIEW, 'tabletop', true);
    expect(seenViewOf(only, DOWN)).toMatchObject({ view: 'tabletop', follows: false });
    expect(seenViewOf(only, ALONG)).toMatchObject({ view: 'perspective', follows: true });

    expect(seenViewOf(choosingWhereFlat(only, 'tabletop', false), ALONG)).toMatchObject({ view: 'tabletop' });
  });

  it('comes back to each way as the seat left it', () => {
    let choice = choosingSeatView(UNCHOSEN_SEAT_VIEW, 'tabletop', seenViewOf(UNCHOSEN_SEAT_VIEW, ALONG));
    choice = settingFine(choice, 'tabletop', { look: BARE }, { multiAngleTickerEnabled: false });
    choice = choosingSeatView(choice, 'perspective', seenViewOf(choice, ALONG));
    expect(seenViewOf(choice, ALONG)).toMatchObject({ view: 'perspective', isometric: false });
    choice = choosingSeatView(choice, 'tabletop', seenViewOf(choice, ALONG));

    expect(seenViewOf(choice, ALONG).look).toEqual(BARE);
    expect(seatViewDisplay(choice, 'tabletop', null).multiAngleTickerEnabled).toBe(false);
    expect(seatViewDisplay(choice, 'tabletop', null).multiAngleEnabled).toBe(true);
    expect(seatViewDisplay(choice, 'flat', null)).toEqual(DEFAULT_TABLETOP_DISPLAY_SETTINGS);
  });

  it('takes back the way it saw the table before a recommendation changed it', () => {
    const before = seenViewOf(UNCHOSEN_SEAT_VIEW, ISOMETRIC_RECOMMENDATION);

    expect(seenViewOf(keepingSeenView(UNCHOSEN_SEAT_VIEW, before), DOWN)).toEqual({ ...before, follows: false });
  });

  it('puts one way back to what it comes with, and no other', () => {
    let choice = settingFine(UNCHOSEN_SEAT_VIEW, 'flat', { look: NORTH });
    choice = settingFine(choice, 'tabletop', { look: BARE }, { multiAngleEnabled: false });
    expect([hasFine(choice, 'perspective'), hasFine(choice, 'flat'), hasFine(choice, 'tabletop')]).toEqual([
      false,
      true,
      true,
    ]);

    const forgotten = forgettingFine(choice, 'tabletop');
    expect(hasFine(forgotten, 'tabletop')).toBe(false);
    expect(forgotten.fine.flat.look).toEqual(NORTH);
  });

  it('shows a table by its look from above only where it recommends looking so, and says it wherever it does', () => {
    const table = (mode2d: boolean, words: string) => ({ mode2d, getAttribute: () => words });

    expect(viewRecommendationOf(table(true, 'north'))).toEqual(DOWN);
    expect(viewRecommendationOf(table(true, ''))).toEqual({ ...DOWN, look: PLAIN_TOP_DOWN_LOOK, advised: null });
    expect(viewRecommendationOf(table(false, 'north'))).toEqual({ ...ALONG, advised: NORTH });
    expect(viewRecommendationOf(table(true, 'plain')).advised).toEqual(PLAIN_TOP_DOWN_LOOK);
  });

  it('answers with what a table still carries for whatever the seat has not set', () => {
    const table = { multiAngleEnabled: true, multiAngleTickerPixelsPerSecond: 100 };

    expect(seatViewDisplay(UNCHOSEN_SEAT_VIEW, 'flat', table)).toMatchObject(table);
    expect(seatViewDisplay(UNCHOSEN_SEAT_VIEW, 'tabletop', table)).toMatchObject({
      ...TABLETOP_MODE_SETTINGS,
      multiAngleTickerPixelsPerSecond: 100,
    });
  });

  it('measures a square alike whichever way the table is looked at', () => {
    const choice = settingFine(UNCHOSEN_SEAT_VIEW, 'tabletop', {}, { cellMm: 30 });

    expect(seatViewDisplay(choice, 'flat', { cellMm: 40 }).cellMm).toBe(30);
    expect(seatViewDisplay(choice, 'tabletop', { cellMm: 40 }).cellMm).toBe(30);
  });

  it('is read back as it was written, and as nothing chosen from what makes no sense', () => {
    let choice = settingFine(UNCHOSEN_SEAT_VIEW, 'flat', { look: NORTH }, { orthographicProjection: true });
    choice = { ...settingFine(choice, 'perspective', { isometric: true }), chosen: 'perspective' };

    expect(readSeatViewChoice(JSON.parse(JSON.stringify(writtenSeatViewChoice(choice))))).toEqual(choice);
    expect(readSeatViewChoice(null)).toEqual(UNCHOSEN_SEAT_VIEW);
    expect(readSeatViewChoice({ chosen: 'sideways', whereFlat: 'perspective', fine: 3 })).toEqual(UNCHOSEN_SEAT_VIEW);
  });
});

describe('a seat carried over from the settings its view was once spread over', () => {
  const NOTHING: ScatteredSeatView = { view: null, display: null, look: null, advice: null };
  const gathered = (kept: Partial<ScatteredSeatView>) => gatheredSeatView({ ...NOTHING, ...kept });
  const shown = (kept: Partial<ScatteredSeatView>, recommendation: ViewRecommendation) => {
    const choice = gathered(kept);
    const seen = seenViewOf(choice, recommendation);
    return { ...seen, display: seatViewDisplay(choice, seen.view, null) };
  };
  const PRESET = { ...TABLETOP_MODE_SETTINGS };

  it('starts by what each table recommends where nothing was kept', () => {
    expect(gathered({})).toEqual(UNCHOSEN_SEAT_VIEW);
  });

  it.each([
    ['perspective', 'perspective', false],
    ['isometric', 'perspective', true],
    ['flat', 'flat', false],
  ] as const)('goes on looking by %s on every table', (view, now, isometric) => {
    for (const recommendation of [ALONG, DOWN]) {
      expect(shown({ view }, recommendation)).toMatchObject({ view: now, isometric, follows: false });
    }
  });

  it('is a screen laid on a table where it was set up for readers around it, with just what was switched on', () => {
    expect(shown({ view: 'flat', display: PRESET }, ALONG)).toMatchObject({ view: 'tabletop', display: PRESET });

    const ticker = shown({ view: 'flat', display: { multiAngleTickerEnabled: true, cellMm: 30 } }, ALONG);
    expect(ticker.view).toBe('tabletop');
    expect(ticker.display).toEqual({
      ...DEFAULT_TABLETOP_DISPLAY_SETTINGS,
      multiAngleTickerEnabled: true,
      cellMm: 30,
    });
  });

  it('stays along the table where it looked so, the tabletop kept for when it is chosen', () => {
    const kept = { view: 'perspective', display: { ...PRESET, multiAngleFontScale: 'large' } };

    expect(shown(kept, DOWN)).toMatchObject({ view: 'perspective', display: { panelRotationEnabled: true } });
    expect(seatViewDisplay(gathered(kept), 'tabletop', null)).toMatchObject({
      ...PRESET,
      multiAngleFontScale: 'large',
    });
    expect(seatViewDisplay(gathered(kept), 'flat', null)).toEqual(DEFAULT_TABLETOP_DISPLAY_SETTINGS);
  });

  it('is a map with its own look where nothing was meant for readers around it', () => {
    const kept = { view: 'flat', look: 'north bare', display: { orthographicProjection: true } };

    expect(shown(kept, ALONG)).toMatchObject({
      view: 'flat',
      look: { northUp: true, bare: true, labelsBelow: false },
      display: { ...DEFAULT_TABLETOP_DISPLAY_SETTINGS, orthographicProjection: true },
    });
    expect(seatViewDisplay(gathered(kept), 'tabletop', null)).toMatchObject(PRESET);
  });

  it('holds off what it had switched off over a table that still carries it', () => {
    const choice = gathered({ view: 'flat', display: { multiAngleEnabled: false } });

    expect(seatViewDisplay(choice, 'flat', { multiAngleEnabled: true }).multiAngleEnabled).toBe(false);
  });

  it('goes on by the table, but by its own look or none of the advice where it had asked for that', () => {
    const own = { view: 'auto', look: 'bare', advice: 'ask' };
    expect(shown(own, ALONG)).toMatchObject({ view: 'perspective', follows: true });
    expect(shown(own, DOWN)).toMatchObject({ view: 'flat', look: BARE, follows: false });

    expect(shown({ view: 'auto', advice: 'never' }, DOWN)).toMatchObject({ look: PLAIN_TOP_DOWN_LOOK, follows: false });
    const always = { view: 'auto', look: 'bare', advice: 'always' };
    expect(shown(always, DOWN)).toMatchObject({ look: NORTH, lookFollows: true });
    expect(shown(always, { ...DOWN, look: PLAIN_TOP_DOWN_LOOK, advised: null })).toMatchObject({ look: BARE });
    expect(shown({ view: 'auto' }, DOWN)).toMatchObject({ look: NORTH, follows: true });
    expect(shown({ view: 'auto', display: PRESET }, DOWN)).toMatchObject({ view: 'tabletop', display: PRESET });
    expect(shown({ view: 'auto', display: PRESET }, ALONG)).toMatchObject({ view: 'perspective', follows: true });
  });

  it('goes by every recommendation again once it asks to', () => {
    const choice = followingRecommendation(gathered({ view: 'auto', look: 'bare' }));

    expect(seenViewOf(choice, DOWN)).toEqual({ ...AS_DOWN, follows: true });
  });
});

/**
 * What a seat could be shown before its view was gathered into one choice, held against what it can be now:
 * four views, its own look or the one a table advises, and a screen set up for one reader or for four sides.
 */
describe('everything a seat could be shown before its view was gathered into one', () => {
  interface Before {
    readonly view: 'auto' | 'perspective' | 'isometric' | 'flat';
    readonly advice: 'never' | 'always';
    readonly look: TopDownLook;
    readonly display: TabletopDisplayOwn;
  }

  const VIEWS = ['auto', 'perspective', 'isometric', 'flat'] as const;
  const DISPLAYS: readonly TabletopDisplayOwn[] = [
    {},
    { panelRotationEnabled: true },
    { orthographicProjection: true, panelRotationEnabled: true },
    { multiAngleTickerEnabled: true },
    { cutInMultiDirectionMode: 'vertical', tabletopMenuStyle: 'four-way', cellMm: 30 },
    { ...TABLETOP_MODE_SETTINGS },
    { ...TABLETOP_MODE_SETTINGS, multiAngleFontScale: 'large', multiAngleEnabled: false },
  ];
  const STATES: readonly Before[] = VIEWS.flatMap((view) =>
    (['never', 'always'] as const).flatMap((advice) =>
      [PLAIN_TOP_DOWN_LOOK, BARE].flatMap((look) => DISPLAYS.map((display) => ({ view, advice, look, display })))
    )
  );
  const TABLES = [false, true].flatMap((mode2d) =>
    ['', 'plain', 'north'].map((words) => viewRecommendationOf({ mode2d, getAttribute: () => words }))
  );

  /** What such a seat was shown of a table: from above only what is drawn there, along it only what is there. */
  function shownBefore({ view, advice, look, display }: Before, table: ViewRecommendation) {
    const down = view === 'auto' ? table.view === 'flat' : view === 'flat';
    const all = { ...DEFAULT_TABLETOP_DISPLAY_SETTINGS, ...display };
    return down
      ? { down, isometric: false, look: (advice === 'always' ? table.advised : null) ?? look, display: all }
      : { down, isometric: view === 'isometric', look: PLAIN_TOP_DOWN_LOOK, display: all.panelRotationEnabled };
  }

  function shownNow(choice: SeatViewChoice, table: ViewRecommendation) {
    const { view, isometric, look } = seenViewOf(choice, table);
    const all = seatViewDisplay(choice, view, null);
    const down = view !== 'perspective';
    return { down, isometric, look, display: down ? all : all.panelRotationEnabled };
  }

  /** The seat as it comes to be by what the window of its view offers, each step one press or one setting. */
  function chosenNow({ view, advice, look, display }: Before): SeatViewChoice {
    const { panelRotationEnabled } = { ...DEFAULT_TABLETOP_DISPLAY_SETTINGS, ...display };
    let choice = settingFine(
      UNCHOSEN_SEAT_VIEW,
      'perspective',
      { isometric: view === 'isometric' },
      { panelRotationEnabled }
    );
    const seen = seenViewOf(choice, ALONG);
    if (view === 'perspective' || view === 'isometric')
      return choosingSeatView(choice, 'perspective', { ...seen, follows: false });
    choice = choosingSeatView(choice, 'tabletop', seen);
    choice = settingSeenLook(choice, seenViewOf(choice, ALONG), look);
    choice = settingFine(
      choice,
      'tabletop',
      { followsLook: advice === 'always' },
      { ...DEFAULT_TABLETOP_DISPLAY_SETTINGS, ...display }
    );
    return view === 'auto' ? choosingWhereFlat(choice, 'tabletop', true) : choice;
  }

  it('can still be had from the window of its view, on every table', () => {
    for (const state of STATES) {
      const choice = chosenNow(state);
      for (const table of TABLES) {
        expect(shownNow(choice, table), JSON.stringify({ state, table })).toEqual(shownBefore(state, table));
      }
    }
  });

  it('is what the seat goes on being shown as it is carried over', () => {
    for (const state of STATES) {
      const choice = gatheredSeatView({ ...state, look: wordsOfTopDownLook(state.look) });
      for (const table of TABLES) {
        expect(shownNow(choice, table), JSON.stringify({ state, table })).toEqual(shownBefore(state, table));
      }
    }
  });
});
