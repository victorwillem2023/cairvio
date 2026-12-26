// A tiny MCP server for the tests: it says what it was started with.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

const server = new McpServer({ name: 'echo', version: '1' });
server.registerTool('env', { description: 'Says which of two settings it got.', annotations: { readOnlyHint: true } }, () => ({ content: [{ type: 'text', text: `own=${process.env.OWN ?? ''} secret=${process.env.CAIRVIO_TEST_SECRET ?? ''}` }] }));
await server.connect(new StdioServerTransport());
