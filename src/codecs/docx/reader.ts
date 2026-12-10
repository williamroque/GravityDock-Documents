import { unzipSync } from 'fflate';
import type {
    Block,
    DocumentAsset,
    GDDocument,
    Inline,
    ListItem,
    TableCell,
    TableRow
} from '@gravitydock/types';
import { createDocument, inlinesToText, slugify } from '../../model/document';
import type { DocumentDecodeOptions } from '../registry';

function bytesToBase64(bytes: Uint8Array): string {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
        bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
}

function mimeFromExt(path: string): string {
    const ext = path.split('.').pop()?.toLowerCase() || '';
    if (ext === 'png') return 'image/png';
    if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
    if (ext === 'gif') return 'image/gif';
    if (ext === 'webp') return 'image/webp';
    if (ext === 'svg') return 'image/svg+xml';
    return 'application/octet-stream';
}

function localName(el: Element): string {
    return el.localName || el.tagName.split(':').pop() || el.tagName;
}

function childByLocal(el: Element, name: string): Element | undefined {
    for (let i = 0; i < el.children.length; i++) {
        if (localName(el.children[i]) === name) return el.children[i];
    }
    return undefined;
}

function childrenByLocal(el: Element, name: string): Element[] {
    const out: Element[] = [];
    for (let i = 0; i < el.children.length; i++) {
        if (localName(el.children[i]) === name) out.push(el.children[i]);
    }
    return out;
}

function attrVal(el: Element, name: string): string | undefined {
    return el.getAttribute(`w:${name}`) ?? el.getAttribute(name) ?? undefined;
}

export async function decodeDocx(bytes: Uint8Array, options: DocumentDecodeOptions): Promise<GDDocument> {
    const files = unzipSync(bytes);
    const dec = new TextDecoder('utf-8');
    const parser = new DOMParser();

    const docBytes = files['word/document.xml'];
    if (!docBytes) {
        throw new Error('Invalid DOCX: missing word/document.xml');
    }

    const relsMap = new Map<string, { type: string; target: string }>();
    const relsBytes = files['word/_rels/document.xml.rels'];
    if (relsBytes) {
        const relsDoc = parser.parseFromString(dec.decode(relsBytes), 'application/xml');
        const rels = relsDoc.getElementsByTagName('Relationship');
        for (let i = 0; i < rels.length; i++) {
            const r = rels[i];
            const id = r.getAttribute('Id');
            const target = r.getAttribute('Target');
            const type = r.getAttribute('Type') || '';
            if (id && target) relsMap.set(id, { type, target });
        }
    }

    const assets: Record<string, DocumentAsset> = {};
    let assetSeq = 0;
    const relToAssetId = new Map<string, string>();
    if (options.extractImages !== false) {
        for (const [rId, info] of relsMap.entries()) {
            if (!info.type.includes('/image')) continue;
            const fullPath = info.target.startsWith('word/') ? info.target : `word/${info.target.replace(/^\//, '')}`;
            const mediaBytes = files[fullPath];
            if (!mediaBytes) continue;
            const assetId = `asset_${++assetSeq}`;
            const mimeType = mimeFromExt(fullPath);
            assets[assetId] = {
                id: assetId,
                mimeType,
                data: mimeType === 'image/svg+xml' ? dec.decode(mediaBytes) : bytesToBase64(mediaBytes),
                filename: fullPath.split('/').pop()
            };
            relToAssetId.set(rId, assetId);
        }
    }

    const numberingTypes = new Map<string, Map<number, boolean>>();
    const numBytes = files['word/numbering.xml'];
    if (numBytes) {
        const numDoc = parser.parseFromString(dec.decode(numBytes), 'application/xml');
        const abstractLevels = new Map<string, Map<number, boolean>>();
        const absList = numDoc.getElementsByTagName('w:abstractNum');
        for (let i = 0; i < absList.length; i++) {
            const absId = attrVal(absList[i], 'abstractNumId');
            if (!absId) continue;
            const lvlMap = new Map<number, boolean>();
            for (const lvl of childrenByLocal(absList[i], 'lvl')) {
                const ilvl = Number(attrVal(lvl, 'ilvl') ?? 0);
                const numFmt = childByLocal(lvl, 'numFmt');
                const fmtVal = numFmt ? attrVal(numFmt, 'val') : undefined;
                lvlMap.set(ilvl, fmtVal !== 'bullet' && fmtVal !== 'none');
            }
            abstractLevels.set(absId, lvlMap);
        }
        const numList = numDoc.getElementsByTagName('w:num');
        for (let i = 0; i < numList.length; i++) {
            const numId = attrVal(numList[i], 'numId');
            const absRef = childByLocal(numList[i], 'abstractNumId');
            const absId = absRef ? attrVal(absRef, 'val') : undefined;
            if (numId && absId && abstractLevels.has(absId)) {
                numberingTypes.set(numId, abstractLevels.get(absId)!);
            }
        }
    }

    const footnotes: Record<string, Block[]> = {};
    const fnBytes = files['word/footnotes.xml'];
    if (fnBytes) {
        const fnDoc = parser.parseFromString(dec.decode(fnBytes), 'application/xml');
        const fnEls = fnDoc.getElementsByTagName('w:footnote');
        for (let i = 0; i < fnEls.length; i++) {
            const id = attrVal(fnEls[i], 'id');
            const type = attrVal(fnEls[i], 'type');
            if (!id || type === 'separator' || type === 'continuationSeparator') continue;
            const ps = childrenByLocal(fnEls[i], 'p');
            footnotes[id] = ps.map(p => ({ kind: 'paragraph', children: parseParagraphRuns(p) }));
        }
    }

    function parseRun(r: Element): Inline[] {
        const out: Inline[] = [];
        const rPr = childByLocal(r, 'rPr');
        const isBold = Boolean(rPr && childByLocal(rPr, 'b'));
        const isItalic = Boolean(rPr && childByLocal(rPr, 'i'));
        const isStrike = Boolean(rPr && childByLocal(rPr, 'strike'));
        const isUnderline = Boolean(rPr && childByLocal(rPr, 'u'));
        const rStyle = rPr ? attrVal(childByLocal(rPr, 'rStyle') || rPr, 'val') : undefined;
        const vertAlign = rPr ? attrVal(childByLocal(rPr, 'vertAlign') || rPr, 'val') : undefined;

        for (let i = 0; i < r.children.length; i++) {
            const ch = r.children[i];
            const name = localName(ch);
            if (name === 't' || name === 'delText') {
                let node: Inline = { kind: 'text', value: ch.textContent || '' };
                if (rStyle === 'InlineCode') node = { kind: 'code', value: ch.textContent || '' };
                else {
                    if (isBold) node = { kind: 'strong', children: [node] };
                    if (isItalic) node = { kind: 'emphasis', children: [node] };
                    if (isStrike) node = { kind: 'strikethrough', children: [node] };
                    if (isUnderline) node = { kind: 'underline', children: [node] };
                    if (vertAlign === 'superscript') node = { kind: 'superscript', children: [node] };
                    if (vertAlign === 'subscript') node = { kind: 'subscript', children: [node] };
                }
                out.push(node);
            } else if (name === 'br') {
                out.push({ kind: 'hardBreak' });
            } else if (name === 'footnoteReference') {
                const id = attrVal(ch, 'id');
                if (id) out.push({ kind: 'footnoteRef', id });
            } else if (name === 'drawing') {
                const blips = ch.getElementsByTagName('a:blip');
                for (let b = 0; b < blips.length; b++) {
                    const embed = blips[b].getAttribute('r:embed');
                    if (embed && relToAssetId.has(embed)) {
                        out.push({ kind: 'image', assetId: relToAssetId.get(embed)! });
                    }
                }
            }
        }
        return out;
    }

    function mergeAdjacentInlines(inlines: Inline[]): Inline[] {
        const out: Inline[] = [];
        for (const node of inlines) {
            const normalized: Inline = 'children' in node && Array.isArray(node.children)
                ? ({ ...node, children: mergeAdjacentInlines(node.children) } as Inline)
                : node;
            const prev = out[out.length - 1];
            if (prev && prev.kind === normalized.kind) {
                if (prev.kind === 'text' && normalized.kind === 'text' && prev.diff === normalized.diff) {
                    prev.value += normalized.value;
                    continue;
                }
                if (
                    (prev.kind === 'strong' || prev.kind === 'emphasis' || prev.kind === 'strikethrough' || prev.kind === 'underline') &&
                    'children' in normalized
                ) {
                    prev.children = mergeAdjacentInlines([...prev.children, ...normalized.children]);
                    continue;
                }
            }
            out.push(normalized);
        }
        return out;
    }

    function parseParagraphRuns(p: Element): Inline[] {
        const out: Inline[] = [];
        for (let i = 0; i < p.children.length; i++) {
            const ch = p.children[i];
            const name = localName(ch);
            if (name === 'r') {
                out.push(...parseRun(ch));
            } else if (name === 'hyperlink') {
                const rId = ch.getAttribute('r:id');
                const url = (rId && relsMap.get(rId)?.target) || '#';
                const linkChildren: Inline[] = [];
                childrenByLocal(ch, 'r').forEach(r => linkChildren.push(...parseRun(r)));
                out.push({ kind: 'link', url, children: linkChildren });
            } else if (name === 'ins') {
                childrenByLocal(ch, 'r').forEach(r => {
                    const runs = parseRun(r);
                    runs.forEach(n => {
                        if (n.kind === 'text') n.diff = 'added';
                    });
                    out.push(...runs);
                });
            } else if (name === 'del') {
                childrenByLocal(ch, 'r').forEach(r => {
                    const runs = parseRun(r);
                    runs.forEach(n => {
                        if (n.kind === 'text') n.diff = 'removed';
                    });
                    out.push(...runs);
                });
            }
        }
        return mergeAdjacentInlines(out);
    }

    function parseBodyElements(container: Element): Block[] {
        const blocks: Block[] = [];
        type ListFrame = { level: number; ordered: boolean; items: ListItem[] };
        const listStack: ListFrame[] = [];
        let docTitle: string | undefined;

        const flushListsTo = (targetLevel: number) => {
            while (listStack.length > 0 && listStack[listStack.length - 1].level >= targetLevel) {
                const frame = listStack.pop()!;
                const listBlock: Block = { kind: 'list', ordered: frame.ordered, items: frame.items };
                if (listStack.length > 0) {
                    const parentItems = listStack[listStack.length - 1].items;
                    if (parentItems.length > 0) {
                        parentItems[parentItems.length - 1].children.push(listBlock);
                    } else {
                        parentItems.push({ children: [listBlock] });
                    }
                } else {
                    blocks.push(listBlock);
                }
            }
        };

        const flushAllLists = () => flushListsTo(0);

        for (let i = 0; i < container.children.length; i++) {
            const el = container.children[i];
            const name = localName(el);

            if (name === 'p') {
                const pPr = childByLocal(el, 'pPr');
                const pStyle = pPr ? childByLocal(pPr, 'pStyle') : undefined;
                const styleVal = pStyle ? attrVal(pStyle, 'val') : undefined;
                const numPr = pPr ? childByLocal(pPr, 'numPr') : undefined;

                if (numPr) {
                    const numIdEl = childByLocal(numPr, 'numId');
                    const numId = numIdEl ? attrVal(numIdEl, 'val') : undefined;
                    const ilvlEl = childByLocal(numPr, 'ilvl');
                    const ilvl = Math.max(0, Number(ilvlEl ? attrVal(ilvlEl, 'val') : 0) || 0);
                    const lvlMap = numId ? numberingTypes.get(numId) : undefined;
                    const ordered = lvlMap ? (lvlMap.get(ilvl) ?? lvlMap.get(0) ?? false) : false;
                    const inlines = parseParagraphRuns(el);

                    flushListsTo(ilvl + 1);
                    const top = listStack[listStack.length - 1];
                    if (!top || top.level < ilvl) {
                        listStack.push({ level: ilvl, ordered, items: [] });
                    } else if (top.ordered !== ordered) {
                        flushListsTo(ilvl);
                        listStack.push({ level: ilvl, ordered, items: [] });
                    }
                    listStack[listStack.length - 1].items.push({
                        children: [{ kind: 'paragraph', children: inlines }]
                    });
                    continue;
                }

                const inlines = parseParagraphRuns(el);
                if (!inlinesToText(inlines).trim() && !inlines.some(n => n.kind === 'image')) {
                    continue;
                }

                flushAllLists();

                if (styleVal === 'Title' && !docTitle) {
                    docTitle = inlinesToText(inlines);
                    continue;
                }

                const hMatch = /^Heading([1-6])$/i.exec(styleVal || '');
                if (hMatch) {
                    const level = Number(hMatch[1]) as 1 | 2 | 3 | 4 | 5 | 6;
                    blocks.push({ kind: 'heading', id: slugify(inlinesToText(inlines)), level, children: inlines });
                    continue;
                }

                if (styleVal === 'Quote') {
                    blocks.push({ kind: 'blockquote', children: [{ kind: 'paragraph', children: inlines }] });
                    continue;
                }

                if (styleVal === 'CodeBlock') {
                    blocks.push({ kind: 'code', value: inlinesToText(inlines) });
                    continue;
                }

                if (inlines.length === 1 && inlines[0].kind === 'image') {
                    blocks.push({ kind: 'figure', assetId: inlines[0].assetId, alt: inlines[0].alt });
                    continue;
                }

                if (inlinesToText(inlines).trim() || inlines.some(n => n.kind === 'image')) {
                    blocks.push({ kind: 'paragraph', children: inlines });
                }
            } else if (name === 'tbl') {
                flushAllLists();
                const trs = childrenByLocal(el, 'tr');
                const headers: TableRow[] = [];
                const rows: TableRow[] = [];
                trs.forEach((tr, rIdx) => {
                    const tcs = childrenByLocal(tr, 'tc');
                    const cells: TableCell[] = tcs.map(tc => ({
                        children: parseBodyElements(tc)
                    }));
                    if (rIdx === 0) headers.push({ cells });
                    else rows.push({ cells });
                });
                blocks.push({ kind: 'table', headers, rows });
            }
        }

        flushAllLists();
        return blocks;
    }

    const xmlDoc = parser.parseFromString(dec.decode(docBytes), 'application/xml');
    const bodyEl = xmlDoc.getElementsByTagName('w:body')[0];
    const blocks = bodyEl ? parseBodyElements(bodyEl) : [];

    let metaTitle: string | undefined;
    let metaAuthors: string[] | undefined;
    const coreBytes = files['docProps/core.xml'];
    if (coreBytes) {
        const coreDoc = parser.parseFromString(dec.decode(coreBytes), 'application/xml');
        const t = coreDoc.getElementsByTagName('dc:title')[0]?.textContent?.trim();
        const c = coreDoc.getElementsByTagName('dc:creator')[0]?.textContent?.trim();
        if (t) metaTitle = t;
        if (c) metaAuthors = [c];
    }

    return createDocument({
        meta: {
            ...(metaTitle ? { title: metaTitle } : {}),
            ...(metaAuthors ? { authors: metaAuthors } : {}),
            source: { format: 'docx', ...(options.path ? { path: options.path } : {}) },
            warnings: [],
            history: ['read:docx']
        },
        blocks,
        footnotes,
        assets
    });
}
