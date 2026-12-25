import { TestBed } from '@angular/core/testing';
import { TranslocoHttpLoader } from '@axe/application/i18n/transloco-http-loader';
import { version as APP_VERSION } from '@pkg';
import { firstValueFrom, retry } from 'rxjs';

describe('TranslocoHttpLoader', () => {
  const answer = vi.fn<typeof fetch>();
  let loader: TranslocoHttpLoader;

  beforeEach(() => {
    answer.mockReset();
    vi.stubGlobal('fetch', answer);
    loader = TestBed.inject(TranslocoHttpLoader);
  });

  afterEach(() => vi.unstubAllGlobals());

  it('fetches a language’s translations from the bundled assets, under the app’s version', async () => {
    const words = { common: { button: { close: '閉じる' } } };
    answer.mockResolvedValue(new Response(JSON.stringify(words)));

    expect(await firstValueFrom(loader.getTranslation('ja'))).toEqual(words);
    expect(answer).toHaveBeenCalledExactlyOnceWith(`assets/i18n/ja.json?v=${APP_VERSION}`);
  });

  it('asks for the file named after the language it is given', async () => {
    answer.mockResolvedValue(new Response('{}'));

    await firstValueFrom(loader.getTranslation('ko'));
    expect(answer).toHaveBeenCalledExactlyOnceWith(`assets/i18n/ko.json?v=${APP_VERSION}`);
  });

  it('fails where the file is not there, rather than reading a page of an error as words', async () => {
    answer.mockResolvedValue(new Response('<h1>Not Found</h1>', { status: 404 }));

    await expect(firstValueFrom(loader.getTranslation('ja'))).rejects.toThrow('404');
  });

  it('asks for the file again when it is tried again after a fetch that failed', async () => {
    answer.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(new Response('{"a":"b"}'));

    expect(await firstValueFrom(loader.getTranslation('ja').pipe(retry(2)))).toEqual({ a: 'b' });
    expect(answer).toHaveBeenCalledTimes(2);
  });
});
