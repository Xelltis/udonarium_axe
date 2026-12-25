import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { UiTickBarComponent } from '@axe/ui/components/tick-bar/tick-bar.component';
import { TickList } from '@axe/ui/components/tick-bar/tick-list';

const ALL = ['a', 'b', 'c'];

@Component({
  template: `<ui-tick-bar [ticks]="ticks" kind="image" [scope]="scope()"><button id="act">x</button></ui-tick-bar>`,
  imports: [UiTickBarComponent],
})
class HostComponent {
  readonly shown = signal(ALL);
  readonly scope = signal<string | null>(null);
  readonly ticks = new TickList(this.shown, () => ALL);
}

describe('UiTickBarComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  const part = (id: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(`[data-testid="tick-bar-${id}"]`);
  const t = (key: string, params?: object) => TestBed.inject(TRANSLATE_FN)(`ui.tickBar.${key}`, params as never);

  beforeEach(async () => {
    TestBed.configureTestingModule({ imports: [HostComponent], providers: [...TEST_PROVIDERS] });
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('ticks all shown and unticks all, each offered only while it has something to do', async () => {
    expect([part('all')!.disabled, part('none')!.disabled]).toEqual([false, true]);

    part('all')!.click();
    await fixture.whenStable();
    expect(host.ticks.acted()).toEqual(ALL);
    expect([part('all')!.disabled, part('none')!.disabled]).toEqual([true, false]);
    expect(part('count')!.textContent).toContain(t('image.count', { shown: 3, ticked: 3 }));

    part('none')!.click();
    await fixture.whenStable();
    expect(host.ticks.acted()).toEqual([]);
  });

  it('names the tag its button is for, and says how many are ticked under others, which it still unticks', async () => {
    host.ticks.toggle('c');
    host.shown.set(['a', 'b']);
    host.scope.set('街');
    await fixture.whenStable();

    expect(part('all')!.textContent!.trim()).toBe(t('allOf', { name: '街' }));
    expect(part('elsewhere')!.textContent).toBe(t('image.elsewhere', { count: 1 }));

    part('none')!.click();
    await fixture.whenStable();
    expect(host.ticks.has('c')).toBe(false);
    expect(part('elsewhere')).toBeNull();
  });

  it('offers to tick nothing in an empty list, and holds what is done to the ones ticked', async () => {
    host.shown.set([]);
    await fixture.whenStable();

    expect(part('all')!.disabled).toBe(true);
    expect((fixture.nativeElement as HTMLElement).querySelector('[role="group"] #act')).not.toBeNull();
  });
});
