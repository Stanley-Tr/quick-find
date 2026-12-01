import path from 'node:path';
import type { McpConfigInfo } from '../shared/types.js';

export interface BuildMcpConfigInput {
  isPackaged: boolean;
  executablePath: string;
  resourcesPath: string;
  devRepoRoot: string;
  dbPath: string;
  lastExternalSyncAt: string | null;
}

/**
 * Generates the ready-to-paste Claude Desktop / Cursor MCP configuration using
 * `ELECTRON_RUN_AS_NODE=1` and `NODE_PATH` so external AI clients reuse the exact
 * same Electron-compiled `better-sqlite3` ABI and SQLite database with zero external
 * Node.js dependency.
 */
export function buildMcpConfigInfo(input: BuildMcpConfigInput): McpConfigInfo {
  const mcpEntryPath = input.isPackaged
    ? path.join(input.resourcesPath, 'mcp-server', 'index.cjs')
    : path.join(input.devRepoRoot, 'packages', 'mcp-server', 'dist', 'index.cjs');

  const nodePath = input.isPackaged
    ? path.join(input.resourcesPath, 'app.asar.unpacked', 'node_modules')
    : path.join(input.devRepoRoot, 'packages', 'mcp-server', 'node_modules');

  const configObject = {
    mcpServers: {
      'quick-find': {
        command: input.executablePath,
        args: [mcpEntryPath],
        env: {
          ELECTRON_RUN_AS_NODE: '1',
          NODE_PATH: nodePath,
          QUICK_FIND_DB_PATH: input.dbPath,
        },
      },
    },
  };

  return {
    dbPath: input.dbPath,
    mcpEntryPath,
    executablePath: input.executablePath,
    nodePath,
    configJson: JSON.stringify(configObject, null, 2),
    lastExternalSyncAt: input.lastExternalSyncAt,
  };
}
