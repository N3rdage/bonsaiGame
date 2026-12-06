import { describe, expect, it } from 'vitest';
import {
  DESKTOP_UI,
  MAX_CONTROL_PITCH,
  MIN_TAP_CSS_POINTER,
  MIN_TAP_CSS_TOUCH,
  MIN_TAP_GAP_CSS_TOUCH,
  MIN_TEXT_CSS,
  PHONE_UI,
  cssPerLogical,
  estimatedBox,
  estimatedHudBox,
  hitRect,
  rectsGap,
  rectsOverlap,
  uiMetrics,
} from './uiScale';

describe('UI scale rule', () => {
  it('takes the CSS scale from the fitted 16:9 canvas', () => {
    expect(cssPerLogical(1280, 720)).toBeCloseTo(2.667, 3);
    expect(cssPerLogical(824, 384)).toBeCloseTo(1.422, 3);
    // Letterboxed either way: the shorter fit wins.
    expect(cssPerLogical(960, 1000)).toBe(2);
  });

  it('pins the phone and desktop metrics', () => {
    expect([MIN_TAP_CSS_TOUCH, MIN_TAP_CSS_POINTER, MIN_TEXT_CSS]).toEqual([48, 24, 14]);
    expect(MIN_TAP_GAP_CSS_TOUCH).toBe(8);
    expect(PHONE_UI).toEqual({ hit: 34, gap: 6, label: 10, body: 10 });
    expect(DESKTOP_UI).toEqual({ hit: 9, gap: 0, label: 8, body: 10 });
  });

  it('caps the pitch at 44 logical px on a screen too short for 48 and 8 CSS px', () => {
    expect(MAX_CONTROL_PITCH).toBe(44);
    // 711x273, the phone with the browser's bars showing: 44.5 CSS px targets, touching.
    expect(uiMetrics(cssPerLogical(711, 273), true)).toEqual({
      hit: 44,
      gap: 0,
      label: 14,
      body: 14,
    });
  });

  it('meets the CSS minimums at any scale the canvas holds them, and caps the pitch below that', () => {
    for (const scale of [0.5, 1, 1.42, 2, 2.67, 4]) {
      for (const touch of [false, true]) {
        const ui = uiMetrics(scale, touch);
        const target = Math.ceil((touch ? 48 : 24) / scale);
        const full = target + (touch ? Math.ceil(8 / scale) : 0);
        if (full <= MAX_CONTROL_PITCH) {
          expect(ui.hit * scale).toBeGreaterThanOrEqual(touch ? 48 : 24);
          expect(ui.gap * scale).toBeGreaterThanOrEqual(touch ? 8 : 0);
        } else {
          // Too short a canvas for the whole rule: the pitch the layouts hold, the target before the gap.
          expect(ui.hit).toBe(Math.min(target, MAX_CONTROL_PITCH));
          expect(ui.hit + ui.gap).toBe(MAX_CONTROL_PITCH);
        }
        expect(ui.label * scale).toBeGreaterThanOrEqual(14);
        expect(ui.label).toBeGreaterThanOrEqual(8);
        expect(ui.body).toBeGreaterThanOrEqual(Math.max(ui.label, 10));
      }
    }
  });
});

describe('estimatedBox', () => {
  it('counts 0.47 em a character and textHeight at the body size, anchored by its origin', () => {
    // Menu at 10 px: 4 x 4.7 = 18.8, so 19 across; 9 + 3 = 12 tall.
    expect(estimatedBox('Menu', 100, 50, 0, 0, DESKTOP_UI)).toEqual({
      x: 100,
      y: 50,
      w: 19,
      h: 12,
    });
    expect(estimatedBox('Interact (E)', 470, 260, 1, 1, PHONE_UI)).toEqual({
      x: 413,
      y: 248,
      w: 57,
      h: 12,
    });
    expect(estimatedBox('Skip', 0, 0, 0, 0, { hit: 44, gap: 8, label: 14, body: 14 })).toEqual({
      x: 0,
      y: 0,
      w: 27,
      h: 17,
    });
  });
});

describe('estimatedHudBox', () => {
  it('grows the estimate by the plate, 2 px across and 1 down a side', () => {
    expect(estimatedHudBox('Interact (E)', 470, 260, 1, 1, PHONE_UI)).toEqual({
      x: 409,
      y: 246,
      w: 61,
      h: 14,
    });
  });
});

describe('hitRect', () => {
  it('grows a small text box to the hit size around its centre', () => {
    expect(hitRect({ x: 100, y: 100, w: 16, h: 10 }, 30)).toEqual({ x: 93, y: 90, w: 30, h: 30 });
  });

  it('keeps a box already larger than the hit size', () => {
    expect(hitRect({ x: 100, y: 100, w: 60, h: 10 }, 9)).toEqual({ x: 100, y: 100, w: 60, h: 10 });
  });

  it('grows inward at the canvas edges', () => {
    expect(hitRect({ x: 6, y: 2, w: 16, h: 10 }, 31)).toEqual({ x: 0, y: 0, w: 31, h: 31 });
    expect(hitRect({ x: 426, y: 254, w: 48, h: 10 }, 31)).toEqual({ x: 426, y: 239, w: 48, h: 31 });
  });
});

describe('rectsGap', () => {
  it('is the larger axis gap, and 0 where the rects touch or overlap', () => {
    const a = { x: 0, y: 0, w: 10, h: 10 };
    expect(rectsGap(a, { x: 16, y: 0, w: 5, h: 5 })).toBe(6);
    expect(rectsGap(a, { x: 0, y: 18, w: 5, h: 5 })).toBe(8);
    expect(rectsGap(a, { x: 10, y: 0, w: 5, h: 5 })).toBe(0);
    expect(rectsGap(a, { x: 9, y: 9, w: 5, h: 5 })).toBe(0);
  });
});

describe('rectsOverlap', () => {
  it('counts shared area, not shared edges', () => {
    const a = { x: 0, y: 0, w: 10, h: 10 };
    expect(rectsOverlap(a, { x: 10, y: 0, w: 5, h: 5 })).toBe(false);
    expect(rectsOverlap(a, { x: 9, y: 9, w: 5, h: 5 })).toBe(true);
  });
});
