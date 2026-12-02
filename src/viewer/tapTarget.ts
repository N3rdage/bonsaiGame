/**
 * The least a finger needs from the viewer's controls, in CSS px: every
 * control's hit area is at least `MIN_TAP_CSS` square, and two neighbouring
 * controls' hit areas are at least `MIN_TAP_GAP_CSS` apart. Pure data; the
 * layout modules build their sizes from these and their tests pin them.
 */
export const MIN_TAP_CSS = 48;
export const MIN_TAP_GAP_CSS = 8;
