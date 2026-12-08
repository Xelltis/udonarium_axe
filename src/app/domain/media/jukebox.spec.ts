import { AudioFile } from '@axe/core/storage/audio-file';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import { ObjectContext } from '@axe/core/sync/game-object';
import { AudioTag } from '@axe/domain/media/audio-tag';
import { Jukebox } from '@axe/domain/media/jukebox';
import { JukeboxPlayback, SILENT_PLAYBACK } from '@axe/domain/media/jukebox-playback';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';

/** A playback that only notes what the jukebox asks of it. */
function listening(): JukeboxPlayback & { asked: string[] } {
  const asked: string[] = [];
  return {
    ...SILENT_PLAYBACK,
    asked,
    play: () => void asked.push('play'),
    applyEffects: () => void asked.push('effects'),
  };
}

/** The update another peer sends of the jukebox, playing a track or silent. */
function sentByTheRoom(jukebox: Jukebox, playing: boolean): ObjectContext {
  const context = jukebox.toContext();
  context.syncData = { ...context.syncData, audioIdentifier: 'track', isPlaying: playing };
  return context;
}

describe('Jukebox and the playback it is heard through', () => {
  it('plays the room’s track once a playback is attached, where the room’s first update came before it', () => {
    const jukebox = new Jukebox('Jukebox-late');
    jukebox.apply(sentByTheRoom(jukebox, true));
    const playback = listening();

    jukebox.usePlayback(playback);

    expect(playback.asked).toEqual(['play']);
  });

  it('only puts the effects on where the room it first heard of was silent', () => {
    const jukebox = new Jukebox('Jukebox-quiet');
    jukebox.apply(sentByTheRoom(jukebox, false));
    const playback = listening();

    jukebox.usePlayback(playback);

    expect(playback.asked).toEqual(['effects']);
  });

  it('asks nothing of a playback attached before the room’s first update, and follows that update when it comes', () => {
    const jukebox = new Jukebox('Jukebox-early');
    const playback = listening();

    jukebox.usePlayback(playback);
    expect(playback.asked).toEqual([]);

    jukebox.apply(sentByTheRoom(jukebox, true));
    expect(playback.asked).toEqual(['play']);
  });
});

/** A playback that notes what the jukebox asks of it, the music held at a point in seconds. */
function hearing(soundingTime: number): JukeboxPlayback & { asked: string[] } {
  const asked: string[] = [];
  return {
    ...SILENT_PLAYBACK,
    soundingTime,
    asked,
    play: (startAt = 0, _quantized = false, resuming = false) =>
      void asked.push(resuming ? `play from ${startAt}` : `play ${startAt}`),
    stop: () => void asked.push('stop'),
    applyEffects: () => void asked.push('effects'),
    startJingle: () => void asked.push('jingle'),
    stopJingle: () => void asked.push('cut jingle'),
  };
}

function addReady(...identifiers: string[]): void {
  for (const identifier of identifiers) {
    const audio = AudioFile.createEmpty(identifier);
    const context = (audio as unknown as { context: Record<string, unknown> }).context;
    context['blob'] = new Blob(['x']);
    context['url'] = 'blob:x';
    AudioStorage.instance.add(audio);
  }
}

/** The update another peer sends of the jukebox, with these fields. */
function sent(jukebox: Jukebox, syncData: Record<string, unknown>): ObjectContext {
  const context = jukebox.toContext();
  context.syncData = { ...context.syncData, ...syncData };
  return context;
}

/** The fields of a jukebox holding the town track 42 seconds in under the fanfare, to go on after it. */
const FANFARE_OVER_TOWN = {
  audioIdentifier: 'town',
  isPlaying: false,
  startTime: 42,
  jingleAudioIdentifier: 'fanfare',
  jingleCount: 1,
  jingleOver: 'town',
  jingleResumes: true,
};

describe('Jukebox playing a jingle over the room’s music', () => {
  let jukebox: Jukebox;
  let playback: JukeboxPlayback & { asked: string[] };

  beforeEach(() => {
    addReady('town', 'battle', 'fanfare', 'victory', 'rain');
    jukebox = new Jukebox('Jukebox-jingle');
    playback = hearing(42);
    jukebox.usePlayback(playback);
  });

  afterEach(() => {
    AudioStorage.instance.audios.forEach((audio) => AudioStorage.instance.delete(audio.identifier));
    vi.restoreAllMocks();
  });

  /** Plays the town track and clears what was asked so far. */
  function playingTown(): void {
    jukebox.play('town');
    playback.asked.length = 0;
  }

  describe('on this peer', () => {
    it('holds the track playing where it sounds and plays the jingle over it', () => {
      playingTown();

      jukebox.playJingle('fanfare');

      expect(jukebox.isPlaying).toBe(false);
      expect(jukebox.audioIdentifier).toBe('town');
      expect(jukebox.startTime).toBe(42);
      expect(jukebox.jingle).toEqual({ identifier: 'fanfare', count: 1, over: 'town', resumes: true });
      expect(jukebox.isSounding).toBe(true);
      expect(playback.asked).toEqual(['stop', 'jingle']);
    });

    it('goes on from where the track was held once the jingle has played out', () => {
      playingTown();
      jukebox.playJingle('fanfare');
      playback.asked.length = 0;

      jukebox.hearJingleOut(jukebox.jingle!);

      expect(jukebox.isPlaying).toBe(true);
      expect(jukebox.audioIdentifier).toBe('town');
      expect(jukebox.jingle).toBeNull();
      expect(playback.asked).toEqual(['cut jingle', 'play from 42']);
    });

    it('brings the music back once only, however often the jingle is heard out', () => {
      playingTown();
      jukebox.playJingle('fanfare');
      const fanfare = jukebox.jingle!;
      jukebox.hearJingleOut(fanfare);
      playback.asked.length = 0;

      jukebox.hearJingleOut(fanfare);

      expect(playback.asked).toEqual([]);
    });

    it('leaves a track that was held held after the jingle', () => {
      playingTown();
      jukebox.pause();
      jukebox.playJingle('fanfare');
      playback.asked.length = 0;

      jukebox.hearJingleOut(jukebox.jingle!);

      expect(jukebox.isPaused).toBe(true);
      expect(jukebox.startTime).toBe(42);
      expect(playback.asked).toEqual(['cut jingle']);
    });

    it('falls silent after a jingle played over no music', () => {
      jukebox.playJingle('fanfare');
      expect(playback.asked).toEqual(['jingle']);

      jukebox.hearJingleOut(jukebox.jingle!);

      expect(jukebox.isSounding).toBe(false);
      expect(jukebox.audioIdentifier).toBe('');
    });

    it('is heard while any jingle sounds, and goes on only where the jingle gives the track back', () => {
      playingTown();
      jukebox.playJingle('fanfare');
      expect([jukebox.isSounding, jukebox.keepsPlaying]).toEqual([true, true]);

      jukebox.skipJingle();
      jukebox.pause();
      jukebox.playJingle('fanfare');
      expect([jukebox.isSounding, jukebox.keepsPlaying]).toEqual([true, false]);

      jukebox.stop();
      jukebox.playJingle('fanfare');
      expect([jukebox.isSounding, jukebox.keepsPlaying]).toEqual([true, false]);

      jukebox.stop();
      expect([jukebox.isSounding, jukebox.keepsPlaying]).toEqual([false, false]);
    });

    it('goes back to the same place after a second jingle played over the first', () => {
      playingTown();
      jukebox.playJingle('fanfare');
      const fanfare = jukebox.jingle!;
      jukebox.playJingle('victory');
      playback.asked.length = 0;

      jukebox.hearJingleOut(fanfare);
      expect(jukebox.jingle?.identifier).toBe('victory');
      expect(playback.asked).toEqual([]);

      jukebox.hearJingleOut(jukebox.jingle!);
      expect(jukebox.isPlaying).toBe(true);
      expect(jukebox.startTime).toBe(42);
      expect(playback.asked).toEqual(['cut jingle', 'play from 42']);
    });

    it('cuts the jingle for another track, and does not go back to the one it held', () => {
      playingTown();
      jukebox.playJingle('fanfare');
      const fanfare = jukebox.jingle!;
      playback.asked.length = 0;

      jukebox.play('battle');
      jukebox.hearJingleOut(fanfare);

      expect(jukebox.audioIdentifier).toBe('battle');
      expect(jukebox.jingle).toBeNull();
      expect(playback.asked).toEqual(['cut jingle', 'play 0']);
    });

    it('cuts the jingle and the music on a stop, with nothing to come back', () => {
      playingTown();
      jukebox.playJingle('fanfare');
      playback.asked.length = 0;

      jukebox.stop();

      expect(jukebox.audioIdentifier).toBe('');
      expect(jukebox.jingle).toBeNull();
      expect(jukebox.jingleAudioIdentifier).toBe('');
      expect(playback.asked).toEqual(['cut jingle', 'stop']);
    });

    it('cuts a jingle played over no music on a stop', () => {
      jukebox.playJingle('fanfare');

      jukebox.stop();

      expect(jukebox.isSounding).toBe(false);
    });

    it('brings the held music back at once on a resume, cutting the jingle', () => {
      playingTown();
      jukebox.playJingle('fanfare');
      playback.asked.length = 0;

      jukebox.resume();

      expect(jukebox.isPlaying).toBe(true);
      expect(jukebox.jingle).toBeNull();
      expect(playback.asked).toEqual(['cut jingle', 'play from 42']);
    });

    it('ends the jingle at once on a skip, as though it had played out', () => {
      playingTown();
      jukebox.playJingle('fanfare');
      playback.asked.length = 0;

      jukebox.skipJingle();

      expect(jukebox.isPlaying).toBe(true);
      expect(playback.asked).toEqual(['cut jingle', 'play from 42']);
    });

    it('goes back to where the held track was moved during the jingle', () => {
      playingTown();
      jukebox.playJingle('fanfare');
      jukebox.seek(10);
      playback.asked.length = 0;

      jukebox.hearJingleOut(jukebox.jingle!);

      expect(playback.asked).toEqual(['cut jingle', 'play from 10']);
    });

    it('leaves the music alone for a background sound or a file not here', () => {
      vi.spyOn(AudioTag, 'isBackgroundSound').mockImplementation((identifier) => identifier === 'rain');
      playingTown();

      jukebox.playJingle('rain');
      jukebox.playJingle('missing');

      expect(jukebox.isPlaying).toBe(true);
      expect(jukebox.jingle).toBeNull();
      expect(playback.asked).toEqual([]);
    });

    it('waits for the room on a seat whose writes a room server takes back', () => {
      vi.spyOn(PeerCursor, 'isMyselfKeptOffTable', 'get').mockReturnValue(true);
      playingTown();
      jukebox.playJingle('fanfare');
      playback.asked.length = 0;

      jukebox.hearJingleOut(jukebox.jingle!);

      expect(jukebox.jingle?.identifier).toBe('fanfare');
      expect(jukebox.isPlaying).toBe(false);
      expect(playback.asked).toEqual([]);
    });
  });

  describe('from the other peers', () => {
    beforeEach(() => {
      jukebox.apply(sent(jukebox, { audioIdentifier: 'town', isPlaying: true, startTime: 0 }));
      playback.asked.length = 0;
    });

    it('plays a jingle another peer started, holding the music as for a pause', () => {
      jukebox.apply(sent(jukebox, FANFARE_OVER_TOWN));

      expect(playback.asked).toEqual(['jingle', 'stop']);
    });

    it('brings the music back from where it was held as another peer moves the room on from the jingle', () => {
      jukebox.apply(sent(jukebox, FANFARE_OVER_TOWN));
      playback.asked.length = 0;

      jukebox.apply(sent(jukebox, { isPlaying: true, jingleAudioIdentifier: '' }));

      expect(playback.asked).toEqual(['cut jingle', 'play from 42']);
    });

    it('does not play again a jingle it heard out, sent back as it was by a room server', () => {
      jukebox.apply(sent(jukebox, FANFARE_OVER_TOWN));
      jukebox.hearJingleOut(jukebox.jingle!);
      playback.asked.length = 0;

      jukebox.apply(sent(jukebox, FANFARE_OVER_TOWN));

      expect(playback.asked).not.toContain('jingle');
    });

    it('does not bring a jingle back where an older version played over it and then held what it played', () => {
      jukebox.apply(sent(jukebox, FANFARE_OVER_TOWN));
      jukebox.apply(sent(jukebox, { audioIdentifier: 'battle', isPlaying: true, startTime: 0 }));
      playback.asked.length = 0;

      jukebox.apply(sent(jukebox, { audioIdentifier: 'battle', isPlaying: false, startTime: 9 }));

      expect(jukebox.jingle).toBeNull();
      expect(playback.asked).toEqual(['stop']);
    });
  });

  describe('for a peer joining while a jingle sounds', () => {
    it('plays it from its top, and goes back to the same place as the others', () => {
      const joining = new Jukebox('Jukebox-joining');
      const heard = hearing(0);
      joining.usePlayback(heard);

      joining.apply(sent(joining, FANFARE_OVER_TOWN));
      expect(heard.asked).toEqual(['effects', 'jingle']);

      joining.hearJingleOut(joining.jingle!);
      expect(heard.asked).toEqual(['effects', 'jingle', 'cut jingle', 'play from 42']);
    });

    it('plays it once a playback is attached, where the room’s first update came before it', () => {
      const joining = new Jukebox('Jukebox-joining-late');
      joining.apply(sent(joining, FANFARE_OVER_TOWN));
      const heard = hearing(0);

      joining.usePlayback(heard);

      expect(heard.asked).toEqual(['effects', 'jingle']);
    });
  });
});
