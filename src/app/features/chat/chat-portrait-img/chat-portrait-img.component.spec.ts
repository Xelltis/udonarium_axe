import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ChatClockService } from '@axe/application/chat/chat-clock.service';
import { ChatPreferencesService } from '@axe/application/chat/chat-preferences.service';
import { PortraitScaleService } from '@axe/application/chat/portrait-scale.service';
import { PortraitStageService } from '@axe/application/chat/portrait-stage.service';
import { SPEECH_BUBBLE_WAIT_MS } from '@axe/application/chat/speech-bubble.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import type { PanelFrame } from '@axe/application/ui/panel.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { ThemeService } from '@axe/application/ui/theme.service';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { GameCharacter } from '@axe/domain/character/game-character';
import { setPortraitScale } from '@axe/domain/character/portrait-folders';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { PORTRAIT_CUE_MS } from '@axe/domain/chat/portrait-cue';
import { STAGED_LINE_MS } from '@axe/domain/chat/staged-line';
import type { DockSide } from '@axe/domain/ui/panel-dock';
import { encodeVnEmote, VN_EMOTE_DEFAULT, VN_EMOTION_MARK_CHARS } from '@axe/domain/visual-novel/vn-emote';
import { ChatPortraitImageComponent } from '@axe/features/chat/chat-portrait-img/chat-portrait-img.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { BalloonOutlineComponent } from '@axe/ui/balloon/balloon-outline.component';
import { EffectPictureComponent } from '@axe/ui/components/effect-picture/effect-picture.component';

describe('ChatPortraitImageComponent', () => {
  let component: ChatPortraitImageComponent;
  let fixture: ComponentFixture<ChatPortraitImageComponent>;
  let objectChange: ObjectChangeService;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [ChatPortraitImageComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
  });

  let chatTab: ChatTab;

  /** The wrapper the portrait standing in a place moves with. */
  const motionAt = (pos: number) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
      `[data-portrait-pos="${pos}"] [data-testid="portrait-motion"]`
    );
  const marks = () =>
    [...(fixture.nativeElement as HTMLElement).querySelectorAll('[data-testid="portrait-emotion-mark"]')].map((mark) =>
      mark.textContent?.trim()
    );

  beforeEach(() => {
    fixture = TestBed.createComponent(ChatPortraitImageComponent);
    component = fixture.componentInstance;
    objectChange = TestBed.inject(ObjectChangeService);

    chatTab = ChatTabList.instance.addChatTab('立ち絵テスト');
    fixture.componentRef.setInput('chatTabidentifier', chatTab.identifier);
  });

  afterEach(() => {
    ChatTabList.instance.removeChild(chatTab);
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('listening', () => {
    it('reads the file version for the portraits', () => {
      const spy = vi.spyOn(objectChange, 'fileVersion');
      fixture.detectChanges();
      void component.portraitSlots();
      expect(spy).toHaveBeenCalled();
    });

    it('reads the version signal for the tab', () => {
      const spy = vi.spyOn(objectChange, 'versionOf');
      fixture.detectChanges();
      void component.chatTab;
      expect(spy).toHaveBeenCalledWith(component.chatTabidentifier());
    });
  });

  describe('the effects a standing picture is drawn with', () => {
    const BURNING = 'color:tint/orange glow:orange motion:tremble';
    let picture: string;
    let at = 1000;

    beforeEach(() => {
      picture = ImageStorage.instance.add('hero-band.png').identifier;
      ChatTabList.instance.isPortraitInWindow = true;
      ChatTabList.instance.isKeepPortraitOutWindow = true;
      ChatTabList.instance.portraitHeight = 200;
    });

    afterEach(() => {
      ImageStorage.instance.delete(picture);
      ChatTabList.instance.isPortraitInWindow = false;
      ChatTabList.instance.isKeepPortraitOutWindow = false;
    });

    /** Stands the picture in slot 4 with a line, which keeps the effects given, or none as a line of an older version. */
    async function stand(pictureEffects?: string): Promise<void> {
      chatTab.addMessage({
        from: 'user-1',
        name: 'ヒロ',
        imageIdentifier: picture,
        imagePos: 4,
        text: '行くぞ',
        timestamp: at++,
        ...(pictureEffects === undefined ? {} : { pictureEffects }),
      });
      await Promise.resolve();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    }

    const drawn = () => fixture.debugElement.query(By.directive(EffectPictureComponent));

    it('draws it with the effects of the line that stood it there, moving, at the height of the band', async () => {
      await stand(BURNING);

      expect(component.portraitSlots()[4].effects).toBe(BURNING);
      const effectPicture = drawn().componentInstance as EffectPictureComponent;
      expect([effectPicture.effects(), effectPicture.moving(), effectPicture.pictureHeightPx()]).toEqual([
        BURNING,
        true,
        200,
      ]);
      expect((drawn().nativeElement as HTMLElement).querySelector('img')?.getAttribute('src')).toBe('hero-band.png');
    });

    it('draws it as it always was once a line that kept none stands it there again', async () => {
      await stand(BURNING);
      await stand();

      expect(component.portraitSlots()[4].effects).toBe('');
      expect(drawn()).toBeNull();
      expect(fixture.nativeElement.querySelectorAll('.pos img')).toHaveLength(1);
    });
  });

  describe('in-window band', () => {
    let imageIdentifier: string;

    beforeEach(() => {
      imageIdentifier = ImageStorage.instance.add('portrait-band.png').identifier;
      const identifiers = chatTab.imageIdentifier.slice();
      identifiers[0] = imageIdentifier;
      chatTab.imageIdentifier = identifiers;
      chatTab.imageDispFlag[0] = true;
      ChatTabList.instance.isKeepPortraitOutWindow = true;
      ChatTabList.instance.portraitHeight = 200;
      fixture.detectChanges();
    });

    afterEach(() => {
      ImageStorage.instance.delete(imageIdentifier);
      ChatTabList.instance.isPortraitInWindow = false;
      ChatTabList.instance.isKeepPortraitOutWindow = false;
    });

    it('reserves no room while the portraits float outside the window', async () => {
      ChatTabList.instance.isPortraitInWindow = false;
      await Promise.resolve();
      expect(component.bandHeight()).toBe(0);
      expect(component.slotTop(200)).toBe(-228);
    });

    it('reserves the portrait height once they move into the window', async () => {
      ChatTabList.instance.isPortraitInWindow = true;
      await Promise.resolve();
      expect(component.bandHeight()).toBe(200);
      expect(component.slotTop(200)).toBe(0);
    });

    describe('one character standing larger or smaller than the others', () => {
      const pictures = () =>
        [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[data-portrait-pos]')].map(
          (place) => {
            const down = Number(/translateY\((-?[\d.]+)px\)/.exec(place.style.transform)![1]);
            return {
              height: place.querySelector('img')!.style.height,
              foot: down + parseInt(place.querySelector('img')!.style.height),
            };
          }
        );
      let mira: GameCharacter;

      beforeEach(async () => {
        ChatTabList.instance.isPortraitInWindow = true;
        mira = GameCharacter.create('ミラ', 1, '');
        mira.createDataElements();
        chatTab.addMessage({
          from: 'user-1',
          text: '…',
          timestamp: 5,
          name: 'ミラ',
          imageIdentifier,
          imagePos: 6,
          sendFrom: mira.identifier,
        });
        await Promise.resolve();
        fixture.detectChanges();
      });

      afterEach(() => mira.destroy());

      it('leaves the others as they stand, all their feet on one line, and the band as high as the tallest', async () => {
        expect(pictures().map(({ height }) => height)).toEqual(['200px', '200px']);

        TestBed.inject(PortraitScaleService).setScaleOf('ミラ', 120);
        fixture.detectChanges();
        expect(pictures()).toEqual([
          { height: '200px', foot: 240 },
          { height: '240px', foot: 240 },
        ]);
        expect(component.bandHeight()).toBe(240);

        ChatTabList.instance.isPortraitInWindow = false;
        ChatTabList.instance.isKeepPortraitOutWindow = true;
        fixture.componentRef.setInput('isTilteTop', true);
        await Promise.resolve();
        fixture.detectChanges();
        expect(pictures().map(({ foot }) => foot)).toEqual([-28, -28]);
      });

      it('works out the portraits no more as the character moves about and is hurt', () => {
        const before = component.portraitSlots();
        objectChange.notifyChanged(mira.identifier);
        fixture.detectChanges();

        expect(component.portraitSlots()).toBe(before);
      });

      it('counts in how large the character is kept at itself, for everyone in the room', () => {
        setPortraitScale(mira.imageDataElement!, 0.5);
        objectChange.notifyChanged(mira.identifier);
        TestBed.inject(PortraitScaleService).setScaleOf('ミラ', 80);
        fixture.detectChanges();

        expect(pictures().map(({ height }) => height)).toEqual(['200px', '80px']);
      });
    });

    it('reserves nothing when every slot is hidden', async () => {
      ChatTabList.instance.isPortraitInWindow = true;
      chatTab.hidePortraitPos(0);
      await Promise.resolve();
      expect(component.bandHeight()).toBe(0);
    });

    describe('as its speaker speaks', () => {
      beforeEach(() => {
        vi.useFakeTimers();
        vi.spyOn(TestBed.inject(ChatClockService), 'now').mockImplementation(() => Date.now());
        ChatTabList.instance.isPortraitInWindow = true;
      });

      afterEach(() => {
        TestBed.inject(ChatPreferencesService).setPortraitHop(true);
        TestBed.tick();
        vi.useRealTimers();
      });

      async function speak(staging: Partial<typeof VN_EMOTE_DEFAULT> = {}): Promise<void> {
        chatTab.addMessage({
          from: 'user-1',
          name: 'ヒロ',
          imageIdentifier,
          imagePos: 0,
          text: '行くぞ',
          timestamp: Date.now(),
          vnEmote: encodeVnEmote({ ...VN_EMOTE_DEFAULT, ...staging }),
        });
        await Promise.resolve();
        await Promise.resolve();
        fixture.detectChanges();
      }

      it('hops the speaker on a line that asks for nothing', async () => {
        await speak();
        expect(motionAt(0)?.classList).toContain('animate-vn-hop');
        expect(marks()).toEqual([]);
      });

      it('moves the speaker as the line asks and puts its mark over the head, both for a while', async () => {
        await speak({ portraitEmote: 'tremble', emotionMark: 'surprise' });
        expect(motionAt(0)?.classList).toContain('animate-vn-tremble');
        expect(marks()).toEqual(['！']);

        vi.advanceTimersByTime(PORTRAIT_CUE_MS);
        fixture.detectChanges();
        expect(motionAt(0)?.classList).not.toContain('animate-vn-tremble');
        expect(marks()).toEqual([]);
      });

      it('slams the sudden ！？ over the head, starts the speaker and bursts lines behind it, all for a while', async () => {
        const root = fixture.nativeElement as HTMLElement;
        await speak({ emotionMark: 'shock' });
        expect(motionAt(0)?.classList).toContain('animate-vn-jolt');
        expect(root.querySelector('[data-portrait-pos="0"] [data-testid="emotion-mark-shock"]')).not.toBeNull();
        expect(root.querySelector('[data-portrait-pos="0"] [data-testid="portrait-focus-lines"]')).not.toBeNull();

        vi.advanceTimersByTime(PORTRAIT_CUE_MS);
        fixture.detectChanges();
        expect(root.querySelector('[data-testid="emotion-mark-shock"]')).toBeNull();
        expect(root.querySelector('[data-testid="portrait-focus-lines"]')).toBeNull();
      });

      it('bursts no lines for any other mark', async () => {
        await speak({ emotionMark: 'surprise' });
        expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="portrait-focus-lines"]')).toBeNull();
      });

      it('keeps still the speaker who falls behind as another steps in front to speak', async () => {
        const other = ImageStorage.instance.add('portrait-band-other.png').identifier;
        try {
          await speak({ portraitEmote: 'tremble', emotionMark: 'surprise' });
          chatTab.addMessage({
            from: 'user-2',
            name: 'ミナ',
            imageIdentifier: other,
            imagePos: 5,
            text: 'はい',
            timestamp: Date.now(),
          });
          await Promise.resolve();
          await Promise.resolve();
          fixture.detectChanges();

          expect(motionAt(0)?.className).toBe('');
          expect(motionAt(5)?.classList).toContain('animate-vn-hop');
          expect(marks()).toEqual([]);
        } finally {
          ImageStorage.instance.delete(other);
        }
      });

      it('leaves the speaker still on a line that asks for nothing where the reader has the hop off', async () => {
        TestBed.inject(ChatPreferencesService).setPortraitHop(false);
        await speak();
        expect(motionAt(0)?.className).toBe('');

        await speak({ portraitEmote: 'nod' });
        expect(motionAt(0)?.classList).toContain('animate-vn-nod');
      });
    });
  });

  describe('docked at an edge of the screen', () => {
    let imageIdentifier: string;
    let stage: PortraitStageService;

    /** Stands the chat this is drawn in at an edge of the screen, or floats it where none is given. */
    const dockAt = (side: DockSide | null) => {
      const frame = { docking: () => (side ? { spot: { side } } : null), isFolded: () => false };
      TestBed.inject(PanelService)['heldIn'].set(side ? (frame as unknown as PanelFrame) : null);
      TestBed.tick();
      fixture.detectChanges();
    };
    const drawnPortraits = () => (fixture.nativeElement as HTMLElement).querySelectorAll('.pos').length;

    beforeEach(() => {
      stage = TestBed.inject(PortraitStageService);
      imageIdentifier = ImageStorage.instance.add('portrait-stage.png').identifier;
      const identifiers = chatTab.imageIdentifier.slice();
      identifiers[0] = imageIdentifier;
      chatTab.imageIdentifier = identifiers;
      ChatTabList.instance.portraitHeight = 200;
      expect(TestBed.inject(PanelDockService).allowed()).toBe(true);
    });

    afterEach(() => {
      dockAt(null);
      ImageStorage.instance.delete(imageIdentifier);
      ChatTabList.instance.isPortraitInWindow = false;
      ChatTabList.instance.isKeepPortraitOutWindow = false;
    });

    it('stands the portraits over its head on the stage instead, with the pointer over it, until it floats again', () => {
      ChatTabList.instance.isKeepPortraitOutWindow = true;
      fixture.componentRef.setInput('isTilteTop', true);
      fixture.componentRef.setInput('dispByMouse', true);
      fixture.detectChanges();
      expect(drawnPortraits()).toBe(1);

      dockAt('top');
      expect(stage.tabs()).toEqual([chatTab.identifier]);
      expect(stage.hovered(chatTab.identifier)).toBe(true);
      expect(component.isPortraitDispMode()).toBe(false);
      expect(drawnPortraits()).toBe(0);

      fixture.componentRef.setInput('dispByMouse', false);
      TestBed.tick();
      expect(stage.hovered(chatTab.identifier)).toBe(false);

      dockAt(null);
      expect(stage.staged()).toBe(false);
      expect(drawnPortraits()).toBe(1);
    });

    it('keeps its tab off the stage while it floats, though another chat docked shows the tab', () => {
      const docked = {};
      stage.stand(docked, { tab: chatTab.identifier, hovered: false });
      ChatTabList.instance.isKeepPortraitOutWindow = true;
      fixture.componentRef.setInput('isTilteTop', true);
      fixture.componentRef.setInput('dispByMouse', true);
      fixture.detectChanges();
      TestBed.tick();

      expect(stage.tabs()).toEqual([]);
      expect(drawnPortraits()).toBe(1);

      fixture.destroy();
      expect(stage.tabs()).toEqual([chatTab.identifier]);
      stage.leave(docked);
    });

    it('takes the portraits off the stage as the chat goes', () => {
      fixture.componentRef.setInput('isTilteTop', true);
      dockAt('left');
      expect(stage.staged()).toBe(true);

      fixture.destroy();
      expect(stage.staged()).toBe(false);
    });

    it('keeps no band over its writing while it is docked', async () => {
      fixture.componentRef.setInput('dispByMouse', true);
      ChatTabList.instance.isPortraitInWindow = true;
      await Promise.resolve();
      fixture.detectChanges();
      expect(component.bandHeight()).toBe(200);

      dockAt('bottom');
      expect(component.bandHeight()).toBe(0);
      expect(drawnPortraits()).toBe(0);
      expect(stage.staged()).toBe(false);
    });

    describe('on the stage', () => {
      beforeEach(() => {
        fixture.componentRef.setInput('staged', true);
        stage.stand(chatTab, { tab: chatTab.identifier, hovered: false });
        fixture.detectChanges();
      });

      afterEach(() => stage.leave(chatTab));

      it('shows them only while the pointer is over the docked chat, where neither setting keeps them shown', () => {
        expect(component.bandHeight()).toBe(0);
        expect(drawnPortraits()).toBe(0);

        stage.stand(chatTab, { tab: chatTab.identifier, hovered: true });
        fixture.detectChanges();
        expect(component.bandHeight()).toBe(200);
        expect(component.slotTop(200)).toBe(0);
        expect(drawnPortraits()).toBe(1);
      });

      it('shows them always where the reader shows them in the window or keeps those out of it', async () => {
        ChatTabList.instance.isKeepPortraitOutWindow = true;
        await Promise.resolve();
        fixture.detectChanges();
        expect(component.bandHeight()).toBe(200);

        ChatTabList.instance.isKeepPortraitOutWindow = false;
        ChatTabList.instance.isPortraitInWindow = true;
        await Promise.resolve();
        fixture.detectChanges();
        expect(component.bandHeight()).toBe(200);
      });

      describe('with a character speaking', () => {
        let other: string;

        beforeEach(() => {
          vi.useFakeTimers();
          vi.spyOn(TestBed.inject(ChatClockService), 'now').mockImplementation(() => Date.now());
          other = ImageStorage.instance.add('portrait-other.png').identifier;
          const identifiers = chatTab.imageIdentifier.slice();
          identifiers[5] = other;
          chatTab.imageIdentifier = identifiers;
        });

        afterEach(() => {
          ImageStorage.instance.delete(other);
          vi.useRealTimers();
        });

        /** Has the character standing in slot 0 say a line, and waits for its balloon. */
        async function speak(fields: Record<string, unknown> = {}): Promise<void> {
          chatTab.addMessage({
            from: 'user-1',
            name: 'ヒロ',
            imageIdentifier,
            imagePos: 0,
            text: '剣を抜く。「行くぞ」',
            timestamp: Date.now(),
            ...fields,
          });
          vi.advanceTimersByTime(SPEECH_BUBBLE_WAIT_MS);
          await Promise.resolve();
          await Promise.resolve();
          fixture.detectChanges();
        }

        const balloons = () =>
          [...(fixture.nativeElement as HTMLElement).querySelectorAll('[data-testid="portrait-stage-balloon"]')].map(
            (balloon) => balloon as HTMLElement
          );

        it('stands the speaker with its balloon over it, and no one else, until the balloon goes', async () => {
          await speak();
          expect(drawnPortraits()).toBe(1);
          expect(component.bandHeight()).toBe(200);
          expect(balloons()).toHaveLength(1);
          expect(balloons()[0].textContent).toContain('ヒロ');
          expect(balloons()[0].textContent).toContain('行くぞ');
          expect(balloons()[0].textContent).not.toContain('剣を抜く');

          vi.advanceTimersByTime(STAGED_LINE_MS);
          fixture.detectChanges();
          expect(balloons()).toHaveLength(0);
          expect(drawnPortraits()).toBe(0);
          expect(component.bandHeight()).toBe(0);
        });

        it('stands everyone where the portraits show always, the speaker with a balloon over it', async () => {
          ChatTabList.instance.isKeepPortraitOutWindow = true;
          await speak();
          expect(drawnPortraits()).toBe(2);
          expect(balloons()).toHaveLength(1);
        });

        it('fills the balloon with the bubble the line asked for on this reader’s page, writing on it in black or white', async () => {
          TestBed.inject(ThemeService).theme.set('light');
          await speak({ messBubbleLight: '#ffcc88', messBubbleDark: '#223344' });
          const box = balloons()[0].querySelector<HTMLElement>('.vn-balloon-box')!;
          const outline = fixture.debugElement.query(By.directive(BalloonOutlineComponent)).componentInstance;

          expect([outline.ground(), box.style.color]).toEqual(['#ffcc88', '#000000']);
          TestBed.inject(ThemeService).theme.set('dark');
          fixture.detectChanges();
          expect([outline.ground(), box.style.color]).toEqual(['#223344', '#ffffff']);
          TestBed.inject(ThemeService).theme.set('auto');
        });

        it('draws the balloon in the shape the line asks for', async () => {
          await speak({ vnEmote: encodeVnEmote({ ...VN_EMOTE_DEFAULT, shape: 'shout', bubbleAnimation: 'shake' }) });
          expect(balloons()[0].classList).toContain('animate-vn-shake');
          expect(balloons()[0].querySelector('[data-balloon-shape="shout"]')).not.toBeNull();
        });

        it('draws the balloon of a line left to its words in the shape they are said in', async () => {
          await speak({ text: '「やったね♪」' });
          expect(balloons()[0].querySelector('[data-balloon-shape="melody"]')).not.toBeNull();
        });

        it('moves the speaker under its balloon as the line asks, and puts the line’s mark on the balloon', async () => {
          await speak();
          expect(motionAt(0)?.classList).toContain('animate-vn-hop');
          expect(marks()).toEqual([]);

          await speak({ vnEmote: encodeVnEmote({ ...VN_EMOTE_DEFAULT, portraitEmote: 'sway', emotionMark: 'heart' }) });
          expect(motionAt(0)?.classList).toContain('animate-vn-sway');
          expect(balloons()[0].querySelector('[data-testid="portrait-emotion-mark"]')?.textContent?.trim()).toBe(
            VN_EMOTION_MARK_CHARS.heart
          );
        });

        it('puts the sudden ！？ on the balloon, starts the speaker under it and bursts lines behind', async () => {
          await speak({ vnEmote: encodeVnEmote({ ...VN_EMOTE_DEFAULT, emotionMark: 'shock' }) });
          expect(motionAt(0)?.classList).toContain('animate-vn-jolt');
          expect(balloons()[0].querySelector('[data-testid="emotion-mark-shock"]')).not.toBeNull();
          expect(
            (fixture.nativeElement as HTMLElement).querySelector(
              '[data-portrait-pos="0"] [data-testid="portrait-focus-lines"]'
            )
          ).not.toBeNull();
        });

        it('takes the balloon away with the portrait the reader puts away', async () => {
          ChatTabList.instance.isKeepPortraitOutWindow = true;
          await speak();
          expect(balloons()).toHaveLength(1);
          component.portraitClick(0);
          await Promise.resolve();
          fixture.detectChanges();
          expect(component.portraitSlots()[0].height).toBe(0);
          expect(balloons()).toHaveLength(0);
        });
      });

      it('stands them no taller than the table’s part of the screen', async () => {
        ChatTabList.instance.isPortraitInWindow = true;
        vi.spyOn(TestBed.inject(PanelDockService), 'tableRange').mockReturnValue({
          left: 0,
          top: 0,
          right: 800,
          bottom: 150,
          width: 800,
          height: 150,
        });
        ChatTabList.instance.portraitHeight = 201;
        await Promise.resolve();
        fixture.detectChanges();
        expect(component.bandHeight()).toBe(150);
        expect(component.portraitSlots()[0].height).toBe(150);
      });
    });
  });
});
