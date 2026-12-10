import type { GDDocument } from '@gravitydock/types';
import { createDocument, isDocument } from '../model/document';
import type { DocumentCodec } from './registry';

function decodeUtf8(input: Uint8Array | string): string {
    return typeof input === 'string' ? input : new TextDecoder('utf-8').decode(input);
}

export const jsonAstCodec: DocumentCodec = {
    id: 'json',
    label: 'GDDocument JSON AST',
    extensions: ['gddoc.json', 'json'],
    mimeTypes: ['application/json'],
    capabilities: {
        read: true,
        write: true,
        styledWrite: false,
        binary: false,
        preservesAssets: true
    },
    sniff(_head, textSample = ''): boolean {
        const trimmed = textSample.trimStart();
        return trimmed.startsWith('{') && trimmed.includes('"__document"');
    },
    async decode(input, options): Promise<GDDocument> {
        const raw = JSON.parse(decodeUtf8(input));
        if (!isDocument(raw)) {
            throw new Error('JSON file is not a valid GDDocument (__document: 1).');
        }
        const doc = createDocument(raw);
        doc.meta.source = { format: 'json', ...(options.path ? { path: options.path } : {}) };
        return doc;
    },
    async encode(doc): Promise<string> {
        return JSON.stringify(doc, null, 2);
    }
};
