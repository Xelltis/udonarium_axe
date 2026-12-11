import { MenuCommand } from '@axe/domain/ui/menu-command';
import { MenuEntryView, MenuGroupView } from '@axe/features/menu/menu-command.service';
import {
  MOBILE_FOOTER_COMMANDS,
  MOBILE_KEPT_COMMANDS,
  MobileMenuParts,
  mobileMenuSections,
  MobileMenuTile,
} from '@axe/features/mobile/mobile-shell/mobile-menu-items';

function entry(key: string, custom: string | null = null): MenuEntryView {
  return {
    id: key,
    command: { key } as MenuCommand,
    testId: `fab-entry-${key}`,
    icon: 'star',
    labelKey: key,
    label: null,
    prefixKey: null,
    text: null,
    lit: null,
    mark: 'none',
    markOn: false,
    dim: false,
    disabled: false,
    custom: custom as MenuEntryView['custom'],
    notice: false,
  };
}

function group(id: string, keys: string[], label: string | null = null): MenuGroupView {
  return {
    id,
    testId: `fab-entry-${id}`,
    menuTestId: `fab-submenu-${id}`,
    icon: 'folder',
    labelKey: `app.fab.${id}`,
    label,
    entries: keys.map((key) => entry(key)),
    notice: false,
  };
}

const place: MobileMenuTile = { kind: 'own', id: 'place', action: 'place', icon: 'add_circle', labelKey: 'place' };

function parts(more: Partial<MobileMenuParts> = {}): MobileMenuParts {
  return {
    guide: entry('featureGuide'),
    own: [place],
    menu: [],
    groupTitle: (held) => ({ title: held.label, titleKey: held.label ? null : held.labelKey }),
    tools: [],
    toolsTitleKey: 'app.fab.plTools',
    kept: [],
    keptTitleKey: 'feature.mobile.otherSection',
    ...more,
  };
}

const ids = (tiles: readonly MobileMenuTile[]) => tiles.map((tile) => tile.id);

describe('mobileMenuSections', () => {
  it('leads with the guide to the features, then what the menu does itself, then the entries standing in the menu', () => {
    const [lead] = mobileMenuSections(parts({ menu: [entry('peerMenu'), entry('roomSettings')] }));

    expect(lead.titleKey).toBeNull();
    expect(ids(lead.tiles)).toEqual(['featureGuide', 'place', 'peerMenu', 'roomSettings']);
  });

  it('puts each small menu of the seat’s menu under its own name, in the order the seat has them', () => {
    const sections = mobileMenuSections(
      parts({ menu: [entry('peerMenu'), group('media', ['images', 'jukebox']), group('mine', ['scene'], '私の道具')] })
    );

    expect(sections.map((section) => section.id)).toEqual(['lead', 'menu:media', 'menu:mine']);
    expect(sections[1].titleKey).toBe('app.fab.media');
    expect(ids(sections[1].tiles)).toEqual(['images', 'jukebox']);
    expect(sections[2].title).toBe('私の道具');
    expect(sections[2].titleKey).toBeNull();
  });

  it('offers a command once, where it comes first, and the guide only at the head', () => {
    const sections = mobileMenuSections(
      parts({
        menu: [entry('inventory'), group('more', ['inventory', 'featureGuide', 'jukebox'])],
        tools: [entry('inventory'), entry('ruler')],
      })
    );

    expect(ids(sections[0].tiles)).toEqual(['featureGuide', 'place', 'inventory']);
    expect(ids(sections[1].tiles)).toEqual(['jukebox']);
    expect(ids(sections[2].tiles)).toEqual(['ruler']);
  });

  it('leaves out what draws itself on a toolbar, and what the small screen already has out of the menu', () => {
    const sections = mobileMenuSections(
      parts({
        menu: [group('display', [...MOBILE_FOOTER_COMMANDS, 'skin'])],
        tools: [entry('turnIndicator', 'turnIndicator'), entry('darkness')],
      })
    );

    expect(ids(sections[1].tiles)).toEqual(['skin']);
    expect(ids(sections[2].tiles)).toEqual(['darkness']);
  });

  it('keeps in reach, under a heading of its own, whatever it used to offer that the seat’s menus do not hold', () => {
    const sections = mobileMenuSections(
      parts({ menu: [entry('peerMenu')], kept: [entry('peerMenu'), entry('roomSnapshot'), entry('replay')] })
    );
    const kept = sections.at(-1)!;

    expect(kept.titleKey).toBe('feature.mobile.otherSection');
    expect(ids(kept.tiles)).toEqual(['roomSnapshot', 'replay']);
  });

  it('leaves out a section left with nothing: a small menu already offered whole, tools a guest has none of', () => {
    const sections = mobileMenuSections(
      parts({ menu: [entry('jukebox'), group('media', ['jukebox'])], tools: [], kept: [entry('jukebox')] })
    );

    expect(sections.map((section) => section.id)).toEqual(['lead']);
  });

  it('still leads with what the menu does itself for a seat that is not offered the guide', () => {
    const [lead] = mobileMenuSections(parts({ guide: null }));

    expect(ids(lead.tiles)).toEqual(['place']);
  });
});

describe('what the small screen’s menu always offered', () => {
  it('is listed once each, the guide to the features first', () => {
    expect(new Set(MOBILE_KEPT_COMMANDS).size).toBe(MOBILE_KEPT_COMMANDS.length);
    expect(MOBILE_KEPT_COMMANDS[0]).toBe('featureGuide');
    expect(MOBILE_KEPT_COMMANDS).toHaveLength(27);
  });
});
