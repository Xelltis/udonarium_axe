import { computed, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { HandQuestionsService, type QuestionChosen } from '@axe/application/adventure/hand-questions.service';
import { QuestionChipsComponent } from '@axe/features/dungeon-run/question-chips/question-chips.component';
import { ADVENTURE_PROVIDERS } from '@axe/testing/adventure-room';
import { createSyncTranslate } from '@axe/testing/transloco-testing';

describe('QuestionChipsComponent', () => {
  let fixture: ComponentFixture<QuestionChipsComponent>;
  const said = signal<readonly string[]>([]);
  const picks = signal<readonly QuestionChosen[]>([]);
  const isAsking = signal(true);
  const takesWords = signal(true);
  const isFull = signal(false);
  const isShut = signal(false);
  const says = signal<'deed' | 'ending' | 'trigger' | null>(null);
  const asked = {
    isAsking,
    takesWords,
    isFull,
    isShut,
    questions: picks,
    words: said,
    most: signal(3),
    says,
    count: computed(() => said().length + picks().filter(({ isOn }) => isOn).length),
    toggle: vi.fn(),
    strike: vi.fn(),
    write: vi.fn((_: string) => true),
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [QuestionChipsComponent],
      providers: [...ADVENTURE_PROVIDERS, { provide: HandQuestionsService, useValue: asked }],
    });
    vi.clearAllMocks();
    isAsking.set(true);
    takesWords.set(true);
    isFull.set(false);
    isShut.set(false);
    says.set(null);
    said.set([]);
    picks.set([
      { question: 'foes', isOn: true },
      { question: 'portals', isOn: false },
    ]);
    fixture = TestBed.createComponent(QuestionChipsComponent);
    fixture.componentRef.setInput('words', { question: (one: string) => `<${one}>` });
    fixture.detectChanges();
  });

  const found = <T extends HTMLElement>(id: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<T>(`[data-testid="turn-hand-${id}"]`);

  it('lays the questions out to pick from by what they are called, none more to pick once there are enough', () => {
    const [foes, portals] = ['foes', 'portals'].map((one) => found<HTMLButtonElement>(`question-${one}`)!);
    expect([foes, portals].map((one) => one.textContent!.trim())).toEqual(['<foes>', '<portals>']);
    expect([foes, portals].map((one) => one.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
    portals.click();
    expect(asked.toggle).toHaveBeenCalledWith('portals');
    isFull.set(true);
    fixture.detectChanges();
    expect([foes.disabled, portals.disabled]).toEqual([false, false]);
    isShut.set(true);
    fixture.detectChanges();
    expect([foes.disabled, portals.disabled]).toEqual([false, true]);
  });

  it('takes a question in words by the button, clearing the line only where it is taken', async () => {
    const [line, add] = [found<HTMLInputElement>('question-write')!, found<HTMLButtonElement>('question-add')!];
    expect(add.disabled).toBe(true);
    line.value = 'Is it far?';
    line.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(add.disabled).toBe(false);
    asked.write.mockReturnValueOnce(false);
    add.click();
    await fixture.whenStable();
    expect(line.value).toBe('Is it far?');
    add.click();
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(asked.write.mock.calls).toEqual([['Is it far?'], ['Is it far?']]);
    expect(line.value).toBe('');
  });

  it('takes back one in words where it is pressed', () => {
    said.set(['Is it far?', 'Why?']);
    fixture.detectChanges();
    found('question-said-1')!.click();
    expect(asked.strike).toHaveBeenCalledWith(1);
  });

  it('tells what is to be said with a spell in place of how many it answers', () => {
    const t = createSyncTranslate('ja');
    const [group, line] = [found('questions')!, found<HTMLInputElement>('question-write')!];
    expect(group.getAttribute('aria-label')).toBe(t('feature.dungeonRun.hand.questions.head'));
    for (const what of ['deed', 'ending'] as const) {
      says.set(what);
      fixture.detectChanges();
      const head = t(`feature.dungeonRun.hand.questions.${what}Head`);
      expect([group.getAttribute('aria-label'), group.querySelector('span')!.textContent]).toEqual([head, head]);
      expect(line.placeholder).toBe(t(`feature.dungeonRun.hand.questions.${what}`));
    }
    says.set('trigger');
    fixture.detectChanges();
    expect(group.getAttribute('aria-label')).toBe(t('feature.dungeonRun.hand.questions.triggerHead'));
  });

  it('has no line to write in where a spell takes no words, and lays out nothing while none is asked', () => {
    takesWords.set(false);
    fixture.detectChanges();
    expect(found('question-write')).toBeNull();
    isAsking.set(false);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent!.trim()).toBe('');
  });
});
