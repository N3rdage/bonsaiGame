import { describe, expect, it } from 'vitest';
import { HOTSPOT_HIT_RADIUS, UI_STRIP_HEIGHT, UI_STRIP_HEIGHT_WIRE } from './hotspots';
import {
  MODAL_BUTTON_GAP,
  MODAL_BUTTON_HEIGHT,
  MODAL_BUTTON_WIDTH,
  MODAL_HEIGHT,
  MODAL_BUTTON_BOTTOM,
  MODAL_DETAIL_TOP,
} from './modal';
import { MIN_TAP_CSS, MIN_TAP_GAP_CSS } from './tapTarget';
import {
  ACTION_TOGGLE_WIDTH,
  BUTTON_HEIGHT,
  BUTTON_TOP,
  CAMERA_BUTTON_GAP,
  CAMERA_BUTTON_SIZE,
  DIR_TOGGLE_WIDTH,
  EXIT_BUTTON_WIDTH,
  EXIT_GAP,
  INFO_LINE_HEIGHT,
  MODE_BUTTON_GAP,
  MODE_BUTTON_WIDTH,
  PREVIEW_BUTTON_GAP,
  PREVIEW_BUTTON_SIZE,
  SHOW_TOGGLE_WIDTH,
  SUBROW_GAP,
  SUBROW_HEIGHT,
  SUBROW_SEPARATOR_NARROW,
  SUBROW_TOP,
} from './toolbar';

/** Samsung S22 Ultra in landscape, CSS px. */
const PHONE = { width: 824, height: 384 };

describe('viewer tap targets on a phone', () => {
  it('pins the minimum and the gap', () => {
    expect([MIN_TAP_CSS, MIN_TAP_GAP_CSS]).toEqual([48, 8]);
  });

  it('gives every control at least the minimum hit area', () => {
    const sizes = {
      mode: [MODE_BUTTON_WIDTH, BUTTON_HEIGHT],
      exit: [EXIT_BUTTON_WIDTH, BUTTON_HEIGHT],
      action: [ACTION_TOGGLE_WIDTH, SUBROW_HEIGHT],
      dir: [DIR_TOGGLE_WIDTH, SUBROW_HEIGHT],
      show: [SHOW_TOGGLE_WIDTH, SUBROW_HEIGHT],
      camera: [CAMERA_BUTTON_SIZE, CAMERA_BUTTON_SIZE],
      preview: [PREVIEW_BUTTON_SIZE, PREVIEW_BUTTON_SIZE],
      modal: [MODAL_BUTTON_WIDTH, MODAL_BUTTON_HEIGHT],
      hotspot: [2 * HOTSPOT_HIT_RADIUS, 2 * HOTSPOT_HIT_RADIUS],
    };
    for (const [name, [w, h]] of Object.entries(sizes)) {
      expect(w, `${name} width`).toBeGreaterThanOrEqual(MIN_TAP_CSS);
      expect(h, `${name} height`).toBeGreaterThanOrEqual(MIN_TAP_CSS);
    }
  });

  it('keeps the gap between neighbouring controls', () => {
    const gaps = {
      mode: MODE_BUTTON_GAP,
      exit: EXIT_GAP,
      subRowToggles: SUBROW_GAP,
      subRowGroups: SUBROW_SEPARATOR_NARROW,
      toolbarToSubRow: SUBROW_TOP - (BUTTON_TOP + BUTTON_HEIGHT),
      camera: CAMERA_BUTTON_GAP,
      preview: PREVIEW_BUTTON_GAP,
      modal: MODAL_BUTTON_GAP,
    };
    for (const [name, gap] of Object.entries(gaps)) {
      expect(gap, name).toBeGreaterThanOrEqual(MIN_TAP_GAP_CSS);
    }
  });

  it('leaves the tree visible below the wire strip, with room for the camera column', () => {
    expect(UI_STRIP_HEIGHT_WIRE).toBeGreaterThanOrEqual(SUBROW_TOP + SUBROW_HEIGHT);
    expect(PHONE.height - UI_STRIP_HEIGHT_WIRE).toBeGreaterThanOrEqual(
      3 * CAMERA_BUTTON_SIZE + 2 * CAMERA_BUTTON_GAP,
    );
    expect(UI_STRIP_HEIGHT).toBeGreaterThanOrEqual(BUTTON_TOP + BUTTON_HEIGHT);
  });

  it('fits the removal box and the info lines on the phone', () => {
    expect(MODAL_HEIGHT).toBeLessThanOrEqual(PHONE.height);
    expect(MODAL_HEIGHT - MODAL_BUTTON_BOTTOM - MODAL_BUTTON_HEIGHT).toBeGreaterThanOrEqual(
      MODAL_DETAIL_TOP + 2 * INFO_LINE_HEIGHT,
    );
  });
});
