import { TestBed } from '@angular/core/testing';
import { ObjectSerializer } from '@axe/core/sync/object-serializer';
import { DataSummarySetting, readSortKeys, SortOrder, writeSortKeys } from '@axe/domain/data/data-summary-setting';
import { savedAttributes } from '@axe/testing/saved-attributes';

describe('DataSummarySetting', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({});
  });

  afterEach(() => {
    DataSummarySetting.forget();
  });

  describe('SortOrder enum', () => {
    it('ASC = "ASC"', () => {
      expect(SortOrder.ASC).toBe('ASC');
    });

    it('DESC = "DESC"', () => {
      expect(SortOrder.DESC).toBe('DESC');
    });
  });

  describe('a setting sent by a version that knew fewer fields', () => {
    function settingWithout(...fields: string[]): DataSummarySetting {
      const setting = new DataSummarySetting('older-setting');
      const context = setting.toContext();
      const syncData = { ...(context.syncData as Record<string, unknown>) };
      for (const field of fields) delete syncData[field];
      context.syncData = syncData;
      setting.apply(context);
      return setting;
    }

    it('sorts by its first two steps where the later ones never arrived', () => {
      const setting = settingWithout('sortMore');

      expect(setting.extraSortKeys).toEqual([]);
      expect(setting.sortKeys).toHaveLength(2);
    });

    it('lists no display items where none arrived', () => {
      const setting = settingWithout('dataTag', 'tableDataTag');

      expect(setting.dataTags).toEqual([]);
      expect(setting.tableDataTags).toEqual([]);
    });
  });

  describe('instance (singleton)', () => {
    it('returns the one instance', () => {
      const instance1 = DataSummarySetting.instance;
      const instance2 = DataSummarySetting.instance;
      expect(instance1).toBe(instance2);
    });

    it('identifies itself as the summary setting', () => {
      expect(DataSummarySetting.instance.identifier).toBe('DataSummarySetting');
    });
  });

  describe('the defaults of the synchronised fields', () => {
    it('starts with nothing to sort by, since only the room knows what it is read by', () => {
      expect(DataSummarySetting.instance.sortTag).toBe('');
    });

    it('starts with the quickest at the top, which is the order a fight is read in', () => {
      expect(DataSummarySetting.instance.sortOrder).toBe(SortOrder.DESC);
    });

    it('starts breaking ties by name', () => {
      expect(DataSummarySetting.instance.sortTag2nd).toBe('name');
    });

    it('breaks them upwards', () => {
      expect(DataSummarySetting.instance.sortOrder2nd).toBe(SortOrder.ASC);
    });

    it('names no items of its own, so nothing of the sample sheet is a default for every room', () => {
      expect(DataSummarySetting.instance.dataTags).toEqual([]);
    });

    it('names none for the table either', () => {
      expect(DataSummarySetting.instance.tableDataTags).toEqual([]);
    });

    it('keeps the two lists apart', () => {
      DataSummarySetting.instance.tableDataTag = 'HP 毒';

      expect(DataSummarySetting.instance.tableDataTags).toEqual(['HP', '毒']);
      expect(DataSummarySetting.instance.dataTags).not.toEqual(['HP', '毒']);
    });
  });

  describe('folderPaths', () => {
    it('starts with no folders of its own', () => {
      expect(DataSummarySetting.instance.folderPaths).toEqual([]);
    });

    it('has no folders when older saved data says nothing about them', () => {
      const restored = ObjectSerializer.instance.parseXml(
        '<summary-setting sortTag="HP"></summary-setting>'
      ) as DataSummarySetting;

      expect(restored.folderPaths).toEqual([]);
    });

    it('writes its folders into saved data', () => {
      DataSummarySetting.instance.folderPaths = ['第1話', '第1話/洞窟'];

      const xml = ObjectSerializer.instance.toXml(DataSummarySetting.instance);

      expect(xml).toContain('folderPaths.0="第1話"');
      expect(xml).toContain('folderPaths.1="第1話/洞窟"');
    });

    it('reads the folders back out of what it wrote', () => {
      // The XML parser behind parseXml rejects a dotted attribute name, so the
      // attributes go straight to the serializer the way a browser would hand them over.
      const syncData = { folderPaths: [] as string[] };

      ObjectSerializer.parseAttributes(
        syncData,
        savedAttributes({ 'folderPaths.0': '第1話', 'folderPaths.1': '第1話/洞窟' })
      );

      expect(syncData.folderPaths).toEqual(['第1話', '第1話/洞窟']);
    });

    it('reads saved data naming a setting it no longer has without tripping', () => {
      const restored = ObjectSerializer.instance.parseXml(
        '<summary-setting groupByFolder="false" sortTag="HP"></summary-setting>'
      ) as DataSummarySetting;

      expect(restored.sortTag).toBe('HP');
      expect(restored.folderPaths).toEqual([]);
    });
  });

  describe('steps of the order after the second', () => {
    it('has none until the room adds one', () => {
      expect(DataSummarySetting.instance.sortMore).toBe('');
      expect(DataSummarySetting.instance.extraSortKeys).toEqual([]);
    });

    it('lists every step, the first two and then the rest', () => {
      const setting = DataSummarySetting.instance;
      setting.sortTag = 'HP';
      setting.extraSortKeys = [
        { tag: 'DEX', order: SortOrder.DESC },
        { tag: 'MP', order: SortOrder.ASC },
      ];

      expect(setting.sortKeys).toEqual([
        { tag: 'HP', order: SortOrder.DESC },
        { tag: 'name', order: SortOrder.ASC },
        { tag: 'DEX', order: SortOrder.DESC },
        { tag: 'MP', order: SortOrder.ASC },
      ]);
    });

    it('keeps them in saved data and reads them back', () => {
      DataSummarySetting.instance.extraSortKeys = [{ tag: '"所持金" 合計', order: SortOrder.DESC }];

      const xml = ObjectSerializer.instance.toXml(DataSummarySetting.instance);
      const restored = ObjectSerializer.instance.parseXml(xml) as DataSummarySetting;

      expect(restored.extraSortKeys).toEqual([{ tag: '"所持金" 合計', order: SortOrder.DESC }]);
    });

    it('has none when older saved data says nothing about them', () => {
      const restored = ObjectSerializer.instance.parseXml(
        '<summary-setting sortTag="HP"></summary-setting>'
      ) as DataSummarySetting;

      expect(restored.extraSortKeys).toEqual([]);
    });

    it('writes nothing for no steps, so a room that never added one saves as it did', () => {
      expect(writeSortKeys([])).toBe('');
    });

    it('reads text that is not a list of steps as none', () => {
      expect(readSortKeys('{"tag":"HP"')).toEqual([]);
      expect(readSortKeys('{"tag":"HP"}')).toEqual([]);
      expect(readSortKeys(undefined)).toEqual([]);
    });

    it('passes over an entry without a name and runs one without a known direction ascending', () => {
      expect(readSortKeys('[{"order":"DESC"},{"tag":"HP","order":"sideways"},1,null]')).toEqual([
        { tag: 'HP', order: SortOrder.ASC },
      ]);
    });

    it('keeps a step whose name is still to be written, so the row stays on screen', () => {
      expect(readSortKeys(writeSortKeys([{ tag: '', order: SortOrder.ASC }]))).toEqual([
        { tag: '', order: SortOrder.ASC },
      ]);
    });
  });

  describe('dataTags', () => {
    it('returns them apart by their spaces', () => {
      DataSummarySetting.instance.dataTag = 'HP MP 敏捷度 精神力';

      expect(DataSummarySetting.instance.dataTags).toEqual(['HP', 'MP', '敏捷度', '精神力']);
    });

    it('keeps a quoted item whole, so a path or a name with a space can be written', () => {
      DataSummarySetting.instance.dataTag = 'HP "リソース/正気度" "所持金 合計"';

      expect(DataSummarySetting.instance.dataTags).toEqual(['HP', 'リソース/正気度', '所持金 合計']);
    });

    it('returns the same list again from the cache', () => {
      const tags1 = DataSummarySetting.instance.dataTags;
      const tags2 = DataSummarySetting.instance.dataTags;
      expect(tags1).toBe(tags2);
    });

    it('builds a new one when the tags change', () => {
      const instance = DataSummarySetting.instance;
      const tags1 = instance.dataTags;
      instance.dataTag = 'HP MP';
      const tags2 = instance.dataTags;
      expect(tags2).toEqual(['HP', 'MP']);
      expect(tags1).not.toBe(tags2);
    });
  });

  describe('the names an item can carry to change what the inventory shows', () => {
    afterEach(() => {
      const setting = DataSummarySetting.instance;
      setting.dataTag = '';
      setting.sortTag = '';
      setting.sortTag2nd = 'name';
      setting.extraSortKeys = [];
      setting.aliases = [];
    });

    it('watches the last name of each column and of each item a column written as an alias stands for', () => {
      const setting = DataSummarySetting.instance;
      setting.dataTag = 'HP "リソース/正気度" 命中';
      setting.aliases = [{ name: '命中', candidates: ['技能/命中判定', '命中力'] }];

      expect([...setting.watchedColumnNames]).toEqual(['HP', '正気度', '命中', '命中判定', '命中力']);
    });

    it('keeps the columns it watches until the columns or the aliases change', () => {
      const setting = DataSummarySetting.instance;
      setting.dataTag = 'HP 命中';
      const first = setting.watchedColumnNames;
      expect(setting.watchedColumnNames).toBe(first);

      setting.dataTag = 'HP MP';
      expect([...setting.watchedColumnNames]).toEqual(['HP', 'MP']);

      setting.aliases = [{ name: 'MP', candidates: ['精神力'] }];
      expect([...setting.watchedColumnNames]).toEqual(['HP', 'MP', '精神力']);
    });

    it('watches each step of the order as written, and through the aliases the items behind it', () => {
      const setting = DataSummarySetting.instance;
      setting.sortTag = '能力値/敏捷';
      setting.extraSortKeys = [{ tag: '回避', order: SortOrder.DESC }];

      expect([...setting.watchedSortNames]).toEqual(['能力値/敏捷', 'name', '回避']);

      setting.aliases = [{ name: '回避', candidates: ['回避力'] }];
      expect([...setting.watchedSortNames]).toEqual(['能力値/敏捷', 'name', '回避', '敏捷', '回避力']);
    });

    it('keeps the order it watches until a step changes', () => {
      const setting = DataSummarySetting.instance;
      setting.sortTag = 'HP';
      const first = setting.watchedSortNames;
      expect(setting.watchedSortNames).toBe(first);

      setting.sortTag = 'MP';
      expect(setting.watchedSortNames.has('MP')).toBe(true);
      expect(setting.watchedSortNames.has('HP')).toBe(false);

      setting.sortTag2nd = '幸運';
      expect(setting.watchedSortNames.has('幸運')).toBe(true);

      setting.extraSortKeys = [{ tag: '回避', order: SortOrder.ASC }];
      expect(setting.watchedSortNames.has('回避')).toBe(true);
    });
  });

  describe('innerXml / parseInnerXml', () => {
    it('writes nothing inside itself', () => {
      expect(DataSummarySetting.instance.innerXml()).toBe('');
    });
  });
});
