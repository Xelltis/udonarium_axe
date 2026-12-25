import { TestBed } from '@angular/core/testing';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import {
  fillTargetNumber,
  findTargetNumber,
  findTargetNumberSource,
  holdsTargetNumber,
  mayPinTargetNumber,
  presentedTotalOf,
  rolledOf,
  rollerOf,
  rollTotalOf,
  targetNumberChoices,
} from '@axe/domain/chat/target-number';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { beMyself } from '@axe/testing/peer-context-stub';

/** A seat of a role, chosen for nothing. */
const seat = (role: PeerRole, userId = 'somebody') => ({ role, userId });

describe('target-number', () => {
  describe('rollTotalOf()', () => {
    it('reads the last number the arrows lead to', () => {
      expect(rollTotalOf('SW2.5 : (2D6+5) → 9[4,5]+5 → 14')).toBe(14);
      expect(rollTotalOf('SW2.5 : KeyNo.20c[10]+5\n→ 2D:[3,4]=7\n→ 5+5\n→ 10')).toBe(10);
    });

    it('passes over what a check says it came to after the number', () => {
      expect(rollTotalOf('DiceBot : (2D6+5>=14) → 9[4,5]+5 → 14 → 成功')).toBe(14);
      expect(rollTotalOf('Cthulhu7th : (1D100<=50) → 23 → レギュラー成功')).toBe(23);
    });

    it('takes off the name of whoever it was rolled at first', () => {
      expect(rollTotalOf('DiceBot : (2D6+5) → 9[4,5]+5 → 14 [PC1]')).toBe(14);
      expect(rollTotalOf('DiceBot : (2D6-8) → 3[1,2]-8 → -5 [ゴブリン［A］]')).toBe(-5);
    });

    it('answers null for an answer that comes to no number', () => {
      expect(rollTotalOf('DiceBot : (choice[a,b]) → b')).toBeNull();
      expect(rollTotalOf('2d6')).toBeNull();
    });
  });

  describe('presentedTotalOf()', () => {
    it('reads the number written after the word, after a colon, an equals sign or a は, in either width', () => {
      expect(presentedTotalOf('探索判定：目標値13')).toBe(13);
      expect(presentedTotalOf('目標値: 9 で振ってください')).toBe(9);
      expect(presentedTotalOf('目標値は１５')).toBe(15);
      expect(presentedTotalOf('見識判定 目標値＝12、目標値12以上で成功')).toBe(12);
    });

    it('reads none from a reference to the number, a word with no number after it, or two different numbers', () => {
      expect(presentedTotalOf('2d6>={目標値} 抵抗')).toBeNull();
      expect(presentedTotalOf('目標値を教えてください')).toBeNull();
      expect(presentedTotalOf('探索は目標値13、見識は目標値15')).toBeNull();
    });

    it('reads none from a number counting something or worked on, but one before words or 以上', () => {
      for (const counted of ['ダメージは目標値2倍', '目標値3つのうち1つ', '目標値10+2で', '目標値25倍']) {
        expect(presentedTotalOf(counted)).toBeNull();
      }
      for (const worked of [
        '目標値10−2',
        '目標値10÷2',
        '目標値12／2',
        '目標値10x2',
        '目標値13〜15',
        '目標値13-15',
        '目標値13ー15',
        '目標値13–15',
        '目標値13から15',
        '目標値10+{修正}',
        '目標値10+α',
        '目標値10ｘ2',
        '目標値10＊2',
      ]) {
        expect(presentedTotalOf(worked)).toBeNull();
      }
      expect(presentedTotalOf('危険感知：目標値13以上で成功')).toBe(13);
      expect(presentedTotalOf('目標値 14 です')).toBe(14);
      expect(presentedTotalOf('目標値60%')).toBe(60);
    });

    it('reads the number before words a counter starts, a dash or a stop, set off from it', () => {
      expect(presentedTotalOf('目標値12 回避判定')).toBe(12);
      expect(presentedTotalOf('目標値13 体力判定')).toBe(13);
      expect(presentedTotalOf('目標値13 - 敏捷で判定')).toBe(13);
      expect(presentedTotalOf('目標値：13 -> 失敗で転倒')).toBe(13);
      expect(presentedTotalOf('知力判定 目標値は12.')).toBe(12);
    });

    it('reads the number before a slash and words, which only part it from what follows', () => {
      expect(presentedTotalOf('探索判定：目標値12／成功で情報')).toBe(12);
      expect(presentedTotalOf('目標値１２／ダメージ２Ｄ６')).toBe(12);
      expect(presentedTotalOf('目標値12/回避は11')).toBe(12);
    });

    it('reads a number put right with an arrow as the one the arrow points to', () => {
      expect(presentedTotalOf('目標値13→15に修正')).toBe(15);
      expect(presentedTotalOf('目標値13 → 15')).toBe(15);
      expect(presentedTotalOf('目標値13⇒１５')).toBe(15);
      expect(presentedTotalOf('目標値13->15')).toBe(15);
      expect(presentedTotalOf('目標値13➡️15に修正')).toBe(15);
      expect(presentedTotalOf('目標値13→15→17')).toBe(17);
      expect(presentedTotalOf('目標値13→15、あらためて目標値15')).toBe(15);
      expect(presentedTotalOf('目標値13→15、別の判定は目標値13')).toBeNull();
      expect(presentedTotalOf('目標値13→2d6ダメージ')).toBe(13);
      expect(presentedTotalOf('目標値13→2回目は15')).toBe(13);
    });
  });

  describe('fillTargetNumber()', () => {
    it('fills each reference in either width, leaving one read from the target', () => {
      expect(fillTargetNumber('2d+7>={目標値} ｛ 目標値 ｝ t{目標値}', () => 14)).toBe('2d+7>=14 14 t{目標値}');
    });

    it('leaves the line as typed where nothing has been rolled to beat', () => {
      expect(fillTargetNumber('2d+7>={目標値}', () => null)).toBe('2d+7>={目標値}');
    });

    it('asks for the number only where the line holds the reference', () => {
      const total = vi.fn(() => 14);

      expect(fillTargetNumber('2d+7>=12', total)).toBe('2d+7>=12');
      expect(total).not.toHaveBeenCalled();
      expect(holdsTargetNumber('2d+7>={目標値}')).toBe(true);
    });
  });

  describe('findTargetNumber()', () => {
    let tab: ChatTab;
    let at: number;
    const speaker = { identifier: 'pc1', name: 'PC1' };

    beforeEach(() => {
      TestBed.configureTestingModule({});
      tab = new ChatTab();
      tab.initialize();
      at = 1000;
    });

    afterEach(() => {
      tab.destroy();
    });

    function roll(
      by: { identifier: string; name: string },
      result: string,
      extra: { tag?: string; answers?: boolean; together?: string[]; rolledAt?: string } = {}
    ): void {
      at += 10;
      tab.addMessage({
        from: `user-${by.identifier}`,
        sendFrom: by.identifier,
        name: by.name,
        text: '2d6',
        timestamp: at,
        ...(extra.answers ? { answersTargetNumber: '1' } : {}),
        ...(extra.together ? { aimedTogether: JSON.stringify(extra.together) } : {}),
      });
      tab.addMessage({
        from: 'System-BCDice',
        originFrom: `user-${by.identifier}`,
        name: `<BCDice：${by.name}>`,
        text: result,
        tag: extra.tag ?? 'system',
        timestamp: at + 1,
        ...(extra.rolledAt ? { rolledAt: extra.rolledAt } : {}),
      });
    }

    const enemy = { identifier: 'enemy', name: 'ゴブリン' };

    it('takes the newest roll aimed at the speaker, over a newer one aimed at nobody', () => {
      roll(enemy, 'DiceBot : (2D6+5) → 9[4,5]+5 → 14 [PC1]');
      roll(enemy, 'DiceBot : (2D6+5) → 7[3,4]+5 → 12 [PC2]');
      roll(enemy, 'DiceBot : (1D6) → 3');

      expect(findTargetNumber(tab, speaker)).toBe(14);
      expect(findTargetNumber(tab, { identifier: 'pc2', name: 'PC2' })).toBe(12);
    });

    it('takes the newest roll aimed at nobody by somebody else where none is aimed at the speaker', () => {
      roll(enemy, 'DiceBot : (2D6+5) → 7[3,4]+5 → 12');
      roll(speaker, 'DiceBot : (2D6+7) → 6[3,3]+7 → 13');

      expect(findTargetNumber(tab, speaker)).toBe(12);
    });

    it('passes over a roll aimed at somebody else', () => {
      roll(enemy, 'DiceBot : (2D6+5) → 7[3,4]+5 → 12');
      roll(enemy, 'DiceBot : (2D6+5) → 9[4,5]+5 → 14 [PC2]');

      expect(findTargetNumber(tab, speaker)).toBe(12);
    });

    it('takes a roll aimed at the speaker among everyone it was aimed at all at once, whatever names fitted after it', () => {
      roll(enemy, 'DiceBot : (2D6+8) → 7[3,4]+8 → 15 [PC2、…]', { together: ['pc2', 'pc1', 'pc3'] });
      roll(enemy, 'DiceBot : (1D6) → 3');

      expect(findTargetNumber(tab, speaker)).toBe(15);
      expect(findTargetNumber(tab, { identifier: 'pc3', name: 'ゴブリン、弓兵' })).toBe(15);
      expect(findTargetNumber(tab, { identifier: 'pc4', name: 'PC2' })).toBe(3);
    });

    it('tells apart rolls at two pieces whose names are hidden by whom each answer keeps it was rolled at', () => {
      const first = { identifier: 'hidden-1', name: '？？？' };
      const second = { identifier: 'hidden-2', name: '？？？' };
      roll(speaker, 'DiceBot : (2D6+5) → 9[4,5]+5 → 14 [？？？]', { rolledAt: 'hidden-1' });
      roll(speaker, 'DiceBot : (2D6+5) → 7[3,4]+5 → 12 [？？？]', { rolledAt: 'hidden-2' });

      expect(findTargetNumber(tab, first)).toBe(14);
      expect(findTargetNumber(tab, second)).toBe(12);
      expect(findTargetNumber(tab, { identifier: 'pc9', name: 'PC9' })).toBeNull();
    });

    it('reads an answer to a line aimed at one piece all at once by whom it was aimed at alone', () => {
      const first = { identifier: 'hidden-1', name: '？？？' };
      const second = { identifier: 'hidden-2', name: '？？？' };
      roll(speaker, 'DiceBot : (2D6+5) → 7[3,4]+5 → 12 [？？？]', { rolledAt: 'hidden-2' });
      roll(speaker, 'DiceBot : (2D6+8) → 9[4,5]+8 → 17 [？？？]', { together: ['hidden-1'] });

      expect(findTargetNumber(tab, second)).toBe(12);
      expect(findTargetNumber(tab, first)).toBe(17);
    });

    it('reads an earlier version’s answer at a piece whose name is hidden by the piece’s own name', () => {
      roll(speaker, 'DiceBot : (2D6+5) → 9[4,5]+5 → 14 [黒幕]');

      expect(findTargetNumber(tab, { identifier: 'villain', name: '？？？', ownName: '黒幕' })).toBe(14);
    });

    it('reads an answer kept as rolled at a piece by it, its name hidden or shown since, or no name at all', () => {
      roll(speaker, 'DiceBot : (2D6+5) → 9[4,5]+5 → 14 [？？？]', { rolledAt: 'boss' });
      expect(findTargetNumber(tab, { identifier: 'boss', name: 'ボス', ownName: 'ボス' })).toBe(14);

      roll(speaker, 'DiceBot : (2D6+5) → 7[3,4]+5 → 12 [ボス]', { rolledAt: 'boss' });
      expect(findTargetNumber(tab, { identifier: 'boss', name: '？？？', ownName: 'ボス' })).toBe(12);

      roll(speaker, 'DiceBot : (2D6+1) → 6[3,3]+1 → 7', { rolledAt: 'nameless' });
      expect(findTargetNumber(tab, { identifier: 'nameless', name: '' })).toBe(7);
    });

    it('takes no answer as rolled at a piece whose name after it is another’s, whomever it says it was rolled at', () => {
      roll(speaker, 'DiceBot : (2D6+5) → 9[4,5]+5 → 14 [PC2]', { rolledAt: 'pc1' });

      expect(findTargetNumber(tab, { identifier: 'pc1', name: 'PC1' })).toBeNull();
    });

    it('reads a roll at a piece whose name holds a comma as rolled at that piece alone', () => {
      roll(enemy, 'DiceBot : (2D6+5) → 9[4,5]+5 → 14 [ゴブリン、弓兵]');
      roll(enemy, 'DiceBot : (1D6) → 3');

      expect(findTargetNumber(tab, { identifier: 'archer', name: '弓兵' })).toBe(3);
      expect(findTargetNumber(tab, { identifier: 'goblin-archer', name: 'ゴブリン、弓兵' })).toBe(14);
    });

    it('reads a list of those aimed at all at once that cannot be read as aimed at nobody in it', () => {
      roll(enemy, 'DiceBot : (2D6+8) → 7[3,4]+8 → 15 [PC1、PC2]');
      tab.chatMessages[tab.chatMessages.length - 2].aimedTogether = '{broken';

      expect(findTargetNumber(tab, { identifier: 'pc2', name: 'PC2' })).toBeNull();
    });

    it('finds the speaker by the name a room server writes after its answer', () => {
      roll(enemy, 'DiceBot : (2D6+5) → 9[4,5]+5 → 14 [騎士［見習い］]');

      expect(findTargetNumber(tab, { identifier: 'pc3', name: '騎士[見習い]' })).toBe(14);
    });

    it('passes over a roll made to beat a number of its own, as one resisting what was cast at everyone does', () => {
      const caster = { identifier: 'caster', name: '魔法使い' };
      const first = { identifier: 'goblin1', name: 'ゴブリンA' };
      roll(caster, 'DiceBot : (2D6+8) → 7[3,4]+8 → 15');
      roll(first, 'DiceBot : (2D6+3>=15) → 9[4,5]+3 → 12 → 失敗', { answers: true });

      expect(findTargetNumber(tab, { identifier: 'goblin2', name: 'ゴブリンB' })).toBe(15);
    });

    it('still takes a roll aimed at the speaker, made to beat a number of its own', () => {
      roll(enemy, 'DiceBot : (2D6+5) → 9[4,5]+5 → 14 [PC1]', { answers: true });

      expect(findTargetNumber(tab, speaker)).toBe(14);
    });

    /** The answer last added to the tab. */
    const lastAnswer = () => tab.chatMessages[tab.chatMessages.length - 1];

    /** Says a line, as a seat of a role said it, or as a room that never wrote down roles. */
    function say(by: { identifier: string; name: string }, text: string, role?: PeerRole): void {
      at += 10;
      tab.addMessage({
        from: `user-${by.identifier}`,
        sendFrom: by.identifier,
        name: by.name,
        text,
        timestamp: at,
        ...(role ? { senderRole: role } : {}),
      });
    }

    const master = { identifier: 'gm', name: 'GM' };

    it('takes the number a game master wrote for a player to say, as a switch says it, as the master’s', () => {
      at += 10;
      tab.addMessage({
        from: 'user-pc2',
        sendFrom: 'pc2',
        name: 'PC2',
        text: '解錠：目標値13',
        timestamp: at,
        senderRole: PeerRole.Player,
        mastersWords: '1',
      });

      expect(findTargetNumberSource(tab, speaker)).toMatchObject({ total: 13, from: 'presented' });
      expect(findTargetNumberSource(tab, { identifier: 'pc2', name: 'PC2' })).toMatchObject({
        total: 13,
        from: 'presented',
      });
    });

    it('takes the number a game master wrote out as a named thing for another named thing', () => {
      say({ identifier: '', name: '宝箱' }, '解錠：目標値13', PeerRole.GameMaster);

      expect(findTargetNumberSource(tab, { identifier: '', name: '罠' })).toMatchObject({
        total: 13,
        from: 'presented',
      });
      expect(findTargetNumberSource(tab, { identifier: '', name: '宝箱' })).toBeNull();
    });

    it('takes the number a game master wrote out, or the newest roll at nobody, whichever came last', () => {
      roll(enemy, 'DiceBot : (2D6+8) → 7[3,4]+8 → 15');
      say(master, '探索判定：目標値13', PeerRole.GameMaster);

      expect(findTargetNumberSource(tab, speaker)).toMatchObject({ total: 13, from: 'presented' });

      roll(enemy, 'DiceBot : (1D6) → 3');
      expect(findTargetNumberSource(tab, speaker)).toMatchObject({ total: 3, from: 'byOthers' });
    });

    it('passes over a number written out or rolled on a line taken back since', () => {
      roll(enemy, 'DiceBot : (1D6) → 3');
      say(master, '探索判定：目標値13', PeerRole.GameMaster);
      roll(enemy, 'DiceBot : (2D6+8) → 7[3,4]+8 → 15');
      const [, , said, , answer] = tab.chatMessages;

      answer.pseudoDelete(5000);
      expect(findTargetNumberSource(tab, speaker)).toMatchObject({ total: 13, from: 'presented' });
      said.pseudoDelete(5000);
      expect(findTargetNumberSource(tab, speaker)).toMatchObject({ total: 3, from: 'byOthers' });
      expect(targetNumberChoices(tab, 5).map((choice) => choice.total)).toEqual([3]);
    });

    it('still takes a roll aimed at the speaker over a number a game master wrote out after it', () => {
      roll(enemy, 'DiceBot : (2D6+5) → 9[4,5]+5 → 14 [PC1]');
      say(master, '目標値13', PeerRole.GameMaster);

      expect(findTargetNumber(tab, speaker)).toBe(14);
    });

    it('passes over a number written out by a player, by the speaker or in a room that wrote down no roles', () => {
      roll(enemy, 'DiceBot : (2D6+8) → 7[3,4]+8 → 15');
      say({ identifier: 'pc2', name: 'PC2' }, '目標値13だっけ？', PeerRole.Player);
      say(speaker, '目標値12', PeerRole.GameMaster);
      say(master, '目標値11');

      expect(findTargetNumber(tab, speaker)).toBe(15);
    });

    it("takes a number a player wrote out once it is set as the tab's number to beat", () => {
      say({ identifier: 'pc2', name: 'PC2' }, '探索判定：目標値13', PeerRole.Player);
      tab.pinnedTargetNumber = lastAnswer().identifier;
      roll(enemy, 'DiceBot : (1D6) → 3');

      expect(findTargetNumberSource(tab, speaker)).toMatchObject({ total: 13, from: 'pinned' });
      expect(targetNumberChoices(tab, 5).map((choice) => choice.total)).toEqual([3, 13]);
    });

    it("takes the answer set as the tab's number to beat over any newer roll at nobody and any older one at the speaker", () => {
      roll(enemy, 'DiceBot : (2D6+5) → 9[4,5]+5 → 14 [PC1]');
      roll(enemy, 'DiceBot : (2D6+8) → 7[3,4]+8 → 15');
      tab.pinnedTargetNumber = lastAnswer().identifier;
      roll(enemy, 'DiceBot : (1D6) → 3');

      expect(findTargetNumber(tab, speaker)).toBe(15);
      expect(findTargetNumberSource(tab, speaker)?.from).toBe('pinned');
    });

    it("still takes a roll at the speaker newer than the answer set as the tab's number to beat", () => {
      roll(enemy, 'DiceBot : (2D6+8) → 7[3,4]+8 → 15');
      tab.pinnedTargetNumber = lastAnswer().identifier;
      roll(enemy, 'DiceBot : (2D6+5) → 9[4,5]+5 → 14 [PC1]');

      expect(findTargetNumber(tab, speaker)).toBe(14);
    });

    it("goes on as before where the answer set as the tab's number to beat is not in it", () => {
      roll(enemy, 'DiceBot : (2D6+8) → 7[3,4]+8 → 15');
      tab.pinnedTargetNumber = 'gone';

      expect(findTargetNumberSource(tab, speaker)).toMatchObject({ total: 15, from: 'byOthers' });
    });

    it('passes over a secret roll, and answers null where nothing is left', () => {
      roll(enemy, 'DiceBot : (2D6+5) → 9[4,5]+5 → 14 [PC1]', { tag: 'system secret' });

      expect(findTargetNumber(tab, speaker)).toBeNull();
    });

    describe('targetNumberChoices()', () => {
      it('lists the newest answers that come to a number, newest first and no more than asked for', () => {
        roll(enemy, 'DiceBot : (2D6+5) → 9[4,5]+5 → 14 [PC1]');
        roll(enemy, 'DiceBot : (choice[a,b]) → b');
        roll(enemy, 'DiceBot : (2D6+8) → 7[3,4]+8 → 15');
        roll(speaker, 'DiceBot : (2D6+3>=15) → 9[4,5]+3 → 12 → 失敗', { answers: true });

        expect(targetNumberChoices(tab, 2).map((choice) => choice.total)).toEqual([12, 15]);
        expect(targetNumberChoices(tab, 5).map((choice) => choice.total)).toEqual([12, 15, 14]);
      });

      it('passes over a secret roll and the lines said', () => {
        roll(enemy, 'DiceBot : (2D6+5) → 9[4,5]+5 → 14', { tag: 'system secret' });

        expect(targetNumberChoices(tab, 5)).toEqual([]);
      });

      it('passes over a roll whispered, even one the reader rolled, which is not for everyone to beat', () => {
        const me = beMyself();
        roll(enemy, 'DiceBot : (2D6+5) → 9[4,5]+5 → 14');
        lastAnswer().to = 'someone-else';
        lastAnswer().originFrom = me.userId;

        expect(lastAnswer().isDirect && lastAnswer().isDisplayable).toBe(true);
        expect(targetNumberChoices(tab, 5)).toEqual([]);
      });
    });

    describe('mayPinTargetNumber()', () => {
      it('lets anyone but a guest set it, in a tab they may speak in', () => {
        expect(mayPinTargetNumber(tab, seat(PeerRole.GameMaster))).toBe(true);
        expect(mayPinTargetNumber(tab, seat(PeerRole.Player))).toBe(true);
        expect(mayPinTargetNumber(tab, seat(PeerRole.Guest))).toBe(false);

        tab.plCanSpeak = false;

        expect(mayPinTargetNumber(tab, seat(PeerRole.Player))).toBe(false);
        expect(mayPinTargetNumber(tab, seat(PeerRole.GameMaster))).toBe(true);
      });
    });

    describe('rollerOf() and rolledOf()', () => {
      it('reads who rolled an answer and what was rolled from how the dice bot wrote it', () => {
        roll(enemy, 'DiceBot : (2D6+5) → 9[4,5]+5 → 14 [PC1]');

        expect(rollerOf(lastAnswer())).toBe('ゴブリン');
        expect(rolledOf(lastAnswer())).toBe('2D6+5');
      });

      it('answers the name as it is, and no roll, where the answer says neither', () => {
        at += 10;
        tab.addMessage({ from: 'System-BCDice', name: 'ダイス表', text: 'SW2.5 : KeyNo.20c[10]\n→ 10', timestamp: at });

        expect(rollerOf(lastAnswer())).toBe('ダイス表');
        expect(rolledOf(lastAnswer())).toBe('');
      });
    });
  });
});
