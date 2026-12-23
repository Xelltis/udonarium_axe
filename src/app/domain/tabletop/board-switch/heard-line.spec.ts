import { ChatMessage, ChatMessageContext } from '@axe/domain/chat/chat-message';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { heardLineOf, wordsHeardIn } from '@axe/domain/tabletop/board-switch/heard-line';
import { newSwitchWord, noSwitchHeard, SwitchHeard } from '@axe/domain/tabletop/board-switch/switch-heard';

describe('a line as the switches listening hear it', () => {
  const made: ChatTab[] = [];

  afterEach(() => {
    for (const tab of made.splice(0)) tab.destroy();
  });

  function tab(change: Partial<Pick<ChatTab, 'plCanView' | 'guestCanView'>> = {}): ChatTab {
    const each = new ChatTab();
    each.initialize();
    Object.assign(each, change);
    made.push(each);
    return each;
  }

  function line(context: ChatMessageContext, on = tab()): ChatMessage {
    return on.addMessage({ from: 'pl-user', name: '勇者', timestamp: 1000, ...context });
  }

  const ANSWER = { from: 'System-BCDice', originFrom: 'pl-user', tag: 'DiceBot system' };

  it('hears what is said, a roll and its answer, and what a switch says in the voice of the room', () => {
    const on = tab({ guestCanView: false });
    const rolls = line({ text: '1d100 狙う', senderRole: 'pl' }, on);

    expect(heardLineOf(rolls, null)).toEqual({
      text: '1d100 狙う',
      tab: on.identifier,
      dice: false,
      master: false,
    });
    expect(heardLineOf(line({ ...ANSWER, text: '(1D100) → 防弾盾' }, on), rolls)).toMatchObject({
      text: '(1D100) → 防弾盾',
      dice: true,
      master: false,
    });
    expect(heardLineOf(line({ from: undefined, tag: 'system-message', mastersWords: '1', text: '扉' }), null)).toEqual(
      expect.objectContaining({ text: '扉', master: true })
    );
  });

  it('hears nothing said to some alone, kept back, deleted, or in a tab the players may not read', () => {
    const secretRoll = line({ text: 'S1d100', tag: 'DiceBot secret' });
    const deleted = line({ text: '鍵' });
    deleted.pseudoDelete(1);

    expect(heardLineOf(line({ text: '鍵', to: 'gm-user' }), null)).toBeNull();
    expect(heardLineOf(secretRoll, null)).toBeNull();
    expect(heardLineOf(line({ ...ANSWER, tag: 'DiceBot system secret', text: '→ 鍵' }), line({}))).toBeNull();
    expect(heardLineOf(line({ ...ANSWER, text: '→ 鍵' }), secretRoll)).toBeNull();
    expect(heardLineOf(line({ ...ANSWER, text: '→ 鍵' }), line({ to: 'gm-user' }))).toBeNull();
    expect(heardLineOf(deleted, null)).toBeNull();
    expect(heardLineOf(line({ text: '鍵' }, tab({ plCanView: false })), null)).toBeNull();
  });

  it('hears no notice of the tool, nor a line in no tab', () => {
    const loose = new ChatMessage();
    loose.initialize();

    expect(heardLineOf(line({ tag: 'system-message', text: '鍵' }), null)).toBeNull();
    expect(heardLineOf(line({ from: 'System', text: '鍵' }), null)).toBeNull();
    expect(heardLineOf(loose, null)).toBeNull();
    loose.destroy();
  });

  it('reads the words said with a stamp, without those standing in for it', () => {
    const stamped = line({ text: 'よし\nいいね', stamp: 'good' });
    vi.spyOn(stamped, 'sentStamp', 'get').mockReturnValue('good');

    expect(heardLineOf(stamped, null)?.text).toBe('よし');
  });

  it('takes for the master’s what a master says or rolls, and what a switch has somebody say', () => {
    const masters = line({ text: '1d6', senderRole: 'gm' });
    const answer = line({ ...ANSWER, text: '→ 3' });

    expect(heardLineOf(masters, null)?.master).toBe(true);
    expect(heardLineOf(answer, masters)?.master).toBe(true);
    expect(heardLineOf(answer, line({ text: '1d6', senderRole: 'pl', mastersWords: '1' }))?.master).toBe(true);
    expect(heardLineOf(answer, line({ text: '1d6', senderRole: 'pl' }))?.master).toBe(false);
  });

  it('is heard by a switch that listens to whoever said it and to the tab it was said in', () => {
    const heard = (change: Partial<SwitchHeard>): number =>
      wordsHeardIn({ ...noSwitchHeard(), words: [newSwitchWord('鍵'), newSwitchWord('扉')], ...change }, spoken).length;
    const spoken = { text: '鍵', tab: 'main', dice: false, master: true };

    expect(heard({})).toBe(1);
    expect(heard({ tab: 'main' })).toBe(1);
    expect(heard({ tab: 'other' })).toBe(0);
    expect(heard({ from: 'dice' })).toBe(0);
    expect(heard({ from: 'master' })).toBe(1);
    expect(
      wordsHeardIn({ ...noSwitchHeard(), words: [newSwitchWord('鍵')], from: 'master' }, { ...spoken, master: false })
    ).toEqual([]);
  });
});
