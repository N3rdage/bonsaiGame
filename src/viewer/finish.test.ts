import { describe, expect, it } from 'vitest';
import {
  finishDrawn,
  offersFinishToggle,
  offersRealFinish,
  parseViewerFinish,
  potOffersReal,
} from './finish';

describe('finish', () => {
  it('draws Real only for a juniper whose setting asks for it', () => {
    expect(finishDrawn('real', ['juniper'])).toBe('real');
    expect(finishDrawn('inked', ['juniper'])).toBe('inked');
    expect(finishDrawn('real', ['maple'])).toBe('inked');
    expect(finishDrawn('inked', ['maple'])).toBe('inked');
  });

  it('draws a pot Real only when every tree in it is a juniper', () => {
    expect(potOffersReal(['juniper', 'juniper'])).toBe(true);
    expect(potOffersReal(['juniper', 'maple'])).toBe(false);
    expect(potOffersReal([])).toBe(false);
    expect(finishDrawn('real', ['juniper', 'pine'])).toBe('inked');
  });

  it('offers the toggle in view mode for a pot of junipers alone', () => {
    expect(offersRealFinish('juniper')).toBe(true);
    expect(offersRealFinish('maple')).toBe(false);
    expect(offersFinishToggle('view', ['juniper'])).toBe(true);
    expect(offersFinishToggle('wire', ['juniper'])).toBe(false);
    expect(offersFinishToggle('view', ['maple'])).toBe(false);
    expect(offersFinishToggle('view', ['juniper', 'maple'])).toBe(false);
  });

  it('parses only the two finishes', () => {
    expect(parseViewerFinish('real')).toBe('real');
    expect(parseViewerFinish('inked')).toBe('inked');
    for (const bad of ['Real', 1, null, undefined, true]) {
      expect(parseViewerFinish(bad)).toBeUndefined();
    }
  });
});
