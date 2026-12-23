import { closeKeyState } from '../platform/fullscreen';
import { currentInputMode } from '../platform/inputMode';
import { closeKeyName } from '../world/closeKey';
import { keyLabel, keyProse } from '../world/keyHints';
import type { ViewerLook } from './classicLook';
import type { ViewerFinish } from '../platform/settings';
import { FINISH_BUTTONS } from './finish';
import type { ViewerMode } from './hotspots';
import {
  CAMERA_BUTTONS,
  FINISH_LABEL,
  LOOK_BUTTONS,
  LOOK_LABEL,
  exitLabel,
  px,
  subRowSeparator,
  toolbarCssVars,
  type CameraAction,
  type SubRowGroup,
  type ToolbarModel,
  type ToolbarToggle,
} from './toolbar';

function button(className: string, label: string, onClick: () => void): HTMLButtonElement {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = className;
  el.textContent = label;
  el.addEventListener('click', onClick);
  return el;
}

function div(className: string, ...children: (Node | string)[]): HTMLDivElement {
  const el = document.createElement('div');
  el.className = className;
  el.append(...children);
  return el;
}

/**
 * The viewer's DOM chrome: the top toolbar (`#viewer-toolbar`) with the wire
 * sub-row, the bottom help lines (`#viewer-help`), and the camera column
 * (`#viewer-camera`: zoom in, zoom out, reset) at the right edge. Draws a
 * `ToolbarModel` and reports clicks through callbacks; it holds no state of its
 * own beyond the last model drawn, so an unchanged model leaves the DOM (and
 * hover) alone. The camera column does not depend on the model: it is built once.
 */
export class ViewerToolbar {
  onMode?: (mode: ViewerMode) => void;
  onToggle?: (toggle: ToolbarToggle) => void;
  onExit?: () => void;
  onCamera?: (action: CameraAction) => void;
  /** The tree chooser's ‹ (-1) and › (+1). */
  onChoose?: (delta: -1 | 1) => void;
  /** The finish toggle's Inked and Real. */
  onFinish?: (finish: ViewerFinish) => void;
  /** The look toggle's New and Old. */
  onLook?: (look: ViewerLook) => void;

  private readonly chooser: HTMLDivElement;
  private readonly chooserName: HTMLDivElement;
  private readonly bar: HTMLDivElement;
  private readonly help: HTMLDivElement;
  private readonly camera: HTMLDivElement;
  private readonly look: HTMLDivElement;
  private readonly finish: HTMLDivElement;
  private drawn = '';
  private drawnLook: ViewerLook | undefined;
  private drawnFinish: ViewerFinish | undefined;

  constructor(parent: HTMLElement) {
    this.look = div('');
    this.look.id = 'viewer-look';
    this.finish = div('');
    this.finish.id = 'viewer-finish';
    this.bar = document.createElement('div');
    this.bar.id = 'viewer-toolbar';
    this.help = document.createElement('div');
    this.help.id = 'viewer-help';
    const cameraButtons = CAMERA_BUTTONS.map(([action, label, name]) => {
      const el = button('ui-button', label, () => this.onCamera?.(action));
      el.dataset.camera = action;
      el.setAttribute('aria-label', name);
      return el;
    });
    this.camera = div('', ...cameraButtons);
    this.camera.id = 'viewer-camera';
    const previous = button('ui-button', '‹', () => this.onChoose?.(-1));
    previous.dataset.choose = 'previous';
    previous.setAttribute('aria-label', 'Previous tree');
    const next = button('ui-button', '›', () => this.onChoose?.(1));
    next.dataset.choose = 'next';
    next.setAttribute('aria-label', 'Next tree');
    this.chooserName = div('chooser-name');
    this.chooser = div('', previous, this.chooserName, next);
    this.chooser.id = 'viewer-chooser';
    for (const [name, value] of Object.entries(toolbarCssVars())) {
      for (const el of [this.bar, this.help, this.camera, this.chooser, this.look, this.finish]) {
        el.style.setProperty(name, value);
      }
    }
    parent.append(this.bar, this.help, this.camera, this.chooser, this.look, this.finish);
  }

  /** Shows the look toggle with `look` selected, or hides it (undefined) when the two looks do not differ or a tool mode is on. */
  renderLook(look: ViewerLook | undefined): void {
    this.look.classList.toggle('open', look !== undefined);
    if (look === undefined || look === this.drawnLook) return;
    this.drawnLook = look;
    const buttons = LOOK_BUTTONS.map(([value, label]) => {
      const el = button('ui-toggle', label, () => this.onLook?.(value));
      el.dataset.look = value;
      el.classList.toggle('selected', value === look);
      el.setAttribute('aria-pressed', String(value === look));
      return el;
    });
    this.look.replaceChildren(div('label', LOOK_LABEL), ...buttons);
  }

  /** Shows the finish toggle with `finish` selected, or hides it (undefined) when the tree has no Real finish or a tool mode is on. */
  renderFinish(finish: ViewerFinish | undefined): void {
    this.finish.classList.toggle('open', finish !== undefined);
    if (finish === undefined || finish === this.drawnFinish) return;
    this.drawnFinish = finish;
    const buttons = FINISH_BUTTONS.map(([value, label]) => {
      const el = button('ui-toggle', label, () => this.onFinish?.(value));
      el.dataset.finish = value;
      el.classList.toggle('selected', value === finish);
      el.setAttribute('aria-pressed', String(value === finish));
      return el;
    });
    this.finish.replaceChildren(div('label', FINISH_LABEL), ...buttons);
  }

  /** Shows the tree chooser with `label` between its buttons, or hides it for a tree alone (undefined). */
  renderChooser(label: string | undefined, height: number): void {
    this.chooser.classList.toggle('open', label !== undefined);
    if (label === undefined) return;
    this.chooser.style.setProperty('--tb-height', `${String(height)}px`);
    if (this.chooserName.textContent !== label) this.chooserName.textContent = label;
  }

  /** Draws `model` for a viewport `viewportWidth` CSS px wide. */
  render(model: ToolbarModel, viewportWidth: number): void {
    this.bar.classList.add('open');
    this.help.classList.add('open');
    this.camera.classList.add('open');
    this.bar.style.setProperty('--tb-subrow-separator', px(subRowSeparator(viewportWidth)));
    const exit = exitLabel(closeKeyName(closeKeyState()));
    const input = currentInputMode();
    const key = JSON.stringify([model, exit, input]);
    if (key === this.drawn) return;
    this.drawn = key;
    this.bar.style.setProperty('--tb-height', `${String(model.height)}px`);
    this.camera.style.setProperty('--tb-height', `${String(model.height)}px`);

    const modes = model.modes.map(({ mode, label, selected }) => {
      const el = button('ui-button mode', keyLabel(label, input), () => this.onMode?.(mode));
      el.dataset.mode = mode;
      el.classList.toggle('selected', selected);
      el.setAttribute('aria-pressed', String(selected));
      return el;
    });
    const exitButton = button('ui-button exit', exit, () => this.onExit?.());
    exitButton.dataset.exit = '';
    const [name, stats] = model.info;
    const top = div(
      'toolbar-row',
      div('info', div('', name), div('', stats)),
      div('modes', ...modes, exitButton),
    );
    const rows: HTMLDivElement[] = [top];
    if (model.subRow.length > 0) {
      rows.push(div('sub-row', ...model.subRow.map((group) => this.group(group))));
    }
    this.bar.replaceChildren(...rows);
    this.help.replaceChildren(...model.help.map((line) => div('help-line', keyProse(line, input))));
  }

  /** While a modal is open the toolbar and camera column take no clicks, focus or keys. */
  setInert(inert: boolean): void {
    this.bar.inert = inert;
    this.camera.inert = inert;
    this.chooser.inert = inert;
    this.look.inert = inert;
    this.finish.inert = inert;
  }

  hide(): void {
    this.bar.classList.remove('open');
    this.help.classList.remove('open');
    this.camera.classList.remove('open');
    this.chooser.classList.remove('open');
    this.look.classList.remove('open');
    this.finish.classList.remove('open');
  }

  destroy(): void {
    this.bar.remove();
    this.help.remove();
    this.camera.remove();
    this.chooser.remove();
    this.look.remove();
    this.finish.remove();
  }

  private group({ label, toggleWidth, toggles }: SubRowGroup): HTMLDivElement {
    const buttons = toggles.map((toggle) => {
      const el = button('ui-toggle', toggle.label, () => this.onToggle?.(toggle));
      el.dataset[toggle.kind] = toggle.value;
      el.classList.toggle('selected', toggle.selected);
      el.setAttribute('aria-pressed', String(toggle.selected));
      el.style.width = `${String(toggleWidth)}px`;
      return el;
    });
    return div('group', div('label', label), ...buttons);
  }
}
