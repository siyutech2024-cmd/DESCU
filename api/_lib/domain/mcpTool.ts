import { z } from 'zod';

/** The shape every tool of the ChatGPT plugin has: strict input, declared output, nothing it can change. */
const schema = (s: z.ZodType, io: 'input' | 'output') => z.toJSONSchema(s, { target: 'draft-7', io });

export const readOnlyTool = (t: { name: string; title: string; description: string; input: z.ZodType; output: z.ZodType }) => ({
    name: t.name,
    title: t.title,
    description: t.description,
    inputSchema: schema(t.input, 'input'),
    outputSchema: schema(t.output, 'output'),
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false, idempotentHint: true },
});
export type ReadOnlyTool = ReturnType<typeof readOnlyTool>;

export const failure = (text: string) => ({ isError: true, content: [{ type: 'text', text }] });
export const success = <T extends object>(data: T) => ({ content: [{ type: 'text', text: JSON.stringify(data) }], structuredContent: data });
export type ToolResult = ReturnType<typeof failure> | ReturnType<typeof success>;
