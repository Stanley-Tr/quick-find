export const DEFAULT_GLOBAL_SHORTCUT = 'Alt+Shift+F';

export interface ShortcutKeyInput {
  key: string;
  code?: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
}

export type ShortcutCaptureResult =
  | { status: 'cancel' }
  | { status: 'modifier_only' }
  | { status: 'missing_modifier' }
  | { status: 'unsupported_key' }
  | { status: 'ok'; accelerator: string };

const MODIFIER_KEYS = new Set([
  'Control',
  'Alt',
  'Shift',
  'Meta',
  'AltGraph',
  'OS',
]);

const SPECIAL_KEY_MAP: Record<string, string> = {
  ' ': 'Space',
  Spacebar: 'Space',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Enter: 'Return',
  Backspace: 'Backspace',
  Delete: 'Delete',
  Insert: 'Insert',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
  Tab: 'Tab',
  '+': 'Plus',
};

function isFunctionKey(key: string): boolean {
  return /^F([1-9]|1[0-9]|2[0-4])$/i.test(key);
}

function normalizePrimaryKey(key: string, code?: string): string | null {
  if (SPECIAL_KEY_MAP[key]) {
    return SPECIAL_KEY_MAP[key];
  }

  if (isFunctionKey(key)) {
    return key.toUpperCase();
  }

  // Prefer physical KeyA-KeyZ / Digit0-Digit9 when Alt/Shift alters key character
  if (code) {
    const keyMatch = /^Key([A-Z])$/.exec(code);
    if (keyMatch?.[1]) {
      return keyMatch[1];
    }
    const digitMatch = /^Digit([0-9])$/.exec(code);
    if (digitMatch?.[1]) {
      return digitMatch[1];
    }
    if (code === 'Space') {
      return 'Space';
    }
  }

  if (/^[a-zA-Z0-9]$/.test(key)) {
    return key.toUpperCase();
  }

  if (/^[`\-=[\]\\;',./]$/.test(key)) {
    return key;
  }

  return null;
}

/**
 * Pure keyboard-event parser that converts a browser KeyboardEvent-like input
 * into a canonical Electron globalShortcut accelerator string.
 *
 * Invariants:
 * - Escape cancels recording.
 * - Bare modifier presses return `modifier_only` (wait for primary key).
 * - Windows `metaKey` (Win key) is rejected instead of silently mapped to Ctrl.
 * - Non-function keys require Ctrl or Alt (bare Shift+<char> is rejected so capital typing is never hijacked).
 */
export function formatKeyEventToAccelerator(
  input: ShortcutKeyInput,
): ShortcutCaptureResult {
  if (input.key === 'Escape') {
    return { status: 'cancel' };
  }

  if (MODIFIER_KEYS.has(input.key)) {
    return { status: 'modifier_only' };
  }

  if (input.metaKey) {
    return { status: 'unsupported_key' };
  }

  const primary = normalizePrimaryKey(input.key, input.code);
  if (!primary) {
    return { status: 'unsupported_key' };
  }

  const hasSafeModifier = input.ctrlKey || input.altKey;
  if (!hasSafeModifier && !isFunctionKey(primary)) {
    return { status: 'missing_modifier' };
  }

  const modifiers: string[] = [];
  if (input.ctrlKey) {
    modifiers.push('Ctrl');
  }
  if (input.altKey) {
    modifiers.push('Alt');
  }
  if (input.shiftKey) {
    modifiers.push('Shift');
  }

  return {
    status: 'ok',
    accelerator: [...modifiers, primary].join('+'),
  };
}
