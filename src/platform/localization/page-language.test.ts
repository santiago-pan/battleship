import { describe, expect, it } from 'vitest';
import { gamePath, pathFor } from './page-language';

describe('language pages', () => {
  it('finds the game folder from any of its language pages', () => {
    expect(gamePath('/sea-battle/')).toBe('/sea-battle/');
    expect(gamePath('/sea-battle/zh/')).toBe('/sea-battle/');
    expect(gamePath('/sea-battle/es')).toBe('/sea-battle/');
    expect(gamePath('/sea-battle')).toBe('/sea-battle/');
  });

  it('gives Chinese and Spanish their own page, and English and Dutch the game folder', () => {
    expect(pathFor('/sea-battle/', 'zh-TW')).toBe('/sea-battle/zh/');
    expect(pathFor('/sea-battle/zh/', 'es')).toBe('/sea-battle/es/');
    expect(pathFor('/sea-battle/es/', 'en')).toBe('/sea-battle/');
    expect(pathFor('/sea-battle/zh/', 'nl')).toBe('/sea-battle/');
  });
});
