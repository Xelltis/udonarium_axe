import { statusAilmentKindOf } from '@axe/domain/character/buff-kind';
import {
  decodeStatusAilment,
  encodeStatusAilment,
  findStatusAilment,
  formatStatusAilments,
  impliedBuffTiming,
  isStatusAilmentName,
  isStatusAilmentWritable,
  newStatusAilment,
  parseStatusAilments,
  StatusAilment,
  withRounds,
} from '@axe/domain/character/status-ailment';

function ailment(overrides: Partial<StatusAilment> = {}): StatusAilment {
  return { ...newStatusAilment('毒'), ...overrides };
}

describe('encodeStatusAilment()', () => {
  it('writes a plain state as its name alone', () => {
    expect(encodeStatusAilment(ailment())).toBe('毒');
  });

  it('writes down only what was asked for', () => {
    expect(encodeStatusAilment(ailment({ color: 'green', icon: '☠' }))).toBe('毒 color:green icon:☠');
  });

  it('says nothing about a moment that follows from the rounds', () => {
    expect(encodeStatusAilment(ailment({ rounds: 3, timing: 'roundEnd' }))).toBe('毒 rounds:3');
    expect(encodeStatusAilment(ailment({ rounds: 0, timing: 'none' }))).toBe('毒');
  });

  it('says so about one that does not', () => {
    expect(encodeStatusAilment(ailment({ rounds: 3, timing: 'turnStart' }))).toBe('毒 rounds:3 timing:turnStart');
  });

  it('leaves the effect last, since it is the one that may hold spaces', () => {
    expect(encodeStatusAilment(ailment({ effect: '毎ラウンド HP-1', icon: '☠' }))).toBe(
      '毒 icon:☠ effect:毎ラウンド HP-1'
    );
  });

  it('writes nothing for a state with no name', () => {
    expect(encodeStatusAilment(ailment({ name: '  ' }))).toBe('');
  });
});

describe('decodeStatusAilment()', () => {
  it('reads back what was written', () => {
    const written = ailment({ color: 'red', icon: '☠', rounds: 3, timing: 'turnEnd', effect: '攻-1 命中-1' });

    expect(decodeStatusAilment(encodeStatusAilment(written))).toEqual(written);
  });

  it('takes a name alone as a state held until it is cleared', () => {
    expect(decodeStatusAilment('麻痺')).toEqual(newStatusAilment('麻痺'));
  });

  it('takes rounds alone as a state that runs out with them', () => {
    expect(decodeStatusAilment('加護 rounds:2')).toMatchObject({ rounds: 2, timing: 'roundEnd' });
  });

  it('reads the tokens in whatever order they were put', () => {
    expect(decodeStatusAilment('毒 rounds:2 color:green')).toMatchObject({ rounds: 2, color: 'green' });
  });

  it('passes over a token it has never heard of', () => {
    const read = decodeStatusAilment('毒 sparkle:on color:green');

    expect(read).toMatchObject({ name: '毒', color: 'green' });
  });

  it('passes over a moment and a count it cannot make sense of', () => {
    expect(decodeStatusAilment('毒 timing:いつか rounds:-3')).toMatchObject({ rounds: 0, timing: 'none' });
  });

  it('says nothing for a line with no name', () => {
    expect(decodeStatusAilment('')).toBeNull();
    expect(decodeStatusAilment('   ')).toBeNull();
    expect(decodeStatusAilment('color:red')).toBeNull();
  });
});

describe('parseStatusAilments()', () => {
  it('reads one to a line and skips the blank ones', () => {
    const list = parseStatusAilments('毒 rounds:3\n\n麻痺\n');

    expect(list.map((entry) => entry.name)).toEqual(['毒', '麻痺']);
  });

  it('keeps the first of a name, since two would be two of a column', () => {
    const list = parseStatusAilments('毒 color:green\n毒 color:red');

    expect(list).toHaveLength(1);
    expect(list[0].color).toBe('green');
  });

  it('comes back from what it wrote', () => {
    const list = [ailment({ rounds: 3 }), ailment({ name: '麻痺', icon: '⚡' })];

    expect(parseStatusAilments(formatStatusAilments(list))).toEqual(list);
  });

  it('reads nothing out of nothing', () => {
    expect(parseStatusAilments('')).toEqual([]);
  });
});

describe('impliedBuffTiming()', () => {
  it('holds a state with no rounds until it is cleared', () => {
    expect(impliedBuffTiming(0)).toBe('none');
    expect(impliedBuffTiming(3)).toBe('roundEnd');
  });
});

describe('withRounds()', () => {
  it('starts counting a held state down once it is given rounds', () => {
    expect(withRounds(ailment(), 3)).toMatchObject({ rounds: 3, timing: 'roundEnd' });
  });

  it('holds one whose rounds are taken away', () => {
    expect(withRounds(ailment({ rounds: 3, timing: 'roundEnd' }), 0)).toMatchObject({ rounds: 0, timing: 'none' });
  });

  it('leaves a moment somebody picked where they put it', () => {
    expect(withRounds(ailment({ rounds: 3, timing: 'turnStart' }), 5)).toMatchObject({
      rounds: 5,
      timing: 'turnStart',
    });
  });

  it('takes nothing below none', () => {
    expect(withRounds(ailment(), -2).rounds).toBe(0);
    expect(withRounds(ailment(), Number.NaN).rounds).toBe(0);
  });
});

describe('findStatusAilment()', () => {
  it('finds one by the name a column would ask for', () => {
    const list = parseStatusAilments('毒\n麻痺');

    expect(findStatusAilment(list, '麻痺')?.name).toBe('麻痺');
    expect(findStatusAilment(list, 'HP')).toBeNull();
  });
});

describe('a state that moves what the sheet says', () => {
  it('writes the status it moves, how and how far', () => {
    const line = encodeStatusAilment({ ...newStatusAilment('拘束'), stat: '移動', op: '=', amount: '0' });

    expect(line).toContain('stat:移動');
    expect(line).toContain('op:=');
    expect(line).toContain('amount:0');
  });

  it('writes nothing of it for a state that moves nothing', () => {
    expect(encodeStatusAilment(newStatusAilment('毒'))).toBe('毒');
  });

  it('reads back exactly what it wrote', () => {
    const held = { ...newStatusAilment('拘束'), stat: '移動', op: '=', amount: '0' };

    expect(decodeStatusAilment(encodeStatusAilment(held))).toMatchObject({ stat: '移動', op: '=', amount: '0' });
  });

  it('keeps the effect readable beside it, spaces and all', () => {
    const held = { ...newStatusAilment('拘束'), stat: '移動', op: '=', amount: '0', effect: '動けない うえ 不利' };

    const read = decodeStatusAilment(encodeStatusAilment(held))!;

    expect(read.effect).toBe('動けない うえ 不利');
    expect(read.stat).toBe('移動');
  });

  it('takes only the first word of a status, since the fields are told apart by spaces', () => {
    const held = { ...newStatusAilment('拘束'), stat: '移動 力', op: '=', amount: '0' };

    expect(decodeStatusAilment(encodeStatusAilment(held))!.stat).toBe('移動');
  });

  it('reads a state written before any of this as moving nothing', () => {
    expect(decodeStatusAilment('毒 color:green rounds:3')).toMatchObject({ stat: '', op: '', amount: '' });
  });
});

describe('a name and the fields that must read back as written', () => {
  it('takes a name of one word with no colon, and no other', () => {
    expect(['毒', 'poison', ':HP'].map(isStatusAilmentName)).toEqual([true, true, false]);
    expect(['毒:強', '行動 不能', ''].map(isStatusAilmentName)).toEqual([false, false, false]);
  });

  it('writes and reads nothing of a state whose name it would not read back', () => {
    expect(encodeStatusAilment(ailment({ name: '毒:強' }))).toBe('');
    expect(encodeStatusAilment(ailment({ name: '行動 不能' }))).toBe('');
    expect(decodeStatusAilment('毒:強 rounds:3')).toBeNull();
  });

  it('lets only the effect hold a space', () => {
    expect(isStatusAilmentWritable(ailment({ icon: '☠', stat: ':HP', effect: '毎ラウンド HP-1' }))).toBe(true);
    for (const field of ['color', 'icon', 'stat', 'op', 'amount'] as const) {
      expect(isStatusAilmentWritable(ailment({ [field]: 'a b' }))).toBe(false);
    }
  });
});

describe('the kind a state is registered as, written down and read back', () => {
  /** The prefixes every released version before the kind reads a field of a state by. */
  const FIELDS_READ_BEFORE_THE_KIND = ['color:', 'icon:', 'rounds:', 'timing:', 'stat:', 'op:', 'amount:', 'effect:'];
  const blessing = (): StatusAilment => ({
    ...newStatusAilment('加護'),
    rounds: 3,
    timing: 'roundEnd',
    stat: '防御',
    op: '+',
    amount: '2',
    effect: '守りが 固くなる',
    kind: 'buff',
  });
  const asDebuff = (state: StatusAilment): StatusAilment => {
    const { kind: _kind, ...hinders } = state;
    return hinders;
  };

  it('writes a mark for a state registered as a buff, and reads it back', () => {
    const line = encodeStatusAilment(blessing());

    expect(line).toBe('加護 rounds:3 stat:防御 op:+ amount:2 kind:buff effect:守りが 固くなる');
    expect(decodeStatusAilment(line)).toEqual(blessing());
    expect(statusAilmentKindOf(decodeStatusAilment(line)!)).toBe('buff');
  });

  it('writes a debuff exactly as before there was a kind, not a letter more', () => {
    expect(encodeStatusAilment(asDebuff(blessing()))).toBe(
      '加護 rounds:3 stat:防御 op:+ amount:2 effect:守りが 固くなる'
    );
    expect(encodeStatusAilment(withRounds({ ...newStatusAilment('毒'), color: 'green' }, 3))).toBe(
      '毒 color:green rounds:3'
    );
  });

  it('reads a state written before there was a kind as a debuff (old saves, route 1)', () => {
    for (const line of ['毒', '毒 color:green rounds:3', '拘束 stat:移動 op:= amount:0 effect:動けない']) {
      const read = decodeStatusAilment(line)!;

      expect(read, line).not.toHaveProperty('kind');
      expect(statusAilmentKindOf(read), line).toBe('debuff');
    }
  });

  it('leaves a buff readable to an older version, which passes the mark over as a word unheard of and reads the same state as a debuff (route 2)', () => {
    const line = encodeStatusAilment(blessing());
    const words = line.split(' ');
    const mark = words.indexOf('kind:buff');

    expect(mark).toBeGreaterThan(0);
    expect(mark).toBeLessThan(words.findIndex((word) => word.startsWith('effect:')));
    expect(FIELDS_READ_BEFORE_THE_KIND.some((prefix) => 'kind:buff'.startsWith(prefix))).toBe(false);
    expect(words.filter((word) => word !== 'kind:buff').join(' ')).toBe(encodeStatusAilment(asDebuff(blessing())));
    const readUnheard = decodeStatusAilment(line.replace('kind:buff', 'unheard:buff'))!;
    expect(readUnheard).toEqual(asDebuff(blessing()));
    expect(statusAilmentKindOf(readUnheard)).toBe('debuff');
  });

  it.each(['kind:', 'kind:debuff', 'kind:BUFF', 'kind:バフ', 'kind:curse', 'kind:buffs'])(
    'reads the mark "%s" as a debuff (route 3)',
    (mark) => {
      const read = decodeStatusAilment(`加護 rounds:3 ${mark} effect:守り`)!;

      expect(read).toMatchObject({ rounds: 3, effect: '守り' });
      expect(read).not.toHaveProperty('kind');
      expect(statusAilmentKindOf(read)).toBe('debuff');
    }
  );

  it('keeps the kind of each state through a list written and read back', () => {
    const list = [blessing(), withRounds(newStatusAilment('毒'), 3)];

    expect(parseStatusAilments(formatStatusAilments(list)).map(statusAilmentKindOf)).toEqual(['buff', 'debuff']);
  });
});

describe('the look a state shows on a picture, written down and read back', () => {
  /** The prefixes every released version before the look reads a field of a state by. */
  const FIELDS_READ_BEFORE_THE_LOOK = [
    'color:',
    'icon:',
    'rounds:',
    'timing:',
    'stat:',
    'op:',
    'amount:',
    'kind:',
    'effect:',
  ];
  const BURNING = 'color:tint/orange glow:orange motion:tremble';
  const burning = (): StatusAilment => ({
    ...withRounds(newStatusAilment('燃焼'), 2),
    color: 'orange',
    effect: '手番終了に HP-4',
    look: BURNING,
  });
  const lookless = (state: StatusAilment): StatusAilment => {
    const { look: _look, ...rest } = state;
    return rest;
  };

  it('writes the look as one word, its effects parted by commas, before the effect, and reads it back', () => {
    const line = encodeStatusAilment(burning());

    expect(line).toBe(
      '燃焼 color:orange rounds:2 look:color:tint/orange,glow:orange,motion:tremble effect:手番終了に HP-4'
    );
    expect(decodeStatusAilment(line)).toEqual(burning());
  });

  it('writes each family once, in its order, whatever order the look was given in', () => {
    const line = encodeStatusAilment({ ...newStatusAilment('燃焼'), look: ' motion:tremble  color:tint/orange ' });

    expect(line).toBe('燃焼 look:color:tint/orange,motion:tremble');
  });

  it('writes a state with no look exactly as before there was one, not a letter more', () => {
    for (const look of [undefined, '', '  ', 'color:rainbow']) {
      expect(encodeStatusAilment({ ...burning(), look }), `${look}`).toBe(encodeStatusAilment(lookless(burning())));
    }
  });

  it('keeps the words of a family a later version knows', () => {
    const line = encodeStatusAilment({ ...newStatusAilment('燃焼'), look: `${BURNING} aura:spin` });

    expect(line).toBe('燃焼 look:color:tint/orange,glow:orange,motion:tremble,aura:spin');
    expect(decodeStatusAilment(line)!.look).toBe(`${BURNING} aura:spin`);
  });

  it('reads a state written before there was a look as having none (old saves, route 1)', () => {
    for (const line of [
      '毒',
      '毒 color:green rounds:3',
      '加護 rounds:3 kind:buff effect:守り',
      '燃焼 look: effect:熱い',
    ]) {
      expect(decodeStatusAilment(line), line).not.toHaveProperty('look');
    }
  });

  it('leaves a state with a look readable to an older version, which passes the look over as a word unheard of (route 2)', () => {
    const line = encodeStatusAilment(burning());
    const words = line.split(' ');
    const look = words.findIndex((word) => word.startsWith('look:'));

    expect(look).toBeGreaterThan(0);
    expect(look).toBeLessThan(words.findIndex((word) => word.startsWith('effect:')));
    expect(FIELDS_READ_BEFORE_THE_LOOK.some((prefix) => words[look].startsWith(prefix))).toBe(false);
    expect(words.filter((_, at) => at !== look).join(' ')).toBe(encodeStatusAilment(lookless(burning())));
    expect(decodeStatusAilment(line.replace('look:', 'unheard:'))).toEqual(lookless(burning()));
  });

  it('keeps the look of each state through a list written and read back', () => {
    const list = [burning(), newStatusAilment('毒'), { ...newStatusAilment('魅了'), look: 'glow:pink motion:pulse' }];

    expect(parseStatusAilments(formatStatusAilments(list)).map((state) => state.look ?? '')).toEqual([
      BURNING,
      '',
      'glow:pink motion:pulse',
    ]);
  });
});
