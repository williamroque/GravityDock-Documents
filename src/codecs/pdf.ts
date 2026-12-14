import { PDFParse } from 'pdf-parse';
import type { Block, DocumentWarning, GDDocument, Inline } from '@gravitydock/types';
import { createDocument, inlinesToText } from '../model/document';
import { workerData } from './pdfWorkerData';
import type { DocumentCodec } from './registry';

PDFParse.setWorker(workerData);

const BULLET_ONLY_RE = /^\s*([•●○◦▪▫■□‣⁃*↳▸▹›»]|\-|\–|\—)\s*$/;
const ORDERED_ONLY_RE = /^\s*(?:(\d{1,3})[.)]|\((\d{1,3})\))\s*$/;
const TOP_UNORDERED_RE = /^\s*(?:[•●■□‣⁃*]|[-–—](?=\s))\s+(.+)$/;
const SUB_UNORDERED_RE = /^\s*[↳◦○▪▫▸▹›»]\s*(.+)$/;
const ORDERED_ITEM_RE = /^\s*(?:(\d{1,3})[.)]|\((\d{1,3})\))\s+(.+)$/;
const NUMBERED_HEADING_RE = /^\d+(?:\.\d+)+\.?\s+\S/;
const KEY_VALUE_LINE_RE = /^[\p{L}0-9][\p{L}0-9\s/()\-–—]{1,45}:\s+\S/u;
const LINK_RE = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;

function slugify(text: string): string {
    return text.toLowerCase().replace(/[^\p{L}0-9]+/gu, '-').replace(/^-|-$/g, '') || 'section';
}

function parsePdfInlines(text: string): Inline[] {
    const inlines: Inline[] = [];
    let lastIdx = 0;
    LINK_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = LINK_RE.exec(text)) !== null) {
        if (match.index > lastIdx) {
            inlines.push({ kind: 'text', value: text.slice(lastIdx, match.index) });
        }
        inlines.push({
            kind: 'link',
            url: match[2],
            children: [{ kind: 'text', value: match[1] }]
        });
        lastIdx = match.index + match[0].length;
    }
    if (lastIdx < text.length) {
        inlines.push({ kind: 'text', value: text.slice(lastIdx) });
    }
    return inlines.length > 0 ? inlines : [{ kind: 'text', value: text }];
}

function joinWrappedLines(lines: string[]): string {
    let out = '';
    for (const raw of lines) {
        const part = raw.trim().replace(/\s+/g, ' ');
        if (!part) continue;
        if (!out) {
            out = part;
        } else if (/\p{L}-$/u.test(out) && /^\p{Ll}/u.test(part)) {
            out = out.slice(0, -1) + part;
        } else {
            out += ' ' + part;
        }
    }
    return out;
}

function preprocessPageLines(rawPage: string): string[] {
    const rawLines = rawPage.replace(/\r\n?/g, '\n').split('\n').map(l => l.trimEnd());
    const merged: string[] = [];
    for (let i = 0; i < rawLines.length; i++) {
        const cur = rawLines[i].trim();
        if ((BULLET_ONLY_RE.test(cur) || ORDERED_ONLY_RE.test(cur)) && i + 1 < rawLines.length) {
            let nextIdx = i + 1;
            while (nextIdx < rawLines.length && rawLines[nextIdx].trim() === '') nextIdx++;
            if (nextIdx < rawLines.length) {
                merged.push(`${cur} ${rawLines[nextIdx].trim()}`);
                i = nextIdx;
                continue;
            }
        }
        if (cur.includes('↳')) {
            const parts = cur.split(/\s*(?=↳)/);
            for (const p of parts) {
                if (p.trim()) merged.push(p.trim());
            }
            continue;
        }
        merged.push(rawLines[i]);
    }
    return merged;
}

function collectOutlineTitles(nodes: any[] | undefined, out: Set<string>): void {
    if (!Array.isArray(nodes)) return;
    for (const node of nodes) {
        if (node && typeof node.title === 'string') {
            const norm = node.title.replace(/\s+/g, ' ').trim().toLowerCase();
            if (norm) out.add(norm);
        }
        if (node?.items) collectOutlineTitles(node.items, out);
    }
}

function isHeadingLine(
    trimmed: string,
    prevBlank: boolean,
    nextLine: string | undefined,
    outlineTitles: Set<string>,
    inList: boolean
): number | null {
    if (!trimmed || trimmed.length > 90) return null;
    if (TOP_UNORDERED_RE.test(trimmed) || SUB_UNORDERED_RE.test(trimmed)) return null;
    if (KEY_VALUE_LINE_RE.test(trimmed)) return null;

    const mdMatch = /^(#{1,6})\s+(.+)$/.exec(trimmed);
    if (mdMatch) return mdMatch[1].length;

    const norm = trimmed.replace(/\s+/g, ' ').toLowerCase();
    if (outlineTitles.has(norm)) return 2;

    if (!/\p{L}/u.test(trimmed)) return null;
    if (NUMBERED_HEADING_RE.test(trimmed) && !/[.;,]$/.test(trimmed)) return 2;

    const isAllCaps = trimmed.length >= 3 && /\p{Lu}/u.test(trimmed) && trimmed === trimmed.toUpperCase();
    if (isAllCaps && !/[.,;]$/.test(trimmed)) return 2;

    const nextTrimmed = nextLine?.trim() ?? '';
    if (inList) {
        // Inside a list, only break out for a short title-like heading followed by Key: Value or blank line
        const startsUpper = /^\p{Lu}/u.test(trimmed);
        const endsClean = !/[.,;!?)]$/.test(trimmed);
        if (startsUpper && endsClean && trimmed.length <= 45 && (KEY_VALUE_LINE_RE.test(nextTrimmed) || !nextTrimmed)) {
            return 2;
        }
        return null;
    }

    const nextIsShortOrBlank = !nextTrimmed || nextTrimmed.length <= 90;
    const nextIsBody = nextTrimmed.length > trimmed.length && /\p{Ll}/u.test(nextTrimmed);
    if (prevBlank && (nextIsShortOrBlank || nextIsBody) && !/[.,;!?]$/.test(trimmed) && !ORDERED_ITEM_RE.test(trimmed)) {
        return 2;
    }

    return null;
}

interface ListItemDraft {
    lines: string[];
    subItems: string[][];
}

interface ListDraft {
    ordered: boolean;
    start?: number;
    items: ListItemDraft[];
}

function buildListBlock(draft: ListDraft): Block | null {
    const items = draft.items
        .map(item => {
            const mainText = joinWrappedLines(item.lines);
            const children: Block[] = [];
            if (mainText) {
                children.push({ kind: 'paragraph', children: parsePdfInlines(mainText) });
            }
            if (item.subItems.length > 0) {
                const subListItems = item.subItems
                    .map(sl => joinWrappedLines(sl))
                    .filter(Boolean)
                    .map(t => ({
                        children: [{ kind: 'paragraph', children: parsePdfInlines(t) }] as Block[]
                    }));
                if (subListItems.length > 0) {
                    children.push({ kind: 'list', ordered: false, items: subListItems });
                }
            }
            return { children };
        })
        .filter(item => item.children.length > 0);

    if (items.length === 0) return null;
    return {
        kind: 'list',
        ordered: draft.ordered,
        ...(draft.ordered && draft.start && draft.start !== 1 ? { start: draft.start } : {}),
        items
    };
}

function parseLinesToBlocks(lines: string[], outlineTitles: Set<string>): Block[] {
    const blocks: Block[] = [];
    let paraLines: string[] = [];
    let listState: ListDraft | null = null;
    let prevWasHeading = false;

    const flushPara = (): void => {
        if (paraLines.length === 0) return;
        const text = joinWrappedLines(paraLines);
        paraLines = [];
        if (text) {
            blocks.push({ kind: 'paragraph', children: parsePdfInlines(text) });
        }
    };

    const flushList = (): void => {
        if (!listState) return;
        const block = buildListBlock(listState);
        if (block) blocks.push(block);
        listState = null;
    };

    for (let i = 0; i < lines.length; i++) {
        const trimmed = lines[i].trim();
        const prevBlank = i === 0 || lines[i - 1].trim() === '' || prevWasHeading;

        if (!trimmed) {
            flushPara();
            prevWasHeading = false;
            if (listState) {
                let peek = i + 1;
                while (peek < lines.length && lines[peek].trim() === '') peek++;
                const nextTrimmed = peek < lines.length ? lines[peek].trim() : '';
                const continuesSameList = listState.ordered
                    ? ORDERED_ITEM_RE.test(nextTrimmed)
                    : (TOP_UNORDERED_RE.test(nextTrimmed) || SUB_UNORDERED_RE.test(nextTrimmed));
                if (!continuesSameList) flushList();
            }
            continue;
        }

        const ulMatch = TOP_UNORDERED_RE.exec(trimmed);
        if (ulMatch) {
            flushPara();
            prevWasHeading = false;
            if (listState && listState.ordered) flushList();
            if (!listState) listState = { ordered: false, items: [] };
            listState.items.push({ lines: [ulMatch[1]], subItems: [] });
            continue;
        }

        const subMatch = SUB_UNORDERED_RE.exec(trimmed);
        if (subMatch) {
            flushPara();
            prevWasHeading = false;
            if (listState && listState.items.length > 0) {
                listState.items[listState.items.length - 1].subItems.push([subMatch[1]]);
            } else {
                if (!listState) listState = { ordered: false, items: [] };
                listState.items.push({ lines: [subMatch[1]], subItems: [] });
            }
            continue;
        }

        const olMatch = ORDERED_ITEM_RE.exec(trimmed);
        if (olMatch && !NUMBERED_HEADING_RE.test(trimmed)) {
            flushPara();
            prevWasHeading = false;
            const num = Number(olMatch[1] ?? olMatch[2]);
            if (listState && !listState.ordered) flushList();
            if (!listState) listState = { ordered: true, start: Number.isFinite(num) ? num : 1, items: [] };
            listState.items.push({ lines: [olMatch[3]], subItems: [] });
            continue;
        }

        const headingLevel = isHeadingLine(trimmed, prevBlank, lines[i + 1], outlineTitles, !!listState);
        if (headingLevel !== null) {
            flushPara();
            flushList();
            const headingText = trimmed.replace(/^#{1,6}\s+/, '');
            blocks.push({
                kind: 'heading',
                id: slugify(headingText),
                level: headingLevel,
                children: parsePdfInlines(headingText)
            });
            prevWasHeading = true;
            continue;
        }

        prevWasHeading = false;

        if (KEY_VALUE_LINE_RE.test(trimmed)) {
            flushPara();
            flushList();
            blocks.push({ kind: 'paragraph', children: parsePdfInlines(trimmed) });
            continue;
        }

        if (listState && listState.items.length > 0) {
            const lastItem = listState.items[listState.items.length - 1];
            if (lastItem.subItems.length > 0) {
                lastItem.subItems[lastItem.subItems.length - 1].push(trimmed);
            } else {
                lastItem.lines.push(trimmed);
            }
            continue;
        }

        paraLines.push(trimmed);
    }

    flushPara();
    flushList();
    return blocks;
}

export const pdfCodec: DocumentCodec = {
    id: 'pdf',
    label: 'PDF Document (.pdf)',
    extensions: ['pdf'],
    mimeTypes: ['application/pdf'],
    capabilities: {
        read: true,
        write: false,
        styledWrite: true,
        binary: true,
        preservesAssets: false,
        lossyRead: true
    },
    sniff(head): boolean {
        return head.length >= 4 && head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46;
    },
    async decode(input, options): Promise<GDDocument> {
        if (typeof input === 'string') {
            throw new Error('PDF decoder requires binary bytes.');
        }

        const parser = new PDFParse({ data: input });
        try {
            const textResult = await parser.getText({ parseHyperlinks: true, lineEnforce: true });
            const infoResult = await parser.getInfo().catch(() => null);

            const outlineTitles = new Set<string>();
            collectOutlineTitles(infoResult?.outline, outlineTitles);

            const pageTexts = textResult.pages?.length
                ? textResult.pages.map(p => p.text)
                : (textResult.text ? [textResult.text] : []);

            const allLines: string[] = [];
            for (const pageText of pageTexts) {
                if (allLines.length > 0) allLines.push('');
                allLines.push(...preprocessPageLines(pageText));
            }

            const blocks = parseLinesToBlocks(allLines, outlineTitles);

            const pageCount = Math.max(1, textResult.total || pageTexts.length || 1);
            const rawTitle = typeof infoResult?.info?.Title === 'string' ? infoResult.info.Title.trim() : '';
            const rawAuthor = typeof infoResult?.info?.Author === 'string' ? infoResult.info.Author.trim() : '';

            if (rawTitle && blocks.length > 0 && blocks[0].kind === 'heading') {
                const firstHeading = inlinesToText(blocks[0].children).replace(/\s+/g, ' ').trim().toLowerCase();
                if (firstHeading === rawTitle.replace(/\s+/g, ' ').toLowerCase()) {
                    blocks.shift();
                }
            }

            const warnings: DocumentWarning[] = [
                {
                    codec: 'pdf',
                    message: 'PDF structure is reconstructed via pdf-parse; complex multi-column layouts or scanned pages may require OCR.'
                }
            ];
            if (blocks.length === 0) {
                warnings.push({
                    codec: 'pdf',
                    message: 'No extractable text was found (the PDF may be image-only or scanned).'
                });
            }

            return createDocument({
                meta: {
                    ...(rawTitle ? { title: rawTitle } : {}),
                    ...(rawAuthor ? { authors: [rawAuthor] } : {}),
                    source: { format: 'pdf', pages: pageCount, ...(options.path ? { path: options.path } : {}) },
                    warnings,
                    history: ['read:pdf']
                },
                blocks
            });
        } finally {
            await parser.destroy().catch(() => {});
        }
    }
};
