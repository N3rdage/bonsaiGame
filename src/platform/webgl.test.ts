import { describe, expect, it } from 'vitest';
import { WEBGL_MESSAGE, WEBGL_MESSAGE_ID, showWebglMessage, webglAvailable } from './webgl';

function canvasDoc(contexts: Record<string, object | null>): Document {
  return {
    createElement: () => ({ getContext: (kind: string) => contexts[kind] ?? null }),
  } as unknown as Document;
}

interface FakeElement {
  id: string;
  textContent: string;
  role: string | undefined;
  setAttribute(name: string, value: string): void;
}

describe('webglAvailable', () => {
  it('is true when either WebGL context can be made', () => {
    expect(webglAvailable(canvasDoc({ webgl2: {} }))).toBe(true);
    expect(webglAvailable(canvasDoc({ webgl: {} }))).toBe(true);
  });

  it('is false when neither can, or the canvas throws', () => {
    expect(webglAvailable(canvasDoc({}))).toBe(false);
    const throwing = {
      createElement: () => {
        throw new Error('no canvas');
      },
    } as unknown as Document;
    expect(webglAvailable(throwing)).toBe(false);
  });
});

describe('showWebglMessage', () => {
  it('appends one alert with the message, however often it is called', () => {
    const appended: FakeElement[] = [];
    const doc = {
      getElementById: (id: string) => appended.find((e) => e.id === id) ?? null,
      createElement: (): FakeElement => ({
        id: '',
        textContent: '',
        role: undefined,
        setAttribute(name, value) {
          if (name === 'role') this.role = value;
        },
      }),
      body: { append: (el: FakeElement) => appended.push(el) },
    } as unknown as Document;
    showWebglMessage(doc);
    showWebglMessage(doc);
    expect(appended).toHaveLength(1);
    expect(appended[0]).toMatchObject({
      id: WEBGL_MESSAGE_ID,
      textContent: WEBGL_MESSAGE,
      role: 'alert',
    });
  });
});
