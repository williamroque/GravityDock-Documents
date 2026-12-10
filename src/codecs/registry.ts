import type { GDDocument } from '@gravitydock/types';
import type { DocumentThemeTokens } from '../themes';

export interface DocumentCodecCapabilities {
    read: boolean;
    write: boolean;
    styledWrite: boolean;
    binary: boolean;
    preservesAssets: boolean;
    lossyRead?: boolean;
}

export interface DocumentDecodeOptions {
    path?: string;
    extractImages?: boolean;
    articleMode?: boolean;
    layoutMode?: 'auto' | 'paragraphs' | 'preserve-pages';
}

export interface DocumentEncodeOptions {
    theme?: DocumentThemeTokens;
    includeToc?: boolean;
    standalone?: boolean;
    embedAssets?: boolean;
    documentClass?: string;
    diffStyle?: 'redline' | 'clean-new' | 'clean-old';
}

export interface DocumentCodec {
    id: string;
    label: string;
    extensions: string[];
    mimeTypes: string[];
    capabilities: DocumentCodecCapabilities;
    sniff(head: Uint8Array, textSample?: string): boolean;
    decode?(input: Uint8Array | string, options: DocumentDecodeOptions): Promise<GDDocument>;
    encode?(doc: GDDocument, options: DocumentEncodeOptions): Promise<Uint8Array | string>;
}

const codecs: DocumentCodec[] = [];

export function registerCodec(codec: DocumentCodec): void {
    const idx = codecs.findIndex(c => c.id === codec.id);
    if (idx >= 0) codecs[idx] = codec;
    else codecs.push(codec);
}

export const listCodecs = (): DocumentCodec[] => [...codecs];

export const getCodec = (id: string): DocumentCodec | undefined => codecs.find(c => c.id === id);

export function extensionOf(path: string): string {
    const lower = path.toLowerCase();
    if (lower.endsWith('.gddoc.json')) return 'gddoc.json';
    const match = /\.([a-z0-9]+)$/i.exec(lower);
    return match ? match[1] : '';
}

export function codecForExtension(path: string): DocumentCodec | undefined {
    const ext = extensionOf(path);
    return ext ? codecs.find(c => c.extensions.includes(ext)) : undefined;
}

export function detectCodec(input: Uint8Array | string, path?: string): DocumentCodec | undefined {
    if (path) {
        const byExt = codecForExtension(path);
        if (byExt) return byExt;
    }
    if (typeof input === 'string') {
        const head = new TextEncoder().encode(input.slice(0, 512));
        return codecs.find(c => c.sniff(head, input.slice(0, 2048)));
    }
    const head = input.subarray(0, 64);
    const textSample = new TextDecoder('utf-8', { fatal: false }).decode(input.subarray(0, 2048));
    return codecs.find(c => c.sniff(head, textSample));
}

export async function decodeDocument(
    input: Uint8Array | string,
    formatOrPath?: string,
    options: DocumentDecodeOptions = {}
): Promise<GDDocument> {
    const explicit = formatOrPath && formatOrPath !== 'auto'
        ? (getCodec(formatOrPath) ?? codecForExtension(`file.${formatOrPath}`))
        : undefined;
    const codec = explicit ?? detectCodec(input, options.path);
    if (!codec || !codec.decode) {
        throw new Error(`No reader codec found for ${formatOrPath || options.path || 'input'}.`);
    }
    const doc = await codec.decode(input, options);
    if (!doc.meta.source) {
        doc.meta.source = { format: codec.id, ...(options.path ? { path: options.path } : {}) };
    }
    return doc;
}

export async function encodeDocument(
    doc: GDDocument,
    format: string,
    options: DocumentEncodeOptions = {}
): Promise<Uint8Array | string> {
    const codec = getCodec(format) ?? codecForExtension(`file.${format}`);
    if (!codec || !codec.encode) {
        throw new Error(`No writer codec found for format '${format}'.`);
    }
    return codec.encode(doc, options);
}
