import { createRedisKeyvStore } from './redis-keyv.store';

describe('createRedisKeyvStore deserialize', () => {
  const keyv = createRedisKeyvStore();

  it('preserves standard Keyv envelopes', () => {
    const raw = JSON.stringify({ value: { word: 'test' }, expires: 123456 });
    expect(keyv.deserialize(raw)).toEqual({
      value: { word: 'test' },
      expires: 123456,
    });
  });

  it('wraps raw JSON written directly to Redis by external workers', () => {
    const raw = JSON.stringify({
      word: 'pragmatic',
      phonetic: '/præɡˈmæt.ɪk/',
      meaning: 'thực tế',
    });
    expect(keyv.deserialize(raw)).toEqual({
      value: {
        word: 'pragmatic',
        phonetic: '/præɡˈmæt.ɪk/',
        meaning: 'thực tế',
      },
      expires: null,
    });
  });
});
