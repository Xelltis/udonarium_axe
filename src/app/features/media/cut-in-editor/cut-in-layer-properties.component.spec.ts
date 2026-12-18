import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { chatFontWanted$ } from '@axe/core/event/domain-events';
import { encodeCutInTracks } from '@axe/domain/media/cut-in-keyframe';
import { CutInLayer } from '@axe/domain/media/cut-in-layer';
import { readLetterDetail } from '@axe/domain/media/cut-in-letter-detail';
import { CutInLayerPropertiesComponent } from '@axe/features/media/cut-in-editor/cut-in-layer-properties.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('CutInLayerPropertiesComponent', () => {
  let fixture: ComponentFixture<CutInLayerPropertiesComponent>;
  let component: CutInLayerPropertiesComponent;
  let layer: CutInLayer;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [CutInLayerPropertiesComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
  });

  beforeEach(() => {
    layer = new CutInLayer();
    layer.initialize();
    layer.x = 100;

    fixture = TestBed.createComponent(CutInLayerPropertiesComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('layer', layer);
    fixture.componentRef.setInput('isEditable', true);
    fixture.detectChanges();
  });

  function atPlayhead(ms: number): void {
    fixture.componentRef.setInput('playheadMs', ms);
    fixture.detectChanges();
  }

  /** Redraws the fields after the layer changed, as a change reaching the editor does. */
  function settle(): void {
    TestBed.inject(ObjectChangeService).notifyChanged(layer.identifier);
    fixture.detectChanges();
  }

  it('is drawn taking no typing in any field when it is not editable from the first', async () => {
    const locked = TestBed.createComponent(CutInLayerPropertiesComponent);
    locked.componentRef.setInput('layer', layer);
    locked.componentRef.setInput('isEditable', false);
    locked.detectChanges();
    await locked.whenStable();

    const fields = [
      ...(locked.nativeElement as HTMLElement).querySelectorAll<HTMLInputElement>('input, select, textarea'),
    ];
    expect(fields.length).toBeGreaterThan(5);
    expect(fields.filter((field) => !field.disabled).map((field) => field.name)).toEqual([]);
    locked.destroy();
  });

  it('tells a text layer the words that tell the time, beside the word for the speaker’s name', () => {
    const hint = () =>
      (fixture.nativeElement as HTMLElement).querySelector('[data-testid="cut-in-clock-words-hint"]')?.textContent;
    expect(layer.kind).not.toBe('text');
    expect(hint()).toBeUndefined();

    const words = new CutInLayer();
    words.initialize();
    words.kind = 'text';
    fixture.componentRef.setInput('layer', words);
    fixture.detectChanges();

    expect(hint()).toContain('{time}');
    expect(hint()).toContain('{elapsed}');
    expect(hint()).toContain('{remaining}');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('{character}');
    words.destroy();
  });

  it('says nothing without a layer', () => {
    fixture.componentRef.setInput('layer', null);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('レイヤーを選ぶ');
  });

  it('moves where the layer rests while nothing moves it', () => {
    component.x = 250;

    expect(layer.x).toBe(250);
    expect(layer.tracks).toBe('');
  });

  it('reads what a track says at the scrubber', () => {
    layer.tracks = encodeCutInTracks({
      x: [
        { t: 0, v: 0, e: 'linear' },
        { t: 1000, v: 200 },
      ],
    });
    atPlayhead(500);

    expect(component.x).toBe(100);
  });

  it('writes onto the track once one is there', () => {
    layer.tracks = encodeCutInTracks({
      x: [
        { t: 0, v: 0 },
        { t: 1000, v: 200 },
      ],
    });
    atPlayhead(500);

    component.x = 42;

    expect(component.x).toBe(42);
    expect(layer.x).toBe(100);
  });

  describe('the fields a track may move', () => {
    const NAMES = ['x', 'y', 'scale', 'rotation', 'opacity', 'blur'].map((name) => `cut-in-layer-${name}`);

    async function drawn(): Promise<HTMLElement> {
      fixture.detectChanges();
      await fixture.whenStable();
      return fixture.nativeElement as HTMLElement;
    }

    /** The diamond that follows the field of a name in the grid. */
    function diamondOf(host: HTMLElement, name: string): HTMLButtonElement {
      return host.querySelector(`input[name="${name}"]`)!.nextElementSibling as HTMLButtonElement;
    }

    it('draws each with its value at the scrubber and a diamond after it', async () => {
      const host = await drawn();

      expect(host.querySelector<HTMLInputElement>('input[name="cut-in-layer-x"]')!.value).toBe('100');
      expect(host.querySelector<HTMLInputElement>('input[name="cut-in-layer-opacity"]')!.value).toBe('100');
      for (const name of NAMES) expect(diamondOf(host, name).textContent?.trim()).toBe('diamond');
    });

    it('writes what is typed into a field onto the layer', async () => {
      const host = await drawn();
      const box = host.querySelector<HTMLInputElement>('input[name="cut-in-layer-x"]')!;

      box.value = '250';
      box.dispatchEvent(new Event('input'));

      expect(layer.x).toBe(250);
    });

    it('puts a key down from a field’s diamond, lighting that one alone, and takes it up again', async () => {
      atPlayhead(400);
      const host = await drawn();

      diamondOf(host, 'cut-in-layer-rotation').click();
      await drawn();

      expect(component.keyed('rotation')).toBe(true);
      expect(diamondOf(host, 'cut-in-layer-rotation').classList.contains('text-ui-accent!')).toBe(true);
      expect(diamondOf(host, 'cut-in-layer-x').classList.contains('text-ui-accent!')).toBe(false);

      diamondOf(host, 'cut-in-layer-rotation').click();
      expect(component.keyed('rotation')).toBe(false);
    });

    it('takes no press on a diamond while the layer is not editable', async () => {
      fixture.componentRef.setInput('isEditable', false);
      const host = await drawn();

      for (const name of NAMES) expect(diamondOf(host, name).disabled).toBe(true);
      for (const name of NAMES)
        expect(host.querySelector(`input[name="${name}"]`)!.hasAttribute('disabled')).toBe(true);
    });
  });

  it('puts a key down at the scrubber and takes it up again', () => {
    atPlayhead(400);

    expect(component.keyed('x')).toBe(false);

    component.toggleKey('x');
    expect(component.keyed('x')).toBe(true);

    component.toggleKey('x');
    expect(component.keyed('x')).toBe(false);
  });

  it('keys both directions of the scale together', () => {
    atPlayhead(400);

    component.toggleKey('scaleX');

    expect(component.keyed('scaleX')).toBe(true);
    expect(layer.trackSet.scaleY).toHaveLength(1);
  });

  it('tells the editor after every change', () => {
    let commits = 0;
    component.commit.subscribe(() => commits++);

    component.x = 10;
    component.rotation = 45;

    expect(commits).toBe(2);
  });

  it('changes nothing for a reader', () => {
    fixture.componentRef.setInput('isEditable', false);
    fixture.detectChanges();

    component.x = 999;

    expect(layer.x).toBe(100);
  });

  describe('what a text layer is told', () => {
    beforeEach(() => {
      layer.kind = 'text';
      fixture.detectChanges();
    });

    it('takes the words and the way they look', () => {
      component.text = '見せ場だ';
      component.fontSizePx = 64;
      component.color = '#ff8800';
      component.textAlign = 'left';

      expect(layer.text).toBe('見せ場だ');
      expect(layer.fontSizePx).toBe(64);
      expect(layer.color).toBe('#ff8800');
      expect(layer.textAlign).toBe('left');
    });

    it('holds the weight to what a font has', () => {
      component.fontWeight = 5000;
      expect(layer.fontWeight).toBe(900);

      component.fontWeight = 0;
      expect(layer.fontWeight).toBe(400);
    });

    it('turns away an alignment that means nothing', () => {
      component.textAlign = 'sideways' as never;

      expect(layer.textAlign).toBe('center');
    });

    it('never gives the outline a negative width', () => {
      component.strokeWidthPx = -4;

      expect(layer.strokeWidthPx).toBe(0);
    });
  });

  describe('what a band layer is told', () => {
    beforeEach(() => {
      layer.kind = 'fill';
      fixture.detectChanges();
    });

    it('starts as one flat colour', () => {
      expect(component.fillGradient).toBe(false);
    });

    it('shades into another colour when asked, starting from the one it has', () => {
      component.fillFrom = '#102030';
      component.fillGradient = true;

      expect(layer.fillTo).toBe('#102030');
      expect(component.fillGradient).toBe(true);
    });

    it('goes back to one colour when told to', () => {
      component.fillGradient = true;
      component.fillGradient = false;

      expect(layer.fillTo).toBe('');
    });

    it('takes the angle it shades along', () => {
      component.fillAngleDeg = 45;

      expect(layer.fillAngleDeg).toBe(45);
    });

    it('takes the shape the shading runs in', () => {
      component.fillShape = 'radial';

      expect(layer.fillShape).toBe('radial');
    });

    it('turns away a shape it does not know', () => {
      component.fillShape = 'spiral' as never;

      expect(layer.fillShape).toBe('linear');
    });

    it('passes through a third colour when asked', () => {
      expect(component.fillHasMid).toBe(false);

      component.fillHasMid = true;

      expect(layer.fillMid.length).toBeGreaterThan(0);
      expect(component.fillHasMid).toBe(true);
    });

    it('drops the third colour again', () => {
      component.fillHasMid = true;
      component.fillHasMid = false;

      expect(layer.fillMid).toBe('');
    });
  });

  describe('the curve out of a key', () => {
    it('is offered only where a key stands', () => {
      atPlayhead(400);
      expect(component.keyedHere).toBe(false);

      component.toggleKey('x');
      expect(component.keyedHere).toBe(true);
    });

    it('starts as the one a new key is drawn with', () => {
      atPlayhead(400);
      component.toggleKey('x');

      expect(component.easingHere).toBe('outCubic');
    });

    it('is written to every key standing there', () => {
      atPlayhead(400);
      component.toggleKey('x');
      component.toggleKey('opacity');

      component.easingHere = 'linear';

      expect(layer.trackSet.x?.[0].e).toBe('linear');
      expect(layer.trackSet.opacity?.[0].e).toBe('linear');
    });

    it('says nothing where the keys standing there disagree', () => {
      atPlayhead(400);
      component.toggleKey('x');
      component.toggleKey('opacity');
      component.easingHere = 'linear';
      layer.tracks = layer.tracks.replace('"e":"linear"', '"e":"outBack"');

      expect(component.easingHere).toBe('');
    });

    it('turns away a curve it does not know', () => {
      atPlayhead(400);
      component.toggleKey('x');

      component.easingHere = 'nonsense' as never;

      expect(component.easingHere).toBe('outCubic');
    });
  });

  describe('the ready-made ways in and out', () => {
    beforeEach(() => {
      fixture.componentRef.setInput('sceneWidth', 640);
      fixture.componentRef.setInput('sceneHeight', 360);
      fixture.componentRef.setInput('sceneDurationMs', 3000);
      fixture.detectChanges();
    });

    it('lays the keys of an entrance down', () => {
      component.entrance = 'slideInLeft';

      expect(layer.trackSet.x).toHaveLength(2);
      expect(layer.trackSet.x?.[1].v).toBe(100);
    });

    it('lays the keys of an exit down, ending with the scene', () => {
      component.exit = 'fadeOut';

      expect(layer.trackSet.opacity?.[1].t).toBe(3000);
    });

    it('goes back to offering rather than remembering', () => {
      component.entrance = 'fadeIn';

      expect(component.entrance).toBe('');
    });

    it('takes how long it should last', () => {
      component.presetMs = 900;
      component.entrance = 'fadeIn';

      expect(layer.trackSet.opacity?.[1].t).toBe(900);
    });

    it('turns away a preset it does not know', () => {
      component.entrance = 'somersault' as never;

      expect(layer.tracks).toBe('');
    });

    it('changes nothing for a reader', () => {
      fixture.componentRef.setInput('isEditable', false);
      fixture.detectChanges();

      component.entrance = 'fadeIn';

      expect(layer.tracks).toBe('');
    });
  });

  describe('the touch a layer wears', () => {
    it('starts wearing none', () => {
      expect(component.effect).toBe('none');
      expect(component.effectHasColor).toBe(false);
    });

    it('takes a touch and how strong it is', () => {
      component.effect = 'shake';
      component.effectStrength = 150;

      expect(layer.effect).toBe('shake');
      expect(layer.effectStrength).toBeCloseTo(1.5, 5);
    });

    it('holds the strength to what makes sense', () => {
      component.effectStrength = 9000;

      expect(layer.effectStrength).toBe(3);
    });

    it('offers a colour only for the one that has one', () => {
      component.effect = 'glow';
      expect(component.effectHasColor).toBe(true);

      component.effect = 'shake';
      expect(component.effectHasColor).toBe(false);
    });

    it('turns away a touch it does not know', () => {
      component.effect = 'sparkle' as never;

      expect(layer.effect).toBe('none');
    });
  });

  describe('a whole look', () => {
    beforeEach(() => {
      fixture.componentRef.setInput('sceneWidth', 640);
      fixture.componentRef.setInput('sceneHeight', 360);
      fixture.componentRef.setInput('sceneDurationMs', 3000);
      fixture.detectChanges();
    });

    it('writes the arrival, the departure and the touch at once', () => {
      component.look = 'impact';

      expect(layer.effect).toBe('shake');
      expect(layer.trackSet.scaleX?.length).toBeGreaterThan(1);
    });

    it('goes back to offering rather than remembering', () => {
      component.look = 'headline';

      expect(component.look).toBe('');
    });

    it('leaves the layer alone for a look it does not know', () => {
      component.look = 'nonsense';

      expect(layer.tracks).toBe('');
    });
  });

  describe('the kinds of lettering offered for a text layer', () => {
    function presetButton(id: string): HTMLButtonElement {
      return fixture.nativeElement.querySelector(`[data-testid="cut-in-font-${id}"]`);
    }

    beforeEach(() => {
      layer.kind = 'text';
      fixture.componentRef.setInput('layer', layer);
      fixture.detectChanges();
    });

    it('sets the text in the lettering picked, as a list of fonts that ends in a family', () => {
      presetButton('mincho').click();

      expect(layer.fontFamily).toContain('Mincho');
      expect(layer.fontFamily.endsWith('serif')).toBe(true);
    });

    it('marks the one in use, and goes back to the default', () => {
      presetButton('gothic').click();
      fixture.detectChanges();
      expect(presetButton('gothic').getAttribute('aria-pressed')).toBe('true');
      expect(presetButton('default').getAttribute('aria-pressed')).toBe('false');

      presetButton('default').click();
      expect(layer.fontFamily).toBe('');
    });

    it('offers nothing to press where the layer may not be edited', () => {
      fixture.componentRef.setInput('isEditable', false);
      fixture.detectChanges();

      expect(presetButton('gothic').disabled).toBe(true);
    });

    it('sets the text in the Mincho with blood running down it', () => {
      presetButton('blood').click();

      expect(layer.fontFamily.startsWith('"Chidare Mincho"')).toBe(true);
      expect(layer.fontFamily.endsWith('serif')).toBe(true);
    });

    it('fetches that Mincho while a text layer is being set, so its button shows its own lettering', () => {
      const asked: string[] = [];
      const stop = chatFontWanted$.subscribe((font) => asked.push(font));
      const other = new CutInLayer();
      other.initialize();
      other.kind = 'text';
      fixture.componentRef.setInput('layer', other);
      fixture.detectChanges();
      stop();

      expect(asked).toEqual(['blood']);
    });
  });

  it('fetches no font while a layer other than text is being set', () => {
    const asked: string[] = [];
    const stop = chatFontWanted$.subscribe((font) => asked.push(font));
    const picture = new CutInLayer();
    picture.initialize();
    picture.kind = 'image';
    fixture.componentRef.setInput('layer', picture);
    fixture.detectChanges();
    stop();

    expect(asked).toEqual([]);
  });

  describe('how a text layer\u2019s letters come on', () => {
    function presetButton(motion: string): HTMLButtonElement {
      return fixture.nativeElement.querySelector(`[data-testid="cut-in-letter-preset-${motion}"]`);
    }

    beforeEach(() => {
      layer.kind = 'text';
      fixture.componentRef.setInput('layer', layer);
      fixture.detectChanges();
    });

    it('picks a motion with its own timing, whatever had been set by hand', () => {
      component.letterMotion = 'fade';
      component.letterStaggerMs = 200;
      component.letterDurationMs = 900;

      presetButton('pop').click();
      fixture.detectChanges();

      expect([layer.letterMotion, layer.letterStaggerMs, layer.letterDurationMs]).toEqual(['pop', 0, 0]);
      expect(presetButton('pop').getAttribute('aria-pressed')).toBe('true');
    });

    it('holds the timing to its bounds, keeps 0 for the motion\u2019s own, and goes back to all at once', () => {
      component.letterMotion = 'slide';
      component.letterStaggerMs = 5000;
      component.letterDurationMs = 10;
      expect([layer.letterStaggerMs, layer.letterDurationMs]).toEqual([1000, 50]);

      component.letterDurationMs = 0;
      expect(layer.letterDurationMs).toBe(0);

      component.letterMotion = '';
      expect(layer.letterMotion).toBe('');
      component.letterMotion = 'from-a-newer-version';
      expect(layer.letterMotion).toBe('');
    });

    it('asks only for the timing the motion uses', async () => {
      const root = fixture.nativeElement as HTMLElement;
      const choose = async (motion: string) => {
        const list = root.querySelector('[data-testid="cut-in-letter-motion"]') as HTMLSelectElement;
        list.value = motion;
        list.dispatchEvent(new Event('change'));
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
      };

      await choose('type');
      expect(layer.letterMotion).toBe('type');
      expect(root.querySelector('[name="cut-in-layer-letter-stagger"]')).not.toBeNull();
      expect(root.querySelector('[name="cut-in-layer-letter-duration"]')).toBeNull();

      await choose('');
      expect(layer.letterMotion).toBe('');
      expect(root.querySelector('[name="cut-in-layer-letter-stagger"]')).toBeNull();
    });

    it('offers nothing to press where the layer may not be edited', () => {
      fixture.componentRef.setInput('isEditable', false);
      fixture.detectChanges();

      expect(presetButton('type').disabled).toBe(true);
    });

    it('sets the motion, its timing and every finer setting at once from a bold ready-made way, and shows it pressed', () => {
      component.setLetterDetail({ tilt: 12, exit: 'rise' });

      presetButton('slam').click();
      settle();

      expect(layer.letterMotion).toBe('custom');
      expect(readLetterDetail(layer.letterDetail)).toMatchObject({ tilt: 0, exit: 'none', order: 'center' });
      expect(presetButton('slam').getAttribute('aria-pressed')).toBe('true');
      expect(presetButton('dive').getAttribute('aria-pressed')).toBe('false');

      presetButton('decode').click();
      settle();
      expect([layer.letterMotion, readLetterDetail(layer.letterDetail).exit]).toEqual(['decode', 'back']);
    });
  });

  describe('the finer settings of a text layer’s letters', () => {
    const root = () => fixture.nativeElement as HTMLElement;
    const field = (name: string) => root().querySelector<HTMLInputElement>(`[name="cut-in-layer-letter-${name}"]`);
    const details = () => root().querySelector<HTMLDetailsElement>('[data-testid="cut-in-letter-detail"]')!;
    let commits: number;

    beforeEach(() => {
      layer.kind = 'text';
      layer.text = 'ドン';
      fixture.componentRef.setInput('layer', layer);
      fixture.detectChanges();
      commits = 0;
      component.commit.subscribe(() => commits++);
    });

    function pick(motion: string): void {
      component.letterMotion = motion;
      settle();
    }

    it('asks which way and how far only of popping and sliding letters, keeping what it holds while it does not ask', () => {
      pick('pop');
      expect(field('dir')).not.toBeNull();
      expect(field('dist')).not.toBeNull();
      component.setLetterDetail({ dir: 'left', dist: 300 });

      pick('fade');
      expect(field('dir')).toBeNull();
      expect(field('dist')).toBeNull();
      expect(field('tilt')).not.toBeNull();
      expect(field('exit')).not.toBeNull();

      pick('slide');
      expect(readLetterDetail(layer.letterDetail)).toMatchObject({ dir: 'left', dist: 300 });
    });

    it('asks where a letter coming on freely starts only of letters coming on freely, and how to lean only for a lean', () => {
      pick('custom');
      for (const name of ['from-x', 'from-y', 'from-scale', 'from-rotate', 'from-opacity', 'from-blur', 'curve']) {
        expect(field(name), name).not.toBeNull();
      }
      expect(field('tilt-mode')).toBeNull();
      expect(field('exit-ms')).toBeNull();

      component.setLetterDetail({ tilt: 5, exit: 'fade' });
      settle();
      expect(field('tilt-mode')).not.toBeNull();
      expect(field('exit-ms')).not.toBeNull();

      pick('decode');
      expect(field('from-x')).toBeNull();
    });

    it('shows them folded for a layer with none set, and open for a layer picked with any set', () => {
      expect(details().open).toBe(false);

      const leaning = new CutInLayer();
      leaning.initialize();
      leaning.kind = 'text';
      leaning.letterDetail = '{"tilt":8}';
      fixture.componentRef.setInput('layer', leaning);
      fixture.detectChanges();

      expect(details().open).toBe(true);
      leaning.destroy();
    });

    it('takes each change back as a step of its own, a number held to its bounds, and writes nothing that changes nothing', () => {
      component.setLetterDetail({ tilt: 99 });
      component.setLetterDetail({ order: 'reverse' });
      expect(commits).toBe(2);
      expect(readLetterDetail(layer.letterDetail)).toMatchObject({ tilt: 45, order: 'reverse' });

      component.setLetterDetail({ tilt: 45 });
      component.setLetterDetail({ fromX: null as unknown as number });
      expect(commits).toBe(2);
    });

    it('puts every finer setting back to its default as one step, keeping what a later version wrote', () => {
      layer.letterDetail = '{"later":1,"tilt":8,"exit":"shrink","fromBlur":20}';
      settle();

      root().querySelector<HTMLButtonElement>('[data-testid="cut-in-letter-detail-reset"]')!.click();

      expect(commits).toBe(1);
      expect(layer.letterDetail).toBe('{"later":1}');
    });

    it('warns of a layer that goes before its last letter has come on', () => {
      const late = () => root().querySelector('[data-testid="cut-in-letters-late"]');
      fixture.componentRef.setInput('sceneDurationMs', 3000);
      layer.text = 'ACCESS 許可';
      layer.letterMotion = 'fade';
      layer.letterStaggerMs = 100;
      layer.endMs = 1200;
      settle();
      expect(late()).toBeNull();

      layer.endMs = 1199;
      settle();
      expect(late()).not.toBeNull();
    });

    it('takes nothing typed or pressed where the layer may not be edited', async () => {
      layer.letterMotion = 'custom';
      layer.letterDetail = '{"tilt":8,"exit":"fade"}';
      fixture.componentRef.setInput('isEditable', false);
      settle();
      await fixture.whenStable();

      const section = root().querySelector('[data-testid="cut-in-letter-section"]')!;
      const controls = [...section.querySelectorAll<HTMLInputElement>('input, select, button')];
      expect(controls.length).toBeGreaterThan(15);
      expect(
        controls.filter((control) => !control.disabled).map((control) => control.name || control.textContent)
      ).toEqual([]);
      component.setLetterDetail({ tilt: 1 });
      component.resetLetterDetail();
      expect(commits).toBe(0);
    });
  });

  describe('the shape a layer is cut down to', () => {
    it('keeps its own box to begin with', () => {
      expect(component.clip).toBe('none');
    });

    it('takes an outline to be cut to', () => {
      component.clip = 'torn';

      expect(layer.clip).toBe('torn');
    });

    it('turns away an outline it does not know', () => {
      component.clip = 'trapezoid' as never;

      expect(layer.clip).toBe('none');
    });

    it('shows an outline it does not know as none, leaving it as it was', () => {
      layer.clip = 'trapezoid' as never;

      expect(component.clip).toBe('none');
      expect(layer.clip).toBe('trapezoid');
    });

    it('takes a lean, held to what still leaves something to see', () => {
      component.skewXDeg = 30;
      expect(layer.skewXDeg).toBe(30);

      component.skewXDeg = 400;
      expect(layer.skewXDeg).toBe(80);

      component.skewYDeg = -400;
      expect(layer.skewYDeg).toBe(-80);
    });
  });

  describe('a fill that repeats', () => {
    beforeEach(() => {
      layer.kind = 'fill';
      fixture.detectChanges();
    });

    it('offers a pitch only for the fills that repeat', () => {
      component.fillShape = 'linear';
      expect(component.fillRepeats).toBe(false);

      component.fillShape = 'halftone';
      expect(component.fillRepeats).toBe(true);

      component.fillShape = 'speedlines';
      expect(component.fillRepeats).toBe(true);
    });

    it('takes the pitch, held to what can still be seen', () => {
      component.fillScalePx = 40;
      expect(layer.fillScalePx).toBe(40);

      component.fillScalePx = 9999;
      expect(layer.fillScalePx).toBe(200);

      component.fillScalePx = 0;
      expect(layer.fillScalePx).toBe(24);
    });
  });

  describe('letting a layer in a part at a time', () => {
    it('lets the whole of it in to begin with', () => {
      expect(component.wipeShape).toBe('none');
      expect(component.wipePercent).toBe(100);
    });

    it('takes a way of letting it in', () => {
      component.wipeShape = 'chevronRight';

      expect(layer.wipeShape).toBe('chevronRight');
    });

    it('turns away one it does not know', () => {
      component.wipeShape = 'spiral' as never;

      expect(layer.wipeShape).toBe('none');
    });

    it('leaves a layer just given a wipe fully in rather than shut', () => {
      layer.wipe = 0;

      component.wipeShape = 'right';

      expect(layer.wipe).toBe(1);
    });

    it('takes how far along it is, and can key it', () => {
      component.wipePercent = 40;
      expect(layer.wipe).toBeCloseTo(0.4, 5);

      fixture.componentRef.setInput('playheadMs', 300);
      fixture.detectChanges();
      component.toggleKey('wipe');

      expect(component.keyed('wipe')).toBe(true);
    });
  });

  describe('taking a layer away again', () => {
    it('leaves the whole of it there to begin with', () => {
      expect(component.crumbleShape).toBe('none');
      expect(component.crumblePercent).toBe(100);
    });

    it('takes a way of taking it away, apart from the way it came in', () => {
      component.wipeShape = 'chevronRight';
      component.crumbleShape = 'crumbleLeft';

      expect(layer.wipeShape).toBe('chevronRight');
      expect(layer.crumbleShape).toBe('crumbleLeft');
    });

    it('leaves a layer just given one whole rather than gone', () => {
      layer.crumble = 0;

      component.crumbleShape = 'crumbleLeft';

      expect(layer.crumble).toBe(1);
    });

    it('takes how much is left, and can key it', () => {
      component.crumblePercent = 30;
      expect(layer.crumble).toBeCloseTo(0.3, 5);

      fixture.componentRef.setInput('playheadMs', 400);
      fixture.detectChanges();
      component.toggleKey('crumble');

      expect(component.keyed('crumble')).toBe(true);
    });
  });

  describe('how the words are set', () => {
    beforeEach(() => {
      layer.kind = 'text';
      fixture.detectChanges();
    });

    it('pulls the letters together or pushes them apart', () => {
      component.letterSpacingPx = -12;

      expect(layer.letterSpacingPx).toBe(-12);
    });

    it('takes the space between the lines, held to what stays readable', () => {
      component.lineHeight = 180;
      expect(layer.lineHeight).toBeCloseTo(1.8, 5);

      component.lineHeight = 9999;
      expect(layer.lineHeight).toBe(4);
    });

    it('sets the words downwards when asked', () => {
      component.vertical = true;

      expect(layer.vertical).toBe(true);
    });
  });
});
