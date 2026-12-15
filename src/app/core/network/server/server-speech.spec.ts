import { Logger } from '@axe/core/logging/logger';
import { sendSpeech, speechAnswerOf, type SpeechRoute } from '@axe/core/network/server/server-speech';
import { afterEach, describe, expect, it, vi } from 'vitest';

const URL_OF_ROUTE = 'https://rooms.example/v1/rooms/room/voice/speech';

function routeWith(renewKey: () => Promise<boolean> = async () => true): SpeechRoute & { headers: Headers } {
  const headers = new Headers({ Authorization: 'Bearer voice-1' });
  return { url: URL_OF_ROUTE, headers, renewKey };
}

function refusal(status: number, errorCode: string): Response {
  return Response.json({ error: errorCode, errorCode, errorDescription: errorCode }, { status });
}

describe('sendSpeech', () => {
  afterEach(() => vi.restoreAllMocks());

  it('posts the clip as a WAV file with the seat’s key and when the speech ended', async () => {
    const fetchSpy = vi.fn(async () => new Response(null, { status: 204 }));
    const clip = new Blob(['wav']);

    const answer = await sendSpeech(routeWith(), clip, 1_700_000_000_000.4, fetchSpy);

    expect(answer).toBe('heard');
    const [url, init] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${URL_OF_ROUTE}?endedAt=1700000000000`);
    expect(init.method).toBe('POST');
    expect(init.body).toBe(clip);
    const headers = init.headers as Headers;
    expect(headers.get('Authorization')).toBe('Bearer voice-1');
    expect(headers.get('Content-Type')).toBe('audio/wav');
  });

  it('renews a key turned down and sends the clip once again with the fresh one', async () => {
    const route = routeWith(async () => {
      route.headers.set('Authorization', 'Bearer voice-2');
      return true;
    });
    const sentWith: (string | null)[] = [];
    const fetchSpy = vi.fn(async (_url: string, init: RequestInit) => {
      sentWith.push((init.headers as Headers).get('Authorization'));
      return sentWith.length === 1 ? refusal(401, 'unauthorized') : new Response(null, { status: 204 });
    });

    expect(await sendSpeech(route, new Blob(['wav']), 0, fetchSpy as unknown as typeof fetch)).toBe('heard');
    expect(sentWith).toEqual(['Bearer voice-1', 'Bearer voice-2']);
  });

  it('loses the clip where the fresh key is turned down too, or none comes', async () => {
    const twice = vi.fn(async () => refusal(401, 'unauthorized'));
    expect(await sendSpeech(routeWith(), new Blob(['wav']), 0, twice)).toBe('dropped');
    expect(twice).toHaveBeenCalledTimes(2);

    const once = vi.fn(async () => refusal(401, 'unauthorized'));
    expect(
      await sendSpeech(
        routeWith(async () => false),
        new Blob(['wav']),
        0,
        once
      )
    ).toBe('dropped');
    expect(once).toHaveBeenCalledTimes(1);
  });

  it('answers each refusal as what to do with the next clip', async () => {
    const answerTo = (status: number, code: string) =>
      sendSpeech(routeWith(), new Blob(['wav']), 0, async () => refusal(status, code));

    expect(await answerTo(403, 'not-seated')).toBe('refused');
    expect(await answerTo(403, 'not-a-player')).toBe('refused');
    expect(await answerTo(409, 'transcription-off')).toBe('paused');
    expect(await answerTo(429, 'transcription-limit')).toBe('paused');
    expect(await answerTo(503, 'transcription-unavailable')).toBe('paused');
    expect(await answerTo(429, 'rate-limited')).toBe('dropped');
    expect(await answerTo(502, 'transcription-failed')).toBe('dropped');
  });

  it('loses the clip where the request fails or the answer says nothing', async () => {
    const failing = async () => {
      throw new TypeError('network');
    };
    expect(await sendSpeech(routeWith(), new Blob(['wav']), 0, failing)).toBe('dropped');
    expect(await sendSpeech(routeWith(), new Blob(['wav']), 0, async () => new Response('oops', { status: 500 }))).toBe(
      'dropped'
    );
  });

  it('tells of audio the room server could not read', () => {
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);

    expect(speechAnswerOf('invalid-audio')).toBe('dropped');
    expect(warn).toHaveBeenCalled();
  });
});
