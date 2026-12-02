import {
  type Jingle,
  jingleCue,
  type JingleFields,
  jingleOver,
  liveJingle,
  liveJingleIn,
  sameJingle,
} from '@axe/domain/media/jingle';

/** A jukebox holding a track, playing or held, with or without a jingle over it. */
function fields(overrides: Partial<JingleFields> = {}): JingleFields {
  return { audioIdentifier: 'town', isPlaying: true, ...overrides };
}

/** The fields a jingle is written to, over the jukebox it came in over. */
function withJingle(jingle: Jingle, overrides: Partial<JingleFields> = {}): JingleFields {
  return {
    audioIdentifier: jingle.over,
    isPlaying: false,
    jingleAudioIdentifier: jingle.identifier,
    jingleCount: jingle.count,
    jingleOver: jingle.over,
    jingleResumes: jingle.resumes,
    ...overrides,
  };
}

describe('jingle', () => {
  describe('a jingle coming in over the music', () => {
    it('goes back to the track that was playing', () => {
      expect(jingleOver(fields(), 'fanfare')).toEqual({ identifier: 'fanfare', count: 1, over: 'town', resumes: true });
    });

    it('leaves a track that was held held', () => {
      expect(jingleOver(fields({ isPlaying: false }), 'fanfare')).toEqual({
        identifier: 'fanfare',
        count: 1,
        over: 'town',
        resumes: false,
      });
    });

    it('goes back to nothing where no track was held', () => {
      expect(jingleOver(fields({ audioIdentifier: '', isPlaying: false }), 'fanfare')).toEqual({
        identifier: 'fanfare',
        count: 1,
        over: '',
        resumes: false,
      });
    });

    it('counts on from the jingles before it', () => {
      expect(jingleOver(fields({ jingleCount: 4 }), 'fanfare').count).toBe(5);
    });

    it('counts from none where the count is missing or not a number, as an older version leaves it', () => {
      expect(jingleOver(fields({ jingleCount: undefined }), 'fanfare').count).toBe(1);
      expect(jingleOver(fields({ jingleCount: Number('x') }), 'fanfare').count).toBe(1);
    });

    it('takes the place of a jingle still sounding and goes back to where that one would have', () => {
      const first = jingleOver(fields(), 'fanfare');

      const second = jingleOver(withJingle(first), 'victory');

      expect(second).toEqual({ identifier: 'victory', count: 2, over: 'town', resumes: true });
    });

    it('over a jingle that held its track held, leaves it held', () => {
      const first = jingleOver(fields({ isPlaying: false }), 'fanfare');

      expect(jingleOver(withJingle(first), 'victory').resumes).toBe(false);
    });
  });

  describe('the jingle sounding', () => {
    const jingle = jingleOver(fields(), 'fanfare');

    it('is the one written while the track it came in over stays held', () => {
      expect(liveJingle(withJingle(jingle))).toEqual(jingle);
    });

    it('is none once the music plays again, whoever started it', () => {
      expect(liveJingle(withJingle(jingle, { isPlaying: true }))).toBeNull();
    });

    it('is none once the held track was changed for another, as an older version does and then holds it', () => {
      expect(liveJingle(withJingle(jingle, { audioIdentifier: 'battle' }))).toBeNull();
    });

    it('is none once the held track was let go', () => {
      expect(liveJingle(withJingle(jingle, { audioIdentifier: '' }))).toBeNull();
    });

    it('is none once let go of', () => {
      expect(liveJingle(withJingle(jingle, { jingleAudioIdentifier: '' }))).toBeNull();
    });

    it('is none for a jukebox that never played one, as an older version sends it', () => {
      expect(liveJingle(fields({ isPlaying: false }))).toBeNull();
    });

    it('goes back to nothing where its track is gone from the fields, though it was written to', () => {
      expect(liveJingle(withJingle(jingle, { jingleOver: '', audioIdentifier: '' }))?.resumes).toBe(false);
    });

    it('is read the same from the fields of a recording', () => {
      const recorded: Record<string, unknown> = { ...withJingle(jingle) };

      expect(liveJingleIn((name) => recorded[name])).toEqual(jingle);
    });

    it('is none in a recording of fields no jingle was written to', () => {
      const recorded: Record<string, unknown> = { audioIdentifier: 'town', isPlaying: false };

      expect(liveJingleIn((name) => recorded[name])).toBeNull();
    });
  });

  describe('what a peer does as the jingle changes', () => {
    const first: Jingle = { identifier: 'fanfare', count: 1, over: 'town', resumes: true };
    const second: Jingle = { identifier: 'victory', count: 2, over: 'town', resumes: true };

    it('starts one that comes in', () => {
      expect(jingleCue(null, first, null)).toBe('start');
    });

    it('starts one that takes the place of another', () => {
      expect(jingleCue(first, second, null)).toBe('start');
    });

    it('starts the same sound played as a jingle again', () => {
      expect(jingleCue(first, { ...first, count: 2 }, first)).toBe('start');
    });

    it('cuts one that is over', () => {
      expect(jingleCue(first, null, null)).toBe('stop');
    });

    it('carries on with one still sounding', () => {
      expect(jingleCue(first, first, null)).toBe('keep');
      expect(jingleCue(null, null, null)).toBe('keep');
    });

    it('does not start again one already heard to its end, as when it is sent back as it was', () => {
      expect(jingleCue(null, first, first)).toBe('keep');
    });

    it('cuts the one sounding for one already heard, rather than start that again', () => {
      expect(jingleCue(second, first, first)).toBe('stop');
    });
  });

  describe('one and the same jingle', () => {
    it('is the same sound counted the same', () => {
      expect(
        sameJingle(
          { identifier: 'a', count: 1, over: '', resumes: false },
          { identifier: 'a', count: 1, over: 'b', resumes: true }
        )
      ).toBe(true);
    });

    it('is not one counted otherwise or another sound, nor none', () => {
      const jingle: Jingle = { identifier: 'a', count: 1, over: '', resumes: false };
      expect(sameJingle(jingle, { ...jingle, count: 2 })).toBe(false);
      expect(sameJingle(jingle, { ...jingle, identifier: 'b' })).toBe(false);
      expect(sameJingle(jingle, null)).toBe(false);
      expect(sameJingle(null, null)).toBe(false);
    });
  });
});
