import { describe, it, expect } from 'vitest';
import { langToLocale, isASRSupported, isTTSSupported } from './speech';

describe('speech utilities', () => {
  it('maps language codes to appropriate locales', () => {
    expect(langToLocale('bn')).toBe('bn-IN');
    expect(langToLocale('as')).toBe('as-IN');
    expect(langToLocale('hi')).toBe('hi-IN');
    expect(langToLocale('ne')).toBe('ne-NP');
    expect(langToLocale('en')).toBe('en-IN');
  });

  it('handles feature detection safely in test environment', () => {
    expect(typeof isASRSupported()).toBe('boolean');
    expect(typeof isTTSSupported()).toBe('boolean');
  });
});
