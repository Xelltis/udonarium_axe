import { TestBed } from '@angular/core/testing';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableAmbience } from '@axe/domain/tabletop/table-ambience';
import { buildTableAmbienceContextMenuModel } from '@axe/features/tabletop/table-ambience/table-ambience-context-menu';

const t = ((key: string) => key) as Parameters<typeof buildTableAmbienceContextMenuModel>[3];

type Menu = ReturnType<typeof buildTableAmbienceContextMenuModel>['actions'];
type SubMenu = { subActions: { name: string; action: () => void }[] };
type GroupedMenu = { subActions: ({ name: string } & SubMenu)[] };

function findByName(menu: Menu, fragment: string) {
  return menu.find((item) => 'name' in item && item.name.includes(fragment));
}

describe('buildTableAmbienceContextMenuModel', () => {
  let store: ObjectStore;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    store = ObjectStore.instance;
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  function makeAmbience(): TableAmbience {
    return TableAmbience.create('毒沼', 'swamp', 4, 4);
  }

  /** The groups the kinds of an area are chosen from, each holding its kinds. */
  function kindsOf(ambience: TableAmbience): GroupedMenu['subActions'] {
    const menu = buildTableAmbienceContextMenuModel(ambience, 50, () => undefined, t).actions;
    return (findByName(menu, 'contextMenu.kind') as unknown as GroupedMenu).subActions;
  }

  it('hangs a copy on the table the original hangs on', () => {
    // The copy itself is built by going out to xml and back, which happy-dom will not do: its
    // parser turns away an attribute with a dot in its name, and every object on the table
    // carries location.name. What is under test here is where the copy is hung, not how it is made.
    const table = new GameTable();
    table.initialize();
    store.add(table);
    const ambience = makeAmbience();
    table.appendChild(ambience);
    const made = TableAmbience.create('毒沼', 'swamp', 4, 4);
    made.isLock = true;
    vi.spyOn(ambience, 'clone').mockReturnValue(made);

    const copy = findByName(buildTableAmbienceContextMenuModel(ambience, 50, () => undefined, t).actions, 'copy');
    (copy as { action: () => void }).action();

    expect(table.ambiences).toContain(made);
    expect(made.location.x).toBe(ambience.location.x + 50);
    expect(made.isLock).toBe(false);
  });

  it('switches kind on a choice', () => {
    const ambience = makeAmbience();
    kindsOf(ambience)
      .flatMap((group) => group.subActions)
      .find((item) => item.name.endsWith('kind.vent'))!
      .action();
    expect(ambience.kind).toBe('vent');
  });

  it('marks the kind in use, and the group it is chosen from', () => {
    const groups = kindsOf(makeAmbience());
    const marked = (items: readonly { name: string }[]) =>
      items.filter((item) => item.name.startsWith('✔')).map((item) => item.name);
    expect(marked(groups)).toEqual(['✔ feature.ambience.groundGroup.liquid']);
    expect(marked(groups.flatMap((group) => group.subActions))).toEqual(['✔ feature.ambience.kind.swamp']);
  });

  it('takes a change of density', () => {
    const ambience = makeAmbience();
    const density = findByName(
      buildTableAmbienceContextMenuModel(ambience, 50, () => undefined, t).actions,
      'density'
    ) as SubMenu;
    density.subActions.find((item) => item.name.includes('densityThick'))!.action();
    expect(ambience.density).toBe(1);
  });

  it('keeps the centre still as the area grows', () => {
    const ambience = makeAmbience();
    ambience.location.x = 200;
    ambience.location.y = 400;

    const size = findByName(
      buildTableAmbienceContextMenuModel(ambience, 50, () => undefined, t).actions,
      'size'
    ) as SubMenu;
    size.subActions.find((item) => item.name.startsWith('6') || item.name.includes(' 6 '))!.action();

    expect(ambience.width).toBe(6);
    expect(ambience.location.x).toBe(150);
    expect(ambience.location.y).toBe(350);
  });

  it('passes the settings action through', () => {
    let opened = 0;
    const menu = buildTableAmbienceContextMenuModel(makeAmbience(), 50, () => (opened += 1), t).actions;
    (findByName(menu, 'settings') as { action: () => void }).action();
    expect(opened).toBe(1);
  });

  it('groups every action for the rotating menu without changing the ordinary menu order', () => {
    const model = buildTableAmbienceContextMenuModel(makeAmbience(), 50, () => undefined, t);
    const ordinaryActions = model.actions.filter((action) => action.type !== 'separator');
    const radialActions = model.radialGroups.flatMap((group) => group.actions);

    expect(model.radialGroups.map((group) => group.name)).toEqual([
      'feature.ambience.contextMenu.radialAppearance',
      'feature.ambience.contextMenu.radialObject',
    ]);
    expect(radialActions).toEqual(expect.arrayContaining(ordinaryActions));
    expect(radialActions).toHaveLength(ordinaryActions.length);
    expect(model.actions.map((action) => action.name)).toEqual(
      buildTableAmbienceContextMenuModel(makeAmbience(), 50, () => undefined, t).actions.map((action) => action.name)
    );
  });

  it('takes it out of the store on delete', () => {
    const ambience = makeAmbience();
    const menu = buildTableAmbienceContextMenuModel(ambience, 50, () => undefined, t).actions;
    (findByName(menu, 'delete') as { action: () => void }).action();
    expect(store.get(ambience.identifier)).toBeNull();
  });

  it('offers the entries for its switches before copying, leaving them to say who may press them', () => {
    const press = { name: 'press', action: vi.fn() };
    const model = buildTableAmbienceContextMenuModel(makeAmbience(), 50, () => undefined, t, [press]);

    const at = model.actions.indexOf(press);
    expect(model.actions[at + 2].name).toBe('feature.tabletop.contextMenu.copy');
    expect(model.radialGroups.at(-1)!.actions[0]).toBe(press);
    expect(press).not.toHaveProperty('writes');
    expect(model.actions.find((action) => action.name === 'feature.tabletop.contextMenu.copy')!.writes).toBeTruthy();
  });
});
