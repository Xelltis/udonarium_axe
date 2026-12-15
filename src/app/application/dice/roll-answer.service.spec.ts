import { TestBed } from '@angular/core/testing';
import { RollAnswerService } from '@axe/application/dice/roll-answer.service';
import { diceBotUnreachable$, diceRolled$, emitDiceRolled, serverRollUnanswered$ } from '@axe/core/event/domain-events';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('RollAnswerService', () => {
  let service: RollAnswerService;
  let tab: ChatTab;
  let listening: number;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    service = TestBed.inject(RollAnswerService);
    tab = new ChatTab('roll-answer-tab');
    tab.initialize();
    listening = diceRolled$.listenerCount + diceBotUnreachable$.listenerCount + serverRollUnanswered$.listenerCount;
  });

  afterEach(() => {
    tab.destroy();
    vi.useRealTimers();
  });

  function line(text: string): ChatMessage {
    return tab.addMessage({ from: 'me', name: '探索者', text, timestamp: Date.now() });
  }

  function listeners(): number {
    return diceRolled$.listenerCount + diceBotUnreachable$.listenerCount + serverRollUnanswered$.listenerCount;
  }

  it("answers with the dice bot's answer to the line it sent, and stops listening", async () => {
    const said = line('2d6>=7');
    const heard = service.sendAndHear(async () => said);
    await Promise.resolve();
    await Promise.resolve();
    emitDiceRolled({ sourceMessageIdentifier: 'another-line', resultMessageIdentifier: line('other').identifier });
    const answer = line('DiceBot : (2D6>=7) ＞ 9 ＞ 成功');
    emitDiceRolled({ sourceMessageIdentifier: said.identifier, resultMessageIdentifier: answer.identifier });

    expect(await heard).toBe(answer);
    expect(listeners()).toBe(listening);
  });

  it('keeps an answer that comes back before the sending is done', async () => {
    const said = line('2d6>=7');
    const answer = line('DiceBot : (2D6>=7) ＞ 3 ＞ 失敗');

    const heard = await service.sendAndHear(async () => {
      emitDiceRolled({ sourceMessageIdentifier: said.identifier, resultMessageIdentifier: answer.identifier });
      return said;
    });

    expect(heard).toBe(answer);
  });

  it('answers null for a line the room server would not roll, or whose game system could not be fetched', async () => {
    const refused = line('2d6');
    const unfetched = line('CC<=50');

    const server = service.sendAndHear(async () => refused);
    await Promise.resolve();
    await Promise.resolve();
    serverRollUnanswered$.emit({ messageIdentifier: refused.identifier, reason: 'timeout' });
    const bot = service.sendAndHear(async () => {
      diceBotUnreachable$.emit({ messageIdentifier: unfetched.identifier, gameType: 'Cthulhu7th' });
      return unfetched;
    });

    expect(await server).toBeNull();
    expect(await bot).toBeNull();
    expect(listeners()).toBe(listening);
  });

  it('answers null where nothing was sent, and where nothing answers in time', async () => {
    expect(await service.sendAndHear(async () => null)).toBeNull();

    vi.useFakeTimers();
    const said = line('2d6');
    const heard = service.sendAndHear(async () => said, 1000);
    await vi.advanceTimersByTimeAsync(999);
    let settled = false;
    void heard.then(() => (settled = true));
    await Promise.resolve();
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    expect(await heard).toBeNull();
    expect(listeners()).toBe(listening);
  });
});
