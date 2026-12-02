import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GLOBAL_SHORTCUT,
  formatKeyEventToAccelerator,
} from '../src/renderer/lib/shortcut.js';
import {
  computeNextActiveIndex,
  resolveInitialActiveIndex,
} from '../src/renderer/lib/useResultKeyboardNav.js';

describe('formatKeyEventToAccelerator', () => {
  it('cancels recording on Escape', () => {
    expect(
      formatKeyEventToAccelerator({
        key: 'Escape',
        ctrlKey: false,
        altKey: false,
        shiftKey: false,
        metaKey: false,
      }),
    ).toEqual({ status: 'cancel' });
  });

  it('waits when only modifier keys are pressed', () => {
    expect(
      formatKeyEventToAccelerator({
        key: 'Alt',
        ctrlKey: false,
        altKey: true,
        shiftKey: false,
        metaKey: false,
      }),
    ).toEqual({ status: 'modifier_only' });
  });

  it('rejects bare keys and bare Shift+<char> that would hijack global typing', () => {
    expect(
      formatKeyEventToAccelerator({
        key: 'k',
        code: 'KeyK',
        ctrlKey: false,
        altKey: false,
        shiftKey: false,
        metaKey: false,
      }),
    ).toEqual({ status: 'missing_modifier' });

    expect(
      formatKeyEventToAccelerator({
        key: 'A',
        code: 'KeyA',
        ctrlKey: false,
        altKey: false,
        shiftKey: true,
        metaKey: false,
      }),
    ).toEqual({ status: 'missing_modifier' });
  });

  it('rejects Windows Meta/Win key and unsupported keys like CapsLock', () => {
    expect(
      formatKeyEventToAccelerator({
        key: 'f',
        code: 'KeyF',
        ctrlKey: false,
        altKey: false,
        shiftKey: false,
        metaKey: true,
      }),
    ).toEqual({ status: 'unsupported_key' });

    expect(
      formatKeyEventToAccelerator({
        key: 'CapsLock',
        code: 'CapsLock',
        ctrlKey: true,
        altKey: false,
        shiftKey: false,
        metaKey: false,
      }),
    ).toEqual({ status: 'unsupported_key' });
  });

  it('allows F1-F24 standalone or with Shift, and formats standard combos canonically', () => {
    expect(
      formatKeyEventToAccelerator({
        key: 'F9',
        code: 'F9',
        ctrlKey: false,
        altKey: false,
        shiftKey: false,
        metaKey: false,
      }),
    ).toEqual({ status: 'ok', accelerator: 'F9' });

    expect(
      formatKeyEventToAccelerator({
        key: 'F',
        code: 'KeyF',
        ctrlKey: false,
        altKey: true,
        shiftKey: true,
        metaKey: false,
      }),
    ).toEqual({ status: 'ok', accelerator: DEFAULT_GLOBAL_SHORTCUT });

    expect(
      formatKeyEventToAccelerator({
        key: ' ',
        code: 'Space',
        ctrlKey: false,
        altKey: true,
        shiftKey: false,
        metaKey: false,
      }),
    ).toEqual({ status: 'ok', accelerator: 'Alt+Space' });

    expect(
      formatKeyEventToAccelerator({
        key: '!',
        code: 'Digit1',
        ctrlKey: true,
        altKey: false,
        shiftKey: true,
        metaKey: false,
      }),
    ).toEqual({ status: 'ok', accelerator: 'Ctrl+Shift+1' });

    expect(
      formatKeyEventToAccelerator({
        key: '+',
        ctrlKey: true,
        altKey: false,
        shiftKey: false,
        metaKey: false,
      }),
    ).toEqual({ status: 'ok', accelerator: 'Ctrl+Plus' });
  });
});

describe('result keyboard navigation helpers', () => {
  it('auto-highlights first item only when search query is non-empty', () => {
    expect(resolveInitialActiveIndex(true, 5)).toBe(0);
    expect(resolveInitialActiveIndex(false, 5)).toBeNull();
    expect(resolveInitialActiveIndex(true, 0)).toBeNull();
  });

  it('wraps ArrowDown and ArrowUp cleanly from null and boundaries', () => {
    expect(computeNextActiveIndex(null, 1, 3)).toBe(0);
    expect(computeNextActiveIndex(null, -1, 3)).toBe(2);
    expect(computeNextActiveIndex(2, 1, 3)).toBe(0);
    expect(computeNextActiveIndex(0, -1, 3)).toBe(2);
    expect(computeNextActiveIndex(0, 1, 0)).toBeNull();
  });
});
