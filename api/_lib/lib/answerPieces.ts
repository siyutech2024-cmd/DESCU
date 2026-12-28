export type Pieces = AsyncGenerator<string, void>;

/**
 * The words of a streamed answer ("data: {…}" lines) as they arrive. OpenAI and its gateways put them in
 * choices[0].delta.content, Anthropic in delta.text; what Claude thinks first comes under other names and is left out.
 */
export async function* piecesOf(body: ReadableStream<Uint8Array>): Pieces {
    const decoder = new TextDecoder();
    let rest = '';
    for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
        rest += decoder.decode(chunk, { stream: true });
        const lines = rest.split('\n');
        rest = lines.pop()!;
        for (const line of lines) {
            const data = /^data:\s*(\{.*\})\s*$/.exec(line)?.[1];
            if (!data) continue;
            const piece = JSON.parse(data) as {
                choices?: { delta?: { content?: string | null } }[];
                delta?: { text?: string; stop_reason?: string | null };
                error?: { message?: string };
            };
            if (piece.error) throw new Error(piece.error.message ?? 'The answer broke off');
            if (piece.delta?.stop_reason === 'refusal') throw new Error('The model declined to answer');
            const words = piece.choices?.[0]?.delta?.content ?? piece.delta?.text;
            if (words) yield words;
        }
    }
}
