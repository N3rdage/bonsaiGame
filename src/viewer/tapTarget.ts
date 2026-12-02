/**
 * The least a finger needs from the viewer's controls, in CSS px: every
 * control's hit area is at least `MIN_TAP_CSS` square, and two neighbouring
 * controls' hit areas are at least `MIN_TAP_GAP_CSS` apart. They are the UI
 * scale rule's touch minimums (src/world/uiScale.ts), so the viewer and the
 * game's own panels hold one rule; the layout modules build their sizes from
 * these and their tests pin them.
 */
export {
  MIN_TAP_CSS_TOUCH as MIN_TAP_CSS,
  MIN_TAP_GAP_CSS_TOUCH as MIN_TAP_GAP_CSS,
} from '../world/uiScale';
