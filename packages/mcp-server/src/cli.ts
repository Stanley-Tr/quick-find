import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createQuickFindCore, resolveDatabasePath } from '@quick-find/core';
import { createQuickFindMcpServer } from './server.js';

async function main(): Promise<void> {
  const dbPath = resolveDatabasePath();
  const core = createQuickFindCore({ dbPath });
  const server = createQuickFindMcpServer(core);
  const transport = new StdioServerTransport();

  let closing = false;
  const shutdown = async (): Promise<void> => {
    if (closing) {
      return;
    }
    closing = true;
    try {
      await server.close();
    } finally {
      core.close();
    }
  };

  process.on('SIGINT', () => {
    void shutdown().finally(() => process.exit(0));
  });
  process.on('SIGTERM', () => {
    void shutdown().finally(() => process.exit(0));
  });
  process.stdin.on('close', () => {
    void shutdown();
  });

  await server.connect(transport);
}

main().catch((error) => {
  process.stderr.write(
    `[quick-find-mcp] Fatal startup error: ${error instanceof Error ? error.stack ?? error.message : String(error)}\n`,
  );
  process.exit(1);
});
