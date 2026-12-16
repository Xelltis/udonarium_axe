import { TestBed } from '@angular/core/testing';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { LightSource } from '@axe/domain/tabletop/light-source';
import { LIGHT_PRESETS, LightPreset } from '@axe/domain/tabletop/vision-types';
import { buildLightSourceContextMenuModel } from '@axe/features/tabletop/light-source/light-source-context-menu';

const t = (key: string) => key;

function findByName(menu: ReturnType<typeof buildLightSourceContextMenuModel>['actions'], fragment: string) {
  return menu.find((item) => 'name' in item && item.name.includes(fragment));
}

describe('buildLightSourceContextMenuModel', () => {
  let store: ObjectStore;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    store = ObjectStore.instance;
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('hangs a copied light on the table the original hangs on', () => {
    const table = new GameTable();
    table.initialize();
    const light = LightSource.create('L');
    light.location.x = 100;
    light.location.y = 100;
    light.isLock = true;
    table.appendChild(light);
    // happy-dom will not parse the dotted attributes a piece writes, so the copy stands in.
    const copy = LightSource.create('L');
    copy.location.x = 100;
    copy.location.y = 100;
    copy.isLock = true;
    vi.spyOn(light, 'clone').mockReturnValue(copy);

    findByName(buildLightSourceContextMenuModel(light, 50, [], vi.fn(), t, vi.fn()).actions, 'copy')?.action?.();

    expect(copy.parent).toBe(table);
    expect(copy.location.x).toBe(150);
    expect(copy.location.y).toBe(150);
    expect(copy.isLock).toBe(false);
  });

  it('groups every action for the 2D menu without changing the ordinary menu', () => {
    const light = LightSource.create('L');
    const model = buildLightSourceContextMenuModel(light, 50, [], vi.fn(), t, vi.fn());

    expect(model.radialGroups.map((group) => group.name)).toEqual([
      'feature.light.contextMenu.radialAppearance',
      'feature.light.contextMenu.radialPosition',
      'feature.light.contextMenu.radialObject',
    ]);
    const ordinaryActions = model.actions.filter((action) => action.name.length > 0);
    const radialActions = model.radialGroups.flatMap((group) => group.actions);
    expect(new Set(radialActions)).toEqual(new Set(ordinaryActions));
  });

  it('switches the light on and off', () => {
    const light = LightSource.create('L');
    light.lightEnabled = true;
    const off = findByName(buildLightSourceContextMenuModel(light, 50, [], () => undefined, t).actions, 'turnOff');
    expect(off).toBeTruthy();
    (off as { action: () => void }).action();
    expect(light.lightEnabled).toBe(false);
  });

  it('takes the values of a preset and lights it', () => {
    const light = LightSource.create('L');
    light.lightEnabled = false;
    const presetMenu = findByName(
      buildLightSourceContextMenuModel(light, 50, [], () => undefined, t).actions,
      'preset'
    ) as {
      subActions: { name: string; action: () => void }[];
    };
    const torch = presetMenu.subActions.find((s) => s.name.includes(LightPreset.TORCH))!;
    torch.action();
    expect(light.lightPreset).toBe(LightPreset.TORCH);
    expect(light.lightBrightRadius).toBe(LIGHT_PRESETS[LightPreset.TORCH].brightRadius);
    expect(light.lightEnabled).toBe(true);
  });

  it('takes it out of the store on delete', () => {
    const light = LightSource.create('L');
    const del = findByName(buildLightSourceContextMenuModel(light, 50, [], () => undefined, t).actions, 'delete') as {
      action: () => void;
    };
    del.action();
    expect(store.get(light.identifier)).toBeNull();
  });

  it('offers the entries for its switches before copying, leaving them to say who may press them', () => {
    const light = LightSource.create('L');
    const press = { name: 'press', action: vi.fn() };
    const model = buildLightSourceContextMenuModel(light, 50, [], vi.fn(), t, vi.fn(), [press]);

    const at = model.actions.indexOf(press);
    expect(model.actions[at + 2].name).toBe('feature.tabletop.contextMenu.copy');
    expect(model.radialGroups[2].actions[0]).toBe(press);
    expect(press).not.toHaveProperty('writes');
    const ordinaryActions = model.actions.filter((action) => action.name.length > 0);
    expect(new Set(model.radialGroups.flatMap((group) => group.actions))).toEqual(new Set(ordinaryActions));
  });
});
