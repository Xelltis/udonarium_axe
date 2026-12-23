import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ObjectStore } from '@axe/core/sync/object-store';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import {
  defaultSwitchDefinition,
  MAX_SWITCH_ACTIONS,
  newSwitchAction,
  SwitchDefinition,
} from '@axe/domain/tabletop/board-switch/switch-definition';
import { newSwitchWord, noSwitchHeard } from '@axe/domain/tabletop/board-switch/switch-heard';
import { SwitchDefinitionFieldsComponent } from '@axe/features/tabletop/board-switch/switch-definition-fields.component';
import { SwitchFlagPanelService } from '@axe/features/tabletop/board-switch/switch-flag-panel.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('SwitchDefinitionFieldsComponent', () => {
  let fixture: ComponentFixture<SwitchDefinitionFieldsComponent>;

  function offeredTabs(): string[] {
    const select = fixture.nativeElement.querySelector('[data-testid="board-switch-tab"]') as HTMLSelectElement;
    return [...select.options].slice(1).map((option) => option.textContent?.trim() ?? '');
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [SwitchDefinitionFieldsComponent], providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor().role = PeerRole.Player;
    ChatTabList.instance.addChatTab('メイン');
    ChatTabList.instance.addChatTab('GM卓').plCanView = false;
    ChatTabList.instance.ensureSystemTab();
    fixture = TestBed.createComponent(SwitchDefinitionFieldsComponent);
    fixture.componentRef.setInput('definition', defaultSwitchDefinition());
    fixture.detectChanges();
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    PeerCursor.myCursor = null!;
  });

  it('offers a switch only the tabs this seat may read, every one of them to the game master, and never the noticeboard', () => {
    expect(offeredTabs()).toEqual(['メイン']);

    PeerCursor.myCursor.role = PeerRole.GameMaster;
    fixture.detectChanges();

    expect(offeredTabs()).toEqual(['メイン', 'GM卓']);
  });

  describe('how it goes, what it asks and its lists', () => {
    let seen: Partial<SwitchDefinition>[];

    function show(definition: Partial<SwitchDefinition>, state: 'on' | 'off' | null = null): void {
      fixture.componentRef.setInput('definition', { ...defaultSwitchDefinition(), ...definition });
      fixture.componentRef.setInput('state', state);
      fixture.detectChanges();
    }

    function field<T extends HTMLElement>(testId: string): T {
      return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`) as T;
    }

    beforeEach(() => {
      seen = [];
      fixture.componentInstance.changed.subscribe((change) => seen.push(change));
    });

    it('goes off when pressed until a piece coming near is chosen as well, keeping one moment at least', () => {
      expect(field<HTMLInputElement>('board-switch-when-press').checked).toBe(true);
      expect(field<HTMLInputElement>('board-switch-when-press').disabled).toBe(true);
      expect(field('board-switch-approach-hint')).toBeNull();

      const press = field<HTMLInputElement>('board-switch-when-press');
      press.checked = false;
      press.dispatchEvent(new Event('change'));
      press.checked = true;
      field<HTMLInputElement>('board-switch-when-adjacent').click();
      show({ when: ['press', 'adjacent'] });
      field<HTMLInputElement>('board-switch-when-stop').click();
      show({ when: ['press', 'stop'] });
      field<HTMLInputElement>('board-switch-when-press').click();

      expect(seen).toEqual([
        { when: ['press', 'adjacent'] },
        { when: ['press', 'stop', 'adjacent'] },
        { when: ['stop'] },
      ]);
      expect(field<HTMLInputElement>('board-switch-when-press').disabled).toBe(false);
      expect(field('board-switch-approach-hint')).not.toBeNull();
    });

    it('shows the words it listens for once it does, giving one that has none a word to write on', () => {
      expect(field('board-switch-heard')).toBeNull();

      field<HTMLInputElement>('board-switch-when-heard').click();
      expect(seen).toEqual([{ when: ['press', 'heard'], heard: { ...noSwitchHeard(), words: [newSwitchWord()] } }]);
      expect(field('board-switch-usual-title')).toBeNull();

      show(seen[0]);
      expect(field('board-switch-heard')).not.toBeNull();
      expect(field('board-switch-usual-title')).not.toBeNull();
      expect(field('board-switch-approach-hint')).toBeNull();
    });

    it('keeps the words written as it stops listening, and none that is blank', () => {
      const heard = { ...noSwitchHeard(), words: [newSwitchWord('鍵'), newSwitchWord()] };
      show({ when: ['press', 'heard'], heard });

      field<HTMLInputElement>('board-switch-when-heard').click();

      expect(seen).toEqual([{ when: ['press'], heard: { ...heard, words: [newSwitchWord('鍵')] } }]);
    });

    it('counts what is done for a word alone among what the switch may hold', () => {
      const own = Array.from({ length: MAX_SWITCH_ACTIONS }, () => newSwitchAction('say'));
      show({ when: ['heard'], heard: { ...noSwitchHeard(), words: [{ ...newSwitchWord('鍵'), actions: own }] } });

      expect(field<HTMLButtonElement>('switch-action-add').disabled).toBe(true);
    });

    it('offers no moment but a press for a switch on a face of a block', () => {
      fixture.componentRef.setInput('approachable', false);
      show({ when: ['heard'], heard: { ...noSwitchHeard(), words: [newSwitchWord('鍵')] } });

      expect(field('board-switch-when-heard')).toBeNull();
      expect(field('board-switch-heard')).toBeNull();
      expect(field('board-switch-when-press')).toBeNull();
      expect(field('board-switch-when-stop')).toBeNull();
      expect(field('board-switch-flow-same')).not.toBeNull();
    });

    it('goes the same way each time until it is set to go on and off by turns', () => {
      expect(field<HTMLInputElement>('board-switch-flow-same').checked).toBe(true);
      expect(field('board-switch-list-on')).toBeNull();

      field<HTMLInputElement>('board-switch-flow-toggle').click();

      expect(seen).toEqual([{ flow: 'toggle' }]);
    });

    it('shows a switch going by turns as its two lists under a tab each, counting what each holds', () => {
      show(
        {
          flow: 'toggle',
          actions: [{ ...newSwitchAction('branch'), then: [newSwitchAction('say')] }],
          offActions: [newSwitchAction('say')],
        },
        'on'
      );

      expect(field('board-switch-list-on').textContent?.trim()).toBe('入れたとき（2）');
      expect(field('board-switch-list-off').textContent?.trim()).toBe('切ったとき（1）');
      expect(field('board-switch-state').textContent?.trim()).toBe('今の状態：入');
      expect(field('switch-action-count').textContent?.trim()).toBe(`入れ子を含めて3／${MAX_SWITCH_ACTIONS}`);
      expect(field('switch-action-nested-kind')).not.toBeNull();

      field<HTMLButtonElement>('board-switch-list-off').click();
      fixture.detectChanges();
      field<HTMLButtonElement>('switch-action-remove').click();

      expect(field('switch-action-nested-kind')).toBeNull();
      expect(seen).toEqual([{ offActions: [] }]);
    });

    it('shows the list for turning it on alone, and no state, for a switch that goes the same way each time', () => {
      show({ flow: 'same', actions: [newSwitchAction('say')], offActions: [newSwitchAction('flag')] }, 'off');

      expect(field('board-switch-state')).toBeNull();
      expect(field('board-switch-list-off')).toBeNull();
      expect(field('switch-action-kind')).not.toBeNull();
      expect(field<HTMLSelectElement>('switch-action-kind').value).toBe('say');
    });

    it('goes back to the list for turning it on once it goes the same way each time again', () => {
      show({ flow: 'toggle', actions: [newSwitchAction('say')], offActions: [newSwitchAction('flag')] });
      field<HTMLButtonElement>('board-switch-list-off').click();
      fixture.detectChanges();
      expect(field<HTMLSelectElement>('switch-action-kind').value).toBe('flag');

      show({ flow: 'same', actions: [newSwitchAction('say')], offActions: [newSwitchAction('flag')] });

      expect(field<HTMLSelectElement>('switch-action-kind').value).toBe('say');
    });

    function openRequirements(): void {
      field<HTMLButtonElement>('board-switch-requirements-toggle').click();
      fixture.detectChanges();
    }

    it('folds what a switch asking nothing asks of its presser into a line saying so, opened and folded by a click', () => {
      const toggle = () => field<HTMLButtonElement>('board-switch-requirements-toggle');
      expect(toggle().getAttribute('aria-expanded')).toBe('false');
      expect(field('board-switch-requirements-summary').textContent?.trim()).toBe('何度でも・どこからでも');
      expect(field('board-switch-repeat')).toBeNull();

      openRequirements();
      expect(toggle().getAttribute('aria-expanded')).toBe('true');
      expect(field('board-switch-repeat')).not.toBeNull();
      expect(field('board-switch-requirements-summary')).toBeNull();

      openRequirements();
      expect(toggle().getAttribute('aria-expanded')).toBe('false');
      expect(field('board-switch-repeat')).toBeNull();
      expect(seen).toEqual([]);
    });

    it('opens on what a switch asks of its presser where it asks anything, and stays as the master leaves it', () => {
      show({ range: 3, needsSight: true, requires: [{ kind: 'unknown', raw: { kind: 'weather' } }] });
      expect(field('board-switch-repeat')).not.toBeNull();

      openRequirements();
      expect(field('board-switch-requirements-summary').textContent?.trim()).toBe(
        '何度でも・3 マス以内・見えているときだけ・条件 1 つ'
      );

      show({ range: 3, needsSight: true, guests: true, requires: [] });
      expect(field('board-switch-repeat')).toBeNull();
      expect(field('board-switch-requirements-summary').textContent?.trim()).toBe(
        '何度でも・3 マス以内・見えているときだけ・見学者も'
      );
    });

    it('writes what it asks of the presser, and the words a press turned away is told, the usual ones shown till then', () => {
      openRequirements();
      field<HTMLButtonElement>('switch-requirement-add-sheet').click();
      const refusal = field<HTMLInputElement>('board-switch-refusal');
      expect(refusal.placeholder).toBe('条件を満たしていません');
      refusal.value = '鍵がかかっている';
      refusal.dispatchEvent(new Event('input'));

      expect(seen).toEqual([
        { requires: [{ kind: 'sheet', name: '', compare: 'ge', value: 1, consume: 0, extra: {} }] },
        { refusal: '鍵がかかっている' },
      ]);
    });

    it("opens the room's flags from the switch", () => {
      const open = vi.spyOn(TestBed.inject(SwitchFlagPanelService), 'open').mockImplementation(() => {});

      openRequirements();
      field<HTMLButtonElement>('board-switch-open-flags').click();

      expect(open).toHaveBeenCalledOnce();
    });

    it('offers rolling as the speaker or the room does before every dice bot, and writes the choice', () => {
      const component = fixture.componentInstance as unknown as {
        diceBots(): { id: string; name: string }[];
        setGameType(gameType: string | null): void;
      };

      expect(component.diceBots()[0]).toEqual({ id: '', name: '発言者や部屋の設定のまま' });
      component.setGameType('Cthulhu7th');
      component.setGameType(null);

      expect(seen).toEqual([{ gameType: 'Cthulhu7th' }, { gameType: '' }]);
    });
  });
});
