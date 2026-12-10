import type {
    Block,
    DocumentMeta,
    DocumentRef,
    GDDocument,
    Inline
} from '@gravitydock/types';

export function isDocument(val: unknown): val is GDDocument {
    return !!val && typeof val === 'object' && (val as GDDocument).__document === 1 && Array.isArray((val as GDDocument).blocks);
}

export function isDocumentRef(val: unknown): val is DocumentRef {
    return !!val && typeof val === 'object' && (val as DocumentRef).__documentRef === 1 && typeof (val as DocumentRef).id === 'string';
}

export function createDocument(partial: Partial<GDDocument> & { meta?: Partial<DocumentMeta> } = {}): GDDocument {
    const meta: DocumentMeta = {
        warnings: [],
        history: [],
        ...partial.meta
    };
    return {
        __document: 1,
        meta,
        blocks: partial.blocks ? [...partial.blocks] : [],
        footnotes: partial.footnotes ? { ...partial.footnotes } : {},
        assets: partial.assets ? { ...partial.assets } : {},
        ...(partial.bibliography ? { bibliography: { ...partial.bibliography } } : {}),
        ...(partial.diffSummary ? { diffSummary: { ...partial.diffSummary } } : {})
    };
}

export function cloneDocument(doc: GDDocument): GDDocument {
    return JSON.parse(JSON.stringify(doc)) as GDDocument;
}

export function inlinesToText(inlines: Inline[]): string {
    let out = '';
    for (const node of inlines) {
        switch (node.kind) {
            case 'text':
            case 'code':
            case 'math':
                out += node.value;
                break;
            case 'strong':
            case 'emphasis':
            case 'strikethrough':
            case 'underline':
            case 'superscript':
            case 'subscript':
            case 'link':
                out += inlinesToText(node.children);
                break;
            case 'image':
                out += node.alt || '';
                break;
            case 'footnoteRef':
                out += `[^${node.id}]`;
                break;
            case 'citation':
                out += `[${node.keys.join('; ')}]`;
                break;
            case 'hardBreak':
                out += '\n';
                break;
            case 'raw':
                break;
        }
    }
    return out;
}

export function blockToText(block: Block): string {
    switch (block.kind) {
        case 'heading':
        case 'paragraph':
            return inlinesToText(block.children);
        case 'list':
            return block.items.map(item => item.children.map(blockToText).join('\n')).join('\n');
        case 'table': {
            const rows = [...block.headers, ...block.rows];
            return rows
                .map(r => r.cells.map(c => c.children.map(blockToText).join(' ')).join('\t'))
                .join('\n');
        }
        case 'code':
        case 'math':
            return block.value;
        case 'blockquote':
        case 'callout':
            return block.children.map(blockToText).join('\n');
        case 'figure':
            return block.caption ? inlinesToText(block.caption) : (block.alt || '');
        case 'definitionList':
            return block.items
                .map(it => `${inlinesToText(it.term)}\n${it.definitions.map(d => d.map(blockToText).join('\n')).join('\n')}`)
                .join('\n');
        case 'thematicBreak':
        case 'pageBreak':
        case 'raw':
            return '';
    }
}

export function extractOutline(doc: GDDocument): Array<{ id: string; level: number; title: string; blockIndex: number }> {
    const outline: Array<{ id: string; level: number; title: string; blockIndex: number }> = [];
    const seenIds = new Map<string, number>();

    doc.blocks.forEach((block, blockIndex) => {
        if (block.kind !== 'heading') return;
        const title = inlinesToText(block.children).trim();
        const baseId = block.id || slugify(title) || `section-${blockIndex + 1}`;
        const count = seenIds.get(baseId) ?? 0;
        seenIds.set(baseId, count + 1);
        const id = count === 0 ? baseId : `${baseId}-${count + 1}`;
        outline.push({ id, level: block.level, title, blockIndex });
    });

    return outline;
}

export function slugify(text: string): string {
    return text
        .toLowerCase()
        .replace(/[^\w\s-]/g, '')
        .trim()
        .replace(/[\s_-]+/g, '-');
}

export interface DocumentStats {
    blockCount: number;
    wordCount: number;
    charCount: number;
    headingCount: number;
    tableCount: number;
    figureCount: number;
    codeBlockCount: number;
    footnoteCount: number;
    assetCount: number;
    estimatedPages: number;
    readingTimeMinutes: number;
}

export function computeDocumentStats(doc: GDDocument): DocumentStats {
    let wordCount = 0;
    let charCount = 0;
    let headingCount = 0;
    let tableCount = 0;
    let figureCount = 0;
    let codeBlockCount = 0;

    for (const block of doc.blocks) {
        if (block.kind === 'heading') headingCount++;
        else if (block.kind === 'table') tableCount++;
        else if (block.kind === 'figure') figureCount++;
        else if (block.kind === 'code') codeBlockCount++;

        const txt = blockToText(block);
        charCount += txt.length;
        const trimmed = txt.trim();
        if (trimmed) {
            wordCount += trimmed.split(/\s+/).length;
        }
    }

    const footnoteCount = Object.keys(doc.footnotes).length;
    const assetCount = Object.keys(doc.assets).length;
    const estimatedPages = Math.max(1, Math.ceil((wordCount + tableCount * 80 + figureCount * 120) / 380));
    const readingTimeMinutes = Math.max(1, Math.ceil(wordCount / 225));

    return {
        blockCount: doc.blocks.length,
        wordCount,
        charCount,
        headingCount,
        tableCount,
        figureCount,
        codeBlockCount,
        footnoteCount,
        assetCount,
        estimatedPages,
        readingTimeMinutes
    };
}
