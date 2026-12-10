import type { Block, GDDocument, Inline, ListItem, TableCell, TableRow } from '@gravitydock/types';
import { renderDocumentToHtml } from '../core/renderHtml';
import { createDocument, inlinesToText, slugify } from '../model/document';
import type { DocumentCodec } from './registry';

function decodeUtf8(input: Uint8Array | string): string {
    return typeof input === 'string' ? input : new TextDecoder('utf-8').decode(input);
}

function parseInlineNodes(nodeList: NodeListOf<ChildNode>): Inline[] {
    const out: Inline[] = [];

    const pushText = (val: string) => {
        if (!val) return;
        const last = out[out.length - 1];
        if (last && last.kind === 'text' && !last.diff) {
            last.value += val;
        } else {
            out.push({ kind: 'text', value: val });
        }
    };

    nodeList.forEach(node => {
        if (node.nodeType === 3) {
            const txt = (node.textContent || '').replace(/\s+/g, ' ');
            pushText(txt);
            return;
        }
        if (node.nodeType !== 1) return;
        const el = node as Element;
        const tag = el.tagName.toLowerCase();

        switch (tag) {
            case 'strong':
            case 'b':
                out.push({ kind: 'strong', children: parseInlineNodes(el.childNodes) });
                break;
            case 'em':
            case 'i':
                out.push({ kind: 'emphasis', children: parseInlineNodes(el.childNodes) });
                break;
            case 'del':
            case 's':
            case 'strike':
                out.push({ kind: 'strikethrough', children: parseInlineNodes(el.childNodes) });
                break;
            case 'u':
                out.push({ kind: 'underline', children: parseInlineNodes(el.childNodes) });
                break;
            case 'sup':
                out.push({ kind: 'superscript', children: parseInlineNodes(el.childNodes) });
                break;
            case 'sub':
                out.push({ kind: 'subscript', children: parseInlineNodes(el.childNodes) });
                break;
            case 'code':
            case 'kbd':
                out.push({ kind: 'code', value: el.textContent || '' });
                break;
            case 'a': {
                const href = el.getAttribute('href') || '';
                const title = el.getAttribute('title') || undefined;
                out.push({ kind: 'link', url: href, ...(title ? { title } : {}), children: parseInlineNodes(el.childNodes) });
                break;
            }
            case 'img': {
                const src = el.getAttribute('src') || '';
                const alt = el.getAttribute('alt') || undefined;
                const title = el.getAttribute('title') || undefined;
                out.push({ kind: 'image', url: src, ...(alt ? { alt } : {}), ...(title ? { title } : {}) });
                break;
            }
            case 'br':
                out.push({ kind: 'hardBreak' });
                break;
            default:
                out.push(...parseInlineNodes(el.childNodes));
                break;
        }
    });

    return out;
}

function parseElementChildren(container: Element): Block[] {
    const blocks: Block[] = [];

    const flushInlineRun = (inlines: Inline[]) => {
        const text = inlinesToText(inlines).trim();
        if (text) blocks.push({ kind: 'paragraph', children: inlines });
    };

    let inlineRun: Inline[] = [];

    container.childNodes.forEach(node => {
        if (node.nodeType === 3) {
            const val = (node.textContent || '').replace(/\s+/g, ' ');
            if (val.trim()) inlineRun.push({ kind: 'text', value: val });
            return;
        }
        if (node.nodeType !== 1) return;
        const el = node as Element;
        const tag = el.tagName.toLowerCase();

        if (['strong', 'b', 'em', 'i', 'code', 'a', 'span', 'del', 's', 'u', 'sup', 'sub', 'br'].includes(tag)) {
            inlineRun.push(...parseInlineNodes(el.childNodes.length && tag === 'span' ? el.childNodes : ([el] as unknown as NodeListOf<ChildNode>)));
            return;
        }

        if (inlineRun.length > 0) {
            flushInlineRun(inlineRun);
            inlineRun = [];
        }

        if (/^h[1-6]$/.test(tag)) {
            const level = Number(tag[1]) as 1 | 2 | 3 | 4 | 5 | 6;
            const children = parseInlineNodes(el.childNodes);
            blocks.push({ kind: 'heading', id: el.getAttribute('id') || slugify(inlinesToText(children)), level, children });
            return;
        }

        switch (tag) {
            case 'p': {
                const inlines = parseInlineNodes(el.childNodes);
                if (inlines.length === 1 && inlines[0].kind === 'image') {
                    blocks.push({ kind: 'figure', url: inlines[0].url, alt: inlines[0].alt });
                } else if (inlinesToText(inlines).trim() || inlines.some(i => i.kind === 'image')) {
                    blocks.push({ kind: 'paragraph', children: inlines });
                }
                break;
            }
            case 'pre': {
                const codeEl = el.querySelector('code');
                const cls = codeEl?.getAttribute('class') || el.getAttribute('class') || '';
                const langMatch = /language-([a-z0-9_+-]+)/i.exec(cls);
                blocks.push({
                    kind: 'code',
                    ...(langMatch ? { language: langMatch[1] } : {}),
                    value: (codeEl?.textContent ?? el.textContent ?? '').replace(/\n$/, '')
                });
                break;
            }
            case 'blockquote':
                blocks.push({ kind: 'blockquote', children: parseElementChildren(el) });
                break;
            case 'ul':
            case 'ol': {
                const ordered = tag === 'ol';
                const startAttr = el.getAttribute('start');
                const start = startAttr ? Number.parseInt(startAttr, 10) : undefined;
                const items: ListItem[] = [];
                el.childNodes.forEach(child => {
                    if (child.nodeType === 1 && (child as Element).tagName.toLowerCase() === 'li') {
                        const li = child as Element;
                        const cb = li.querySelector(':scope > input[type="checkbox"]') as HTMLInputElement | null;
                        const children = parseElementChildren(li);
                        items.push({
                            ...(cb ? { checked: cb.checked } : {}),
                            children: children.length > 0 ? children : [{ kind: 'paragraph', children: parseInlineNodes(li.childNodes) }]
                        });
                    }
                });
                blocks.push({ kind: 'list', ordered, ...(start && start !== 1 ? { start } : {}), items });
                break;
            }
            case 'table': {
                const headers: TableRow[] = [];
                const rows: TableRow[] = [];
                const parseTr = (tr: Element): TableRow => {
                    const cells: TableCell[] = [];
                    tr.querySelectorAll(':scope > th, :scope > td').forEach(cell => {
                        const colspan = Number(cell.getAttribute('colspan')) || undefined;
                        const rowspan = Number(cell.getAttribute('rowspan')) || undefined;
                        const inner = parseElementChildren(cell);
                        cells.push({
                            children: inner.length > 0 ? inner : [{ kind: 'paragraph', children: parseInlineNodes(cell.childNodes) }],
                            ...(colspan && colspan > 1 ? { colspan } : {}),
                            ...(rowspan && rowspan > 1 ? { rowspan } : {})
                        });
                    });
                    return { cells };
                };
                el.querySelectorAll('thead > tr').forEach(tr => headers.push(parseTr(tr)));
                el.querySelectorAll('tbody > tr, :scope > tr').forEach(tr => {
                    if (headers.length === 0 && tr.querySelector('th') && !tr.querySelector('td')) {
                        headers.push(parseTr(tr));
                    } else {
                        rows.push(parseTr(tr));
                    }
                });
                blocks.push({ kind: 'table', headers, rows });
                break;
            }
            case 'figure': {
                const img = el.querySelector('img');
                const cap = el.querySelector('figcaption');
                if (img) {
                    blocks.push({
                        kind: 'figure',
                        url: img.getAttribute('src') || undefined,
                        alt: img.getAttribute('alt') || undefined,
                        ...(cap ? { caption: parseInlineNodes(cap.childNodes) } : {})
                    });
                }
                break;
            }
            case 'img':
                blocks.push({
                    kind: 'figure',
                    url: el.getAttribute('src') || undefined,
                    alt: el.getAttribute('alt') || undefined
                });
                break;
            case 'hr':
                blocks.push({ kind: 'thematicBreak' });
                break;
            case 'script':
            case 'style':
            case 'noscript':
                break;
            default:
                blocks.push(...parseElementChildren(el));
                break;
        }
    });

    if (inlineRun.length > 0) flushInlineRun(inlineRun);
    return blocks;
}

export const htmlCodec: DocumentCodec = {
    id: 'html',
    label: 'HTML',
    extensions: ['html', 'htm', 'xhtml'],
    mimeTypes: ['text/html'],
    capabilities: {
        read: true,
        write: true,
        styledWrite: true,
        binary: false,
        preservesAssets: true
    },
    sniff(_head, textSample = ''): boolean {
        const lower = textSample.trimStart().toLowerCase();
        return lower.startsWith('<!doctype html') || lower.startsWith('<html') || /<(p|div|h1|article|body)\b/i.test(lower);
    },
    async decode(input, options): Promise<GDDocument> {
        const html = decodeUtf8(input);
        const parser = new DOMParser();
        const parsed = parser.parseFromString(html, 'text/html');

        if (options.articleMode) {
            parsed.querySelectorAll('nav, footer, aside, script, style, noscript, iframe').forEach(el => el.remove());
        }

        const root = (options.articleMode
            ? (parsed.querySelector('main') || parsed.querySelector('article') || parsed.body)
            : parsed.body) || parsed.documentElement;

        const title = parsed.title?.trim() || undefined;
        const blocks = root ? parseElementChildren(root) : [];

        return createDocument({
            meta: {
                ...(title ? { title } : {}),
                source: { format: 'html', ...(options.path ? { path: options.path } : {}) },
                warnings: [],
                history: ['read:html']
            },
            blocks
        });
    },
    async encode(doc, options): Promise<string> {
        return renderDocumentToHtml(doc, {
            theme: options.theme,
            standalone: options.standalone !== false,
            includeToc: options.includeToc,
            diffStyle: options.diffStyle ?? 'redline'
        });
    }
};
