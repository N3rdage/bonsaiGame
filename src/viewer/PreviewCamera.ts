import type { CssRect } from '../world/resolution';
import {
  PREVIEW_BUTTONS_INSET,
  PREVIEW_BUTTON_SIZE,
  PREVIEW_CAMERA_BUTTONS,
  toolbarCssVars,
  type PreviewCameraAction,
} from './toolbar';

/**
 * The notebook preview's camera buttons (`#notebook-preview-camera`): spin
 * left, spin right, zoom in, zoom out and reset, in a row along the bottom of
 * the preview's rectangle. Built once, shown by `place` and hidden by `hide`;
 * it reports clicks through `onAction`. It sits above the viewer canvas, so a
 * press on a button never reaches the game beneath.
 */
export class PreviewCamera {
  onAction?: (action: PreviewCameraAction) => void;

  private readonly row: HTMLDivElement;

  constructor(parent: HTMLElement) {
    this.row = document.createElement('div');
    this.row.id = 'notebook-preview-camera';
    for (const [name, value] of Object.entries(toolbarCssVars())) {
      this.row.style.setProperty(name, value);
    }
    this.row.append(
      ...PREVIEW_CAMERA_BUTTONS.map(([action, label, name]) => {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'ui-button';
        el.textContent = label;
        el.dataset.camera = action;
        el.setAttribute('aria-label', name);
        el.addEventListener('click', () => this.onAction?.(action));
        return el;
      }),
    );
    parent.append(this.row);
  }

  /** Shows the row along the bottom of `rect`, in CSS px. */
  place(rect: CssRect): void {
    const { style } = this.row;
    style.left = `${String(rect.left)}px`;
    style.width = `${String(rect.width)}px`;
    style.top = `${String(rect.top + rect.height - PREVIEW_BUTTON_SIZE - PREVIEW_BUTTONS_INSET)}px`;
    this.row.classList.add('open');
  }

  hide(): void {
    this.row.classList.remove('open');
  }

  destroy(): void {
    this.row.remove();
  }
}
