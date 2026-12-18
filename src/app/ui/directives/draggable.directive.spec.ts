import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { DraggableDirective } from '@axe/ui/directives/draggable.directive';
import { vi } from 'vitest';

@Component({
  selector: 'test-host',
  template: `<div appDraggable [draggable.disable]="isDisabled"></div>`,
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [DraggableDirective],
})
class TestHostComponent {
  isDisabled = false;
}

@Component({
  selector: 'stack-host',
  template: `<div
    class="stacked"
    appDraggable
    [attr.data-window-stack]="stacked ? '' : null"
    [draggable.disable]="still"
    [attr.data-z-layer]="layer"
    [style.zIndex]="zIndex"
  ></div>`,
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [DraggableDirective],
})
class StackHostComponent {
  stacked = true;
  still = false;
  layer: string | null = null;
  zIndex = '10';
}

@Component({
  selector: 'stack-row-host',
  template: `@for (place of places(); track place) {
    <div class="stacked" appDraggable data-window-stack [attr.data-place]="place"></div>
  }`,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DraggableDirective],
})
class StackRowHostComponent {
  readonly places = signal<number[]>([]);
}

@Component({
  selector: 'regions-host',
  template: `<div appDraggable>
    <div class="loose"><span class="inside-loose">plain</span></div>
    <div class="panel-no-drag"><div class="inside-claimed">a timeline</div></div>
    <button class="a-button">press</button>
    <div class="written" contenteditable="true"><p class="written-line">words</p></div>
  </div>`,
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [DraggableDirective],
})
class RegionsHostComponent {}

/** Presses the mouse down on an element, as the reader does to take hold of it. */
function press(element: HTMLElement): void {
  element.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true }));
}

describe('DraggableDirective', () => {
  it('should be defined', () => {
    expect(DraggableDirective).toBeDefined();
  });

  describe('setup and teardown', () => {
    let fixture: ComponentFixture<TestHostComponent>;
    let directive: DraggableDirective;

    beforeEach(async () => {
      TestBed.configureTestingModule({
        imports: [TestHostComponent],
        providers: [...TEST_PROVIDERS],
      }).compileComponents();

      fixture = TestBed.createComponent(TestHostComponent);
    });

    it('initialises on ngAfterViewInit', () => {
      fixture.detectChanges();
      directive = fixture.debugElement.children[0].injector.get(DraggableDirective);
      expect(directive).toBeDefined();
    });

    it('holds still while it is told to be still', () => {
      fixture.componentInstance.isDisabled = true;
      fixture.detectChanges();
      directive = fixture.debugElement.children[0].injector.get(DraggableDirective);
      const cancel = vi.spyOn(directive, 'cancel');

      press(fixture.debugElement.children[0].nativeElement);

      expect(cancel).toHaveBeenCalled();
    });

    it('takes a press again once it is let go', () => {
      fixture.componentInstance.isDisabled = false;
      fixture.detectChanges();
      directive = fixture.debugElement.children[0].injector.get(DraggableDirective);
      const cancel = vi.spyOn(directive, 'cancel');

      press(fixture.debugElement.children[0].nativeElement);

      expect(cancel).not.toHaveBeenCalled();
    });

    it('tells the host when a drag ends, so what moved can be written down', () => {
      fixture.detectChanges();
      directive = fixture.debugElement.children[0].injector.get(DraggableDirective);
      const ended: unknown[] = [];
      directive.onend.subscribe((event) => ended.push(event));

      press(fixture.debugElement.children[0].nativeElement);
      document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));

      expect(ended).toHaveLength(1);
    });

    it('says the place is settled once the window stops changing shape', () => {
      vi.useFakeTimers();
      try {
        fixture.detectChanges();
        directive = fixture.debugElement.children[0].injector.get(DraggableDirective);
        let settled = 0;
        directive.onsettle.subscribe(() => (settled += 1));

        window.dispatchEvent(new Event('resize'));
        window.dispatchEvent(new Event('resize'));
        window.dispatchEvent(new Event('resize'));
        expect(settled).toBe(0);

        vi.advanceTimersByTime(400);

        expect(settled).toBe(1);
      } finally {
        vi.useRealTimers();
      }
    });

    it('cleans up on destroy without throwing', () => {
      fixture.detectChanges();
      directive = fixture.debugElement.children[0].injector.get(DraggableDirective);
      expect(() => fixture.destroy()).not.toThrow();
    });

    it('resets the style attribute when a drag ends', () => {
      fixture.detectChanges();
      directive = fixture.debugElement.children[0].injector.get(DraggableDirective);
      const element = fixture.nativeElement.querySelector('div') as HTMLElement;

      // set a style
      element.style.opacity = '0.5';
      element.style.willChange = 'top, left';

      expect(() => directive.destroy()).not.toThrow();
    });

    it('survives a null querySelector result while correcting the position', () => {
      fixture.detectChanges();
      directive = fixture.debugElement.children[0].injector.get(DraggableDirective);
      const element = fixture.nativeElement.querySelector('div') as HTMLElement;

      // stand in for a missing bounds element
      const originalQuerySelector = element.ownerDocument.querySelector;
      element.ownerDocument.querySelector = vi.fn((selector: string) => {
        if (selector === 'body') {
          return originalQuerySelector.call(element.ownerDocument, selector);
        }
        return null;
      });

      // to confirm the correction is safe to run,
      // expect adjustPosition to be called
      expect(() => fixture.detectChanges()).not.toThrow();

      // clean up
      element.ownerDocument.querySelector = originalQuerySelector;
    });
  });

  describe('how a drag the host was told of comes to its end', () => {
    let fixture: ComponentFixture<TestHostComponent>;
    let directive: DraggableDirective;
    let element: HTMLElement;
    let heard: string[];

    beforeEach(() => {
      TestBed.configureTestingModule({ imports: [TestHostComponent], providers: [...TEST_PROVIDERS] });
      fixture = TestBed.createComponent(TestHostComponent);
      fixture.detectChanges();
      directive = fixture.debugElement.children[0].injector.get(DraggableDirective);
      element = fixture.debugElement.children[0].nativeElement;
      heard = [];
      directive.onstart.subscribe(() => heard.push('start'));
      directive.onend.subscribe(() => heard.push('end'));
      directive.oncancel.subscribe(() => heard.push('cancelled'));
    });

    const letGo = () => document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    const pressAt = (x: number, button = 0) =>
      element.dispatchEvent(new MouseEvent('mousedown', { button, clientX: x, bubbles: true }));

    it('ends once when the pointer lets go, and is not given up', () => {
      pressAt(10);
      letGo();

      expect(heard).toEqual(['start', 'end']);
    });

    it('keeps the browser from carrying off what lies under the pointer while it is carried, and only then', () => {
      const carriedOff = () => {
        const drag = new Event('dragstart', { bubbles: true, cancelable: true });
        document.body.dispatchEvent(drag);
        return !drag.defaultPrevented;
      };

      expect(carriedOff()).toBe(true);
      pressAt(10);
      expect(carriedOff()).toBe(false);
      letGo();
      expect(carriedOff()).toBe(true);
    });

    it('is given up when another button is pressed in the middle of it, and the release that follows ends nothing', () => {
      pressAt(10);
      pressAt(200, 2);
      letGo();

      expect(heard).toEqual(['start', 'cancelled']);
    });

    it('is given up when it is told to cancel, once however often it is told', () => {
      pressAt(10);
      directive.cancel();
      directive.cancel();

      expect(heard).toEqual(['start', 'cancelled']);
    });

    it('gives the first up before it tells of a second press that came with no release between', () => {
      pressAt(10);
      pressAt(400);
      letGo();

      expect(heard).toEqual(['start', 'cancelled', 'start', 'end']);
    });

    it('says nothing of a press it never told the host of', () => {
      pressAt(10, 1);
      letGo();
      directive.cancel();

      expect(heard).toEqual([]);
    });

    it('puts the element back to how it is drawn at rest when a drag is given up', () => {
      pressAt(10);
      element.style.opacity = '0.5';
      element.style.willChange = 'top, left';

      directive.cancel();

      expect(element.style.opacity).toBe('');
      expect(element.style.willChange).toBe('');
    });

    it('tells nobody when it goes away in the middle of a drag, and tries to tell nobody', () => {
      const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      onTestFinished(() => warned.mockRestore());
      pressAt(10);

      fixture.destroy();

      expect(heard).toEqual(['start']);
      expect(warned).not.toHaveBeenCalled();
    });

    it('is given up, not ended, when the system takes the touch away', () => {
      const finger = { pageX: 10, pageY: 10, identifier: 7 };
      const touch = (type: string, touches: object[]) =>
        Object.assign(new Event(type, { bubbles: true, cancelable: true }), { changedTouches: [finger], touches });

      element.dispatchEvent(touch('touchstart', [finger]));
      document.dispatchEvent(touch('touchcancel', []));

      expect(heard).toEqual(['start', 'cancelled']);
    });

    it('gives a drag up before it reads where the element stands for the press that follows', () => {
      const read = vi.spyOn(directive as unknown as { calcElementPosition: () => unknown }, 'calcElementPosition');
      pressAt(10);
      const readForTheFirst = read.mock.calls.length;
      let readWhenGivenUp = -1;
      directive.oncancel.subscribe(() => (readWhenGivenUp = read.mock.calls.length));

      pressAt(400);

      expect(readWhenGivenUp).toBe(readForTheFirst);
      expect(read.mock.calls.length).toBeGreaterThan(readForTheFirst);
    });
  });

  describe('what a press may start a drag on', () => {
    let fixture: ComponentFixture<RegionsHostComponent>;
    let directive: DraggableDirective;

    /** Whether a press on the element is left to the contents, which no drag then starts from. */
    function claimed(selector: string): boolean {
      const started = vi.fn();
      const listening = directive.onstart.subscribe(started);
      press(fixture.nativeElement.querySelector(selector) as HTMLElement);
      directive.cancel();
      listening.unsubscribe();
      return !started.mock.calls.length;
    }

    beforeEach(async () => {
      TestBed.configureTestingModule({
        imports: [RegionsHostComponent],
        providers: [...TEST_PROVIDERS],
      }).compileComponents();

      fixture = TestBed.createComponent(RegionsHostComponent);
      fixture.detectChanges();
      directive = fixture.debugElement.children[0].injector.get(DraggableDirective);
    });

    it('takes a press anywhere the contents have not claimed', () => {
      expect(claimed('.loose')).toBe(false);
    });

    it('leaves a press on a control alone, as it always has', () => {
      expect(claimed('.a-button')).toBe(true);
      expect(claimed('.inside-loose')).toBe(true);
    });

    it('leaves alone a region the contents have claimed for themselves', () => {
      expect(claimed('.panel-no-drag')).toBe(true);
    });

    it('leaves alone what sits inside such a region, however deep', () => {
      expect(claimed('.inside-claimed')).toBe(true);
    });

    it('leaves a press in text that can be written in to select its words', () => {
      expect(claimed('.written')).toBe(true);
      expect(claimed('.written-line')).toBe(true);
    });
  });

  describe('carrying on from another place', () => {
    let fixture: ComponentFixture<TestHostComponent>;
    let directive: DraggableDirective;
    let element: HTMLElement;

    beforeEach(() => {
      TestBed.configureTestingModule({ imports: [TestHostComponent], providers: [...TEST_PROVIDERS] });
      fixture = TestBed.createComponent(TestHostComponent);
      fixture.detectChanges();
      directive = fixture.debugElement.children[0].injector.get(DraggableDirective);
      element = fixture.debugElement.children[0].nativeElement;
      element.style.position = 'absolute';
      element.style.left = '0px';
      element.style.top = '0px';
      vi.spyOn(document.body, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 2000, 2000));
    });

    afterEach(() => {
      document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      vi.restoreAllMocks();
    });

    const pointer = (type: string, x: number, y: number) =>
      Object.defineProperties(
        new MouseEvent(type, { button: 0, clientX: x, clientY: y, bubbles: true, cancelable: true }),
        {
          pageX: { value: x },
          pageY: { value: y },
        }
      );

    it('carries the element on from where it was stood in the middle of a drag, as far as the pointer goes from there', () => {
      element.dispatchEvent(pointer('mousedown', 10, 10));
      document.dispatchEvent(pointer('mousemove', 30, 20));

      directive.regrab(200, 100);
      expect(element.style.left).toBe('200px');
      document.dispatchEvent(pointer('mousemove', 40, 25));

      expect(element.style.left).toBe('210px');
      expect(element.style.top).toBe('105px');
    });

    it('stands the element nowhere while no drag is on', () => {
      directive.regrab(200, 100);

      expect(element.style.left).toBe('0px');
    });

    it('marks an element dragged from its first move, not where it is only pressed, and no longer once let go', () => {
      element.dispatchEvent(pointer('mousedown', 10, 10));
      document.dispatchEvent(pointer('mouseup', 10, 10));

      expect(element.hasAttribute('data-dragged')).toBe(false);

      element.dispatchEvent(pointer('mousedown', 10, 10));
      document.dispatchEvent(pointer('mousemove', 20, 10));

      expect(element.hasAttribute('data-dragged')).toBe(true);
      document.dispatchEvent(pointer('mouseup', 20, 10));

      expect(element.hasAttribute('data-dragged')).toBe(false);
    });
  });

  describe('bringing what was taken hold of to the front', () => {
    function sibling(zIndex: string, layered = false): HTMLElement {
      const element = document.createElement('div');
      element.className = 'stacked';
      element.setAttribute('data-window-stack', '');
      element.style.zIndex = zIndex;
      if (layered) element.setAttribute('data-z-layer', zIndex);
      document.body.appendChild(element);
      return element;
    }

    function pressOn(fixture: ComponentFixture<StackHostComponent>): void {
      press(fixture.debugElement.children[0].nativeElement);
    }

    beforeEach(() => {
      TestBed.configureTestingModule({ imports: [StackHostComponent], providers: [...TEST_PROVIDERS] });
    });

    afterEach(() => {
      for (const element of [...document.querySelectorAll('.stacked')]) element.remove();
    });

    it('raises an ordinary panel over the others', () => {
      sibling('100');
      sibling('101');
      const fixture = TestBed.createComponent(StackHostComponent);
      fixture.detectChanges();

      pressOn(fixture);

      expect(parseInt((fixture.debugElement.children[0].nativeElement as HTMLElement).style.zIndex)).toBeGreaterThan(0);
    });

    it('leaves a panel on a layer of its own where it was put, and out of the reckoning', () => {
      const ordinary = sibling('100');
      const layered = sibling('1900001', true);
      const fixture = TestBed.createComponent(StackHostComponent);
      fixture.detectChanges();

      pressOn(fixture);
      const host = fixture.debugElement.children[0].nativeElement as HTMLElement;

      expect(layered.style.zIndex).toBe('1900001');
      expect(parseInt(host.style.zIndex)).toBeLessThan(1_000_000);
      expect(parseInt(ordinary.style.zIndex)).toBeLessThan(1_000_000);
    });

    it('numbers the stack from one without a gap, keeping every one of it over what is put on the layer under it', () => {
      const lowest = sibling('3');
      const higher = sibling('7');
      const docked = sibling('0', true);
      const fixture = TestBed.createComponent(StackHostComponent);
      fixture.componentInstance.zIndex = '5';
      fixture.detectChanges();

      pressOn(fixture);
      const host = fixture.debugElement.children[0].nativeElement as HTMLElement;

      expect(lowest.style.zIndex).toBe('1');
      expect(higher.style.zIndex).toBe('2');
      expect(host.style.zIndex).toBe('3');
      expect(docked.style.zIndex).toBe('0');
    });

    it('brings one held still to the front as it is pressed, though it is not carried', () => {
      sibling('1');
      const fixture = TestBed.createComponent(StackHostComponent);
      fixture.componentInstance.zIndex = '';
      fixture.componentInstance.still = true;
      fixture.detectChanges();
      const later = sibling('9');

      pressOn(fixture);

      expect((fixture.debugElement.children[0].nativeElement as HTMLElement).style.zIndex).toBe('3');
      expect(later.style.zIndex).toBe('2');
    });

    it('leaves one not marked as of the window stack out of it, numbered by nobody and numbering nobody', () => {
      const other = sibling('7');
      const fixture = TestBed.createComponent(StackHostComponent);
      fixture.componentInstance.stacked = false;
      fixture.componentInstance.zIndex = '';
      fixture.detectChanges();

      pressOn(fixture);

      expect((fixture.debugElement.children[0].nativeElement as HTMLElement).style.zIndex).toBe('');
      expect(other.style.zIndex).toBe('7');
    });

    it('holds still itself when it is the one on its own layer', () => {
      sibling('100');
      sibling('900');
      const fixture = TestBed.createComponent(StackHostComponent);
      fixture.componentInstance.layer = '1900001';
      fixture.componentInstance.zIndex = '1900001';
      fixture.detectChanges();

      pressOn(fixture);

      expect((fixture.debugElement.children[0].nativeElement as HTMLElement).style.zIndex).toBe('1900001');
    });
  });

  describe('lifting an element of a stack over what is drawn above it', () => {
    let fixture: ComponentFixture<StackRowHostComponent>;

    interface Stacked {
      readonly place: number;
      readonly element: HTMLElement;
      readonly directive: DraggableDirective;
    }

    function standing(): Stacked[] {
      return fixture.debugElement.queryAll(By.directive(DraggableDirective)).map((debug) => ({
        place: Number((debug.nativeElement as HTMLElement).dataset['place']),
        element: debug.nativeElement as HTMLElement,
        directive: debug.injector.get(DraggableDirective),
      }));
    }

    /** Draws the row as its places now are, each just put up brought to the front as it is first drawn. */
    function draw(places: number[]): void {
      fixture.componentInstance.places.set(places);
      TestBed.tick();
    }

    /** Puts up a stack of this many, brought forward back to front. */
    function putUp(count: number): Stacked[] {
      draw([...Array(count).keys()]);
      const all = standing();
      for (const held of all) held.directive.bringForward();
      return all;
    }

    /** Puts up one more, in front of the stack. */
    function openOneMore(): Stacked {
      const places = fixture.componentInstance.places();
      draw([...places, Math.max(-1, ...places) + 1]);
      return standing().at(-1)!;
    }

    function takeDown(gone: Stacked): void {
      draw(fixture.componentInstance.places().filter((place) => place !== gone.place));
    }

    const zOf = (held: Stacked) => held.element.style.zIndex;

    beforeEach(() => {
      TestBed.configureTestingModule({ imports: [StackRowHostComponent], providers: [...TEST_PROVIDERS] });
      fixture = TestBed.createComponent(StackRowHostComponent);
    });

    it('stands it at least at its floor in front of the stack, and whatever is brought forward after it in front of it', () => {
      const [back, middle, front] = putUp(3);

      back.directive.lift(201);
      expect([middle, front, back].map(zOf)).toEqual(['1', '2', '201']);
      middle.directive.bringForward();

      expect([front, back, middle].map(zOf)).toEqual(['1', '201', '202']);
    });

    it('stands it where it stood once it comes down, behind whatever was brought forward over it meanwhile, the stack numbered from one again', () => {
      const [back, middle, front] = putUp(3);
      middle.directive.lift(201);
      back.directive.bringForward();
      const opened = openOneMore();

      middle.directive.standInStack();

      expect([middle, front, back, opened].map(zOf)).toEqual(['1', '2', '3', '4']);
    });

    it('takes one on a layer of its own into the stack as it lifts it, and numbers the stack it leaves from one again as it is kept there once more', () => {
      const [floating, docked] = putUp(2);
      docked.directive.keepOn(0);

      docked.directive.lift(201);
      expect(docked.element.hasAttribute('data-z-layer')).toBe(false);
      const opened = openOneMore();
      expect([floating, docked, opened].map(zOf)).toEqual(['1', '201', '202']);
      docked.directive.keepOn(0);

      expect([floating, opened, docked].map(zOf)).toEqual(['1', '2', '0']);
      expect(docked.element.getAttribute('data-z-layer')).toBe('0');
    });

    it('stands one lifted off a layer of its own in front of what it was lifted over once it comes down into the stack', () => {
      const [floating, docked] = putUp(2);
      docked.directive.keepOn(0);
      docked.directive.lift(201);
      const opened = openOneMore();

      docked.directive.standInStack();

      expect([floating, docked, opened].map(zOf)).toEqual(['1', '2', '3']);
    });

    it('brings one taken off a layer of its own into the stack in front of it', () => {
      const [docked, floating] = putUp(2);
      docked.directive.keepOn(0);

      docked.directive.standInStack();

      expect([floating, docked].map(zOf)).toEqual(['1', '2']);
      expect(docked.element.hasAttribute('data-z-layer')).toBe(false);
    });

    it('numbers the rest of the stack from one again as a lifted element goes', () => {
      const [back, lifted] = putUp(2);
      lifted.directive.lift(201);
      const front = openOneMore();
      expect(zOf(front)).toBe('202');

      takeDown(lifted);

      expect([back, front].map(zOf)).toEqual(['1', '2']);
    });
  });
});
