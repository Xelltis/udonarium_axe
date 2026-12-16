import { TestBed } from '@angular/core/testing';
import { GameObjectInventoryService } from '@axe/application/inventory/game-object-inventory.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DataElement, DataElementAttribute, DataElementRole, DataElementType } from '@axe/domain/data/data-element';
import { SortOrder } from '@axe/domain/data/data-summary-setting';
import { Config } from '@axe/domain/peer/config';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { onTestFinished } from 'vitest';

describe('GameObjectInventoryService', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] }));

  it('should be created', () => {
    const service: GameObjectInventoryService = TestBed.inject(GameObjectInventoryService);
    expect(service).toBeTruthy();
  });

  describe('in a room that names its items', () => {
    const created: GameCharacter[] = [];

    afterEach(() => {
      for (const character of created.splice(0)) character.destroy();
      const service = TestBed.inject(GameObjectInventoryService);
      service.dataTag = '';
      service.sortTag = '';
    });

    function piecesOnTable(...names: string[]): GameCharacter[] {
      return names.map((name) => {
        const character = GameCharacter.create(name, 1, '');
        character.setLocation('table');
        created.push(character);
        return character;
      });
    }

    it('lays out the one character asked for, reading none of the others', async () => {
      const service = TestBed.inject(GameObjectInventoryService);
      service.dataTag = 'HP / MP';
      service.sortTag = 'HP';
      const [asked, ...others] = piecesOnTable('A', 'B', 'C');
      await Promise.resolve();
      const inventory = service.tableInventory;
      inventory.refreshDataElements();
      inventory.refreshSort();
      const sheetsRead = others.map((other) => vi.spyOn(other, 'rootDataElement', 'get'));
      onTestFinished(() => {
        for (const read of sheetsRead) read.mockRestore();
      });

      const elements = inventory.dataElementsOf(asked);

      expect(elements?.map((element) => element?.name)).toEqual(['HP', '/', 'MP']);
      for (const read of sheetsRead) expect(read).not.toHaveBeenCalled();
    });

    it('gives each character what the whole layout gives it, and nothing for one it does not hold', async () => {
      const service = TestBed.inject(GameObjectInventoryService);
      service.dataTag = 'HP MP';
      const [first, second] = piecesOnTable('A', 'B');
      const away = GameCharacter.create('C', 1, '');
      away.setLocation('graveyard');
      created.push(away);
      await Promise.resolve();
      const inventory = service.tableInventory;
      inventory.refreshDataElements();

      const one = inventory.dataElementsOf(second);
      const whole = inventory.dataElementMap;

      expect(whole.get(second.identifier)).toBe(one);
      expect(inventory.dataElementsOf(first)).toBe(whole.get(first.identifier));
      expect([...whole.keys()]).toEqual(inventory.tabletopObjects.map((piece) => piece.identifier));
      expect(inventory.dataElementsOf(away)).toBeUndefined();
      expect(whole.has(away.identifier)).toBe(false);
    });
  });

  describe('in a room that names no items', () => {
    const created: GameCharacter[] = [];

    afterEach(() => {
      for (const character of created.splice(0)) character.destroy();
    });

    it('lays the columns out again when a piece renames a resource', async () => {
      const service = TestBed.inject(GameObjectInventoryService);
      service.dataTag = '';
      const [renaming, other] = ['A', 'B'].map((name) => {
        const character = GameCharacter.create(name, 1, '');
        character.setLocation('table');
        created.push(character);
        return character;
      });
      await Promise.resolve();
      const inventory = service.tableInventory;
      expect(inventory.dataElementMap.get(other.identifier)?.[0]?.name).toBe('HP');

      renaming.detailDataElement!.getElementsByName('HP')[0].name = '体力';
      await Promise.resolve();

      expect(inventory.dataTags.slice(0, 3)).toEqual(['体力', 'MP', 'HP']);
      expect(inventory.dataElementMap.get(other.identifier)?.[0]).toBeNull();
    });

    it('works the columns out once for all the pieces it lays out, not once for each', async () => {
      const service = TestBed.inject(GameObjectInventoryService);
      service.dataTag = '';
      const pieces = ['A', 'B', 'C'].map((name) => {
        const character = GameCharacter.create(name, 1, '');
        character.setLocation('table');
        created.push(character);
        return character;
      });
      await Promise.resolve();
      const inventory = service.tableInventory;
      inventory.refreshDataElements();
      const reads = vi.spyOn(inventory, 'dataTags', 'get');
      onTestFinished(() => {
        reads.mockRestore();
      });

      const laidOut = inventory.dataElementMap;

      expect(reads).toHaveBeenCalledTimes(1);
      for (const piece of pieces) {
        expect(laidOut.get(piece.identifier)?.map((element) => element?.name)).toEqual(reads.mock.results[0].value);
      }
    });

    it('lays the columns out again when the room changes the names it shows as bars', async () => {
      const service = TestBed.inject(GameObjectInventoryService);
      service.dataTag = '';
      const config = ObjectStore.instance.get<Config>('Config') ?? new Config('Config');
      if (!ObjectStore.instance.get('Config')) config.initialize();
      onTestFinished(() => {
        config.pieceGaugeNames = '';
      });
      const resource = (name: string) =>
        DataElement.create(name, 10, {
          [DataElementAttribute.ROLE]: DataElementRole.FIELD,
          type: DataElementType.NUMBER_RESOURCE,
          currentValue: 10,
        });
      const [one, two] = ['A', 'B'].map((name) => {
        const piece = GameCharacter.create(name, 1, '');
        created.push(piece);
        return piece;
      });
      one.detailDataElement!.appendChild(resource('気力'));
      for (const piece of [one, two]) {
        piece.detailDataElement!.appendChild(resource('弾薬'));
        piece.setLocation('table');
      }
      await Promise.resolve();
      TestBed.tick();
      const inventory = service.tableInventory;
      const columns = () => inventory.dataElementMap.get(one.identifier)?.map((element) => element?.name);
      const before = columns();
      expect(before).toEqual(inventory.dataTags);
      const version = service.inventoryVersion();

      config.pieceGaugeNames = '気力';
      TestBed.inject(ObjectChangeService).notifyChanged('Config');
      TestBed.tick();

      expect(columns()).not.toEqual(before);
      expect(columns()).toEqual(inventory.dataTags);
      expect(service.inventoryVersion()).toBeGreaterThan(version);
    });
  });

  describe('sorting by a step after the second', () => {
    const created: GameCharacter[] = [];

    afterEach(() => {
      for (const character of created.splice(0)) character.destroy();
      const service = TestBed.inject(GameObjectInventoryService);
      service.sortTag = '';
      service.sortTag2nd = 'name';
      service.extraSortKeys = [];
    });

    it('orders the pieces again when the step is added and when the value it reads changes', async () => {
      const service = TestBed.inject(GameObjectInventoryService);
      service.sortTag = 'HP';
      service.sortTag2nd = '';
      const [first, second] = [3, 9].map((luck, index) => {
        const character = GameCharacter.create(`P${index}`, 1, '');
        character.detailDataElement!.appendChild(DataElement.create('幸運', luck));
        character.setLocation('table');
        created.push(character);
        return character;
      });
      await Promise.resolve();
      const names = () => service.tableInventory.tabletopObjects.map((object) => object.identifier);
      expect(names()).toEqual([first.identifier, second.identifier]);

      service.extraSortKeys = [{ tag: '幸運', order: SortOrder.DESC }];
      await Promise.resolve();
      expect(names()).toEqual([second.identifier, first.identifier]);

      first.detailDataElement!.getFirstElementByName('幸運')!.value = 12;
      await Promise.resolve();
      expect(names()).toEqual([first.identifier, second.identifier]);
    });
  });
});
