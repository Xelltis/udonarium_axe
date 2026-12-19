import { TestBed } from '@angular/core/testing';
import { CharacterMacroService } from '@axe/application/chat/character-macro.service';
import { RollAnswerService } from '@axe/application/dice/roll-answer.service';
import { TriggerRollService } from '@axe/application/tabletop/trigger-roll.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { DiceBot } from '@axe/domain/dice/dice-bot';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import GameSystemClass from 'bcdice/lib/game_system';
import { vi } from 'vitest';

describe('TriggerRollService', () => {
  const gameSystem = { ID: 'Cthulhu7th' } as unknown as GameSystemClass;
  const tab = {} as ChatTab;
  const sent = {} as ChatMessage;
  let macro: {
    gameSystemFor: ReturnType<typeof vi.fn>;
    currentTab: ReturnType<typeof vi.fn>;
    sendAsCharacter: ReturnType<typeof vi.fn>;
  };
  let hear: ReturnType<typeof vi.fn>;
  let rolls: ReturnType<typeof vi.spyOn>;
  let service: TriggerRollService;
  const piece = GameCharacter.create('英雄', 1, '');

  function answers(outcome: string | null): void {
    hear.mockImplementation(async (send: () => Promise<ChatMessage | null>) => {
      await send();
      return outcome === null ? null : ({ rollDetail: { outcome } } as unknown as ChatMessage);
    });
  }

  beforeEach(() => {
    macro = {
      gameSystemFor: vi.fn(async () => gameSystem),
      currentTab: vi.fn(() => tab),
      sendAsCharacter: vi.fn(async () => sent),
    };
    hear = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        ...TEST_PROVIDERS,
        { provide: CharacterMacroService, useValue: macro },
        { provide: RollAnswerService, useValue: { sendAndHear: hear } },
      ],
    });
    rolls = vi.spyOn(DiceBot, 'rollsUnder').mockReturnValue(true);
    service = TestBed.inject(TriggerRollService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('says the line as the piece into the tab being read, as the master’s words, under the piece’s dice bot', async () => {
    answers('success');

    await service.roll(piece, 'CC<={回避}');

    expect(macro.gameSystemFor).toHaveBeenCalledWith(piece);
    expect(rolls).toHaveBeenCalledWith(gameSystem, 'CC<={回避}');
    expect(macro.sendAsCharacter).toHaveBeenCalledWith(piece, 'CC<={回避}', {
      tab,
      gameSystem,
      mastersWords: true,
    });
  });

  it('answers made where the dice bot calls the roll a success or better, and missed otherwise', async () => {
    answers('success');
    expect(await service.roll(piece, '2d6>=10')).toBe('made');
    answers('critical');
    expect(await service.roll(piece, '2d6>=10')).toBe('made');
    answers('failure');
    expect(await service.roll(piece, '2d6>=10')).toBe('missed');
    answers('fumble');
    expect(await service.roll(piece, '2d6>=10')).toBe('missed');
  });

  it('answers unanswered where nothing answers in time', async () => {
    answers(null);

    expect(await service.roll(piece, '2d6>=10')).toBe('unanswered');
  });

  it('says nothing of a line the piece’s dice bot does not roll', async () => {
    rolls.mockReturnValue(false);

    expect(await service.roll(piece, 'DEX')).toBe('unrolled');
    expect(macro.sendAsCharacter).not.toHaveBeenCalled();
  });

  it('says nothing where there is no tab to say it into', async () => {
    macro.currentTab.mockReturnValue(null);

    expect(await service.roll(piece, '2d6>=10')).toBe('unrolled');
    expect(macro.sendAsCharacter).not.toHaveBeenCalled();
  });
});
