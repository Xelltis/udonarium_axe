import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  type RowsTicked,
  TickGroupsComponent,
  type TickRow,
} from '@axe/ui/components/tick-groups/tick-groups.component';

const KINDS = [
  { key: 'scene', label: 'シーン' },
  { key: 'table', label: 'テーブル' },
  { key: 'card', label: 'カード' },
];

const row = (identifier: string, kind: string, set: Partial<TickRow> = {}): TickRow => ({
  identifier,
  kind,
  name: identifier,
  folder: '',
  ticked: false,
  ...set,
});

describe('TickGroupsComponent', () => {
  let fixture: ComponentFixture<TickGroupsComponent>;
  let ticked: RowsTicked[];
  const root = () => fixture.nativeElement as HTMLElement;
  const group = (kind: string) => root().querySelector<HTMLElement>(`[data-testid="tick-group-${kind}"]`);
  const boxes = (kind: string) => Array.from(group(kind)!.querySelectorAll('input'));

  async function show(rows: readonly TickRow[]): Promise<void> {
    fixture = TestBed.createComponent(TickGroupsComponent);
    fixture.componentRef.setInput('kinds', KINDS);
    fixture.componentRef.setInput('rows', rows);
    fixture.componentRef.setInput('unnamed', '（名前なし）');
    ticked = [];
    fixture.componentInstance.tick.subscribe((one) => ticked.push(one));
    await fixture.whenStable();
  }

  it('gathers the things by kind in the order of the kinds, and leaves out a kind with none', async () => {
    await show([row('b', 'table'), row('a', 'scene'), row('c', 'table', { name: '' })]);

    const groups = Array.from(root().querySelectorAll('section'), (one) => one.dataset['testid']);
    expect(groups).toEqual(['tick-group-scene', 'tick-group-table']);
    expect(group('table')?.textContent).toContain('テーブル');
    expect(group('table')?.textContent).toContain('（名前なし）');
  });

  it('ticks all of a kind, or of a folder, by the box at its head, which says where only some are', async () => {
    const [filed, loose] = [row('a', 'scene', { folder: '第2話', ticked: true }), row('b', 'scene')];
    await show([filed, loose]);

    expect(boxes('scene')[0].indeterminate).toBe(true);
    for (const box of [boxes('scene')[0], boxes('scene')[2]]) {
      box.checked = true;
      box.dispatchEvent(new Event('change'));
    }
    expect(ticked).toEqual([
      { identifiers: ['a', 'b'], on: true },
      { identifiers: ['a'], on: true },
    ]);
  });
});
