import type {
    Block,
    CalloutKind,
    GDDocument,
    Inline,
    ListItem,
    TableCell,
    TableRow,
    TextAlign
} from '@gravitydock/types';
import { createDocument, inlinesToText, slugify } from '../model/document';
import type { DocumentCodec, DocumentEncodeOptions } from './registry';

function decodeUtf8(input: Uint8Array | string): string {
    return typeof input === 'string' ? input : new TextDecoder('utf-8').decode(input);
}

function parseFrontmatter(src: string): { frontmatter?: Record<string, unknown>; body: string } {
    if (!src.startsWith('---\n') && !src.startsWith('---\r\n')) return { body: src };
    const endIdx = src.indexOf('\n---', 3);
    if (endIdx < 0) return { body: src };
    const afterEnd = src.indexOf('\n', endIdx + 4);
    const yamlBlock = src.slice(4, endIdx).trim();
    const body = afterEnd >= 0 ? src.slice(afterEnd + 1) : '';
    const fm: Record<string, unknown> = {};
    for (const line of yamlBlock.split(/\r?\n/)) {
        const m = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line.trim());
        if (!m) continue;
        const key = m[1];
        let val: unknown = m[2].trim();
        if (typeof val === 'string') {
            if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith('\'') && val.endsWith('\''))) {
                val = val.slice(1, -1);
            } else if (val.startsWith('[') && val.endsWith(']')) {
                val = val.slice(1, -1).split(',').map(s => s.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
            } else if (val === 'true') val = true;
            else if (val === 'false') val = false;
            else if (val !== '' && !Number.isNaN(Number(val))) val = Number(val);
        }
        fm[key] = val;
    }
    return { frontmatter: Object.keys(fm).length > 0 ? fm : undefined, body };
}

export function parseInlines(text: string): Inline[] {
    const out: Inline[] = [];
    let i = 0;

    const pushText = (val: string) => {
        if (!val) return;
        const last = out[out.length - 1];
        if (last && last.kind === 'text' && !last.diff) {
            last.value += val;
        } else {
            out.push({ kind: 'text', value: val });
        }
    };

    while (i < text.length) {
        if (text[i] === '\\' && i + 1 < text.length) {
            if (text[i + 1] === '\n') {
                out.push({ kind: 'hardBreak' });
            } else {
                pushText(text[i + 1]);
            }
            i += 2;
            continue;
        }

        if (text.startsWith('`', i)) {
            const tickMatch = /^`+/.exec(text.slice(i));
            if (tickMatch) {
                const ticks = tickMatch[0];
                const close = text.indexOf(ticks, i + ticks.length);
                if (close >= 0) {
                    out.push({ kind: 'code', value: text.slice(i + ticks.length, close).trim() });
                    i = close + ticks.length;
                    continue;
                }
            }
        }

        if (text[i] === '$' && text[i + 1] !== '$' && !/\s/.test(text[i + 1] || ' ')) {
            const close = text.indexOf('$', i + 1);
            if (close > i + 1 && !/\s/.test(text[close - 1])) {
                out.push({ kind: 'math', value: text.slice(i + 1, close) });
                i = close + 1;
                continue;
            }
        }

        if (text.startsWith('![', i)) {
            const m = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/.exec(text.slice(i));
            if (m) {
                out.push({ kind: 'image', alt: m[1], url: m[2], ...(m[3] ? { title: m[3] } : {}) });
                i += m[0].length;
                continue;
            }
        }

        if (text.startsWith('[^', i)) {
            const m = /^\[\^([A-Za-z0-9_-]+)\]/.exec(text.slice(i));
            if (m) {
                out.push({ kind: 'footnoteRef', id: m[1] });
                i += m[0].length;
                continue;
            }
        }

        if (text[i] === '[') {
            const m = /^\[([^\]]+)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/.exec(text.slice(i));
            if (m) {
                out.push({
                    kind: 'link',
                    url: m[2],
                    ...(m[3] ? { title: m[3] } : {}),
                    children: parseInlines(m[1])
                });
                i += m[0].length;
                continue;
            }
        }

        if (text.startsWith('**', i) || text.startsWith('__', i)) {
            const marker = text.slice(i, i + 2);
            const close = text.indexOf(marker, i + 2);
            if (close > i + 2) {
                out.push({ kind: 'strong', children: parseInlines(text.slice(i + 2, close)) });
                i = close + 2;
                continue;
            }
        }

        if (text.startsWith('~~', i)) {
            const close = text.indexOf('~~', i + 2);
            if (close > i + 2) {
                out.push({ kind: 'strikethrough', children: parseInlines(text.slice(i + 2, close)) });
                i = close + 2;
                continue;
            }
        }

        if ((text[i] === '*' || text[i] === '_') && text[i + 1] !== text[i] && !/\s/.test(text[i + 1] || ' ')) {
            const marker = text[i];
            const close = text.indexOf(marker, i + 1);
            if (close > i + 1 && !/\s/.test(text[close - 1])) {
                out.push({ kind: 'emphasis', children: parseInlines(text.slice(i + 1, close)) });
                i = close + 1;
                continue;
            }
        }

        pushText(text[i]);
        i++;
    }

    return out;
}

function splitTableRow(line: string): string[] {
    let trimmed = line.trim();
    if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
    if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
    return trimmed.split('|').map(c => c.trim());
}

function parseTableAlignments(line: string): TextAlign[] | null {
    const cells = splitTableRow(line);
    if (cells.length === 0) return null;
    const aligns: TextAlign[] = [];
    for (const cell of cells) {
        if (!/^:?-{2,}:?$/.test(cell)) return null;
        const left = cell.startsWith(':');
        const right = cell.endsWith(':');
        if (left && right) aligns.push('center');
        else if (right) aligns.push('right');
        else if (left) aligns.push('left');
        else aligns.push('none');
    }
    return aligns;
}

function makeTableRow(cells: string[]): TableRow {
    return {
        cells: cells.map((c): TableCell => ({
            children: c ? [{ kind: 'paragraph', children: parseInlines(c) }] : []
        }))
    };
}

export function parseMarkdownBlocks(src: string, footnotes: Record<string, Block[]> = {}): Block[] {
    const lines = src.replace(/\r\n/g, '\n').split('\n');
    const blocks: Block[] = [];
    let i = 0;

    while (i < lines.length) {
        const line = lines[i];
        const trimmed = line.trim();

        if (!trimmed) {
            i++;
            continue;
        }

        const fnMatch = /^\[\^([A-Za-z0-9_-]+)\]:\s*(.*)$/.exec(line);
        if (fnMatch) {
            const id = fnMatch[1];
            const fnLines = [fnMatch[2]];
            i++;
            while (i < lines.length && (lines[i].startsWith('    ') || lines[i].startsWith('\t'))) {
                fnLines.push(lines[i].replace(/^(?:    |\t)/, ''));
                i++;
            }
            footnotes[id] = parseMarkdownBlocks(fnLines.join('\n'), footnotes);
            continue;
        }

        if (/^(?:---|\*\*\*|___)\s*$/.test(trimmed)) {
            blocks.push({ kind: 'thematicBreak' });
            i++;
            continue;
        }

        if (trimmed === '<!-- pagebreak -->' || trimmed === '\\newpage') {
            blocks.push({ kind: 'pageBreak' });
            i++;
            continue;
        }

        const headingMatch = /^(#{1,6})\s+(.+?)\s*#*$/.exec(trimmed);
        if (headingMatch) {
            const level = headingMatch[1].length as 1 | 2 | 3 | 4 | 5 | 6;
            const children = parseInlines(headingMatch[2]);
            blocks.push({
                kind: 'heading',
                id: slugify(inlinesToText(children)),
                level,
                children
            });
            i++;
            continue;
        }

        const fenceMatch = /^(`{3,}|~{3,})(.*)$/.exec(trimmed);
        if (fenceMatch) {
            const fence = fenceMatch[1];
            const language = fenceMatch[2].trim() || undefined;
            const codeLines: string[] = [];
            i++;
            while (i < lines.length && !lines[i].trim().startsWith(fence[0].repeat(fence.length))) {
                codeLines.push(lines[i]);
                i++;
            }
            i++;
            if (language === 'math' || language === 'latex-math') {
                blocks.push({ kind: 'math', value: codeLines.join('\n') });
            } else {
                blocks.push({ kind: 'code', ...(language ? { language } : {}), value: codeLines.join('\n') });
            }
            continue;
        }

        if (trimmed.startsWith('$$')) {
            if (trimmed.length > 4 && trimmed.endsWith('$$')) {
                blocks.push({ kind: 'math', value: trimmed.slice(2, -2).trim() });
                i++;
                continue;
            }
            const mathLines: string[] = [];
            i++;
            while (i < lines.length && lines[i].trim() !== '$$') {
                mathLines.push(lines[i]);
                i++;
            }
            i++;
            blocks.push({ kind: 'math', value: mathLines.join('\n').trim() });
            continue;
        }

        if (trimmed.startsWith('>')) {
            const quoteLines: string[] = [];
            while (i < lines.length && (lines[i].trim().startsWith('>') || (lines[i].trim() !== '' && quoteLines.length > 0 && !lines[i].trim().startsWith('#')))) {
                if (!lines[i].trim().startsWith('>') && lines[i].trim() === '') break;
                quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
                i++;
            }
            const calloutMatch = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:\s+(.*))?$/i.exec(quoteLines[0]?.trim() || '');
            if (calloutMatch) {
                const calloutKind = calloutMatch[1].toLowerCase() as CalloutKind;
                const title = calloutMatch[2]?.trim() || undefined;
                const inner = parseMarkdownBlocks(quoteLines.slice(1).join('\n'), footnotes);
                blocks.push({ kind: 'callout', calloutKind, ...(title ? { title } : {}), children: inner });
            } else {
                blocks.push({ kind: 'blockquote', children: parseMarkdownBlocks(quoteLines.join('\n'), footnotes) });
            }
            continue;
        }

        if (i + 1 < lines.length && trimmed.includes('|')) {
            const aligns = parseTableAlignments(lines[i + 1]);
            if (aligns) {
                const headerCells = splitTableRow(lines[i]);
                const headers: TableRow[] = [makeTableRow(headerCells)];
                const rows: TableRow[] = [];
                i += 2;
                while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
                    rows.push(makeTableRow(splitTableRow(lines[i])));
                    i++;
                }
                blocks.push({ kind: 'table', alignments: aligns, headers, rows });
                continue;
            }
        }

        const listMatch = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(line);
        if (listMatch) {
            const baseIndent = listMatch[1].length;
            const ordered = /\d/.test(listMatch[2]);
            const start = ordered ? Number.parseInt(listMatch[2], 10) : undefined;
            const items: ListItem[] = [];

            while (i < lines.length) {
                if (lines[i].trim() === '') {
                    let peek = i + 1;
                    while (peek < lines.length && lines[peek].trim() === '') peek++;
                    if (peek < lines.length) {
                        const nextM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(lines[peek]);
                        if (nextM && nextM[1].length === baseIndent && /\d/.test(nextM[2]) === ordered) {
                            i = peek;
                            continue;
                        }
                    }
                    break;
                }

                const m = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(lines[i]);
                if (!m || m[1].length !== baseIndent || /\d/.test(m[2]) !== ordered) break;

                let itemText = m[3];
                let checked: boolean | undefined;
                const taskM = /^\[( |x|X)\]\s+(.*)$/.exec(itemText);
                if (taskM) {
                    checked = taskM[1].toLowerCase() === 'x';
                    itemText = taskM[2];
                }
                const childIndent = baseIndent + 2;
                i++;
                while (i < lines.length) {
                    const cur = lines[i];
                    if (cur.trim() === '') {
                        let peek = i + 1;
                        while (peek < lines.length && lines[peek].trim() === '') peek++;
                        if (peek < lines.length) {
                            const lead = /^(\s*)/.exec(lines[peek])?.[1].length ?? 0;
                            if (lead >= childIndent) {
                                itemText += '\n';
                                i++;
                                continue;
                            }
                        }
                        break;
                    }
                    const lead = /^(\s*)/.exec(cur)?.[1].length ?? 0;
                    if (lead >= childIndent) {
                        itemText += '\n' + cur.slice(Math.min(childIndent, lead));
                        i++;
                    } else {
                        break;
                    }
                }
                items.push({
                    ...(checked !== undefined ? { checked } : {}),
                    children: parseMarkdownBlocks(itemText, footnotes)
                });
            }
            blocks.push({ kind: 'list', ordered, ...(start && start !== 1 ? { start } : {}), items });
            continue;
        }

        const imgOnly = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)$/.exec(trimmed);
        if (imgOnly) {
            blocks.push({
                kind: 'figure',
                url: imgOnly[2],
                alt: imgOnly[1] || undefined,
                ...(imgOnly[3] ? { caption: parseInlines(imgOnly[3]) } : {})
            });
            i++;
            continue;
        }

        const paraLines: string[] = [line];
        i++;
        while (
            i < lines.length &&
            lines[i].trim() !== '' &&
            !/^(#{1,6}\s|```|~~~|\$\$|>|[-*+]\s|\d+[.)]\s|---|\*\*\*|___|\[\^)/.test(lines[i].trim())
        ) {
            if (i + 1 < lines.length && lines[i].includes('|') && parseTableAlignments(lines[i + 1])) {
                break;
            }
            paraLines.push(lines[i]);
            i++;
        }
        blocks.push({ kind: 'paragraph', children: parseInlines(paraLines.join('\n')) });
    }

    return blocks;
}

function coalesceInlines(inlines: Inline[]): Inline[] {
    const out: Inline[] = [];
    for (const node of inlines) {
        const cur: Inline = 'children' in node && Array.isArray(node.children)
            ? ({ ...node, children: coalesceInlines(node.children) } as Inline)
            : node;
        const prev = out[out.length - 1];
        if (
            prev &&
            prev.kind === cur.kind &&
            (prev.kind === 'strong' || prev.kind === 'emphasis' || prev.kind === 'strikethrough') &&
            'children' in cur
        ) {
            prev.children = coalesceInlines([...prev.children, ...cur.children]);
            continue;
        }
        out.push(cur);
    }
    return out;
}

function serializeInlines(inlines: Inline[], doc: GDDocument, diffStyle: DocumentEncodeOptions['diffStyle'] = 'redline'): string {
    let out = '';
    for (const node of coalesceInlines(inlines)) {
        switch (node.kind) {
            case 'text': {
                if (diffStyle === 'clean-new' && (node.diff === 'removed')) break;
                if (diffStyle === 'clean-old' && (node.diff === 'added')) break;
                if (diffStyle === 'redline' && node.diff === 'added') out += `<ins>${node.value}</ins>`;
                else if (diffStyle === 'redline' && node.diff === 'removed') out += `~~${node.value}~~`;
                else out += node.value;
                break;
            }
            case 'strong': {
                const inner = serializeInlines(node.children, doc, diffStyle);
                if (!inner.trim()) { out += inner; break; }
                const lead = inner.match(/^\s*/)?.[0] || '';
                const trail = inner.match(/\s*$/)?.[0] || '';
                out += `${lead}**${inner.trim()}**${trail}`;
                break;
            }
            case 'emphasis': {
                const inner = serializeInlines(node.children, doc, diffStyle);
                if (!inner.trim()) { out += inner; break; }
                const lead = inner.match(/^\s*/)?.[0] || '';
                const trail = inner.match(/\s*$/)?.[0] || '';
                out += `${lead}*${inner.trim()}*${trail}`;
                break;
            }
            case 'strikethrough':
                out += `~~${serializeInlines(node.children, doc, diffStyle)}~~`;
                break;
            case 'underline':
                out += `<u>${serializeInlines(node.children, doc, diffStyle)}</u>`;
                break;
            case 'superscript':
                out += `^${serializeInlines(node.children, doc, diffStyle)}^`;
                break;
            case 'subscript':
                out += `~${serializeInlines(node.children, doc, diffStyle)}~`;
                break;
            case 'code':
                out += `\`${node.value}\``;
                break;
            case 'math':
                out += `$${node.value}$`;
                break;
            case 'link': {
                const title = node.title ? ` "${node.title}"` : '';
                out += `[${serializeInlines(node.children, doc, diffStyle)}](${node.url}${title})`;
                break;
            }
            case 'image': {
                const asset = node.assetId ? doc.assets[node.assetId] : undefined;
                const url = node.url || (asset ? `data:${asset.mimeType};base64,${asset.data}` : '');
                const title = node.title ? ` "${node.title}"` : '';
                out += `![${node.alt || ''}](${url}${title})`;
                break;
            }
            case 'footnoteRef':
                out += `[^${node.id}]`;
                break;
            case 'citation':
                out += `[@${node.keys.join('; @')}]`;
                break;
            case 'hardBreak':
                out += '  \n';
                break;
            case 'raw':
                if (node.format === 'markdown' || node.format === 'html') out += node.value;
                break;
        }
    }
    return out;
}

function serializeBlocks(blocks: Block[], doc: GDDocument, diffStyle: DocumentEncodeOptions['diffStyle'] = 'redline', indent = ''): string {
    const out: string[] = [];

    for (const block of blocks) {
        if ('diff' in block) {
            if (diffStyle === 'clean-new' && block.diff === 'removed') continue;
            if (diffStyle === 'clean-old' && block.diff === 'added') continue;
        }

        switch (block.kind) {
            case 'heading':
                out.push(`${indent}${'#'.repeat(block.level)} ${serializeInlines(block.children, doc, diffStyle)}`);
                break;
            case 'paragraph':
                out.push(`${indent}${serializeInlines(block.children, doc, diffStyle)}`);
                break;
            case 'list': {
                const lines = block.items.map((item, idx) => {
                    const marker = block.ordered ? `${(block.start ?? 1) + idx}. ` : '- ';
                    const check = item.checked !== undefined ? (item.checked ? '[x] ' : '[ ] ') : '';
                    const content = serializeBlocks(item.children, doc, diffStyle, '').replace(/\n/g, `\n${indent}  `);
                    return `${indent}${marker}${check}${content}`;
                });
                out.push(lines.join('\n'));
                break;
            }
            case 'table': {
                const allHeaders = block.headers.length > 0 ? block.headers : [{ cells: [] }];
                const colCount = Math.max(
                    allHeaders[0]?.cells.length || 0,
                    ...block.rows.map(r => r.cells.length)
                );
                if (colCount === 0) break;
                const renderRow = (row: TableRow) => {
                    const cells = Array.from({ length: colCount }, (_, idx) => {
                        const cell = row.cells[idx];
                        return cell ? serializeBlocks(cell.children, doc, diffStyle, '').replace(/\n+/g, ' ').trim() : '';
                    });
                    return `${indent}| ${cells.join(' | ')} |`;
                };
                const aligns = Array.from({ length: colCount }, (_, idx) => {
                    const a = block.alignments?.[idx];
                    if (a === 'center') return ':---:';
                    if (a === 'right') return '---:';
                    if (a === 'left') return ':---';
                    return '---';
                });
                const lines: string[] = [];
                lines.push(renderRow(allHeaders[0]));
                lines.push(`${indent}| ${aligns.join(' | ')} |`);
                for (const row of block.rows) lines.push(renderRow(row));
                out.push(lines.join('\n'));
                break;
            }
            case 'code':
                out.push(`${indent}\`\`\`${block.language || ''}\n${block.value}\n${indent}\`\`\``);
                break;
            case 'math':
                out.push(`${indent}$$\n${block.value}\n${indent}$$`);
                break;
            case 'blockquote': {
                const inner = serializeBlocks(block.children, doc, diffStyle, '');
                out.push(inner.split('\n').map(l => `${indent}> ${l}`).join('\n'));
                break;
            }
            case 'callout': {
                const head = `${indent}> [!${block.calloutKind.toUpperCase()}]${block.title ? ` ${block.title}` : ''}`;
                const inner = serializeBlocks(block.children, doc, diffStyle, '').split('\n').map(l => `${indent}> ${l}`).join('\n');
                out.push(`${head}\n${inner}`);
                break;
            }
            case 'figure': {
                const asset = block.assetId ? doc.assets[block.assetId] : undefined;
                const url = block.url || (asset ? `data:${asset.mimeType};base64,${asset.data}` : '');
                const cap = block.caption ? ` "${inlinesToText(block.caption)}"` : '';
                out.push(`${indent}![${block.alt || ''}](${url}${cap})`);
                break;
            }
            case 'definitionList': {
                const lines = block.items.map(it => {
                    const defs = it.definitions.map(d => `: ${serializeBlocks(d, doc, diffStyle, '').replace(/\n/g, '\n  ')}`).join('\n');
                    return `${serializeInlines(it.term, doc, diffStyle)}\n${defs}`;
                });
                out.push(lines.join('\n\n'));
                break;
            }
            case 'thematicBreak':
                out.push(`${indent}---`);
                break;
            case 'pageBreak':
                out.push(`${indent}<!-- pagebreak -->`);
                break;
            case 'raw':
                if (block.format === 'markdown' || block.format === 'html') out.push(block.value);
                break;
        }
    }

    return out.join('\n\n');
}

export const markdownCodec: DocumentCodec = {
    id: 'markdown',
    label: 'Markdown (GFM)',
    extensions: ['md', 'markdown', 'mdx'],
    mimeTypes: ['text/markdown'],
    capabilities: {
        read: true,
        write: true,
        styledWrite: false,
        binary: false,
        preservesAssets: true
    },
    sniff(_head, textSample = ''): boolean {
        return /^(---|#{1,6}\s|```)/m.test(textSample);
    },
    async decode(input, options): Promise<GDDocument> {
        const raw = decodeUtf8(input);
        const { frontmatter, body } = parseFrontmatter(raw);
        const footnotes: Record<string, Block[]> = {};
        const blocks = parseMarkdownBlocks(body, footnotes);

        const title = typeof frontmatter?.title === 'string'
            ? frontmatter.title
            : (() => {
                const h1 = blocks.find(b => b.kind === 'heading' && b.level === 1);
                return h1 && h1.kind === 'heading' ? inlinesToText(h1.children) : undefined;
            })();

        const authors = Array.isArray(frontmatter?.authors)
            ? frontmatter.authors.map(String)
            : typeof frontmatter?.author === 'string'
                ? [frontmatter.author]
                : undefined;

        return createDocument({
            meta: {
                ...(title ? { title } : {}),
                ...(authors ? { authors } : {}),
                ...(typeof frontmatter?.date === 'string' ? { date: frontmatter.date } : {}),
                ...(frontmatter ? { frontmatter } : {}),
                source: { format: 'markdown', ...(options.path ? { path: options.path } : {}) },
                warnings: [],
                history: ['read:markdown']
            },
            blocks,
            footnotes
        });
    },
    async encode(doc, options): Promise<string> {
        const parts: string[] = [];
        const fmEntries: string[] = [];
        if (doc.meta.title) fmEntries.push(`title: "${doc.meta.title.replace(/"/g, '\\"')}"`);
        if (doc.meta.authors?.length) fmEntries.push(`authors: [${doc.meta.authors.map(a => `"${a}"`).join(', ')}]`);
        if (doc.meta.date) fmEntries.push(`date: "${doc.meta.date}"`);
        if (fmEntries.length > 0 && options.standalone !== false) {
            parts.push(`---\n${fmEntries.join('\n')}\n---`);
        }

        const body = serializeBlocks(doc.blocks, doc, options.diffStyle ?? 'redline');
        if (body) parts.push(body);

        const fnKeys = Object.keys(doc.footnotes);
        if (fnKeys.length > 0) {
            const fnLines = fnKeys.map(id => {
                const content = serializeBlocks(doc.footnotes[id], doc, options.diffStyle ?? 'redline');
                return `[^${id}]: ${content.replace(/\n/g, '\n    ')}`;
            });
            parts.push(fnLines.join('\n\n'));
        }

        return parts.join('\n\n');
    }
};
