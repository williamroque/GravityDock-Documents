import type { Block, DocumentAsset, GDDocument } from '@gravitydock/types';
import { createDocument } from '../model/document';
import { markdownCodec, parseMarkdownBlocks } from './markdown';
import type { DocumentCodec } from './registry';

function decodeUtf8(input: Uint8Array | string): string {
    return typeof input === 'string' ? input : new TextDecoder('utf-8').decode(input);
}

export const ipynbCodec: DocumentCodec = {
    id: 'ipynb',
    label: 'Jupyter Notebook (.ipynb)',
    extensions: ['ipynb'],
    mimeTypes: ['application/x-ipynb+json'],
    capabilities: {
        read: true,
        write: true,
        styledWrite: false,
        binary: false,
        preservesAssets: true
    },
    sniff(_head, textSample = ''): boolean {
        const t = textSample.trimStart();
        return t.startsWith('{') && t.includes('"nbformat"') && t.includes('"cells"');
    },
    async decode(input, options): Promise<GDDocument> {
        const nb = JSON.parse(decodeUtf8(input));
        const cells = Array.isArray(nb?.cells) ? nb.cells : [];
        const lang = nb?.metadata?.kernelspec?.language || 'python';
        const blocks: Block[] = [];
        const footnotes: Record<string, Block[]> = {};
        const assets: Record<string, DocumentAsset> = {};
        let assetSeq = 0;

        for (const cell of cells) {
            const src = Array.isArray(cell.source) ? cell.source.join('') : String(cell.source || '');
            if (cell.cell_type === 'markdown') {
                blocks.push(...parseMarkdownBlocks(src, footnotes));
            } else if (cell.cell_type === 'code') {
                if (src.trim()) {
                    blocks.push({ kind: 'code', language: lang, value: src });
                }
                const outputs = Array.isArray(cell.outputs) ? cell.outputs : [];
                for (const out of outputs) {
                    const data = out.data || {};
                    if (data['image/png']) {
                        const id = `nb_img_${++assetSeq}`;
                        const b64 = Array.isArray(data['image/png']) ? data['image/png'].join('') : String(data['image/png']);
                        assets[id] = { id, mimeType: 'image/png', data: b64.replace(/\s+/g, '') };
                        blocks.push({ kind: 'figure', assetId: id });
                    } else if (out.text || data['text/plain']) {
                        const txt = Array.isArray(out.text || data['text/plain'])
                            ? (out.text || data['text/plain']).join('')
                            : String(out.text || data['text/plain']);
                        if (txt.trim()) blocks.push({ kind: 'code', value: txt.replace(/\n$/, '') });
                    }
                }
            }
        }

        return createDocument({
            meta: {
                source: { format: 'ipynb', ...(options.path ? { path: options.path } : {}) },
                warnings: [],
                history: ['read:ipynb']
            },
            blocks,
            footnotes,
            assets
        });
    },
    async encode(doc): Promise<string> {
        const cells: Array<Record<string, unknown>> = [];
        for (const block of doc.blocks) {
            if (block.kind === 'code') {
                cells.push({
                    cell_type: 'code',
                    execution_count: null,
                    metadata: {},
                    outputs: [],
                    source: block.value.split('\n').map((l, i, arr) => (i < arr.length - 1 ? `${l}\n` : l))
                });
            } else {
                const subDoc = createDocument({ blocks: [block], assets: doc.assets, footnotes: doc.footnotes });
                const md = await markdownCodec.encode!(subDoc, { standalone: false });
                const mdStr = typeof md === 'string' ? md : '';
                if (mdStr.trim()) {
                    cells.push({
                        cell_type: 'markdown',
                        metadata: {},
                        source: mdStr.split('\n').map((l, i, arr) => (i < arr.length - 1 ? `${l}\n` : l))
                    });
                }
            }
        }
        return JSON.stringify({
            nbformat: 4,
            nbformat_minor: 5,
            metadata: { kernelspec: { display_name: 'Python 3', language: 'python', name: 'python3' } },
            cells
        }, null, 2);
    }
};
