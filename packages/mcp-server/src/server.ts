import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { QuickFindCore } from '@quick-find/core';
import { z } from 'zod';
import { runToolSafely } from './errors.js';

export const MCP_SERVER_NAME = 'quick-find';
export const MCP_SERVER_VERSION = '0.1.0';

export const MCP_SERVER_INSTRUCTIONS = [
  'Quick Find (速寻) is a personal local index of Windows file paths and web URLs stored in SQLite.',
  'Strict collaboration rules:',
  '1. Quick Find stores curated metadata only and NEVER indexes or searches local file contents.',
  '2. When the user asks to analyze a file or web page, analyze first WITHOUT writing; only call write tools after the user explicitly asks to save or update the index.',
  '3. Always call list_tags before assigning tags so you reuse existing tags in the N-level hierarchy.',
  '4. NEVER implicitly create tags during add_item or update_item. If a new tag is needed, propose the tag name and parent to the user and call create_tag ONLY after explicit user confirmation.',
  '5. When add_item returns alreadyExisted=true, do not overwrite the existing record unless the user asks to update it.',
  '6. On conflict errors (TAG_DUPLICATE_NAME, TAG_HAS_CHILDREN, TAG_PROMOTE_CONFLICT, PATH_CONFLICT), explain the conflict to the user before confirming merge/delete/relocate strategies.',
].join('\n');

export function createQuickFindMcpServer(core: QuickFindCore): McpServer {
  const server = new McpServer(
    {
      name: MCP_SERVER_NAME,
      version: MCP_SERVER_VERSION,
    },
    {
      instructions: MCP_SERVER_INSTRUCTIONS,
    },
  );

  // 1. add_item
  server.registerTool(
    'add_item',
    {
      title: 'Add Item',
      description:
        'Add a local file path or web URL to Quick Find. Deduplicates by normalized Windows path or URL (returning alreadyExisted=true with the existing item). Refuses unknown tagIds—call list_tags first and never implicitly create tags.',
      inputSchema: {
        type: z.enum(['file', 'url']).describe('Record type: "file" for local Windows file path or "url" for web URL'),
        target: z.string().min(1).describe('Full local file path or web URL'),
        title: z.string().optional().describe('Optional custom display title'),
        description: z.string().optional().describe('Optional full description or notes'),
        tagIds: z
          .array(z.string().min(1))
          .optional()
          .describe('Optional existing tag IDs from list_tags (unknown IDs are rejected)'),
        isPinned: z.boolean().optional().describe('Optional pin status (default false)'),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) =>
      runToolSafely(() =>
        core.items.addItem({
          type: args.type,
          target: args.target,
          title: args.title,
          description: args.description,
          tagIds: args.tagIds,
          isPinned: args.isPinned,
        }),
      ),
  );

  // 2. search_items
  server.registerTool(
    'search_items',
    {
      title: 'Search Items',
      description:
        'Search and filter Quick Find metadata (title, fileName, description, target, tag paths). Supports space-separated multi-keyword AND queries, multi-tag AND filtering with N-level subtree inheritance, untagged inbox view, type/pin filters, and sorting. Never reads file contents and never increments openCount.',
      inputSchema: {
        query: z
          .string()
          .optional()
          .describe('Optional space-separated keywords (case-insensitive AND match)'),
        tagIds: z
          .array(z.string().min(1))
          .optional()
          .describe('Optional tag IDs (AND across tags; each parent tag automatically includes all descendants)'),
        untaggedOnly: z
          .boolean()
          .optional()
          .describe('If true, return only untagged items in the built-in 待整理 view'),
        pinnedOnly: z
          .boolean()
          .optional()
          .describe('If true, return only pinned items'),
        type: z
          .enum(['file', 'url'])
          .optional()
          .describe('Optional filter by record type ("file" or "url")'),
        sortBy: z
          .enum(['recent_active', 'most_used', 'newest'])
          .optional()
          .describe('Sort order within pinned/unpinned groups (default "recent_active")'),
      },
      annotations: {
        readOnlyHint: true,
        openWorldHint: false,
      },
    },
    async (args) =>
      runToolSafely(() => {
        const items = core.items.searchItems({
          query: args.query,
          tagIds: args.tagIds,
          untaggedOnly: args.untaggedOnly,
          pinnedOnly: args.pinnedOnly,
          type: args.type,
          sortBy: args.sortBy,
        });
        return {
          total: items.length,
          items,
        };
      }),
  );

  // 3. get_item
  server.registerTool(
    'get_item',
    {
      title: 'Get Item',
      description:
        'Fetch a single Quick Find item by its UUID, including full target, description, tag paths, and usage stats. Does not increment openCount.',
      inputSchema: {
        id: z.string().min(1).describe('Item UUID'),
      },
      annotations: {
        readOnlyHint: true,
        openWorldHint: false,
      },
    },
    async (args) => runToolSafely(() => core.items.getItem(args.id)),
  );

  // 4. update_item
  server.registerTool(
    'update_item',
    {
      title: 'Update Item',
      description:
        'Update an item\'s custom title, full description, and/or assigned tagIds transactionally. Passing tagIds replaces the item\'s tag set; all tagIds must already exist (unknown IDs are rejected).',
      inputSchema: {
        id: z.string().min(1).describe('Item UUID'),
        title: z.string().optional().describe('Updated custom title'),
        description: z.string().optional().describe('Updated full description'),
        tagIds: z
          .array(z.string().min(1))
          .optional()
          .describe('Complete list of existing tag IDs to assign (pass [] to clear tags)'),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        openWorldHint: false,
      },
    },
    async (args) =>
      runToolSafely(() =>
        core.items.updateItem({
          id: args.id,
          title: args.title,
          description: args.description,
          tagIds: args.tagIds,
        }),
      ),
  );

  // 5. set_pinned
  server.registerTool(
    'set_pinned',
    {
      title: 'Set Pinned',
      description: 'Pin or unpin an item. Pinned items always sort above regular items.',
      inputSchema: {
        id: z.string().min(1).describe('Item UUID'),
        isPinned: z.boolean().describe('True to pin, false to unpin'),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => runToolSafely(() => core.items.setPinned(args.id, args.isPinned)),
  );

  // 6. relocate_item
  server.registerTool(
    'relocate_item',
    {
      title: 'Relocate File Item',
      description:
        'Update the path and fileName of a moved/renamed local file record while preserving its title, description, tags, pin state, and usage stats. Rejects with PATH_CONFLICT if another record already uses newTarget.',
      inputSchema: {
        id: z.string().min(1).describe('File item UUID'),
        newTarget: z.string().min(1).describe('New full local file path'),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        openWorldHint: false,
      },
    },
    async (args) => runToolSafely(() => core.items.relocateItem(args.id, args.newTarget)),
  );

  // 7. remove_item
  server.registerTool(
    'remove_item',
    {
      title: 'Remove Item',
      description:
        'Remove a record from Quick Find index. Never deletes or modifies the underlying local file on disk.',
      inputSchema: {
        id: z.string().min(1).describe('Item UUID'),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        openWorldHint: false,
      },
    },
    async (args) => runToolSafely(() => core.items.removeItem(args.id)),
  );

  // 8. list_tags
  server.registerTool(
    'list_tags',
    {
      title: 'List Tags',
      description:
        'Retrieve the complete N-level hierarchical tag tree and flat tag list with fullPath, itemCount, and deduplicated subtreeItemCount. Always call this before tagging items.',
      inputSchema: {},
      annotations: {
        readOnlyHint: true,
        openWorldHint: false,
      },
    },
    async () => runToolSafely(() => core.tags.listTags()),
  );

  // 9. create_tag
  server.registerTool(
    'create_tag',
    {
      title: 'Create Tag',
      description:
        'Explicitly create a tag node under a parent tag (or top-level when parentId is omitted/null). Call ONLY after explicit user confirmation.',
      inputSchema: {
        name: z.string().min(1).describe('Tag name (unique within the same parent)'),
        parentId: z
          .string()
          .min(1)
          .nullable()
          .optional()
          .describe('Optional parent tag UUID; null or omitted creates a top-level tag'),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        openWorldHint: false,
      },
    },
    async (args) =>
      runToolSafely(() =>
        core.tags.createTag({
          name: args.name,
          parentId: args.parentId ?? null,
        }),
      ),
  );

  // 10. rename_tag
  server.registerTool(
    'rename_tag',
    {
      title: 'Rename Tag',
      description:
        'Rename a tag uniformly across all referencing records. If a sibling with newName already exists under the same parent, rejects with TAG_DUPLICATE_NAME unless mergeIfExists=true.',
      inputSchema: {
        tagId: z.string().min(1).describe('Tag UUID to rename'),
        newName: z.string().min(1).describe('New tag name'),
        mergeIfExists: z
          .boolean()
          .optional()
          .describe('If true, merge into existing same-parent sibling tag with deduplication'),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        openWorldHint: false,
      },
    },
    async (args) =>
      runToolSafely(() =>
        core.tags.renameTag({
          tagId: args.tagId,
          newName: args.newName,
          mergeIfExists: args.mergeIfExists,
        }),
      ),
  );

  // 11. move_tag
  server.registerTool(
    'move_tag',
    {
      title: 'Move Tag',
      description:
        'Move a tag and its entire subtree under a new parent (or null for top-level). Prevents cycles; supports mergeIfExists=true on same-parent name collision.',
      inputSchema: {
        tagId: z.string().min(1).describe('Tag UUID to move'),
        newParentId: z
          .string()
          .min(1)
          .nullable()
          .describe('Target parent tag UUID, or null to move to top level'),
        mergeIfExists: z
          .boolean()
          .optional()
          .describe('If true, merge into existing same-name tag under target parent'),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        openWorldHint: false,
      },
    },
    async (args) =>
      runToolSafely(() =>
        core.tags.moveTag({
          tagId: args.tagId,
          newParentId: args.newParentId,
          mergeIfExists: args.mergeIfExists,
        }),
      ),
  );

  // 12. delete_tag
  server.registerTool(
    'delete_tag',
    {
      title: 'Delete Tag',
      description:
        'Delete a tag node. If the tag has child tags, rejects with TAG_HAS_CHILDREN unless childStrategy ("promote" or "cascade") is explicitly provided.',
      inputSchema: {
        tagId: z.string().min(1).describe('Tag UUID to delete'),
        childStrategy: z
          .enum(['promote', 'cascade'])
          .optional()
          .describe('Required when deleting a parent tag: "promote" moves children up one level; "cascade" deletes the whole subtree'),
        mergeOnPromoteConflict: z
          .boolean()
          .optional()
          .describe('When childStrategy="promote", merge colliding children into existing siblings instead of rejecting'),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        openWorldHint: false,
      },
    },
    async (args) =>
      runToolSafely(() =>
        core.tags.deleteTag({
          tagId: args.tagId,
          childStrategy: args.childStrategy,
          mergeOnPromoteConflict: args.mergeOnPromoteConflict,
        }),
      ),
  );

  return server;
}
