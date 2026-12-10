import type { Block, GDDocument } from '@gravitydock/types';
import { cloneDocument, inlinesToText } from '../model/document';
import { mapBlocks, mapInlines } from './walk';

export function filterBlocks(
    doc: GDDocument,
    mode: 'keep' | 'drop',
    kinds: Set<string>
): GDDocument {
    const out = cloneDocument(doc);
    out.blocks = mapBlocks(out.blocks, block => {
        const matched = kinds.has(block.kind);
        if (mode === 'keep' && !matched) return null;
        if (mode === 'drop' && matched) return null;
        return block;
    });
    out.meta.history.push(`filter(${mode}:${Array.from(kinds).join(',')})`);
    return out;
}

export function transformHeadings(
    doc: GDDocument,
    options: { shift?: number; renumber?: boolean; normalizeHierarchy?: boolean }
): GDDocument {
    const out = cloneDocument(doc);
    const shift = options.shift ?? 0;
    const counters = [0, 0, 0, 0, 0, 0];
    let lastLevel = 0;

    out.blocks = mapBlocks(out.blocks, block => {
        if (block.kind !== 'heading') return block;
        let level = Math.max(1, Math.min(6, block.level + shift)) as 1 | 2 | 3 | 4 | 5 | 6;
        if (options.normalizeHierarchy && lastLevel > 0 && level > lastLevel + 1) {
            level = Math.min(6, lastLevel + 1) as 1 | 2 | 3 | 4 | 5 | 6;
        }
        lastLevel = level;

        let children = block.children;
        if (options.renumber) {
            counters[level - 1]++;
            for (let k = level; k < 6; k++) counters[k] = 0;
            const numPrefix = counters.slice(0, level).filter(n => n > 0).join('.') + '. ';
            const cleanText = inlinesToText(children).replace(/^\d+(?:\.\d+)*\.?\s+/, '');
            children = [{ kind: 'text', value: `${numPrefix}${cleanText}` }];
        }

        return { ...block, level, children };
    });

    out.meta.history.push('transformHeadings');
    return out;
}

export function findAndReplaceInDoc(
    doc: GDDocument,
    find: string,
    replace: string,
    options: { useRegex?: boolean; caseSensitive?: boolean; scope?: 'prose' | 'headings' | 'all' } = {}
): { doc: GDDocument; count: number } {
    const out = cloneDocument(doc);
    if (!find) return { doc: out, count: 0 };

    const flags = options.caseSensitive ? 'g' : 'gi';
    const re = options.useRegex ? new RegExp(find, flags) : new RegExp(find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags);
    const scope = options.scope ?? 'prose';
    let count = 0;

    const replaceText = (val: string): string =>
        val.replace(re, () => {
            count++;
            return replace;
        });

    out.blocks = mapBlocks(out.blocks, block => {
        if (block.kind === 'heading' && (scope === 'headings' || scope === 'all' || scope === 'prose')) {
            return {
                ...block,
                children: mapInlines(block.children, n => (n.kind === 'text' ? { ...n, value: replaceText(n.value) } : n))
            };
        }
        if (block.kind === 'paragraph' && (scope === 'prose' || scope === 'all')) {
            return {
                ...block,
                children: mapInlines(block.children, n => (n.kind === 'text' ? { ...n, value: replaceText(n.value) } : n))
            };
        }
        if (block.kind === 'code' && scope === 'all') {
            return { ...block, value: replaceText(block.value) };
        }
        return block;
    });

    out.meta.history.push(`replace(${count})`);
    return { doc: out, count };
}

export function cleanDocument(
    doc: GDDocument,
    options: { dropEmptyParagraphs?: boolean; stripRaw?: boolean; normalizeQuotes?: boolean } = {}
): GDDocument {
    const out = cloneDocument(doc);
    out.blocks = mapBlocks(out.blocks, block => {
        if (options.stripRaw && block.kind === 'raw') return null;
        if (options.dropEmptyParagraphs !== false && block.kind === 'paragraph' && !inlinesToText(block.children).trim()) {
            return null;
        }
        if (options.normalizeQuotes && (block.kind === 'paragraph' || block.kind === 'heading')) {
            return {
                ...block,
                children: mapInlines(block.children, n => {
                    if (n.kind !== 'text') return n;
                    return {
                        ...n,
                        value: n.value
                            .replace(/[\u2018\u2019]/g, '\'')
                            .replace(/[\u201C\u201D]/g, '"')
                            .replace(/\u00A0/g, ' ')
                    };
                })
            };
        }
        return block;
    });
    out.meta.history.push('clean');
    return out;
}
