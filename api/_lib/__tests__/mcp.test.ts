import { handleMcpMessage } from '../routes/agents.js';
import { toAgentListing } from '../services/agentSearch.js';

describe('MCP endpoint (stateless)', () => {
    it('initializes and lists the read-only tools', async () => {
        const init: any = await handleMcpMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
        expect(init.result.serverInfo.name).toBe('descu');
        expect(init.result.capabilities.tools).toBeDefined();
        const list: any = await handleMcpMessage({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
        expect(list.result.tools.map((t: any) => t.name)).toEqual(['search_listings', 'get_listing']);
        expect(list.result.tools.every((t: any) => t.annotations.readOnlyHint)).toBe(true);
    });

    it('ignores notifications and rejects unknown methods/tools', async () => {
        expect(await handleMcpMessage({ jsonrpc: '2.0', method: 'notifications/initialized' })).toBeNull();
        const bad: any = await handleMcpMessage({ jsonrpc: '2.0', id: 3, method: 'resources/list' });
        expect(bad.error.code).toBe(-32601);
        const tool: any = await handleMcpMessage({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'delete_everything' } });
        expect(tool.error.code).toBe(-32602);
    });

    it('get_listing with a malformed id is a tool error, not a crash', async () => {
        const r: any = await handleMcpMessage({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'get_listing', arguments: { id: 'x' } } });
        expect(r.result.isError).toBe(true);
    });

    it('maps listings to public fields only', () => {
        const l = toAgentListing({ id: 'abc', title: 'Bici', price: '1200', images: ['i.jpg'], city: 'Unknown', location_name: 'CDMX', seller_email: 'x@y.z', seller_id: 'u1' });
        expect(l).toMatchObject({ url: 'https://descu.ai/product/abc', price: 1200, currency: 'MXN', city: 'CDMX', image: 'i.jpg', condition: null });
        expect(toAgentListing({ id: 'abc', title: 'Bici nueva', price: 1 }).condition).toBe('new');
        expect(JSON.stringify(l)).not.toMatch(/x@y\.z|u1/);
    });
});
