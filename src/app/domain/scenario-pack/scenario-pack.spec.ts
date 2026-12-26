import { readCarrying, writeCarrying } from '@axe/core/sync/carried-identifiers';
import { ObjectSerializer } from '@axe/core/sync/object-serializer';
import { ObjectStore } from '@axe/core/sync/object-store';
import { xml2element } from '@axe/core/util/xml-util';
import {
  carryRoomIdentifiers,
  giveFreshIdentifiers,
  packItemsOf,
  writeScenarioPack,
} from '@axe/domain/scenario-pack/scenario-pack';
import { BoardScene } from '@axe/domain/scene/board-scene';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { Terrain } from '@axe/domain/tabletop/terrain';

const TABLE = '11111111-1111-4111-8111-111111111111';
const PIECE = '22222222-2222-4222-8222-222222222222';
const USER = '33333333-3333-4333-8333-333333333333';

describe('the parts of a scenario', () => {
  const read = (inner: string, tag = 'scenario-pack'): Element => xml2element(`<${tag}>${inner}</${tag}>`)!;

  describe('packItemsOf()', () => {
    it('lists what may be added on its own, by kind, named and filed as it is, and passes over the rest', () => {
      const root = read(
        `<cut-in carried-id="c" name="主の登場"></cut-in>` +
          `<character carried-id="p"><data name="character"><data name="common"><data name="name">水路の主</data></data></data></character>` +
          `<scenario-text carried-id="t" title="描写" folderName="第2話"></scenario-text>` +
          `<board-scene identifier="s" name="入口" folderName="第2話/水路"></board-scene>` +
          `<party name="一行"></party><chat-reaction></chat-reaction>`
      );

      expect(packItemsOf(root).map(({ kind, identifier, name, folder }) => [kind, identifier, name, folder])).toEqual([
        ['scene', 's', '入口', '第2話/水路'],
        ['character', 'p', '水路の主', ''],
        ['scenarioText', 't', '描写', '第2話'],
        ['cutIn', 'c', '主の登場', ''],
      ]);
    });
  });

  describe('giveFreshIdentifiers()', () => {
    it('gives everything a new identifier and every mention of it the same one, in fields and in words', () => {
      const root = read(
        `<game-table carried-id="${TABLE}"><data name="note">行き先は${TABLE}</data></game-table>` +
          `<board-scene carried-id="s" tableIdentifier="${TABLE}" note='{"id":"${TABLE.toUpperCase()}"}'></board-scene>`
      );

      giveFreshIdentifiers(root);

      const [table, scene] = Array.from(root.children);
      const fresh = table.getAttribute('carried-id')!;
      expect(fresh).not.toBe(TABLE);
      expect(fresh).toMatch(/^[0-9a-f-]{36}$/);
      expect(table.textContent).toBe(`行き先は${fresh}`);
      expect(scene.getAttribute('tableIdentifier')).toBe(fresh);
      expect(scene.getAttribute('note')).toBe(`{"id":"${fresh}"}`);
    });

    it('does the same for what goes by a set name, as what the first room is laid out with does, rows of a sheet too', () => {
      const root = read(
        `<game-table carried-id="gameTable" name="gameTable2"></game-table>` +
          `<character carried-id="testCharacter_1"><data carried-id="common_testCharacter_1" name="common"></data></character>` +
          `<board-scene carried-id="s" tableIdentifier="gameTable" cast='["testCharacter_1"]'></board-scene>`
      );

      giveFreshIdentifiers(root);

      const [table, piece, scene] = Array.from(root.children);
      const fresh = piece.getAttribute('carried-id')!;
      expect(fresh).toMatch(/^[0-9a-f-]{36}$/);
      expect(piece.children[0].getAttribute('carried-id')).toBe(`common_${fresh}`);
      expect(scene.getAttribute('tableIdentifier')).toBe(table.getAttribute('carried-id'));
      expect(scene.getAttribute('cast')).toBe(`["${fresh}"]`);
      expect(table.getAttribute('name')).toBe('gameTable2');
    });

    it('leaves what the app comes with under its own name, and what plays it naming it so', () => {
      const root = read(
        `<cut-in carried-id="builtin-cutin-1" name="登場"><data carried-id="row"></data></cut-in>` +
          `<board-scene carried-id="s" cutInIdentifiers="builtin-cutin-1"></board-scene>`
      );

      giveFreshIdentifiers(root);

      expect(root.children[0].getAttribute('carried-id')).toBe('builtin-cutin-1');
      expect(root.children[1].getAttribute('cutInIdentifiers')).toBe('builtin-cutin-1');
    });

    it('goes on naming a user and what was left out as they were', () => {
      const root = read(`<character carried-id="${PIECE}" owner="${USER}" following="${TABLE}"></character>`);

      giveFreshIdentifiers(root);

      const piece = root.children[0];
      expect(piece.getAttribute('owner')).toBe(USER);
      expect(piece.getAttribute('following')).toBe(TABLE);
    });

    it('gives the pieces of a scene new marks, which the scene names them by', () => {
      const root = read(
        `<board-scene castMembers='[{"k":"abc","x":1,"y":2},{"k":"left-out"}]'></board-scene>` +
          `<character carried-id="${PIECE}" sceneKey="abc"></character>`
      );

      giveFreshIdentifiers(root);

      const key = root.children[1].getAttribute('sceneKey')!;
      expect(key).not.toBe('abc');
      expect(JSON.parse(root.children[0].getAttribute('castMembers')!)).toEqual([
        { k: key, x: 1, y: 2 },
        { k: 'left-out' },
      ]);
    });
  });

  describe('carryRoomIdentifiers()', () => {
    it('ties a scene of a room save to the table beside it that it names, which was saved without an identifier', () => {
      const root = read(
        `<game-table name="地下水路"></game-table><board-scene identifier="s" tableIdentifier="gone" tableName="地下水路"></board-scene>`,
        'room'
      );

      carryRoomIdentifiers(root);

      const [table, scene] = Array.from(root.children);
      expect(table.getAttribute('carried-id')).toBeTruthy();
      expect(scene.getAttribute('tableIdentifier')).toBe(table.getAttribute('carried-id'));
      expect(scene.getAttribute('carried-id')).toBe('s');
    });
  });

  describe('written and read back', () => {
    const made: { destroy(): void }[] = [];

    afterEach(() => {
      for (const object of made.splice(0)) object.destroy();
    });

    function brought(xml: string): Element {
      // happy-dom reads no attribute with a dot in its name, which a browser does.
      const root = xml2element(xml.replace(/ [\w-]+\.[\w.-]+="[^"]*"/g, ''))!;
      giveFreshIdentifiers(root);
      return root;
    }

    it('comes into a room that has it already as another, down to what stands on its table, and points at itself', () => {
      const table = new GameTable();
      table.name = '地下水路';
      table.initialize();
      const block = Terrain.create('水門', 1, 1, 1, '', '');
      table.appendChild(block);
      const scene = new BoardScene();
      scene.name = '入口';
      scene.tableIdentifier = table.identifier;
      scene.initialize();
      made.push(table, scene);
      const xml = writeCarrying(() => writeScenarioPack([scene.toXml(), table.toXml()]));

      for (let time = 0; time < 2; time++) {
        const read = readCarrying(() =>
          Array.from(brought(xml).children).map((child) => ObjectSerializer.instance.parseXml(child)!)
        );
        made.push(...read);
        const [scene2, table2] = read as [BoardScene, GameTable];

        expect(table2.identifier).not.toBe(table.identifier);
        expect(scene2.tableIdentifier).toBe(table2.identifier);
        expect(ObjectStore.instance.get(scene2.tableIdentifier)).toBe(table2);
        expect(table2.children.some((child) => child.identifier === block.identifier)).toBe(false);
      }
      expect(scene.tableIdentifier).toBe(table.identifier);
      expect(table.children).toContain(block);
    });

    it('writes no identifier but while it carries them, and takes none up but while it reads them so', () => {
      const table = new GameTable();
      table.initialize();
      made.push(table);
      expect(table.toXml()).not.toContain('carried-id');

      const carried = writeCarrying(() => table.toXml()).replace(/ [\w-]+\.[\w.-]+="[^"]*"/g, '');
      const copy = ObjectSerializer.instance.parseXml(carried)!;
      made.push(copy);
      expect(copy.identifier).not.toBe(table.identifier);
      expect(copy.toXml()).not.toContain('carried-id');
    });
  });
});
