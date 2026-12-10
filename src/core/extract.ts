import type { Block, GDDocument, Inline, TableCell, TableRow, TRImage } from '@gravitydock/types';
import { blockToText, cloneDocument, createDocument, inlinesToText } from '../model/document';
import { splitDocument } from './merge';

export interface DataframeValue {
    __arqueroData: Record<string, unknown>[];
}

export function extractSections(
    doc: GDDocument,
    pattern?: string,
    maxLevel: 1 | 2 | 3 = 2
): GDDocument[] {
    const sections = splitDocument(doc, maxLevel === 1 ? 'h1' : maxLevel === 2 ? 'h2' : 'h3');
    if (!pattern?.trim()) return sections;
    const re = new RegExp(pattern, 'i');
    return sections.filter(s => re.test(s.meta.title || ''));
}

function parseCellScalar(raw: string): unknown {
    const t = raw.trim();
    if (t === '') return '';
    if (t === 'true') return true;
    if (t === 'false') return false;
    if (/^-?\d+(?:\.\d+)?$/.test(t)) {
        const n = Number(t);
        if (Number.isFinite(n)) return n;
    }
    return t;
}

export function extractTables(doc: GDDocument, coerceNumbers = true): DataframeValue[] {
    const tables: DataframeValue[] = [];

    const walk = (blocks: Block[]) => {
        for (const block of blocks) {
            if (block.kind === 'table') {
                const headerCells = block.headers[0]?.cells || [];
                const colCount = Math.max(
                    headerCells.length,
                    ...block.rows.map(r => r.cells.length),
                    0
                );
                if (colCount === 0) continue;
                const colNames = Array.from({ length: colCount }, (_, i) => {
                    const label = headerCells[i] ? headerCells[i].children.map(blockToText).join(' ').trim() : '';
                    return label || `col_${i + 1}`;
                });

                const rows = block.rows.map(r => {
                    const obj: Record<string, unknown> = {};
                    colNames.forEach((name, idx) => {
                        const cell = r.cells[idx];
                        const raw = cell ? cell.children.map(blockToText).join(' ').trim() : '';
                        obj[name] = coerceNumbers ? parseCellScalar(raw) : raw;
                    });
                    return obj;
                });
                tables.push({ __arqueroData: rows });
            } else if (block.kind === 'blockquote' || block.kind === 'callout') {
                walk(block.children);
            } else if (block.kind === 'list') {
                block.items.forEach(it => walk(it.children));
            }
        }
    };

    walk(doc.blocks);
    return tables;
}

export function extractStructuredItems(
    doc: GDDocument,
    kind: 'links' | 'code' | 'citations' | 'math' | 'footnotes'
): DataframeValue {
    const rows: Record<string, unknown>[] = [];
    let currentSection = '';

    const walkInlines = (inlines: Inline[]) => {
        for (const n of inlines) {
            if (kind === 'links' && n.kind === 'link') {
                rows.push({ section: currentSection, text: inlinesToText(n.children), url: n.url, title: n.title || '' });
            } else if (kind === 'citations' && n.kind === 'citation') {
                rows.push({ section: currentSection, keys: n.keys.join(', ') });
            } else if (kind === 'math' && n.kind === 'math') {
                rows.push({ section: currentSection, display: 'inline', latex: n.value });
            }
            if ('children' in n && Array.isArray(n.children)) walkInlines(n.children);
        }
    };

    const walkBlocks = (blocks: Block[]) => {
        for (const b of blocks) {
            if (b.kind === 'heading') {
                currentSection = inlinesToText(b.children);
                walkInlines(b.children);
            } else if (b.kind === 'paragraph') {
                walkInlines(b.children);
            } else if (b.kind === 'code' && kind === 'code') {
                rows.push({ section: currentSection, language: b.language || '', code: b.value });
            } else if (b.kind === 'math' && kind === 'math') {
                rows.push({ section: currentSection, display: 'block', latex: b.value });
            } else if (b.kind === 'blockquote' || b.kind === 'callout') {
                walkBlocks(b.children);
            } else if (b.kind === 'list') {
                b.items.forEach(it => walkBlocks(it.children));
            }
        }
    };

    if (kind === 'footnotes') {
        for (const [id, fnBlocks] of Object.entries(doc.footnotes)) {
            rows.push({ id, text: fnBlocks.map(blockToText).join('\n') });
        }
    } else {
        walkBlocks(doc.blocks);
    }

    return { __arqueroData: rows };
}

export function sliceTextChunks(doc: GDDocument): { chunks: string[]; meta: DataframeValue } {
    const chunks: string[] = [];
    const metaRows: Record<string, unknown>[] = [];

    doc.blocks.forEach((block, blockIndex) => {
        if (block.kind === 'paragraph' || block.kind === 'heading') {
            const text = inlinesToText(block.children);
            if (text.trim()) {
                chunks.push(text);
                metaRows.push({ chunkIndex: chunks.length - 1, blockIndex, kind: block.kind });
            }
        }
    });

    return { chunks, meta: { __arqueroData: metaRows } };
}

export function applyTextChunks(doc: GDDocument, chunks: string[]): GDDocument {
    const out = cloneDocument(doc);
    let cursor = 0;

    out.blocks = out.blocks.map(block => {
        if (block.kind === 'paragraph' || block.kind === 'heading') {
            const existing = inlinesToText(block.children);
            if (existing.trim() && cursor < chunks.length) {
                const nextText = String(chunks[cursor++] ?? '');
                return { ...block, children: [{ kind: 'text', value: nextText }] };
            }
        }
        return block;
    });

    out.meta.history.push(`applyChunks(${cursor})`);
    return out;
}

export function dataframeToDocument(
    df: DataframeValue,
    options: { caption?: string; maxRows?: number } = {}
): GDDocument {
    const rows = Array.isArray(df?.__arqueroData) ? df.__arqueroData : [];
    const limited = options.maxRows && options.maxRows > 0 ? rows.slice(0, options.maxRows) : rows;
    const cols = limited.length > 0 ? Object.keys(limited[0]) : [];

    const makeCell = (val: unknown): TableCell => ({
        children: [{ kind: 'paragraph', children: [{ kind: 'text', value: val === null || val === undefined ? '' : String(val) }] }]
    });

    const headers: TableRow[] = cols.length > 0 ? [{ cells: cols.map(c => makeCell(c)) }] : [];
    const bodyRows: TableRow[] = limited.map(r => ({
        cells: cols.map(c => makeCell(r[c]))
    }));

    const blocks: Block[] = cols.length > 0
        ? [{
            kind: 'table',
            ...(options.caption ? { caption: [{ kind: 'text', value: options.caption }] } : {}),
            headers,
            rows: bodyRows
        }]
        : [];

    return createDocument({
        meta: { warnings: [], history: ['fromDataframe'] },
        blocks
    });
}

export function imageToDocument(image: TRImage, caption?: string): GDDocument {
    const { width, height, channels, data } = image;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable for image encoding.');

    const imgData = ctx.createImageData(width, height);
    const out = imgData.data;
    const n = width * height;
    for (let i = 0; i < n; i++) {
        const o = i * 4;
        if (channels === 1) {
            const v = Math.max(0, Math.min(255, Number(data[i]) || 0));
            out[o] = v; out[o + 1] = v; out[o + 2] = v; out[o + 3] = 255;
        } else if (channels === 2) {
            const v = Math.max(0, Math.min(255, Number(data[i * 2]) || 0));
            const a = Math.max(0, Math.min(255, Number(data[i * 2 + 1]) || 255));
            out[o] = v; out[o + 1] = v; out[o + 2] = v; out[o + 3] = a;
        } else if (channels === 3) {
            out[o] = Math.max(0, Math.min(255, Number(data[i * 3]) || 0));
            out[o + 1] = Math.max(0, Math.min(255, Number(data[i * 3 + 1]) || 0));
            out[o + 2] = Math.max(0, Math.min(255, Number(data[i * 3 + 2]) || 0));
            out[o + 3] = 255;
        } else {
            out[o] = Math.max(0, Math.min(255, Number(data[i * 4]) || 0));
            out[o + 1] = Math.max(0, Math.min(255, Number(data[i * 4 + 1]) || 0));
            out[o + 2] = Math.max(0, Math.min(255, Number(data[i * 4 + 2]) || 0));
            out[o + 3] = Math.max(0, Math.min(255, Number(data[i * 4 + 3]) || 255));
        }
    }
    ctx.putImageData(imgData, 0, 0);
    const dataUrl = canvas.toDataURL('image/png');
    const b64 = dataUrl.split(',')[1] || '';

    const assetId = 'img_1';
    return createDocument({
        meta: { warnings: [], history: ['fromImage'] },
        assets: {
            [assetId]: {
                id: assetId,
                mimeType: 'image/png',
                data: b64,
                width,
                height,
                ...(caption ? { alt: caption } : {})
            }
        },
        blocks: [
            {
                kind: 'figure',
                assetId,
                ...(caption ? { alt: caption, caption: [{ kind: 'text', value: caption }] } : {})
            }
        ]
    });
}

export function queryRenderToDocument(payload: any): GDDocument {
    const data = payload?.content?.data ?? payload?.data;
    const columns: Array<any> = Array.isArray(data?.columns) ? data.columns : [];
    const rows: Array<Record<string, unknown>> = Array.isArray(data?.rows) ? data.rows : [];

    if (columns.length === 0 || rows.length === 0) {
        return createDocument({ meta: { warnings: [], history: ['fromQueryRender'] }, blocks: [] });
    }

    const keys = columns.map(c => (typeof c === 'string' ? c : c.key || c.name || c.label || 'col'));
    const labels = columns.map(c => (typeof c === 'string' ? c : c.label || c.name || c.key || 'col'));

    const normalized = rows.map(r => {
        const obj: Record<string, unknown> = {};
        keys.forEach((k, i) => {
            obj[labels[i]] = r[k];
        });
        return obj;
    });

    return dataframeToDocument({ __arqueroData: normalized });
}
