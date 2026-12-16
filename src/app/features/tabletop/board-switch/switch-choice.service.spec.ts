import { TestBed } from '@angular/core/testing';
import { ModalService } from '@axe/application/ui/modal.service';
import { SwitchChoiceService, SwitchQuestion } from '@axe/features/tabletop/board-switch/switch-choice.service';
import { SwitchChoiceDialogComponent } from '@axe/features/tabletop/board-switch/switch-choice-dialog.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('SwitchChoiceService', () => {
  const question: SwitchQuestion = { title: '宝箱', prompt: 'どうする？', labels: ['開ける', 'やめる'] };
  let openLazy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    openLazy = vi.fn();
    TestBed.configureTestingModule({
      providers: [...TEST_PROVIDERS, { provide: ModalService, useValue: { openLazy } }],
    });
  });

  it('opens the box with the question, fetching it the first time, and answers with the button chosen', async () => {
    openLazy.mockResolvedValue(1);

    expect(await TestBed.inject(SwitchChoiceService).ask(question)).toBe(1);
    expect(openLazy).toHaveBeenCalledWith(expect.any(Function), question);
    await expect(openLazy.mock.calls[0][0]()).resolves.toBe(SwitchChoiceDialogComponent);
  });

  it('answers nothing for a box closed without a button, or for an answer no button gives', async () => {
    const choices = TestBed.inject(SwitchChoiceService);

    for (const answer of [null, -1, 2, 0.5, '0']) {
      openLazy.mockResolvedValue(answer);
      expect(await choices.ask(question)).toBeNull();
    }
  });
});
