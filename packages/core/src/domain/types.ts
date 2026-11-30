export type ItemType = 'file' | 'url';

export type SortBy = 'recent_active' | 'most_used' | 'newest';

export type DeleteTagChildStrategy = 'promote' | 'cascade';

export type ImportMode = 'merge' | 'overwrite';

export interface ItemTagRef {
  id: string;
  name: string;
  parentId: string | null;
  fullPath: string;
  pathSegments: string[];
}

export interface ItemRecord {
  id: string;
  type: ItemType;
  target: string;
  normalizedTarget: string;
  fileName: string;
  title: string;
  description: string;
  tags: ItemTagRef[];
  isPinned: boolean;
  openCount: number;
  lastOpenedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AddItemInput {
  type: ItemType;
  target: string;
  title?: string;
  description?: string;
  tagIds?: string[];
  isPinned?: boolean;
}

export interface AddItemResult {
  item: ItemRecord;
  alreadyExisted: boolean;
}

export interface AddItemsBatchResult {
  added: ItemRecord[];
  skipped: ItemRecord[];
}

export interface UpdateItemInput {
  id: string;
  title?: string;
  description?: string;
  tagIds?: string[];
}

export interface SearchItemsInput {
  query?: string;
  tagIds?: string[];
  untaggedOnly?: boolean;
  pinnedOnly?: boolean;
  type?: ItemType;
  sortBy?: SortBy;
}

export interface TagNode {
  id: string;
  name: string;
  parentId: string | null;
  fullPath: string;
  pathSegments: string[];
  depth: number;
  itemCount: number;
  subtreeItemCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface TagTreeNode extends TagNode {
  children: TagTreeNode[];
}

export interface TagListResult {
  tree: TagTreeNode[];
  flat: TagNode[];
}

export interface CreateTagInput {
  name: string;
  parentId?: string | null;
}

export interface RenameTagInput {
  tagId: string;
  newName: string;
  mergeIfExists?: boolean;
}

export interface MoveTagInput {
  tagId: string;
  newParentId: string | null;
  mergeIfExists?: boolean;
}

export interface TagMutationResult {
  tag: TagNode;
  merged: boolean;
  affectedItemCount: number;
}

export interface DeleteTagInput {
  tagId: string;
  childStrategy?: DeleteTagChildStrategy;
  mergeOnPromoteConflict?: boolean;
}

export interface DeleteTagResult {
  deletedTagIds: string[];
  promotedTagIds: string[];
  mergedTagIds: string[];
}

export interface BackupTagEntry {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BackupItemEntry {
  id: string;
  type: ItemType;
  target: string;
  fileName: string;
  title: string;
  description: string;
  tagIds: string[];
  isPinned: boolean;
  openCount: number;
  lastOpenedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface QuickFindBackup {
  schemaVersion: 1;
  exportedAt: string;
  tags: BackupTagEntry[];
  items: BackupItemEntry[];
}

export interface ImportJsonOptions {
  mode: ImportMode;
  snapshotDir?: string;
}

export interface ImportJsonResult {
  mode: ImportMode;
  addedTags: number;
  reusedTags: number;
  addedItems: number;
  skippedItems: number;
  preOverwriteSnapshotPath?: string;
}

export interface DailySnapshotOptions {
  retentionDays?: number;
  now?: Date;
}

export interface DailySnapshotResult {
  snapshotPath: string;
  created: boolean;
  prunedPaths: string[];
}
