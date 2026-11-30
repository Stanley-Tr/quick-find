export type QuickFindErrorCode =
  | 'INVALID_INPUT'
  | 'ITEM_NOT_FOUND'
  | 'TAG_NOT_FOUND'
  | 'TAG_DUPLICATE_NAME'
  | 'TAG_CYCLE_DETECTED'
  | 'TAG_HAS_CHILDREN'
  | 'TAG_PROMOTE_CONFLICT'
  | 'PATH_CONFLICT'
  | 'BACKUP_INVALID';

export class QuickFindError extends Error {
  public readonly code: QuickFindErrorCode;
  public readonly details?: Record<string, unknown>;

  constructor(
    code: QuickFindErrorCode,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'QuickFindError';
    this.code = code;
    this.details = details;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isQuickFindError(error: unknown): error is QuickFindError {
  return error instanceof QuickFindError;
}

export function isSqliteUniqueConstraintError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const code = (error as { code?: unknown }).code;
  return (
    code === 'SQLITE_CONSTRAINT_UNIQUE' ||
    code === 'SQLITE_CONSTRAINT_PRIMARYKEY' ||
    code === 'SQLITE_CONSTRAINT'
  );
}
