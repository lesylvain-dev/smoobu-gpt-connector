import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../api/mcp.js';

test('MCP rate write is absent by default and explicitly marked consequential when enabled', async () => {
  for (const allowRateWrites of [false, true]) {
    const server = createServer({}, { allowRateWrites });
    const client = new Client({ name: 'approval-test', version: '1' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    try {
      await server.connect(serverTransport);
      await client.connect(clientTransport);
      const { tools } = await client.listTools();
      const tool = tools.find(t => t.name === 'updateNightlyRate');
      assert.equal(Boolean(tool), allowRateWrites);
      if (tool) {
        assert.equal(tool.annotations.readOnlyHint, false);
        assert.equal(tool.annotations.destructiveHint, true);
        assert.equal(tool.annotations.idempotentHint, false);
        assert.deepEqual([...tool.inputSchema.required].sort(),
          ['apartmentId', 'date', 'expectedCurrentPrice', 'newPrice'].sort());
      }
    } finally {
      await client.close();
      await server.close();
    }
  }
});
