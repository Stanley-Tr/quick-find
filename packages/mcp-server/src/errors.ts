import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { isQuickFindError, type QuickFindErrorCode } from '@quick-find/core';

const ERROR_HINTS: Record<QuickFindErrorCode, string> = {
  INVALID_INPUT:
    'Check the parameter types and values, then retry with valid inputs.',
  ITEM_NOT_FOUND:
    'No item exists with that ID. Call search_items first to locate the current item ID.',
  TAG_NOT_FOUND:
    'Never invent or implicitly create tag IDs. Call list_tags first to reuse existing tags; only call create_tag after explicit user confirmation.',
  TAG_DUPLICATE_NAME:
    'A tag with the same name already exists under the target parent (see details.conflictTagId). Ask the user for confirmation before retrying with mergeIfExists=true.',
  TAG_CYCLE_DETECTED:
    'A tag cannot be moved under itself or any of its descendants. Choose a different newParentId.',
  TAG_HAS_CHILDREN:
    'This tag still has child tags (see details.childCount). Ask the user whether to promote children (childStrategy="promote") or delete the entire subtree (childStrategy="cascade").',
  TAG_PROMOTE_CONFLICT:
    'Promoting child tags would collide with existing sibling names (see details.conflicts). Ask the user for confirmation before retrying with mergeOnPromoteConflict=true.',
  PATH_CONFLICT:
    'Another record already occupies the target file path (see details.conflictingItemId). Keep both records untouched and ask the user for a different path.',
  BACKUP_INVALID:
    'Verify the backup JSON schema and content before retrying.',
};

export interface StructuredToolErrorPayload {
  code: string;
  message: string;
  details?: Record<string, unknown>;
  hint: string;
}

export function toSuccessResult(data: unknown): CallToolResult {
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(data, null, 2),
      },
    ],
  };
}

export function toErrorResult(error: unknown): CallToolResult {
  if (isQuickFindError(error)) {
    const payload: StructuredToolErrorPayload = {
      code: error.code,
      message: error.message,
      ...(error.details ? { details: error.details } : {}),
      hint: ERROR_HINTS[error.code],
    };

    return {
      isError: true,
      content: [
        {
          type: 'text',
          text: JSON.stringify(payload, null, 2),
        },
      ],
    };
  }

  const message = error instanceof Error ? error.message : String(error);
  const payload: StructuredToolErrorPayload = {
    code: 'INTERNAL_ERROR',
    message,
    hint: 'An unexpected error occurred while executing the tool.',
  };

  return {
    isError: true,
    content: [
      {
        type: 'text',
        text: JSON.stringify(payload, null, 2),
      },
    ],
  };
}

export function runToolSafely<T>(fn: () => T): CallToolResult {
  try {
    return toSuccessResult(fn());
  } catch (error) {
    return toErrorResult(error);
  }
}
