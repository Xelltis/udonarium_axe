import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { composesEveryWord, TypedTextDirective } from '@axe/ui/directives/typed-text.directive';

@Component({
  imports: [TypedTextDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<textarea (appTypedText)="texts.push($event)"></textarea>`,
})
class HostComponent {
  readonly texts: string[] = [];
}

describe('TypedTextDirective', () => {
  let fixture: ComponentFixture<HostComponent>;

  function box(): HTMLTextAreaElement {
    return fixture.nativeElement.querySelector('textarea');
  }

  function type(text: string): void {
    box().value = text;
    box().dispatchEvent(new Event('input'));
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  it('hands on the text each time it is typed', () => {
    type('a');
    type('ab');

    expect(fixture.componentInstance.texts).toEqual(['a', 'ab']);
  });

  it('holds back a word while an input method makes it, and hands on the text once it is made', () => {
    box().dispatchEvent(new CompositionEvent('compositionstart'));
    type('か');
    type('かな');
    expect(fixture.componentInstance.texts).toEqual([]);

    box().value = '仮名';
    box().dispatchEvent(new CompositionEvent('compositionend'));

    expect(fixture.componentInstance.texts).toEqual(['仮名']);
  });

  it('tells the keyboards that make every word with an input method by their user agent', () => {
    expect(composesEveryWord('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0')).toBe(true);
    expect(composesEveryWord('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0')).toBe(false);
    expect(composesEveryWord('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15')).toBe(
      false
    );
  });
});
