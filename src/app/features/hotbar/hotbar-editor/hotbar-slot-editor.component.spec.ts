import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ChatSpeakerService } from '@axe/application/chat/chat-speaker.service';
import { HotbarStoreService } from '@axe/application/hotbar/hotbar-store.service';
import { LanguageService } from '@axe/application/i18n/language.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { addPortraitFolder, removePortraitFolder } from '@axe/domain/character/portrait-folders';
import { DataElement } from '@axe/domain/data/data-element';
import { EffectPreset } from '@axe/domain/effect/effect-preset';
import { Hotbar } from '@axe/domain/hotbar/hotbar';
import { emptyHotbarSlotDraft } from '@axe/domain/hotbar/hotbar-draft';
import { HotbarSlot } from '@axe/domain/hotbar/hotbar-slot';
import { HOTBAR_SLOT_KINDS } from '@axe/domain/hotbar/hotbar-slot-kind';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { BoardScene } from '@axe/domain/scene/board-scene';
import { EffectPreviewComponent } from '@axe/features/effect/effect-preview/effect-preview.component';
import { HotbarSlotEditorComponent } from '@axe/features/hotbar/hotbar-editor/hotbar-slot-editor.component';
import { HotbarRunnerService } from '@axe/features/hotbar/hotbar-runner.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { NgSelectComponent } from '@ng-select/ng-select';

describe('HotbarSlotEditorComponent', () => {
  let fixture: ComponentFixture<HotbarSlotEditorComponent>;
  let component: HotbarSlotEditorComponent;
  let store: ObjectStore;
  let character: GameCharacter;
  let hotbar: Hotbar;

  function root(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function click(testId: string): void {
    root().querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`)!.click();
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HotbarSlotEditorComponent], providers: [...TEST_PROVIDERS] });
    store = ObjectStore.instance;
    fixture = TestBed.createComponent(HotbarSlotEditorComponent);
    component = fixture.componentInstance;

    PeerCursor.createMyCursor();
    PeerCursor.myCursor.userId = 'me';
    character = GameCharacter.create('術者', 1, '');
    character.addExtendData();
    hotbar = TestBed.inject(HotbarStoreService).ensureOwn()!;
    component.setFrom({ page: 1, slotIndex: 3 }, emptyHotbarSlotDraft('sound'));
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    store.clearDeleteHistory();
  });

  function kindOptions(): string[] {
    return [...root().querySelectorAll<HTMLOptionElement>('[data-testid="hotbar-editor-kind"] option')].map(
      (option) => option.value
    );
  }

  it("sorts the sounds on offer by their names as the reader's language orders them", () => {
    vi.spyOn(TestBed.inject(AudioStorage), 'audios', 'get').mockReturnValue([
      { identifier: 'second', name: 'b.mp3' },
      { identifier: 'first', name: 'a.mp3' },
    ] as never);
    vi.spyOn(TestBed.inject(LanguageService), 'currentLang').mockReturnValue('en');
    const compare = vi.spyOn(String.prototype, 'localeCompare');
    TestBed.inject(ObjectChangeService).fileVersion.update((version) => version + 1);

    const choices = (component as unknown as { choices(): { value: string }[] }).choices();

    expect(choices.map((choice) => choice.value)).toEqual(['first', 'second']);
    expect(compare.mock.calls.every(([, locale]) => locale === 'en')).toBe(true);
    expect(compare).toHaveBeenCalled();
  });

  it('offers the game master every kind a slot can be', async () => {
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    component.setFrom({ page: 1, slotIndex: 3 }, emptyHotbarSlotDraft('sound'));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(kindOptions()).toEqual([...HOTBAR_SLOT_KINDS]);
  });

  it('offers nobody else a scene, nor the names of the master’s scenes in one made already', async () => {
    const plot = new BoardScene();
    plot.name = '裏切り者の館';
    plot.initialize();
    PeerCursor.myCursor.role = PeerRole.Player;
    component.setFrom({ page: 1, slotIndex: 3 }, emptyHotbarSlotDraft('sound'));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(kindOptions()).not.toContain('scene');

    component.setFrom({ page: 1, slotIndex: 3 }, emptyHotbarSlotDraft('scene'));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(kindOptions()).toContain('scene');
    expect(root().querySelector('[data-testid="hotbar-editor-scene"]')?.textContent).not.toContain('裏切り者の館');
    plot.destroy();
  });

  describe('a menu slot', () => {
    function menuOptions(): string[] {
      return [...root().querySelectorAll<HTMLOptionElement>('[data-testid="hotbar-editor-menu"] option')].map(
        (option) => option.value
      );
    }

    it('picks an entry of the menu instead of taking text', async () => {
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      component.setFrom({ page: 1, slotIndex: 3 }, emptyHotbarSlotDraft('menu'));
      fixture.detectChanges();
      await fixture.whenStable();

      expect(root().querySelector('[data-testid="hotbar-editor-argument"]')).toBeNull();
      expect(menuOptions()).toContain('jukebox');
      expect(menuOptions()).toContain('mapEditor');
      expect(menuOptions()).not.toContain('turnIndicator');
    });

    it('offers a player only what a player may press', async () => {
      PeerCursor.myCursor.role = PeerRole.Player;
      component.setFrom({ page: 1, slotIndex: 3 }, emptyHotbarSlotDraft('menu'));
      fixture.detectChanges();
      await fixture.whenStable();

      expect(menuOptions()).toContain('jukebox');
      expect(menuOptions()).not.toContain('mapEditor');
    });

    it('keeps the chosen entry in the options and leaves the value empty', async () => {
      component.setFrom({ page: 1, slotIndex: 3 }, emptyHotbarSlotDraft('menu'));
      fixture.detectChanges();
      const picker = root().querySelector<HTMLSelectElement>('[data-testid="hotbar-editor-menu"]')!;

      picker.value = 'jukebox';
      picker.dispatchEvent(new Event('change'));

      expect(component.draft().payload).toEqual({ kind: 'menu', command: 'jukebox' });
      expect(component.draft().value).toBe('');
    });
  });

  it('lists the hidden piece a slot already acts as under the label, and no other hidden one', () => {
    vi.spyOn(TestBed.inject(RolePermissionService), 'canSeeHidden').mockReturnValue(false);
    const villain = GameCharacter.create('黒幕', 1, '');
    villain.hideName = true;
    const shade = GameCharacter.create('影', 1, '');
    shade.hideName = true;
    try {
      component.setFrom(
        { page: 1, slotIndex: 3 },
        { ...emptyHotbarSlotDraft('prefill'), characterIdentifier: villain.identifier, characterName: '黒幕' }
      );
      fixture.detectChanges();

      const actors = (component as unknown as { actors: () => { value: string; name: string }[] }).actors();
      expect(actors.find((actor) => actor.value === villain.identifier)?.name).toBe('？？？');
      expect(actors.some((actor) => actor.value === shade.identifier)).toBe(false);
      expect(actors.some((actor) => actor.name === '黒幕')).toBe(false);

      // Set to nobody and back within the editor, the hidden piece stays on offer and keeps its name.
      (component as unknown as { setActor: (identifier: string) => void }).setActor('');
      const again = (component as unknown as { actors: () => { value: string }[] }).actors();
      expect(again.some((actor) => actor.value === villain.identifier)).toBe(true);
      (component as unknown as { setActor: (identifier: string) => void }).setActor(villain.identifier);
      expect((component as unknown as { draft: () => { characterName: string } }).draft().characterName).toBe('黒幕');
    } finally {
      villain.destroy();
      shade.destroy();
    }
  });

  it('lists no piece kept from the reader for a slot to act as, but the one the slot acts as already', () => {
    const seen = GameCharacter.create('勇者', 1, '');
    const unseen = GameCharacter.create('闇の魔物', 1, '');
    const bound = GameCharacter.create('潜む影', 1, '');
    vi.spyOn(TestBed.inject(VisionService), 'mayBeListed').mockImplementation(
      (piece) => piece !== unseen && piece !== bound
    );
    try {
      component.setFrom(
        { page: 1, slotIndex: 3 },
        { ...emptyHotbarSlotDraft('prefill'), characterIdentifier: bound.identifier, characterName: '潜む影' }
      );
      fixture.detectChanges();

      const actors = (component as unknown as { actors: () => { value: string }[] })
        .actors()
        .map((actor) => actor.value);
      expect(actors).toContain(seen.identifier);
      expect(actors).not.toContain(unseen.identifier);
      expect(actors).toContain(bound.identifier);
    } finally {
      seen.destroy();
      unseen.destroy();
      bound.destroy();
    }
  });

  it('opens on the settings the slot already holds', () => {
    component.setFrom(
      { page: 1, slotIndex: 3 },
      { ...emptyHotbarSlotDraft('prefill'), value: '/w gm 準備できました', label: '耳打ち' }
    );
    fixture.detectChanges();

    const kind = root().querySelector<HTMLSelectElement>('[data-testid="hotbar-editor-kind"]')!;
    const label = root().querySelector<HTMLInputElement>('[data-testid="hotbar-editor-label"]')!;
    const argument = root().querySelector<HTMLTextAreaElement>('[data-testid="hotbar-editor-argument"]')!;

    expect(kind.value).toBe('prefill');
    expect(label.value).toBe('耳打ち');
    expect(argument.value).toBe('/w gm 準備できました');
  });

  describe('the palette picker', () => {
    async function openPalettePicker(palette: string): Promise<HTMLElement> {
      character.chatPalette!.setPalette(palette);
      TestBed.inject(ChatSpeakerService).set(character.identifier);
      component.setFrom({ page: 1, slotIndex: 3 }, emptyHotbarSlotDraft('chat'));
      fixture.detectChanges();
      const picker = fixture.debugElement.query(By.css('[data-testid="hotbar-editor-palette"]'));
      (picker.componentInstance as NgSelectComponent).open();
      fixture.detectChanges();
      await fixture.whenStable();
      return document.querySelector<HTMLElement>('.ng-dropdown-panel')!;
    }

    afterEach(() => {
      for (const panel of document.querySelectorAll('.ng-dropdown-panel')) panel.remove();
    });

    it('offers the lines already written in the palette of the character it speaks as', async () => {
      const list = await openPalettePicker('◆戦闘\n2d6+3 攻撃\n//威力=7\n\n1d100<={威力}');

      const groups = [...list.querySelectorAll('.ng-optgroup')].map((group) => group.textContent?.trim());
      const lines = [...list.querySelectorAll('.ng-option')].map((option) => option.textContent?.trim());

      expect(groups).toEqual(['戦闘']);
      expect(lines).toEqual(['2d6+3 攻撃', '1d100<={威力}']);
    });

    it('keeps two groups under the same heading apart, in the order they are written', async () => {
      const list = await openPalettePicker('◆A\nx\n◆B\ny\n◆A\nz');

      const groups = [...list.querySelectorAll('.ng-optgroup')].map((group) => group.textContent?.trim());
      const lines = [...list.querySelectorAll('.ng-option')].map((option) => option.textContent?.trim());

      expect(groups).toEqual(['A', 'B', 'A']);
      expect(lines).toEqual(['x', 'y', 'z']);
    });

    it('names the lines under a sub-heading by both headings, and offers a square line only where it is said', async () => {
      const list = await openPalettePicker('■前置き\n◆戦闘\n2d6 振る\n■攻撃\nk20 ダメージ\n ■構え');

      const groups = [...list.querySelectorAll('.ng-optgroup')].map((group) => group.textContent?.trim());
      const lines = [...list.querySelectorAll('.ng-option')].map((option) => option.textContent?.trim());

      expect(groups).toEqual(['見出しなし', '戦闘', '戦闘 / 攻撃']);
      expect(lines).toEqual(['■前置き', '2d6 振る', 'k20 ダメージ', '■構え']);
    });

    it('shows the line taken as the one chosen, of two that read the same', async () => {
      vi.spyOn(TestBed.inject(PanelService), 'close').mockImplementation(() => undefined);
      let list = await openPalettePicker('◆攻撃\n2d6\n◆防御\n2d6');
      list.querySelectorAll<HTMLElement>('.ng-option')[1].click();
      fixture.detectChanges();
      await fixture.whenStable();

      const picker = fixture.debugElement.query(By.css('[data-testid="hotbar-editor-palette"]'));
      (picker.componentInstance as NgSelectComponent).open();
      fixture.detectChanges();
      await fixture.whenStable();
      list = document.querySelector<HTMLElement>('.ng-dropdown-panel')!;

      const options = [...list.querySelectorAll('.ng-option')];
      expect(options.map((option) => option.classList.contains('ng-option-selected'))).toEqual([false, true]);
    });

    it('is named by its caption, which focuses it when pressed', async () => {
      document.body.appendChild(root());
      await openPalettePicker('2d6+3 攻撃');
      const caption = root().querySelector<HTMLLabelElement>('label[for="hotbar-editor-palette-input"]')!;
      const input = root().querySelector<HTMLInputElement>('#hotbar-editor-palette-input')!;

      caption.click();

      expect(input.closest('[data-testid="hotbar-editor-palette"]')).not.toBeNull();
      expect(document.activeElement).toBe(input);
      root().remove();
    });

    it('marks the list for the stylesheet that keeps it to the width of the box, however long a line runs', async () => {
      const list = await openPalettePicker(`準備《生体探知粒子》${'あ'.repeat(200)}`);

      expect(list.classList).toContain('palette-pick-select');
    });

    it('takes a palette line into the box, leaving it there to be worked on', async () => {
      vi.spyOn(TestBed.inject(PanelService), 'close').mockImplementation(() => undefined);
      const list = await openPalettePicker('2d6+3 攻撃');

      list.querySelector<HTMLElement>('.ng-option')!.click();
      fixture.detectChanges();

      const argument = root().querySelector<HTMLTextAreaElement>('[data-testid="hotbar-editor-argument"]')!;
      expect(argument.value).toBe('2d6+3 攻撃');

      click('hotbar-editor-save');
      expect(hotbar.slotAt(1, 3)?.argument).toBe('2d6+3 攻撃');
    });
  });

  it('leaves the picker away for a kind that says nothing', () => {
    character.chatPalette!.setPalette('2d6+3 攻撃');
    TestBed.inject(ChatSpeakerService).set(character.identifier);
    component.setFrom({ page: 1, slotIndex: 3 }, emptyHotbarSlotDraft('effect'));
    fixture.detectChanges();

    expect(root().querySelector('[data-testid="hotbar-editor-palette"]')).toBeNull();
  });

  it('writes a slot down before any room has been joined', () => {
    PeerCursor.myCursor.userId = '';
    vi.spyOn(TestBed.inject(PanelService), 'close').mockImplementation(() => undefined);
    const argument = root().querySelector<HTMLTextAreaElement>('[data-testid="hotbar-editor-argument"]')!;
    argument.value = 'dice-roll';
    argument.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    click('hotbar-editor-save');

    expect(hotbar.slotAt(1, 3)?.argument).toBe('dice-roll');
  });

  it('writes the slot into the place it was opened for', () => {
    const close = vi.spyOn(TestBed.inject(PanelService), 'close').mockImplementation(() => undefined);
    const argument = root().querySelector<HTMLTextAreaElement>('[data-testid="hotbar-editor-argument"]')!;
    argument.value = 'dice-roll';
    argument.dispatchEvent(new Event('input'));
    const label = root().querySelector<HTMLInputElement>('[data-testid="hotbar-editor-label"]')!;
    label.value = '合図';
    label.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    click('hotbar-editor-save');

    const slot = hotbar.slotAt(1, 3);
    expect(slot?.argument).toBe('dice-roll');
    expect(slot?.label).toBe('合図');
    expect(close).toHaveBeenCalled();
  });

  it('starts a kind again on its own options when the kind is changed', () => {
    const select = root().querySelector<HTMLSelectElement>('[data-testid="hotbar-editor-kind"]')!;
    select.value = 'cutIn';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    vi.spyOn(TestBed.inject(PanelService), 'close').mockImplementation(() => undefined);

    click('hotbar-editor-save');

    expect(hotbar.slotAt(1, 3)?.options).toEqual({ kind: 'cutIn', soundOnly: false });
  });

  it('empties the place it was opened for', () => {
    vi.spyOn(TestBed.inject(PanelService), 'close').mockImplementation(() => undefined);
    click('hotbar-editor-save');
    expect(hotbar.slotAt(1, 3)).not.toBeNull();

    click('hotbar-editor-clear');

    expect(hotbar.slotAt(1, 3)).toBeNull();
  });

  it('keeps a trial out of the room, so no peer hears of it', () => {
    TestBed.inject(ChatSpeakerService).set(character.identifier);
    vi.spyOn(TestBed.inject(HotbarRunnerService), 'run').mockReturnValue({ ok: true });
    const before = store.getObjects(HotbarSlot).length;

    click('hotbar-editor-try');

    expect(store.getObjects(HotbarSlot).length).toBe(before);
  });

  it('tries a draft out without writing it down', () => {
    TestBed.inject(ChatSpeakerService).set(character.identifier);
    const run = vi.spyOn(TestBed.inject(HotbarRunnerService), 'run').mockReturnValue({ ok: true });

    click('hotbar-editor-try');

    expect(run).toHaveBeenCalledOnce();
    expect(hotbar.slotAt(1, 3) ?? null).toBeNull();
  });

  describe('a multi-action', () => {
    function fillBar(...values: string[]): void {
      values.forEach((value, index) => {
        const draft = emptyHotbarSlotDraft('prefill');
        draft.value = value;
        hotbar.put(0, index, draft);
      });
    }

    function openGroup(): void {
      component.setFrom({ page: 1, slotIndex: 3 }, emptyHotbarSlotDraft('group'));
      fixture.detectChanges();
    }

    function steps(): { slotIdentifier: string; delayMs: number }[] {
      const options = component.draft().payload;
      return options.kind === 'group' ? options.steps : [];
    }

    function rows(): HTMLElement[] {
      return [...root().querySelectorAll<HTMLElement>('[data-testid="hotbar-editor-step-row"]')];
    }

    function chooseAll(): void {
      for (const box of [...root().querySelectorAll<HTMLInputElement>('[data-testid="hotbar-editor-step"]')]) {
        box.click();
      }
      fixture.detectChanges();
    }

    it('lists what was chosen in the order it will run', () => {
      fillBar('一つ目', '二つ目', '三つ目');
      openGroup();

      chooseAll();

      expect(rows()).toHaveLength(3);
      expect(rows().map((row) => row.textContent?.includes('一つ目'))[0]).toBe(true);
    });

    it('lets the reader put the steps in any order', () => {
      fillBar('一つ目', '二つ目');
      openGroup();
      chooseAll();
      const first = steps()[0].slotIdentifier;

      root().querySelectorAll<HTMLButtonElement>('[data-testid="hotbar-editor-step-down"]')[0].click();
      fixture.detectChanges();

      expect(steps()[1].slotIdentifier).toBe(first);
    });

    it('gives each step a wait of its own, the first running on the press', () => {
      fillBar('一つ目', '二つ目');
      openGroup();
      chooseAll();

      expect(steps().map((step) => step.delayMs)).toEqual([0, 300]);

      const delay = root().querySelectorAll<HTMLInputElement>('[data-testid="hotbar-editor-step-delay"]')[0];
      delay.value = '900';
      delay.dispatchEvent(new Event('input'));
      fixture.detectChanges();

      expect(steps().map((step) => step.delayMs)).toEqual([0, 900]);
    });

    it('knows its steps again after the bar was read in afresh', () => {
      fillBar('一つ目', '二つ目');
      openGroup();
      chooseAll();
      const chosen = steps().map((step) => step.delayMs);

      // Reading a bar in from a file makes every slot again, under new identifiers.
      const values = ['一つ目', '二つ目'];
      values.forEach((value, index) => {
        const draft = emptyHotbarSlotDraft('prefill');
        draft.value = value;
        hotbar.put(0, index, draft);
      });
      fixture.detectChanges();

      expect(rows().map((row) => row.textContent?.includes('無くなった'))).toEqual([false, false]);
      expect(steps().map((step) => step.delayMs)).toEqual(chosen);
      const boxes = [...root().querySelectorAll<HTMLInputElement>('[data-testid="hotbar-editor-step"]')];
      expect(boxes.map((box) => box.checked)).toEqual([true, true]);
    });

    it('writes down which slot each step means when it is saved', () => {
      fillBar('一つ目', '二つ目');
      openGroup();
      chooseAll();
      const values = ['一つ目', '二つ目'];
      values.forEach((value, index) => {
        const draft = emptyHotbarSlotDraft('prefill');
        draft.value = value;
        hotbar.put(0, index, draft);
      });
      fixture.detectChanges();

      click('hotbar-editor-save');

      const saved = hotbar.slotAt(1, 3)!.options;
      const named = saved.kind === 'group' ? saved.steps.map((step) => step.slotIdentifier) : [];
      expect(named).toEqual([hotbar.slotAt(0, 0)!.identifier, hotbar.slotAt(0, 1)!.identifier]);
    });

    it('takes a step out of the run', () => {
      fillBar('一つ目', '二つ目');
      openGroup();
      chooseAll();

      root().querySelectorAll<HTMLButtonElement>('[data-testid="hotbar-editor-step-drop"]')[1].click();
      fixture.detectChanges();

      expect(steps()).toHaveLength(1);
    });
  });

  describe('an effect slot', () => {
    it('offers to pay no heed to what is targeted, and remembers the answer', () => {
      const draft = emptyHotbarSlotDraft('effect');
      draft.value = '守り';
      component.setFrom({ page: 1, slotIndex: 3 }, draft);
      fixture.detectChanges();

      const box = root().querySelector<HTMLInputElement>('[data-testid="hotbar-editor-effect-on-self"]')!;
      expect(box.checked).toBe(false);

      box.click();
      fixture.detectChanges();

      const options = component.draft().payload;
      expect(options.kind === 'effect' && options.onSelf).toBe(true);
    });

    it('lists the effects with the mark of each, in place of a plain list, and takes the one clicked', () => {
      const presets = ['爆炎', '氷結'].map((name) => {
        const preset = new EffectPreset();
        preset.name = name;
        ObjectStore.instance.add(preset, false);
        return preset;
      });
      onTestFinished(() => presets.forEach((preset) => ObjectStore.instance.remove(preset)));
      component.setFrom({ page: 1, slotIndex: 3 }, emptyHotbarSlotDraft('effect'));
      fixture.detectChanges();
      const options = () => [
        ...root().querySelectorAll<HTMLButtonElement>('[data-testid="hotbar-editor-effects"] [role="option"]'),
      ];

      expect(options()).toHaveLength(2);
      expect(options().every((option) => option.querySelector('svg') !== null)).toBe(true);
      expect(root().querySelector('[data-testid="hotbar-editor-choice"]')).toBeNull();

      const picked = options()[1];
      picked.click();
      fixture.detectChanges();

      expect(component.draft().value).toBe(picked.textContent!.trim());
      expect(options()[1].getAttribute('aria-selected')).toBe('true');
      expect(options()[0].getAttribute('aria-selected')).toBe('false');
    });

    it('plays the effect chosen under the list, and none before one is chosen', () => {
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null as never);
      const presets = ['爆炎', '氷結'].map((name) => {
        const preset = new EffectPreset();
        preset.name = name;
        ObjectStore.instance.add(preset, false);
        return preset;
      });
      onTestFinished(() => presets.forEach((preset) => ObjectStore.instance.remove(preset)));
      component.setFrom({ page: 1, slotIndex: 3 }, emptyHotbarSlotDraft('effect'));
      fixture.detectChanges();
      const preview = () => root().querySelector('[data-testid="hotbar-editor-effect-preview"]');

      const previewed = () => {
        fixture.detectChanges();
        return (
          fixture.debugElement.query(By.directive(EffectPreviewComponent)).componentInstance as EffectPreviewComponent
        ).preset();
      };

      expect(preview()).toBeNull();

      click('hotbar-editor-effect-' + '氷結');

      expect(preview()).not.toBeNull();
      expect(preview()!.querySelector('[data-testid="effect-preview-stage"]')).not.toBeNull();
      expect(previewed()).toBe(presets[1]);

      click('hotbar-editor-effect-' + '爆炎');

      expect(previewed()).toBe(presets[0]);
    });

    it('shows no effect playing for a slot of another kind', () => {
      const preset = new EffectPreset();
      preset.name = '爆炎';
      ObjectStore.instance.add(preset, false);
      onTestFinished(() => {
        ObjectStore.instance.remove(preset);
      });
      const draft = emptyHotbarSlotDraft('chat');
      draft.value = '爆炎';
      component.setFrom({ page: 1, slotIndex: 3 }, draft);
      fixture.detectChanges();

      expect(root().querySelector('[data-testid="hotbar-editor-effect-preview"]')).toBeNull();
    });

    it('offers laying an effect to stay only to a reader who may make things, and keeps a slot that does', () => {
      const makes = vi.spyOn(TestBed.inject(RolePermissionService), 'canMake').mockReturnValue(false);
      const modes = () =>
        [...root().querySelectorAll<HTMLOptionElement>('[data-testid="hotbar-editor-effect-mode"] option')].map(
          (option) => option.value
        );
      component.setFrom({ page: 1, slotIndex: 3 }, emptyHotbarSlotDraft('effect'));
      fixture.detectChanges();

      expect(modes()).toEqual(['cast', 'preview']);
      expect(makes).toHaveBeenCalledWith('thing');

      const laid = emptyHotbarSlotDraft('effect');
      laid.payload = { kind: 'effect', mode: 'field', onSelf: false };
      component.setFrom({ page: 1, slotIndex: 3 }, laid);
      fixture.detectChanges();
      expect(modes()).toEqual(['cast', 'field', 'preview']);

      makes.mockReturnValue(true);
      component.setFrom({ page: 1, slotIndex: 3 }, emptyHotbarSlotDraft('effect'));
      fixture.detectChanges();
      expect(modes()).toEqual(['cast', 'field', 'preview']);
    });

    it('asks nothing of a mode that has no targets to ignore', () => {
      const draft = emptyHotbarSlotDraft('effect');
      draft.payload = { kind: 'effect', mode: 'field', onSelf: false };
      component.setFrom({ page: 1, slotIndex: 3 }, draft);
      fixture.detectChanges();

      expect(root().querySelector('[data-testid="hotbar-editor-effect-on-self"]')).toBeNull();
    });
  });

  describe('the effects a slot changing a piece’s look lays on its picture', () => {
    function effectChoice(): HTMLSelectElement {
      return root().querySelector<HTMLSelectElement>('[data-testid="hotbar-editor-picture-effect"]')!;
    }

    function choose(value: string): void {
      const select = effectChoice();
      select.value = value;
      select.dispatchEvent(new Event('change'));
      fixture.detectChanges();
    }

    beforeEach(() => {
      TestBed.inject(ChatSpeakerService).set(character.identifier);
      component.setFrom({ page: 1, slotIndex: 3 }, emptyHotbarSlotDraft('appearance'));
      fixture.detectChanges();
    });

    it('leaves them alone at first, then lays a state chosen, or takes them all off', () => {
      expect(effectChoice().value).toBe('keep');

      choose('burning');
      expect(component.draft().payload).toMatchObject({
        pictureEffect: 'lay',
        pictureEffectCode: 'color:tint/orange glow:orange motion:tremble',
      });

      choose('clear');
      expect(component.draft().payload).toMatchObject({ pictureEffect: 'clear', pictureEffectCode: '' });
    });

    it('takes the effects laid on the piece it acts as, and shows a combination no state is by what it holds', () => {
      expect(root().querySelector('[data-testid="hotbar-editor-picture-effect-from-piece"]')).toBeNull();

      character.pictureEffects = 'motion:hop aura:spin';
      TestBed.inject(ObjectChangeService).notifyChanged(character.identifier);
      fixture.detectChanges();
      click('hotbar-editor-picture-effect-from-piece');

      expect(component.draft().payload).toMatchObject({ pictureEffect: 'lay', pictureEffectCode: 'motion:hop' });
      expect(effectChoice().value).toBe('own');
    });
  });

  describe('the pictures and the folder of portraits a slot changing a piece’s look puts on', () => {
    const by = <T extends HTMLElement>(testId: string) => root().querySelector<T>(`[data-testid="${testId}"]`)!;
    const choices = () => [...by<HTMLSelectElement>('hotbar-editor-appearance-folder').options];

    function chooseFolder(at: number): void {
      const select = by<HTMLSelectElement>('hotbar-editor-appearance-folder');
      select.selectedIndex = at;
      select.dispatchEvent(new Event('change'));
      fixture.detectChanges();
    }

    beforeEach(() => {
      const images = character.imageDataElement!;
      for (const value of ['picture-a', 'picture-b']) {
        images.appendChild(DataElement.create('imageIdentifier', value, { type: 'image' }, ''));
      }
      addPortraitFolder(images, '変身後');
      TestBed.inject(ChatSpeakerService).set(character.identifier);
      TestBed.inject(ObjectChangeService).notifyChanged(character.identifier);
      component.setFrom({ page: 1, slotIndex: 3 }, emptyHotbarSlotDraft('appearance'));
      fixture.detectChanges();
    });

    it('keeps a picture given by its number as the image it is, for it to be found again once moved', () => {
      const input = by<HTMLInputElement>('hotbar-editor-appearance-portrait');
      input.value = '3';
      input.dispatchEvent(new Event('input'));

      expect(component.draft().payload).toMatchObject({ portrait: 2, portraitPicture: 'picture-b', imagePicture: '' });

      input.value = '';
      input.dispatchEvent(new Event('input'));
      expect(component.draft().payload).toMatchObject({ portrait: -1, portraitPicture: '' });
    });

    it('offers the pictures of the piece it acts as to pick from', () => {
      const button = by('hotbar-editor-appearance-image-list');
      const popover = button.nextElementSibling!.querySelector<HTMLElement>('[popover]')!;
      popover.showPopover = () => undefined;
      popover.hidePopover = () => undefined;

      button.click();
      fixture.detectChanges();
      popover.querySelectorAll<HTMLElement>('[role="option"]')[1].click();
      fixture.detectChanges();

      expect(component.draft().payload).toMatchObject({ image: 1, imagePicture: 'picture-a' });
      expect(by<HTMLInputElement>('hotbar-editor-appearance-image').value).toBe('2');
    });

    it('leaves the folder in use at first, and takes all of the portraits or one of the folders', () => {
      expect(choices().map((option) => option.textContent!.trim())).toEqual(['変えない', 'すべて', '変身後']);
      expect(component.draft().payload).toMatchObject({ folder: null });

      chooseFolder(2);
      expect(component.draft().payload).toMatchObject({ folder: '変身後' });

      chooseFolder(1);
      expect(component.draft().payload).toMatchObject({ folder: '' });

      chooseFolder(0);
      expect(component.draft().payload).toMatchObject({ folder: null });
    });

    it('goes on offering a folder it was given that the piece has no longer', () => {
      chooseFolder(2);
      removePortraitFolder(character.imageDataElement!, '変身後');
      TestBed.inject(ObjectChangeService).notifyChanged(character.identifier);
      fixture.detectChanges();

      expect(choices().map((option) => option.textContent!.trim())).toEqual(['変えない', 'すべて', '変身後']);
      expect(by<HTMLSelectElement>('hotbar-editor-appearance-folder').selectedIndex).toBe(2);
    });
  });
});
