import { TestBed } from '@angular/core/testing';
import { GameSystemPrefetchService } from '@axe/application/dice/game-system-prefetch.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import { pictureEffectAskedInRoom } from '@axe/domain/character/picture-look-of';
import { newStatusAilment } from '@axe/domain/character/status-ailment';
import { StatusAilmentCatalog } from '@axe/domain/character/status-ailment-catalog';
import { looksAskedIn } from '@axe/domain/effect/effect-chat-token';
import { ChatSyntaxSourceService } from '@axe/features/chat/chat-input/chat-syntax-source.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ChatSyntaxSourceService', () => {
  let speaker: GameCharacter;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    speaker = GameCharacter.create('戦士', 1, '');
  });

  afterEach(() => {
    speaker.destroy();
    vi.restoreAllMocks();
  });

  it('offers the speaker’s names as a line is written without fetching or rolling a game system', () => {
    const systemFor = vi.spyOn(TestBed.inject(GameSystemPrefetchService), 'systemFor');

    const words = TestBed.inject(ChatSyntaxSourceService).completionWordsFor(speaker.identifier);

    expect(words.statuses.length).toBeGreaterThan(0);
    expect(systemFor).not.toHaveBeenCalled();
  });

  it('offers looks written as their tokens are read, a state the room gives a look among them', () => {
    StatusAilmentCatalog.instance.ailments = [{ ...newStatusAilment('猛毒'), look: 'color:tint/purple' }];
    try {
      const looks = TestBed.inject(ChatSyntaxSourceService).completionWordsFor(speaker.identifier).looks ?? [];

      expect(looks.length).toBeGreaterThan(40);
      for (const look of looks) {
        const [words] = looksAskedIn(`《${look}》`);
        expect(words === undefined ? null : pictureEffectAskedInRoom(words), look).toMatchObject({ kind: 'change' });
      }
      expect(looks.some((look) => look.endsWith(':猛毒'))).toBe(true);
    } finally {
      StatusAilmentCatalog.instance.ailments = [];
    }
  });
});
