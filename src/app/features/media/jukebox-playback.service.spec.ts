import { DestroyRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { JukeboxEngineService } from '@axe/application/media/jukebox-engine.service';
import { AudioFile } from '@axe/core/storage/audio-file';
import { AudioPlayer } from '@axe/core/storage/audio-player';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { AUDIO_ANALYSIS_VERSION } from '@axe/domain/media/audio-analysis';
import { AudioProfile } from '@axe/domain/media/audio-profile';
import { CutInLauncher } from '@axe/domain/media/cut-in-launcher';
import { Jukebox } from '@axe/domain/media/jukebox';
import { Playlist } from '@axe/domain/media/playlist';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import {
  formatTrackLength,
  formatTrackTime,
  JUKEBOX_CLOCK_MS,
  JukeboxPlaybackService,
} from '@axe/features/media/jukebox-playback.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

function addReady(...identifiers: string[]): void {
  for (const identifier of identifiers) {
    const audio = AudioFile.createEmpty(identifier);
    const context = (audio as unknown as { context: Record<string, unknown> }).context;
    context['blob'] = new Blob(['x']);
    context['url'] = 'blob:x';
    AudioStorage.instance.add(audio);
  }
}

describe('JukeboxPlaybackService', () => {
  let service: JukeboxPlaybackService;
  let jukebox: Jukebox;
  let launcher: CutInLauncher;
  let first: Playlist;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    TestBed.inject(JukeboxEngineService);
    jukebox = new Jukebox('Jukebox');
    jukebox.initialize();
    launcher = new CutInLauncher('CutInLauncher');
    launcher.initialize();
    first = new Playlist(Playlist.DEFAULT_IDENTIFIER);
    first.initialize();
    service = TestBed.inject(JukeboxPlaybackService);
    vi.spyOn(AudioPlayer.prototype, 'play').mockImplementation(() => {});
    vi.spyOn(AudioPlayer.prototype, 'stop').mockImplementation(() => {});
    vi.spyOn(AudioPlayer.prototype, 'seekTo').mockImplementation(() => {});
  });

  afterEach(() => {
    AudioStorage.instance.audios.forEach((audio) => AudioStorage.instance.delete(audio.identifier));
    vi.restoreAllMocks();
  });

  describe('the tempo of each sound', () => {
    it('is the tempo its beats come at, to a whole beat, for a sound read surely enough or set by hand', () => {
      addReady('steady', 'unsure', 'tapped');
      const reading = {
        version: AUDIO_ANALYSIS_VERSION,
        duration: 60,
        lufs: -14,
        peak: -1,
        start: 0,
        end: 60,
        bpm: 127.6,
        bar: 0.1,
        confidence: 0.8,
      };
      AudioProfile.share('steady', reading);
      AudioProfile.share('unsure', { ...reading, confidence: 0.1 });
      AudioProfile.setGrid('tapped', { bpm: 92.4, bar: 0 });

      expect([...service.tempos()]).toEqual([
        ['steady', 128],
        ['tapped', 92],
      ]);
    });
  });

  describe('the name a playlist goes by', () => {
    it('is the one it was given', () => {
      expect(service.labelOf(Playlist.create('Battle'))).toBe('Battle');
    });

    it('is a stand-in for the room’s first until it is named', () => {
      const t = TestBed.inject(TRANSLATE_FN);

      expect(service.labelOf(first)).toBe(t('feature.media.jukebox.playlistDefaultName'));
    });

    it('is a stand-in for one that came without a name', () => {
      const t = TestBed.inject(TRANSLATE_FN);
      const made = Playlist.create('');

      expect(service.labelOf(made)).toBe(t('feature.media.jukebox.playlistUntitled'));
    });
  });

  describe('play and pause', () => {
    it('pauses what is playing', () => {
      addReady('a');
      jukebox.play('a');

      service.togglePlayPause();

      expect(jukebox.isPaused).toBe(true);
    });

    it('goes on with what is paused', () => {
      addReady('a');
      jukebox.play('a');
      jukebox.pause();

      service.togglePlayPause();

      expect(jukebox.isPlaying).toBe(true);
      expect(jukebox.audioIdentifier).toBe('a');
    });

    it('starts the playlist when nothing is held, stopping the cut-ins that have no tag first', () => {
      addReady('a', 'b');
      first.entries = ['a', 'b'];
      const stopCutIns = vi.spyOn(launcher, 'stopBlankTagCutIn').mockImplementation(() => {});

      service.togglePlayPause();

      expect(stopCutIns).toHaveBeenCalledOnce();
      expect(jukebox.audioIdentifier).toBe('a');
    });
  });

  describe('jingles', () => {
    function addNamed(identifier: string, name: string): void {
      const audio = AudioFile.createEmpty(identifier, name);
      const context = (audio as unknown as { context: Record<string, unknown> }).context;
      context['blob'] = new Blob(['x']);
      context['url'] = 'blob:x';
      AudioStorage.instance.add(audio);
    }

    beforeEach(() => {
      addNamed('town', 'Town');
      addNamed('fanfare', 'Fanfare');
    });

    it('plays a track as a jingle over the music, stopping the cut-ins that have no tag first', () => {
      jukebox.play('town');
      const stopCutIns = vi.spyOn(launcher, 'stopBlankTagCutIn').mockImplementation(() => {});

      service.playJingle(AudioStorage.instance.get('fanfare')!);

      expect(stopCutIns).toHaveBeenCalledOnce();
      expect(jukebox.jingle?.identifier).toBe('fanfare');
      expect(jukebox.isPaused).toBe(true);
    });

    it('shows the jingle sounding and the track that goes on after it', async () => {
      jukebox.play('town');

      service.playJingle(AudioStorage.instance.get('fanfare')!);

      await vi.waitFor(() =>
        expect(service.jingle()).toEqual({ identifier: 'fanfare', name: 'Fanfare', returnsTo: 'Town' })
      );
      expect(service.isSounding()).toBe(true);
      expect(service.isPlaying()).toBe(false);
    });

    it('shows a jingle over music that was held as going back to nothing', async () => {
      jukebox.play('town');
      jukebox.pause();

      service.playJingle(AudioStorage.instance.get('fanfare')!);

      await vi.waitFor(() => expect(service.jingle()?.returnsTo).toBeNull());
    });

    it('skips the jingle, the music it held going on', async () => {
      jukebox.play('town');
      service.playJingle(AudioStorage.instance.get('fanfare')!);

      service.skipJingle();

      expect(jukebox.isPlaying).toBe(true);
      await vi.waitFor(() => expect(service.jingle()).toBeNull());
    });

    it('goes on with the held music on play, cutting the jingle', () => {
      jukebox.play('town');
      service.playJingle(AudioStorage.instance.get('fanfare')!);

      service.togglePlayPause();

      expect(jukebox.isPlaying).toBe(true);
      expect(jukebox.audioIdentifier).toBe('town');
      expect(jukebox.jingle).toBeNull();
    });
  });

  describe('moving between playlists', () => {
    it('starts the next playlist, going round to the first after the last', async () => {
      addReady('a', 'x');
      first.entries = ['a'];
      vi.spyOn(Date, 'now').mockReturnValue(1000);
      const battle = Playlist.create('Battle');
      battle.entries = ['x'];
      await Promise.resolve();

      service.stepPlaylist(1);
      expect(jukebox.playlistIdentifier).toBe(battle.identifier);
      expect(jukebox.audioIdentifier).toBe('x');

      await Promise.resolve();
      service.stepPlaylist(1);
      expect(jukebox.playlistIdentifier).toBe(first.identifier);
      expect(jukebox.audioIdentifier).toBe('a');
    });

    it('starts the previous playlist, going round to the last before the first', async () => {
      addReady('x');
      const battle = Playlist.create('Battle');
      battle.entries = ['x'];
      await Promise.resolve();

      service.stepPlaylist(-1);

      expect(jukebox.playlistIdentifier).toBe(battle.identifier);
    });

    it('stays put with only one playlist', () => {
      service.stepPlaylist(1);

      expect(jukebox.playlistIdentifier).toBe('');
    });
  });

  describe('what each role may change', () => {
    let logged: string[];

    function playAs(role: PeerRole, name = 'Alice'): void {
      PeerCursor.createMyCursor();
      PeerCursor.myCursor.role = role;
      PeerCursor.myCursor.name = name;
    }

    it('locks and unlocks the seek bar for the room from a player, and leaves it as it is for a guest', async () => {
      playAs(PeerRole.Player);
      const before = jukebox.isSeekLocked;

      service.toggleSeekLock();
      expect(jukebox.isSeekLocked).toBe(!before);
      await vi.waitFor(() => expect(service.isSeekLocked()).toBe(!before));

      playAs(PeerRole.Guest);
      await vi.waitFor(() => expect(service.canOperate()).toBe(false));
      service.toggleSeekLock();
      expect(jukebox.isSeekLocked).toBe(!before);
    });

    beforeEach(() => {
      logged = [];
      vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockImplementation((kind, text: string) => {
        if (kind === 'bgm') logged.push(decodeI18nMessage(text, TestBed.inject(TRANSLATE_FN)));
        return {} as ChatMessage;
      });
    });

    it('lets a guest only listen, leaving the room’s music as it is', () => {
      addReady('a', 'b');
      first.entries = ['a', 'b'];
      jukebox.play('a');
      playAs(PeerRole.Guest);

      service.togglePlayPause();
      service.next();
      service.previous();
      service.play(AudioStorage.instance.get('b')!);
      service.playFromPlaylist(first, AudioStorage.instance.get('b')!);
      service.seek(10);
      service.stop();

      expect(service.canOperate()).toBe(false);
      expect(jukebox.isPlaying).toBe(true);
      expect(jukebox.audioIdentifier).toBe('a');
      expect(AudioPlayer.prototype.seekTo).not.toHaveBeenCalled();
    });

    it('lets a guest neither play a jingle nor skip one', () => {
      addReady('a', 'j');
      jukebox.play('a');
      jukebox.playJingle('j');
      playAs(PeerRole.Guest);

      service.skipJingle();
      service.playJingle(AudioStorage.instance.get('a')!);

      expect(jukebox.jingle?.identifier).toBe('j');
      expect(jukebox.isPlaying).toBe(false);
    });

    it('lets a player play and stop, but not turn shuffle or repeat', () => {
      addReady('a');
      playAs(PeerRole.Player);

      service.play(AudioStorage.instance.get('a')!);
      expect(jukebox.audioIdentifier).toBe('a');
      service.cycleRepeatMode();
      service.toggleShuffle();

      expect(service.canOperate()).toBe(true);
      expect(service.canChangeModes()).toBe(false);
      expect(jukebox.repeatMode).toBe('one');
      expect(jukebox.shuffles).toBe(false);
      expect(logged).toEqual([]);
    });

    it('writes each turn of repeat by the game master to the system log, naming them', () => {
      const t = TestBed.inject(TRANSLATE_FN);
      playAs(PeerRole.GameMaster, 'Gina');

      service.cycleRepeatMode();
      service.cycleRepeatMode();
      service.cycleRepeatMode();

      expect(jukebox.repeatMode).toBe('one');
      expect(logged).toEqual([
        t('feature.media.jukebox.log.repeatNone', { name: 'Gina' }),
        t('feature.media.jukebox.log.repeatAll', { name: 'Gina' }),
        t('feature.media.jukebox.log.repeatOne', { name: 'Gina' }),
      ]);
    });

    it('writes each turn of shuffle by the game master to the system log, naming them', () => {
      const t = TestBed.inject(TRANSLATE_FN);
      playAs(PeerRole.GameMaster, 'Gina');

      service.toggleShuffle();
      service.toggleShuffle();

      expect(jukebox.shuffles).toBe(false);
      expect(logged).toEqual([
        t('feature.media.jukebox.log.shuffleOn', { name: 'Gina' }),
        t('feature.media.jukebox.log.shuffleOff', { name: 'Gina' }),
      ]);
    });
  });

  describe('the clock that what shows the track reads it again by', () => {
    function scope(): { destroyRef: DestroyRef; destroy(): void } {
      const callbacks: (() => void)[] = [];
      return {
        destroyRef: { onDestroy: (callback: () => void) => (callbacks.push(callback), () => {}) } as DestroyRef,
        destroy: () => callbacks.forEach((callback) => callback()),
      };
    }

    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('stands still while nothing follows it', () => {
      vi.advanceTimersByTime(JUKEBOX_CLOCK_MS * 4);

      expect(service.clock()).toBe(0);
    });

    it('goes on one timer however many follow it, until the last has gone', () => {
      const setTimer = vi.spyOn(globalThis, 'setInterval');
      const panel = scope();
      const player = scope();
      service.followClock(panel.destroyRef);
      service.followClock(player.destroyRef);

      vi.advanceTimersByTime(JUKEBOX_CLOCK_MS * 2);
      expect(service.clock()).toBe(2);
      expect(setTimer).toHaveBeenCalledTimes(1);

      panel.destroy();
      vi.advanceTimersByTime(JUKEBOX_CLOCK_MS);
      expect(service.clock()).toBe(3);

      player.destroy();
      vi.advanceTimersByTime(JUKEBOX_CLOCK_MS * 4);
      expect(service.clock()).toBe(3);
    });

    it('moves how far through the track it is on with each tick, and no further than its end', () => {
      const following = scope();
      service.followClock(following.destroyRef);
      vi.spyOn(service, 'duration').mockReturnValue(200);
      const position = vi.spyOn(service, 'position').mockReturnValue(50);
      expect(service.progress()).toBe(0.25);

      position.mockReturnValue(100);
      expect(service.progress()).toBe(0.25);
      vi.advanceTimersByTime(JUKEBOX_CLOCK_MS);
      expect(service.progress()).toBe(0.5);

      position.mockReturnValue(201);
      vi.advanceTimersByTime(JUKEBOX_CLOCK_MS);
      expect(service.progress()).toBe(1);
      following.destroy();
    });
  });

  it('remembers how long a paused track is, for the time it shows', () => {
    addReady('a');
    jukebox.play('a');
    vi.spyOn(Jukebox.prototype, 'duration', 'get').mockReturnValue(200);
    expect(service.duration()).toBe(200);
    vi.spyOn(AudioPlayer.prototype, 'currentTime', 'get').mockReturnValue(30);
    jukebox.pause();
    vi.spyOn(Jukebox.prototype, 'duration', 'get').mockReturnValue(NaN);

    expect(service.duration()).toBe(200);
    expect(service.position()).toBe(30);
  });
});

describe('reading out a track', () => {
  it('reads a point in it as the whole seconds gone', () => {
    expect(formatTrackTime(5.99)).toBe('0:05');
    expect(formatTrackTime(65.4)).toBe('1:05');
    expect(formatTrackTime(Number.NaN)).toBe('0:00');
  });

  it('reads its length to the nearest second, as one decoded a few samples short of six seconds is six', () => {
    expect(formatTrackLength(5.999886621315193)).toBe('0:06');
    expect(formatTrackLength(65.4)).toBe('1:05');
    expect(formatTrackLength(Number.POSITIVE_INFINITY)).toBe('0:00');
  });
});
