import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { WidgetLayoutService } from '@axe/application/ui/widget-layout.service';
import { WIDGET_MINI_PLAYER } from '@axe/application/ui/widget-place';
import { AudioFile } from '@axe/core/storage/audio-file';
import { AudioPlayer } from '@axe/core/storage/audio-player';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import { LoopPlayer } from '@axe/core/storage/loop-player';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';
import { waitZeroTimeout } from '@axe/core/util/zero-timeout';
import { AudioProfile } from '@axe/domain/media/audio-profile';
import { AUDIO_TAG_BGS, AudioTag } from '@axe/domain/media/audio-tag';
import { BackgroundSound } from '@axe/domain/media/background-sound';
import { Jukebox } from '@axe/domain/media/jukebox';
import { Playlist } from '@axe/domain/media/playlist';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { DOCK_ISLAND_GAP_PX } from '@axe/domain/ui/panel-dock';
import { readDeckOpen } from '@axe/features/media/mini-jukebox/dj-deck-preference';
import { MINI_PLAYER_TOP_PX, MiniJukeboxComponent } from '@axe/features/media/mini-jukebox/mini-jukebox.component';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { dockStandIns } from '@axe/testing/docked-stand-ins';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { ToolDockDirective } from '@axe/ui/directives/tool-dock.directive';

function addBackgroundSound(identifier: string, name: string): void {
  const audio = AudioFile.createEmpty(identifier);
  const context = (audio as unknown as { context: Record<string, unknown> }).context;
  context['blob'] = new Blob(['x']);
  context['url'] = 'blob:x';
  context['name'] = name;
  AudioStorage.instance.add(audio);
  AudioTag.create(identifier).tag = AUDIO_TAG_BGS;
}

function addMusic(identifier: string, name: string): void {
  const audio = AudioFile.createEmpty(identifier, name);
  const context = (audio as unknown as { context: Record<string, unknown> }).context;
  context['blob'] = new Blob(['x']);
  context['url'] = 'blob:x';
  AudioStorage.instance.add(audio);
}

describe('MiniJukeboxComponent', () => {
  let fixture: ComponentFixture<MiniJukeboxComponent>;

  const line = (): HTMLElement | null =>
    fixture.nativeElement.querySelector('[data-testid="mini-jukebox-background-sounds"]');

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [MiniJukeboxComponent],
      providers: [...TEST_PROVIDERS],
    });
    if (!ObjectStore.instance.get<Jukebox>('Jukebox')) new Jukebox('Jukebox').initialize();
    vi.spyOn(LoopPlayer.prototype, 'start').mockImplementation(() => {});
    vi.spyOn(LoopPlayer.prototype, 'stop').mockImplementation(() => {});
    fixture = TestBed.createComponent(MiniJukeboxComponent);
  });

  afterEach(() => {
    AudioStorage.instance.audios.forEach((audio) => AudioStorage.instance.delete(audio.identifier));
    vi.restoreAllMocks();
  });

  it('stands at the top right of the table under the badge of the recording, and shrinks to an icon at its foot, beside panels docked at the side', async () => {
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1280);
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);
    dockStandIns({ right: 300 });
    fixture.detectChanges();
    await fixture.whenStable();
    const player = fixture.nativeElement.querySelector('.player') as HTMLElement;
    const tableRight = 1280 - 300 - 2 * DOCK_ISLAND_GAP_PX;

    expect(player.style.left).toBe(`${tableRight - player.offsetWidth - 37}px`);
    expect(player.style.top).toBe(`${MINI_PLAYER_TOP_PX}px`);

    fixture.componentInstance.toggleMinimize();
    expect(player.style.left).toBe(`${tableRight - 64}px`);
    expect(player.style.top).toBe('736px');
  });

  it('is numbered among the panels, drawn in front of one brought forward before it once it is pressed', async () => {
    const panel = document.createElement('div');
    panel.setAttribute('data-window-stack', '');
    panel.style.zIndex = '5';
    document.body.append(panel);
    fixture.detectChanges();
    await fixture.whenStable();
    const player = fixture.nativeElement.querySelector('.player') as HTMLElement;

    player
      .querySelector<HTMLElement>('.player-top')!
      .dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 10, clientY: 10 }));
    document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: 10, clientY: 10 }));

    expect([panel.style.zIndex, player.style.zIndex]).toEqual(['1', '2']);
    panel.remove();
  });

  it('opens where a hand last put it in this browser, and comes back there out of its icon', async () => {
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1280);
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);
    const layout = TestBed.inject(WidgetLayoutService);
    layout.remember(WIDGET_MINI_PLAYER, { left: 200, top: 300 });
    fixture.detectChanges();
    await fixture.whenStable();
    const player = fixture.nativeElement.querySelector('.player') as HTMLElement;

    expect([player.style.left, player.style.top]).toEqual(['200px', '300px']);

    fixture.componentInstance.toggleMinimize();
    fixture.componentInstance.toggleMinimize();

    expect([player.style.left, player.style.top]).toEqual(['200px', '300px']);
    layout.forget(WIDGET_MINI_PLAYER);
  });

  it('comes out of its icon as it docks, and stays out there, where the head it is drawn with folds it', async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    const player = fixture.componentInstance;
    const toolDock = fixture.debugElement.query(By.directive(ToolDockDirective)).injector.get(ToolDockDirective);
    player.toggleMinimize();

    toolDock.docking.set({ spot: { side: 'right', order: 0 }, before: { left: 0, top: 0, width: 300, height: 150 } });
    fixture.detectChanges();

    expect(player.isMinimized()).toBe(false);

    player.toggleMinimize();

    expect(player.isMinimized()).toBe(false);
  });

  it('keeps the last sound played picked out once the jukebox stops', async () => {
    const jukebox = ObjectStore.instance.get<Jukebox>('Jukebox')!;
    const lastPlayed = () =>
      (fixture.componentInstance as unknown as { lastAudioIdentifier(): string }).lastAudioIdentifier();

    jukebox.audioIdentifier = 'bgm-1';
    await Promise.resolve();
    expect(lastPlayed()).toBe('bgm-1');

    jukebox.audioIdentifier = '';
    await Promise.resolve();
    expect(lastPlayed()).toBe('bgm-1');
  });

  describe('the track name too long for its box', () => {
    let textWidth: number;
    let measured: number;

    beforeEach(() => {
      measured = 0;
      vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(() => {
        measured++;
        return textWidth;
      });
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(100);
      addBackgroundSound('long-name', 'とても長い名前の曲');
      addBackgroundSound('short-name', '短い曲');
    });

    const title = (): HTMLElement => fixture.nativeElement.querySelector('.whitespace-nowrap');

    it('slides by how far it runs over, and stays still once a name that fits takes its place', async () => {
      const jukebox = ObjectStore.instance.get<Jukebox>('Jukebox')!;
      textWidth = 300;
      jukebox.audioIdentifier = 'long-name';
      await fixture.whenStable();

      expect(fixture.componentInstance.isTitleScrolling()).toBe(true);
      expect(title().style.getPropertyValue('--scroll-dist')).toBe('-200px');

      textWidth = 60;
      jukebox.audioIdentifier = 'short-name';
      await Promise.resolve();
      await fixture.whenStable();

      expect(fixture.componentInstance.isTitleScrolling()).toBe(false);
      expect(title().style.getPropertyValue('--scroll-dist')).toBe('');
      jukebox.audioIdentifier = '';
    });

    it('is not measured again by a draw that changes neither the name nor its box', async () => {
      const jukebox = ObjectStore.instance.get<Jukebox>('Jukebox')!;
      textWidth = 300;
      jukebox.audioIdentifier = 'long-name';
      await fixture.whenStable();
      const before = measured;

      fixture.componentInstance.isPlaylistOpen.set(true);
      await fixture.whenStable();

      expect(fixture.nativeElement.querySelector('.playlist-dropdown')).not.toBeNull();
      expect(measured).toBe(before);
      jukebox.audioIdentifier = '';
    });
  });

  describe('what each role may touch', () => {
    const control = (testId: string) =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`)!;

    beforeEach(() => {
      PeerCursor.createMyCursor();
      addBackgroundSound('rain', 'Rain');
      BackgroundSound.start('rain');
      ObjectStore.instance.get<Jukebox>('Jukebox')!.isPlaying = true;
    });

    afterEach(() => BackgroundSound.stopAll());

    it('greys out the room’s music and background sounds for a guest', async () => {
      PeerCursor.myCursor.role = PeerRole.Guest;
      await fixture.whenStable();

      for (const testId of [
        'mini-jukebox-play-pause',
        'mini-jukebox-shuffle',
        'mini-jukebox-repeat',
        'mini-jukebox-background-stop-all',
      ]) {
        expect(control(testId).disabled, testId).toBe(true);
      }
    });

    it('lets a player pause the room’s music, and leaves shuffle and repeat to the game master', async () => {
      const t = TestBed.inject(TRANSLATE_FN);
      PeerCursor.myCursor.role = PeerRole.Player;
      await fixture.whenStable();

      expect(control('mini-jukebox-play-pause').disabled).toBe(false);
      expect(control('mini-jukebox-background-stop-all').disabled).toBe(false);
      for (const testId of ['mini-jukebox-shuffle', 'mini-jukebox-repeat']) {
        expect(control(testId).disabled, testId).toBe(true);
        expect(control(testId).title, testId).toContain(t('feature.media.jukebox.gmOnlySuffix'));
      }
    });

    it('gives the game master shuffle and repeat', async () => {
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      await fixture.whenStable();

      expect(control('mini-jukebox-shuffle').disabled).toBe(false);
      expect(control('mini-jukebox-repeat').disabled).toBe(false);
    });
  });

  describe('the line of background sounds', () => {
    it('is not shown while none is playing', async () => {
      await fixture.whenStable();

      expect(line()).toBeNull();
    });

    it('names the ones playing, in the order they were started', async () => {
      addBackgroundSound('rain', 'Rain');
      addBackgroundSound('fire', 'Campfire');
      BackgroundSound.start('rain')!.startedAt = 100;
      BackgroundSound.start('fire')!.startedAt = 200;
      await fixture.whenStable();

      expect(line()?.textContent).toContain('Rain · Campfire');
    });

    it('stops them all for the room, and goes', async () => {
      addBackgroundSound('rain', 'Rain');
      BackgroundSound.start('rain');
      await fixture.whenStable();

      line()!.querySelector<HTMLButtonElement>('[data-testid="mini-jukebox-background-stop-all"]')!.click();
      await fixture.whenStable();

      expect(BackgroundSound.playing()).toEqual([]);
      expect(line()).toBeNull();
    });
  });

  describe('the line of the jingle', () => {
    const jingleLine = (): HTMLElement | null =>
      fixture.nativeElement.querySelector('[data-testid="mini-jukebox-jingle"]');

    afterEach(() => {
      ObjectStore.instance.get<Jukebox>('Jukebox')?.stop();
    });

    it('names the jingle sounding, as the panel does, and skips it for the room', async () => {
      vi.spyOn(AudioPlayer.prototype, 'play').mockImplementation(() => {});
      vi.spyOn(AudioPlayer.prototype, 'stop').mockImplementation(() => {});
      const t = TestBed.inject(TRANSLATE_FN);
      addMusic('town', 'Town');
      addMusic('fanfare', 'Fanfare');
      const jukebox = ObjectStore.instance.get<Jukebox>('Jukebox')!;
      jukebox.play('town');
      jukebox.playJingle('fanfare');
      await fixture.whenStable();

      expect(jingleLine()?.querySelector('[data-testid="mini-jukebox-jingle-name"]')?.textContent?.trim()).toBe(
        'Fanfare'
      );
      expect(jingleLine()?.title).toBe(t('feature.media.jukebox.jingleThenResume', { name: 'Town' }));

      jingleLine()!.querySelector<HTMLButtonElement>('[data-testid="mini-jukebox-jingle-skip"]')!.click();
      await fixture.whenStable();

      expect(jukebox.isPlaying).toBe(true);
      expect(jingleLine()).toBeNull();
    });
  });

  describe('the DJ deck', () => {
    const toggle = () =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
        '[data-testid="mini-jukebox-dj-deck-toggle"]'
      )!;
    const deck = () => (fixture.nativeElement as HTMLElement).querySelector('dj-deck');

    it('is closed until opened, then opens under the player and is remembered in this browser', async () => {
      addMusic('town', 'Town');
      await fixture.whenStable();
      expect(deck()).toBeNull();
      expect(toggle().getAttribute('aria-pressed')).toBe('false');

      toggle().click();
      await fixture.whenStable();

      expect(deck()).not.toBeNull();
      expect(localStorage.getItem(STORAGE_KEYS.djDeckOpen)).toBe('1');
      expect(readDeckOpen()).toBe(true);

      toggle().click();
      await fixture.whenStable();
      expect(deck()).toBeNull();
      expect(readDeckOpen()).toBe(false);
    });
  });

  describe('with no track in the room', () => {
    const shown = (testId: string): HTMLElement | null =>
      (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${testId}"]`);
    const seekBar = () => (fixture.nativeElement as HTMLElement).querySelector('.seek-bar');
    const volume = () =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('input[type="range"][max="1"]');

    beforeEach(() => {
      PeerCursor.createMyCursor();
      PeerCursor.myCursor.role = PeerRole.Player;
    });

    afterEach(() => {
      for (const playlist of Playlist.all()) if (!playlist.isDefault) playlist.destroy();
      BackgroundSound.stopAll();
    });

    it('says so and offers adding tracks in the jukebox beside the volume, in place of controls that do nothing', async () => {
      const show = vi.spyOn(TestBed.inject(RoomPanelService), 'show').mockImplementation(() => {});
      await fixture.whenStable();

      expect(shown('mini-jukebox-no-tracks')?.textContent?.trim()).toBe('曲がまだありません');
      expect(shown('mini-jukebox-play-pause')).toBeNull();
      expect(shown('mini-jukebox-dj-deck-toggle')?.classList).toContain('hidden');
      expect(seekBar()).toBeNull();
      expect(volume()).not.toBeNull();

      shown('mini-jukebox-add-tracks')!.click();
      expect(show).toHaveBeenCalledWith('jukebox');
    });

    it('offers a guest, who may add none, only the volume', async () => {
      PeerCursor.myCursor.role = PeerRole.Guest;
      await fixture.whenStable();

      expect(shown('mini-jukebox-no-tracks')).not.toBeNull();
      expect(shown('mini-jukebox-add-tracks')).toBeNull();
      expect(volume()).not.toBeNull();
    });

    it('still names the background sounds playing', async () => {
      addBackgroundSound('rain', 'Rain');
      BackgroundSound.start('rain');
      await fixture.whenStable();

      expect(shown('mini-jukebox-no-tracks')).not.toBeNull();
      expect(line()?.textContent).toContain('Rain');
    });

    it('keeps every control for a track merely stopped, which play starts again', async () => {
      addMusic('town', 'Town');
      await fixture.whenStable();

      expect(shown('mini-jukebox-no-tracks')).toBeNull();
      expect(shown('mini-jukebox-add-tracks')).toBeNull();
      expect((shown('mini-jukebox-play-pause') as HTMLButtonElement).disabled).toBe(false);
      expect(seekBar()).not.toBeNull();
    });

    it('keeps the controls while a playlist lists tracks, which may yet arrive or be switched to', async () => {
      Playlist.create('Battle', ['not-here-yet']);
      await fixture.whenStable();

      expect(shown('mini-jukebox-no-tracks')).toBeNull();
      expect(shown('mini-jukebox-play-pause')).not.toBeNull();
    });
  });

  it('marks the places marked in the room track along the seek bar', async () => {
    const jukebox = ObjectStore.instance.get<Jukebox>('Jukebox')!;
    jukebox.audioIdentifier = 'marked';
    jukebox.isPlaying = true;
    vi.spyOn(Jukebox.prototype, 'duration', 'get').mockReturnValue(200);
    AudioProfile.setCues('marked', [50, null, 150, null]);
    await waitZeroTimeout();
    await fixture.whenStable();

    const marks = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[data-testid="mini-jukebox-cue-mark"]'),
    ];
    expect(marks.map((mark) => mark.style.left)).toEqual(['25%', '75%']);
  });
});
