import { TestBed } from '@angular/core/testing';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectSerializer } from '@axe/core/sync/object-serializer';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DataElement } from '@axe/domain/data/data-element';

describe('ObjectSerializer', () => {
  let serializer: ObjectSerializer;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    serializer = ObjectSerializer.instance;
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('instance', () => {
    it('returns the one instance', () => {
      const instance1 = ObjectSerializer.instance;
      const instance2 = ObjectSerializer.instance;
      expect(instance1).toBe(instance2);
    });
  });

  describe('toXml()', () => {
    it('turns an object into an xml string', () => {
      const element = DataElement.create('test', 'value', {});
      const xml = serializer.toXml(element);

      expect(typeof xml).toBe('string');
      expect(xml).toContain('data');
      expect(xml.startsWith('<')).toBe(true);
    });

    it('writes the attributes into the xml', () => {
      const element = DataElement.create('name', 'hello', { type: 'text' });
      const xml = serializer.toXml(element);

      expect(xml).toContain('name');
    });

    it('encodes the special characters', () => {
      const element = DataElement.create('test', 'a&b<c>"d', {});
      const xml = serializer.toXml(element);

      expect(xml).not.toContain('&b');
      expect(xml).toContain('&amp;');
    });
  });

  describe('parseXml()', () => {
    it('builds an object back from an xml string', () => {
      const element = DataElement.create('test', 'value', {});
      const xml = serializer.toXml(element);

      const parsed = serializer.parseXml(xml);
      expect(parsed).toBeTruthy();
      expect(parsed).toBeInstanceOf(GameObject);
    });

    it('gives the restored object the same alias', () => {
      const element = DataElement.create('test', 'value', {});
      const xml = serializer.toXml(element);

      const parsed = serializer.parseXml(xml);
      expect(parsed?.aliasName).toBe(element.aliasName);
    });

    it('returns nothing for broken xml', () => {
      const parsed = serializer.parseXml('<unclosed');
      expect(parsed).toBeFalsy();
    });

    it('returns nothing for an empty string', () => {
      const parsed = serializer.parseXml('');
      expect(parsed).toBeFalsy();
    });

    it('returns nothing for a tag it does not know', () => {
      const parsed = serializer.parseXml('<unknownTag />');
      expect(parsed).toBeFalsy();
    });
  });

  describe('toAttributes()', () => {
    it('turns flat sync data into attributes', () => {
      const syncData = { name: 'test', value: 42 };
      const attrs = ObjectSerializer.toAttributes(syncData);

      expect(attrs['name']).toBe('test');
      expect(attrs['value']).toBe(42);
    });

    it('writes a nested object in dotted notation', () => {
      const syncData = { location: { x: 10, y: 20 } };
      const attrs = ObjectSerializer.toAttributes(syncData);

      expect(attrs['location.x']).toBe(10);
      expect(attrs['location.y']).toBe(20);
    });

    it('writes an array in dotted notation with indices', () => {
      const syncData = { items: ['a', 'b', 'c'] };
      const attrs = ObjectSerializer.toAttributes(syncData);

      expect(attrs['items.0']).toBe('a');
      expect(attrs['items.1']).toBe('b');
      expect(attrs['items.2']).toBe('c');
    });

    it('returns nothing for empty sync data', () => {
      const attrs = ObjectSerializer.toAttributes({});
      expect(Object.keys(attrs)).toHaveLength(0);
    });

    it('leaves an undefined nested value out rather than writing it as the word', () => {
      const syncData = { location: { name: 'table', x: 10, y: 20, surface: undefined } };
      const attrs = ObjectSerializer.toAttributes(syncData);

      expect(attrs['location.x']).toBe(10);
      expect(Object.keys(attrs)).not.toContain('location.surface');
    });

    it('leaves out a value that came back from a peer as nothing, which arrives as null', () => {
      const syncData = { location: { name: 'table', x: 10, y: 20, surface: null } };
      const attrs = ObjectSerializer.toAttributes(syncData);

      expect(attrs['location.x']).toBe(10);
      expect(Object.keys(attrs)).not.toContain('location.surface');
    });

    it('writes the names in the order of the sync data, nested ones in their place', () => {
      const syncData = { a: 1, b: { c: 2, d: [3, null, 4] }, e: 'x' };

      expect(Object.entries(ObjectSerializer.toAttributes(syncData))).toEqual([
        ['a', 1],
        ['b.c', 2],
        ['b.d.0', 3],
        ['b.d.2', 4],
        ['e', 'x'],
      ]);
    });

    it('keeps the place of a name written twice and the value written last', () => {
      const syncData = { 'b.c': 1, a: 0, b: { c: 2 } };

      expect(Object.entries(ObjectSerializer.toAttributes(syncData))).toEqual([
        ['b.c', 2],
        ['a', 0],
      ]);
    });
  });

  describe('undefined attributes in the xml', () => {
    function xmlWithSurface(surface: unknown): string {
      const piece = GameCharacter.create('コマ', 1, '');
      (piece.location as unknown as Record<string, unknown>)['surface'] = surface;
      try {
        return serializer.toXml(piece);
      } finally {
        piece.destroy();
      }
    }

    it('never writes an undefined surface as the word undefined', () => {
      expect(xmlWithSurface(undefined)).not.toContain('surface="undefined"');
    });

    it('never writes a surface that came back as null as the word null', () => {
      expect(xmlWithSurface(null)).not.toContain('surface="null"');
    });
  });

  describe('an attribute a number or a flag cannot be read from', () => {
    function parsed(xml: string): Record<string, unknown> {
      const element = new DOMParser().parseFromString(xml, 'text/xml').documentElement;
      const syncData: Record<string, unknown> = { count: 7, ready: true, name: 'kept' };
      ObjectSerializer.parseAttributes(syncData, element);
      return syncData;
    }

    it('leaves the field at what it already held, rather than failing the whole object', () => {
      expect(parsed('<node count="" ready="" name="" />')).toEqual({ count: 7, ready: true, name: '' });
    });

    it('still reads everything the attribute does say', () => {
      expect(parsed('<node count="3" ready="false" name="written" />')).toEqual({
        count: 3,
        ready: false,
        name: 'written',
      });
    });

    it('passes over a word where a number was written down', () => {
      expect(parsed('<node count="many" />').count).toBe(7);
    });
  });

  describe('reading the attributes of an element', () => {
    function parsed(xml: string, syncData: Record<string, unknown>): Record<string, unknown> {
      const element = new DOMParser().parseFromString(xml, 'text/xml').documentElement;
      ObjectSerializer.parseAttributes(syncData, element);
      return syncData;
    }

    it('reads every attribute of the element into its field, its entity references read once more', () => {
      const xml = '<node name="piece" x="10" ready="false" text="&amp;lt;b&amp;gt;" />';

      expect(parsed(xml, { name: '', x: 0, ready: true, text: '' })).toEqual({
        name: 'piece',
        x: 10,
        ready: false,
        text: '<b>',
      });
    });

    it('leaves everything as it was for an element with no attributes', () => {
      expect(parsed('<node>text</node>', { name: 'kept', count: 7 })).toEqual({ name: 'kept', count: 7 });
    });
  });

  describe('the xml round trip', () => {
    it('writing a data element out and reading it back', () => {
      const original = DataElement.create('testName', 'testValue', {}, 'round-trip-id');
      const xml = serializer.toXml(original);
      const restored = serializer.parseXml(xml) as DataElement;

      expect(restored).toBeTruthy();
      expect(restored.aliasName).toBe(original.aliasName);
    });

    it('keeps the line breaks in an attribute', () => {
      const original = DataElement.create('class', '', { type: 'select', choices: 'fighter\nmage\nthief' });
      const restored = serializer.parseXml(serializer.toXml(original)) as DataElement;
      try {
        expect(restored.getAttribute('choices')).toBe('fighter\nmage\nthief');
      } finally {
        original.destroy();
        restored.destroy();
      }
    });

    it('keeps the line breaks in an attribute of a clone', () => {
      const original = DataElement.create('class', '', { type: 'select', choices: 'fighter\nmage' });
      const copy = original.clone();
      try {
        expect(copy.getAttribute('choices')).toBe('fighter\nmage');
      } finally {
        original.destroy();
        copy.destroy();
      }
    });
  });
});
