import {
  DEFAULT_REPORT_URL,
  type FaultReport,
  MAX_REPORT_URL_BYTES,
  reportAddress,
  reportText,
  reportUrlOf,
} from '@axe/domain/fault-report/fault-report';
import { existsSync, readFileSync } from 'fs';

const HEADINGS = { what: '概要', how: '再現手順', facts: '環境', faults: '直近のエラー' };

function report(over: Partial<FaultReport> = {}): FaultReport {
  return {
    what: 'コマがつかめない',
    how: '地形を3つ重ねる',
    facts: [
      { field: 'version', label: 'Axeの版', value: '1.98.0' },
      { field: 'peers', label: 'つなぎ方', value: 'SkyWay・PL・4人' },
      { field: 'env', label: 'ブラウザ', value: 'Chrome 148 / Windows 11' },
      { field: 'env', label: '描画', value: 'webgl2' },
    ],
    faults: ['21:14:03 error boom'],
    ...over,
  };
}

function queryOf(address: string): URLSearchParams {
  return new URL(address).searchParams;
}

describe('reportUrlOf', () => {
  it('goes to the repository of the app where the deployment says nothing', () => {
    expect(reportUrlOf({ transport: 'skyway' })).toBe(DEFAULT_REPORT_URL);
    expect(reportUrlOf(null)).toBe(DEFAULT_REPORT_URL);
  });

  it('goes where the deployment says', () => {
    expect(reportUrlOf({ report: { url: 'https://example.com/form' } })).toBe('https://example.com/form');
  });

  it.each(['', 'javascript:alert(1)', 'mailto:someone', 5])('goes nowhere for %s', (url) => {
    expect(reportUrlOf({ report: { url } })).toBeNull();
  });
});

describe('reportText', () => {
  it('writes every part under its heading', () => {
    expect(reportText(report(), HEADINGS)).toBe(
      [
        '## 概要\nコマがつかめない',
        '## 再現手順\n地形を3つ重ねる',
        '## 環境\n- Axeの版: 1.98.0\n- つなぎ方: SkyWay・PL・4人\n- ブラウザ: Chrome 148 / Windows 11\n- 描画: webgl2',
        '## 直近のエラー\n```\n21:14:03 error boom\n```',
      ].join('\n\n')
    );
  });

  it('leaves out the parts the reader took away or wrote nothing in', () => {
    expect(reportText(report({ how: ' ', facts: [], faults: [] }), HEADINGS)).toBe('## 概要\nコマがつかめない');
  });
});

describe('reportAddress', () => {
  it('fills in the fields the form of the repository has', () => {
    const query = queryOf(reportAddress(DEFAULT_REPORT_URL, report()).url);
    const form = `.github/ISSUE_TEMPLATE/${query.get('template')}`;
    expect(existsSync(form)).toBe(true);
    const fields = [...readFileSync(form, 'utf-8').matchAll(/^ {4}id: (\w+)$/gm)].map((found) => found[1]);
    const written = [...query.keys()].filter((key) => key !== 'template' && key !== 'title');

    expect(written).toEqual(['summary', 'steps', 'actual', 'version', 'env', 'peers']);
    expect(written.filter((field) => !fields.includes(field))).toEqual([]);
    expect(query.get('title')).toBe('[Bug]: コマがつかめない');
    expect(query.get('env')).toBe('Chrome 148 / Windows 11 / webgl2');
  });

  it('leaves out the oldest faults where the address would be too long, and says how many', () => {
    const faults = Array.from({ length: 20 }, (_, at) => `${at} ${'エラー'.repeat(40)}`);
    const { url, faultsLeftOut, cut } = reportAddress(DEFAULT_REPORT_URL, report({ faults }));

    expect(url.length).toBeLessThanOrEqual(MAX_REPORT_URL_BYTES);
    expect(faultsLeftOut).toBeGreaterThan(0);
    expect(cut).toBe(false);
    expect(queryOf(url).get('actual')).toContain(faults.at(-1));
    expect(queryOf(url).get('actual')).not.toContain(faults[0]);
  });

  it('cuts short what the reader wrote where that alone is too long, and says so', () => {
    const { url, cut } = reportAddress(DEFAULT_REPORT_URL, report({ how: '長い手順。'.repeat(600) }));

    expect(url.length).toBeLessThanOrEqual(MAX_REPORT_URL_BYTES);
    expect(cut).toBe(true);
    expect(queryOf(url).get('steps')).toMatch(/^長い手順。.*…$/s);
  });

  it('opens a page of any other kind as it is', () => {
    expect(reportAddress('https://example.com/form', report()).url).toBe('https://example.com/form');
  });
});
