import {
  defaultSwitchDefinition,
  encodeSwitchDefinition,
  mapSwitchActions,
  MAX_SWITCH_ACTIONS,
  newSwitchAction,
  parseSwitchDefinition,
  SwitchAction,
  switchActionsOf,
  SwitchDefinition,
  SwitchMoment,
  switchNeedsSteps,
} from '@axe/domain/tabletop/board-switch/switch-definition';
import {
  isSwitchHeardWritten,
  listsHeardFor,
  MAX_SWITCH_WORD_LENGTH,
  MAX_SWITCH_WORDS,
  newSwitchWord,
  noSwitchHeard,
  repeatsEarlierWord,
  SwitchHeard,
  withPastedWords,
} from '@axe/domain/tabletop/board-switch/switch-heard';

function say(text: string): SwitchAction {
  return { ...newSwitchAction('say'), text };
}

const TELLS_ONE_FROM_ANOTHER: SwitchHeard = {
  from: 'dice',
  tab: 'main-tab',
  words: [
    { text: ' → 防弾盾', match: 'end', actions: [say('盾だ')], extra: {} },
    { text: '決定表(*)', match: 'inside', actions: [], extra: { newer: 1 } },
  ],
  extra: { newerBeside: true },
};

function listener(when: SwitchMoment[], change: Partial<SwitchDefinition> = {}): SwitchDefinition {
  return {
    ...defaultSwitchDefinition(),
    label: '棚',
    actions: [say('いつもの')],
    when,
    heard: TELLS_ONE_FROM_ANOTHER,
    ...change,
  };
}

/** The moments a version without lines to listen for knows. */
const OLDER_MOMENTS = ['press', 'stop', 'enter', 'adjacent'];

/** What a version that knows no lines to listen for reads a switch as doing as it is pressed. */
function doneByAnOlderVersion(stored: string): unknown[] {
  const held = JSON.parse(stored) as Record<string, unknown>;
  return (Array.isArray(held['steps']) ? held['steps'] : held['actions']) as unknown[];
}

/**
 * What a version that knows no lines to listen for writes back, as one reading a room in does to every
 * switch: whatever it does not know as it came, the moments it knows alone, and no steps where it finds
 * nothing that needs them.
 */
function writtenBackByAnOlderVersion(stored: string): string {
  const { steps, offSteps, when, flow, requires, refusal, actions, ...rest } = JSON.parse(stored) as Record<
    string,
    unknown
  >;
  const moments = OLDER_MOMENTS.filter((moment) => ((when as string[] | undefined) ?? []).includes(moment));
  const known = moments.length > 0 ? moments : ['press'];
  const does = steps ?? actions;
  const plain = known.length === 1 && known[0] === 'press' && (flow ?? 'same') === 'same';
  if (plain && (offSteps as unknown[] | undefined)?.length !== 1) return JSON.stringify({ ...rest, actions: does });
  return JSON.stringify({ ...rest, actions: [], steps: does, offSteps, when: known, flow, requires, refusal });
}

describe('what a switch listens for, as it is stored', () => {
  it('brings back everything a switch that is pressed and listens holds', () => {
    const written = listener(['press', 'heard']);
    const stored = encodeSwitchDefinition(written);

    expect(switchNeedsSteps(written)).toBe(true);
    expect(JSON.parse(stored)).toMatchObject({
      v: 1,
      actions: [],
      when: ['press', 'heard'],
      heard: {
        from: 'dice',
        tab: 'main-tab',
        words: [
          { text: ' → 防弾盾', match: 'end', do: [{ kind: 'say', text: '盾だ' }] },
          { text: '決定表(*)', match: 'inside', do: [], newer: 1 },
        ],
      },
    });
    expect(parseSwitchDefinition(stored)).toEqual(written);
  });

  it('keeps what a switch that only listens does out of reach of an older version, both ways it goes', () => {
    const written = listener(['heard'], { flow: 'toggle', offActions: [say('消えた')] });
    const stored = encodeSwitchDefinition(written);
    const held = JSON.parse(stored) as Record<string, Record<string, unknown>>;

    expect(doneByAnOlderVersion(stored)).toEqual([]);
    expect([held['actions'], held['steps'], held['offSteps']]).toEqual([[], [], []]);
    expect(held['heard']['steps']).toMatchObject([{ kind: 'say', text: 'いつもの' }]);
    expect(held['heard']['offSteps']).toMatchObject([{ kind: 'say', text: '消えた' }]);
    expect(parseSwitchDefinition(stored)).toEqual(written);
  });

  it('listens again as it did after an older version has written the switch back', () => {
    const lots: SwitchDefinition[] = [
      listener(['heard']),
      listener(['heard'], { flow: 'toggle', offActions: [say('消えた')] }),
      listener(['press', 'heard']),
      listener(['press', 'stop', 'heard']),
    ];
    for (const written of lots) {
      const back = writtenBackByAnOlderVersion(encodeSwitchDefinition(written));
      expect(parseSwitchDefinition(back), written.when.join()).toEqual(written);
    }
  });

  it('does as it is pressed what an older version gave a switch that only listened to do', () => {
    const held = JSON.parse(encodeSwitchDefinition(listener(['heard']))) as Record<string, unknown>;
    const given = JSON.stringify({ ...held, steps: [{ kind: 'say', delayMs: 0, text: '足した' }], when: ['press'] });

    const read = parseSwitchDefinition(given);

    expect(read.when).toEqual(['press', 'heard']);
    expect(read.actions).toMatchObject([{ kind: 'say', text: '足した' }]);
  });

  it('keeps the words of a switch told to stop listening, without listening or changing what is pressed', () => {
    const written = listener(['press']);
    const stored = encodeSwitchDefinition(written);
    const held = JSON.parse(stored) as Record<string, unknown>;

    expect(switchNeedsSteps(written)).toBe(false);
    expect(held['heard']).toMatchObject({ off: true });
    expect(doneByAnOlderVersion(stored)).toMatchObject([{ kind: 'say', text: 'いつもの' }]);
    expect(parseSwitchDefinition(stored)).toEqual(written);
    expect(parseSwitchDefinition(writtenBackByAnOlderVersion(stored))).toEqual(written);
  });

  it('writes nothing of it for a switch that never listened', () => {
    expect(JSON.parse(encodeSwitchDefinition(defaultSwitchDefinition()))).not.toHaveProperty('heard');
    expect(isSwitchHeardWritten(noSwitchHeard())).toBe(false);
  });

  it('reads whatever it can of what is not as it should be', () => {
    const read = parseSwitchDefinition(
      JSON.stringify({
        when: ['heard'],
        heard: { from: 'whales', tab: 3, words: ['x', { text: 5, match: 'near' }, { text: '鍵', do: 'nothing' }] },
      })
    );

    expect(read.when).toEqual(['heard']);
    expect(read.heard).toEqual({
      from: 'any',
      tab: '',
      words: [
        { text: '', match: 'inside', actions: [], extra: {} },
        { text: '鍵', match: 'inside', actions: [], extra: {} },
      ],
      extra: {},
    });
    expect(parseSwitchDefinition(JSON.stringify({ when: ['heard'], heard: 'no' })).heard).toEqual(noSwitchHeard());
  });

  it('holds no more words than it may, nor longer ones, nor more actions than a switch may do in all', () => {
    const words = Array.from({ length: MAX_SWITCH_WORDS + 5 }, (_, at) => ({
      ...newSwitchWord(`語${at}`),
      actions: Array.from({ length: 4 }, () => say(`語${at}`)),
    }));
    const long = { ...newSwitchWord(), text: 'あ'.repeat(MAX_SWITCH_WORD_LENGTH + 9) };
    const written = listener(['heard'], { heard: { ...noSwitchHeard(), words: [long, ...words] } });

    const read = parseSwitchDefinition(encodeSwitchDefinition(written));

    expect(read.heard.words).toHaveLength(MAX_SWITCH_WORDS);
    expect(read.heard.words[0].text).toHaveLength(MAX_SWITCH_WORD_LENGTH);
    expect(switchActionsOf(read)).toHaveLength(MAX_SWITCH_ACTIONS);
  });

  it('counts and changes the actions of the words along with the rest of what the switch does', () => {
    const written = listener(['press', 'heard'], { offActions: [say('消えた')] });
    const texts = (definition: SwitchDefinition) =>
      switchActionsOf(definition).map((action) => (action.kind === 'say' ? action.text : ''));

    expect(texts(written)).toEqual(['いつもの', '消えた', '盾だ']);
    expect(
      texts(mapSwitchActions(written, (action) => (action.kind === 'say' ? { ...action, text: '同じ' } : action)))
    ).toEqual(['同じ', '同じ', '同じ']);
  });
});

describe('what a switch does for the words a line was heard as', () => {
  const usual = [say('いつもの')];
  const own = [say('盾だ')];

  it('does what each word does on its own, and what it does as it is pressed once for all the others', () => {
    const plain = [newSwitchWord('鍵'), newSwitchWord('扉')];
    const told = { ...newSwitchWord('盾'), actions: own };

    expect(listsHeardFor([plain[0], told, plain[1]], usual)).toEqual([usual, own]);
    expect(listsHeardFor([told, ...plain], usual)).toEqual([own, usual]);
    expect(listsHeardFor([told], usual)).toEqual([own]);
    expect(listsHeardFor([], usual)).toEqual([]);
  });
});

describe('the words put in for a switch to listen for', () => {
  it('puts in a word for each line pasted, as written, leaving out blank lines, up to as many as it may hold', () => {
    const had = [newSwitchWord('鍵')];

    expect(withPastedWords(had, ' → 防弾盾\r\n\n 　\n → 閃光手榴弾 ').map((word) => word.text)).toEqual([
      '鍵',
      ' → 防弾盾',
      ' → 閃光手榴弾 ',
    ]);
    const table = Array.from({ length: 40 }, (_, at) => `${at}`).join('\n');
    expect(withPastedWords(had, table)).toHaveLength(MAX_SWITCH_WORDS);
  });

  it('puts words pasted on a row after it, or in its stead where it is blank, losing none that follow', () => {
    const had = ['鍵', '', '扉'].map((text) => newSwitchWord(text));
    const texts = (at: number, pasted: string) => withPastedWords(had, pasted, at).map((word) => word.text);

    expect(texts(0, '盾\n剣')).toEqual(['鍵', '盾', '剣', '', '扉']);
    expect(texts(1, '盾\n剣')).toEqual(['鍵', '盾', '剣', '扉']);
    expect(texts(1, Array(40).fill('盾').join('\n'))).toHaveLength(MAX_SWITCH_WORDS);
    expect(texts(1, Array(40).fill('盾').join('\n')).at(-1)).toBe('扉');
  });

  it('tells a word written like one before it, but no blank one', () => {
    const words = ['鍵', '扉', '鍵', '', ''].map((text) => newSwitchWord(text));

    expect(words.map((_, at) => repeatsEarlierWord(words, at))).toEqual([false, false, true, false, false]);
  });
});
