import type { Block, GDDocument } from '@gravitydock/types';
import { cloneDocument, createDocument, extractOutline, inlinesToText } from '../model/document';
import { mapBlocks, mapInlines } from './walk';

function remapDocAssets(doc: GDDocument, prefix: string): GDDocument {
    const cloned = cloneDocument(doc);
    const idMap = new Map<string, string>();
    const nextAssets: GDDocument['assets'] = {};

    for (const [oldId, asset] of Object.entries(cloned.assets)) {
        const newId = `${prefix}_${oldId}`;
        idMap.set(oldId, newId);
        nextAssets[newId] = { ...asset, id: newId };
    }
    cloned.assets = nextAssets;

    cloned.blocks = mapBlocks(cloned.blocks, block => {
        if (block.kind === 'figure' && block.assetId && idMap.has(block.assetId)) {
            return { ...block, assetId: idMap.get(block.assetId) };
        }
        if ('children' in block && Array.isArray(block.children)) {
            if (block.kind === 'heading' || block.kind === 'paragraph') {
                return {
                    ...block,
                    children: mapInlines(block.children, inline =>
                        inline.kind === 'image' && inline.assetId && idMap.has(inline.assetId)
                            ? { ...inline, assetId: idMap.get(inline.assetId) }
                            : inline
                    )
                };
            }
        }
        return block;
    });

    return cloned;
}

export interface MergeOptions {
    separator?: 'none' | 'hr' | 'pageBreak';
    shiftHeadings?: number;
    includeToc?: boolean;
    title?: string;
}

export function mergeDocuments(docs: GDDocument[], options: MergeOptions = {}): GDDocument {
    if (docs.length === 0) return createDocument();

    const separator = options.separator ?? 'none';
    const shift = options.shiftHeadings ?? 0;
    const allBlocks: Block[] = [];
    const allAssets: GDDocument['assets'] = {};
    const allFootnotes: GDDocument['footnotes'] = {};

    docs.forEach((rawDoc, idx) => {
        const doc = remapDocAssets(rawDoc, `m${idx}`);
        Object.assign(allAssets, doc.assets);
        for (const [fnId, fnBlocks] of Object.entries(doc.footnotes)) {
            allFootnotes[`m${idx}_${fnId}`] = fnBlocks;
        }
        if (idx > 0 && separator !== 'none') {
            allBlocks.push({ kind: separator === 'pageBreak' ? 'pageBreak' : 'thematicBreak' });
        }
        const shifted = shift !== 0
            ? mapBlocks(doc.blocks, b => {
                if (b.kind !== 'heading') return b;
                const level = Math.max(1, Math.min(6, b.level + shift)) as 1 | 2 | 3 | 4 | 5 | 6;
                return { ...b, level };
            })
            : doc.blocks;
        allBlocks.push(...shifted);
    });

    const merged = createDocument({
        meta: {
            title: options.title || docs[0].meta.title,
            authors: docs[0].meta.authors,
            warnings: docs.flatMap(d => d.meta.warnings),
            history: [...docs[0].meta.history, `merge(${docs.length})`]
        },
        blocks: allBlocks,
        assets: allAssets,
        footnotes: allFootnotes
    });

    if (options.includeToc) {
        return insertToc(merged, { maxDepth: 3, position: 'top' });
    }
    return merged;
}

export function splitDocument(
    doc: GDDocument,
    by: 'h1' | 'h2' | 'h3' | 'pageBreak' | 'thematicBreak' = 'h1'
): GDDocument[] {
    const chunks: Block[][] = [];
    let current: Block[] = [];

    const isSplitPoint = (b: Block): boolean => {
        if (by === 'pageBreak') return b.kind === 'pageBreak';
        if (by === 'thematicBreak') return b.kind === 'thematicBreak';
        const targetLevel = by === 'h1' ? 1 : by === 'h2' ? 2 : 3;
        return b.kind === 'heading' && b.level <= targetLevel;
    };

    for (const block of doc.blocks) {
        if (isSplitPoint(block)) {
            if (current.length > 0) chunks.push(current);
            current = (by === 'pageBreak' || by === 'thematicBreak') ? [] : [block];
        } else {
            current.push(block);
        }
    }
    if (current.length > 0) chunks.push(current);

    return chunks.map((blocks, idx) => {
        const firstHeading = blocks.find(b => b.kind === 'heading');
        const sectionTitle = firstHeading && firstHeading.kind === 'heading'
            ? inlinesToText(firstHeading.children)
            : `${doc.meta.title || 'Section'} ${idx + 1}`;
        return createDocument({
            meta: {
                ...doc.meta,
                title: sectionTitle,
                history: [...doc.meta.history, `split(${by}:${idx + 1})`]
            },
            blocks,
            assets: doc.assets,
            footnotes: doc.footnotes
        });
    });
}

export function insertIntoDocument(
    base: GDDocument,
    addition: GDDocument,
    position: 'start' | 'end' | 'before-heading' | 'after-heading' = 'end',
    headingPattern?: string
): GDDocument {
    const out = cloneDocument(base);
    const remapped = remapDocAssets(addition, `ins_${Date.now().toString(36)}`);
    Object.assign(out.assets, remapped.assets);
    Object.assign(out.footnotes, remapped.footnotes);

    let idx = position === 'start' ? 0 : out.blocks.length;
    if ((position === 'before-heading' || position === 'after-heading') && headingPattern) {
        const re = new RegExp(headingPattern, 'i');
        const found = out.blocks.findIndex(b => b.kind === 'heading' && re.test(inlinesToText(b.children)));
        if (found >= 0) {
            idx = position === 'before-heading' ? found : found + 1;
        }
    }

    out.blocks.splice(idx, 0, ...remapped.blocks);
    out.meta.history.push(`insert(${position})`);
    return out;
}

export function insertToc(doc: GDDocument, options: { maxDepth?: number; position?: 'top' | 'after-first-h1' } = {}): GDDocument {
    const out = cloneDocument(doc);
    const maxDepth = options.maxDepth ?? 3;
    const outline = extractOutline(out).filter(o => o.level <= maxDepth);
    if (outline.length === 0) return out;

    const tocList: Block = {
        kind: 'list',
        ordered: false,
        items: outline.map(o => ({
            children: [
                {
                    kind: 'paragraph',
                    children: [{ kind: 'link', url: `#${o.id}`, children: [{ kind: 'text', value: `${'  '.repeat(o.level - 1)}${o.title}` }] }]
                }
            ]
        }))
    };

    const tocHeading: Block = {
        kind: 'heading',
        id: 'table-of-contents',
        level: 2,
        children: [{ kind: 'text', value: 'Table of Contents' }]
    };

    let insertIdx = 0;
    if (options.position === 'after-first-h1') {
        const h1Idx = out.blocks.findIndex(b => b.kind === 'heading' && b.level === 1);
        if (h1Idx >= 0) insertIdx = h1Idx + 1;
    }
    out.blocks.splice(insertIdx, 0, tocHeading, tocList);
    out.meta.history.push('toc');
    return out;
}
