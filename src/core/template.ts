import type { Block, GDDocument, Inline } from '@gravitydock/types';
import { cloneDocument, isDocument } from '../model/document';
import { dataframeToDocument } from './extract';
import { mapBlocks, mapInlines } from './walk';

export function fillTemplate(doc: GDDocument, values: Record<string, unknown>): GDDocument {
    const out = cloneDocument(doc);
    let assetSeq = 0;

    const replaceTextPlaceholders = (text: string): string =>
        text.replace(/\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g, (match, key) => {
            if (!(key in values)) return match;
            const v = values[key];
            if (v === null || v === undefined) return '';
            if (typeof v === 'object') return match;
            return String(v);
        });

    const expandBlockSlot = (block: Block): Block | Block[] => {
        if (block.kind === 'paragraph' && block.children.length === 1 && block.children[0].kind === 'text') {
            const m = /^\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}$/.exec(block.children[0].value.trim());
            if (m && m[1] in values) {
                const val = values[m[1]];
                if (isDocument(val)) {
                    for (const [k, asset] of Object.entries(val.assets)) {
                        out.assets[`tpl_${++assetSeq}_${k}`] = asset;
                    }
                    return val.blocks;
                }
                if (val && typeof val === 'object' && '__arqueroData' in val) {
                    return dataframeToDocument(val as { __arqueroData: Record<string, unknown>[] }).blocks;
                }
            }
        }
        return block;
    };

    out.blocks = mapBlocks(out.blocks, block => {
        const expanded = expandBlockSlot(block);
        if (Array.isArray(expanded)) return expanded;

        if (expanded.kind === 'paragraph' || expanded.kind === 'heading') {
            return {
                ...expanded,
                children: mapInlines(expanded.children, (node): Inline =>
                    node.kind === 'text' ? { ...node, value: replaceTextPlaceholders(node.value) } : node
                )
            };
        }
        return expanded;
    });

    if (out.meta.title) out.meta.title = replaceTextPlaceholders(out.meta.title);
    out.meta.history.push('template');
    return out;
}
