import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ChatPreferencesService } from '@axe/application/chat/chat-preferences.service';
import { PaletteLookService } from '@axe/application/chat/palette-look.service';
import { PortraitScaleService } from '@axe/application/chat/portrait-scale.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { AudioFile } from '@axe/core/storage/audio-file';
import { VolumeType } from '@axe/core/storage/audio-output';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { SoundEffects } from '@axe/core/storage/sound-effects';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { SYSTEM_CHAT_TAB_IDENTIFIER } from '@axe/domain/chat/constants';
import { PresetSound } from '@axe/domain/media/sound-effect';
import { ChatMessageSettingComponent } from '@axe/features/chat/chat-message-setting/chat-message-setting.component';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ChatMessageSettingComponent', () => {
  let fixture: ComponentFixture<ChatMessageSettingComponent>;

  function root(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function scopeSelect(name: string): HTMLSelectElement {
    return root().querySelector<HTMLSelectElement>(`select[name="${name}"]`)!;
  }

  function checkboxes(prefix: string): HTMLInputElement[] {
    return [...root().querySelectorAll<HTMLInputElement>(`input[name^="${prefix}"]`)];
  }

  function chooseScope(name: string, scope: string): void {
    const select = scopeSelect(name);
    select.value = scope;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  function makeTab(name: string): ChatTab {
    const tab = new ChatTab();
    tab.name = name;
    tab.initialize();
    return ChatTabList.instance.appendChild(tab)!;
  }

  beforeEach(() => {
    localStorage.removeItem('chat-preferences');
    TestBed.configureTestingModule({ imports: [ChatMessageSettingComponent], providers: [...TEST_PROVIDERS] });
    makeTab('メイン');
    makeTab('雑談');
    fixture = TestBed.createComponent(ChatMessageSettingComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    ChatTabList.forget();
    localStorage.removeItem('chat-preferences');
  });

  it('has palettes stand in the chat window once their box is ticked, and takes them away again', async () => {
    const box = root().querySelector<HTMLInputElement>('[data-testid="chat-palette-in-chat-setting"]')!;
    await fixture.whenStable();
    expect(box.checked).toBe(false);

    box.click();
    fixture.detectChanges();

    expect(TestBed.inject(ChatPreferencesService).paletteShown()).toBe(true);

    box.click();
    fixture.detectChanges();

    expect(TestBed.inject(ChatPreferencesService).paletteShown()).toBe(false);
  });

  describe('ruby', () => {
    it('changes how this reader has ruby drawn, part by part', () => {
      chooseScope('ruby-align', 'start');
      chooseScope('ruby-spacing', 'tight');

      expect(TestBed.inject(ChatPreferencesService).rubyDisplay()).toEqual({
        show: 'over',
        align: 'start',
        spacing: 'tight',
        size: 'normal',
      });
      expect(scopeSelect('ruby-align').selectedOptions[0].value).toBe('start');
    });

    it('greys out where a reading stands and how large while ruby is not drawn over its word', () => {
      chooseScope('ruby-show', 'brackets');

      expect(['ruby-align', 'ruby-spacing', 'ruby-size'].map((name) => scopeSelect(name).disabled)).toEqual([
        true,
        true,
        true,
      ]);
      expect(scopeSelect('ruby-show').disabled).toBe(false);
    });
  });

  it('opens the menu editor on the chat tools from its own section', () => {
    const open = vi.spyOn(TestBed.inject(RoomPanelService), 'open').mockImplementation(() => undefined);
    const surface = { set: vi.fn() };

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('[data-testid="chat-open-chat-tools"]')!
      .click();

    expect(open).toHaveBeenCalledWith('menuEditor', {}, expect.any(Function));
    (open.mock.calls[0][2] as (panel: { surface: typeof surface }) => void)({ surface });
    expect(surface.set).toHaveBeenCalledWith('chatTools');
  });

  it('asks first whether a setting is one answer or one per tab', () => {
    expect([...scopeSelect('portraitScope').options].map((option) => option.value)).toEqual(['all', 'perTab']);
    expect(scopeSelect('portraitScope').value).toBe('all');
    expect(scopeSelect('simpleScope').value).toBe('all');
  });

  it('shows one checkbox while the answer is for every tab', () => {
    expect(checkboxes('portraitDisplayFlag')).toHaveLength(1);
    expect(checkboxes('chatSimpleDispFlag')).toHaveLength(1);
  });

  it('offers the height of the portraits, and whether they are drawn inside the window or kept outside it', () => {
    expect(root().querySelector<HTMLInputElement>('input[name="portraitHeight"]')?.type).toBe('number');
    expect(root().querySelector('input[name="portraitInWindow"]')).not.toBeNull();
    expect(root().querySelector('input[name="isKeepPortraitOutWindow"]')).not.toBeNull();
  });

  it('hops the portraits as their speakers speak until the reader unticks it, and hops them again once ticked', async () => {
    const box = root().querySelector<HTMLInputElement>('[data-testid="chat-portrait-hop"]')!;
    await fixture.whenStable();
    expect(box.checked).toBe(true);

    box.click();
    fixture.detectChanges();
    expect(TestBed.inject(ChatPreferencesService).portraitHop()).toBe(false);

    box.click();
    fixture.detectChanges();
    expect(TestBed.inject(ChatPreferencesService).portraitHop()).toBe(true);
  });

  it('offers showing the time and the user ID in the simple view', () => {
    expect(root().querySelector('input[name="simpleDispFlagTime"]')).not.toBeNull();
    expect(root().querySelector('input[name="simpleDispFlagUserId"]')).not.toBeNull();
  });

  it('draws keeping portraits outside as closed from the first drawing while they are drawn inside', async () => {
    ChatTabList.instance.isPortraitInWindow = true;
    const late = TestBed.createComponent(ChatMessageSettingComponent);
    late.detectChanges();
    await late.whenStable();

    const kept = (late.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
      'input[name="isKeepPortraitOutWindow"]'
    )!;
    expect(kept.hasAttribute('disabled')).toBe(true);
  });

  it('sets the height of the portraits from its box, held to the smallest allowed', async () => {
    await fixture.whenStable();
    const height = root().querySelector<HTMLInputElement>('input[name="portraitHeight"]')!;

    height.value = '300';
    height.dispatchEvent(new Event('input'));
    expect(ChatTabList.instance.portraitHeight).toBe(300);

    height.value = '60';
    height.dispatchEvent(new Event('input'));
    height.dispatchEvent(new Event('change'));
    expect(ChatTabList.instance.portraitHeight).toBe(ChatTabList.instance.minPortraitSize);
  });

  it('shows a checkbox for each tab once the answers differ per tab', () => {
    chooseScope('portraitScope', 'perTab');

    const rows = checkboxes('portraitDisplayFlag-');
    expect(rows).toHaveLength(2);
    expect(root().textContent).toContain('雑談');
  });

  it('leaves the system tab out of the list, since nobody speaks there', () => {
    const system = new ChatTab(SYSTEM_CHAT_TAB_IDENTIFIER);
    system.name = 'システム';
    system.initialize();
    ChatTabList.instance.appendChild(system);
    fixture.detectChanges();

    chooseScope('portraitScope', 'perTab');

    expect(checkboxes('portraitDisplayFlag-')).toHaveLength(2);
  });

  it('writes the one answer onto every tab', () => {
    const only = checkboxes('portraitDisplayFlag')[0];
    only.click();
    fixture.detectChanges();

    expect(ChatTabList.instance.chatTabs.map((tab) => tab.portraitDisplayFlag)).toEqual([0, 0]);
    expect(TestBed.inject(ChatPreferencesService).portrait()).toEqual({ scope: 'all', all: 0 });
  });

  it('writes a per-tab answer onto that tab alone', () => {
    chooseScope('simpleScope', 'perTab');

    checkboxes('chatSimpleDispFlag-')[1].click();
    fixture.detectChanges();

    expect(ChatTabList.instance.chatTabs.map((tab) => tab.chatSimpleDispFlag)).toEqual([0, 1]);
    expect(TestBed.inject(ChatPreferencesService).simple().scope).toBe('perTab');
  });

  describe('the sound a new message makes', () => {
    function soundSelect(key: string): HTMLSelectElement {
      return root().querySelector<HTMLSelectElement>(`select[name="chatSoundType-${key}"]`)!;
    }

    it('starts silent, on one answer for the room', () => {
      expect(scopeSelect('soundScope').value).toBe('all');
      expect(checkboxes('chatSoundEnabled-all')[0].checked).toBe(false);
      expect(soundSelect('all').value).toBe('notify1');
    });

    it('keeps what was chosen', () => {
      checkboxes('chatSoundEnabled-all')[0].click();
      const select = soundSelect('all');
      select.value = 'cyber';
      select.dispatchEvent(new Event('change'));
      fixture.detectChanges();

      expect(TestBed.inject(ChatPreferencesService).soundOfTab('メイン')).toMatchObject({
        enabled: true,
        type: 'cyber',
      });
    });

    function tabOf(name: string): ChatTab {
      return ChatTabList.instance.chatTabs.find((tab) => tab.name === name)!;
    }

    it('asks for each tab once the answers differ per tab', () => {
      chooseScope('soundScope', 'perTab');

      expect(checkboxes('chatSoundEnabled-')).toHaveLength(2);
      expect(soundSelect(tabOf('雑談').identifier)).toBeTruthy();
    });

    it('writes a per-tab answer onto that tab alone', () => {
      chooseScope('soundScope', 'perTab');

      const select = soundSelect(tabOf('雑談').identifier);
      select.value = 'bubble';
      select.dispatchEvent(new Event('change'));
      fixture.detectChanges();

      const preferences = TestBed.inject(ChatPreferencesService);
      expect(preferences.soundOfTab('雑談').type).toBe('bubble');
      expect(preferences.soundOfTab('メイン').type).toBe('notify1');
    });

    it('offers the system tab a note of its own, though nobody speaks there', () => {
      const system = new ChatTab(SYSTEM_CHAT_TAB_IDENTIFIER);
      system.name = 'システム';
      system.initialize();
      ChatTabList.instance.appendChild(system);
      fixture.detectChanges();

      chooseScope('soundScope', 'perTab');

      expect(checkboxes('chatSoundEnabled-')).toHaveLength(3);
      const select = soundSelect(SYSTEM_CHAT_TAB_IDENTIFIER);
      expect(select).toBeTruthy();
      select.value = 'cyber';
      select.dispatchEvent(new Event('change'));
      fixture.detectChanges();

      const preferences = TestBed.inject(ChatPreferencesService);
      expect(preferences.soundOfTab('システム').type).toBe('cyber');
      expect(preferences.soundOfTab('メイン').type).toBe('notify1');
    });

    it('asks for two tabs of one name without falling over', () => {
      makeTab('雑談');
      fixture.detectChanges();

      chooseScope('soundScope', 'perTab');

      expect(checkboxes('chatSoundEnabled-')).toHaveLength(3);
    });

    it('keeps a tab named after the room-wide answer to itself', () => {
      const odd = makeTab('all');
      fixture.detectChanges();
      chooseScope('soundScope', 'perTab');

      const select = soundSelect(odd.identifier);
      select.value = 'cyber';
      select.dispatchEvent(new Event('change'));
      fixture.detectChanges();

      const preferences = TestBed.inject(ChatPreferencesService);
      expect(preferences.sound().all.type).toBe('notify1');
      expect(preferences.soundOfTab('all').type).toBe('cyber');
    });

    it('plays what a type sounds like when asked, through the notification channel', () => {
      PresetSound.chatNotify1 = 'notify1';
      vi.spyOn(AudioStorage.instance, 'get').mockImplementation(
        (identifier: string) => ({ identifier }) as unknown as AudioFile
      );
      const play = vi.spyOn(SoundEffects, 'playOnce').mockImplementation(() => {});

      root().querySelector<HTMLButtonElement>('button[name="chatSoundPreview-all"]')!.click();

      expect(play).toHaveBeenCalledWith(
        expect.objectContaining({ identifier: 'notify1' }),
        0.5,
        VolumeType.NOTIFICATION
      );
      PresetSound.chatNotify1 = '';
      vi.restoreAllMocks();
    });
  });

  it('opens every one of the reader’s sound settings from the sound section', () => {
    const open = vi.spyOn(TestBed.inject(RoomPanelService), 'open').mockImplementation(() => {});

    root().querySelector<HTMLButtonElement>('[data-testid="chat-open-sound-settings"]')!.click();

    expect(open).toHaveBeenCalledWith('soundSettings');
    vi.restoreAllMocks();
  });

  it('keeps the scope for next time', () => {
    chooseScope('portraitScope', 'perTab');

    expect(TestBed.inject(ChatPreferencesService).portrait().scope).toBe('perTab');
  });

  describe('how large each character stands', () => {
    const rows = () => [...root().querySelectorAll<HTMLElement>('[data-testid="chat-portrait-sizes"] label')];
    const said = () => rows().map((row) => row.textContent!.replace('restart_alt', '').replace(/\s+/g, ''));

    it('is set for those standing in a tab, and for those given a size before, and for nobody where there are none', () => {
      const tab = makeTab('メイン');
      ChatTabList.instance.appendChild(tab);
      fixture = TestBed.createComponent(ChatMessageSettingComponent);
      fixture.detectChanges();
      expect(rows()).toEqual([]);

      const picture = ImageStorage.instance.add('data:image/png;base64,iVBORw0KGgo=');
      tab.addMessage({
        from: 'user-1',
        text: '…',
        timestamp: 1,
        name: 'レオン',
        imageIdentifier: picture.identifier,
        imagePos: 2,
      });
      TestBed.inject(ObjectChangeService).notifyChanged(tab.identifier);
      TestBed.inject(PortraitScaleService).setScaleOf('ミラ', 80);
      fixture.detectChanges();
      expect(said()).toEqual(['レオン100%', 'ミラ80%']);

      const slider = rows()[0].querySelector('input')!;
      slider.value = '120';
      slider.dispatchEvent(new Event('input'));
      rows()[1].querySelector('button')!.click();
      fixture.detectChanges();
      expect(said()).toEqual(['レオン120%', 'ミラ100%']);

      fixture = TestBed.createComponent(ChatMessageSettingComponent);
      fixture.detectChanges();
      expect(said()).toEqual(['レオン120%']);
      ImageStorage.instance.delete(picture.identifier);
    });
  });

  it('sets the words of the palette under those of the log, the same as over a palette', () => {
    const look = TestBed.inject(PaletteLookService);
    const follows = root().querySelector<HTMLInputElement>('[data-testid="palette-follows-screen"]')!;

    follows.click();
    fixture.detectChanges();

    expect(look.fontSize()).toBe(13);
    expect(root().querySelector('[data-testid="palette-font-size-now"]')!.textContent).toBe('13px');
  });
});
