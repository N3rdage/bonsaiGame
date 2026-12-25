import { describe, expect, it } from 'vitest';
import { finishDrawn, offersFinishToggle, offersRealFinish, potOffersReal } from './finish';

describe('finish', () => {
  it('draws Real only for a juniper, a maple or a pine whose setting asks for it', () => {
    expect(finishDrawn('real', ['juniper'])).toBe('real');
    expect(finishDrawn('inked', ['juniper'])).toBe('inked');
    expect(finishDrawn('real', ['maple'])).toBe('real');
    expect(finishDrawn('inked', ['maple'])).toBe('inked');
    expect(finishDrawn('real', ['pine'])).toBe('real');
    expect(finishDrawn('inked', ['pine'])).toBe('inked');
  });

  it('draws a pot Real only when its trees are all one species that has the finish', () => {
    expect(potOffersReal(['juniper', 'juniper'])).toBe(true);
    expect(potOffersReal(['maple', 'maple'])).toBe(true);
    expect(potOffersReal(['juniper', 'maple'])).toBe(false);
    expect(potOffersReal(['maple', 'juniper'])).toBe(false);
    expect(potOffersReal(['pine', 'pine'])).toBe(true);
    expect(potOffersReal([])).toBe(false);
    expect(finishDrawn('real', ['juniper', 'pine'])).toBe('inked');
    expect(finishDrawn('real', ['juniper', 'maple'])).toBe('inked');
  });

  it('offers the toggle in view mode for a pot of one species that has the finish', () => {
    expect(offersRealFinish('juniper')).toBe(true);
    expect(offersRealFinish('maple')).toBe(true);
    expect(offersRealFinish('pine')).toBe(true);
    expect(offersFinishToggle('view', ['juniper'])).toBe(true);
    expect(offersFinishToggle('wire', ['juniper'])).toBe(false);
    expect(offersFinishToggle('view', ['maple'])).toBe(true);
    expect(offersFinishToggle('wire', ['maple'])).toBe(false);
    expect(offersFinishToggle('view', ['pine'])).toBe(true);
    expect(offersFinishToggle('view', ['juniper', 'maple'])).toBe(false);
    expect(offersFinishToggle('view', ['maple', 'pine'])).toBe(false);
  });
});
