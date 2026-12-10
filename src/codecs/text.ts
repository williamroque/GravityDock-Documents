import type { Block, GDDocument } from '@gravitydock/types';
import { blockToText, createDocument } from '../model/document';
import type { DocumentCodec } from './registry';

function decodeUtf8(input: Uint8Array | string): string {
    return typeof input === 'string' ? input : new TextDecoder('utf-8').decode(input);
}

export const textCodec: DocumentCodec = {
    id: 'txt',
    label: 'Plain Text',
    extensions: ['txt', 'text'],
    mimeTypes: ['text/plain'],
    capabilities: {
        read: true,
        write: true,
        styledWrite: false,
        binary: false,
        preservesAssets: false
    },
    sniff(): boolean {
        return false;
    },
    async decode(input, options): Promise<GDDocument> {
        const text = decodeUtf8(input).replace(/\r\n/g, '\n');
        const paragraphs = text.split(/\n{2,}/).map(p => p.trim()).filter(Boolean);
        const blocks: Block[] = paragraphs.map(p => ({
            kind: 'paragraph',
            children: [{ kind: 'text', value: p }]
        }));
        return createDocument({
            meta: {
                source: { format: 'txt', ...(options.path ? { path: options.path } : {}) },
                warnings: [],
                history: ['read:txt']
            },
            blocks
        });
    },
    async encode(doc): Promise<string> {
        const parts: string[] = [];
        if (doc.meta.title) {
            parts.push(doc.meta.title);
            parts.push('='.repeat(Math.min(60, doc.meta.title.length)));
        }
        for (const block of doc.blocks) {
            const txt = blockToText(block).trim();
            if (txt) parts.push(txt);
        }
        return parts.join('\n\n');
    }
};
