import type {
    Block,
    CalloutKind,
    GDDocument,
    Inline,
    TableRow
} from '@gravitydock/types';
import { extractOutline, inlinesToText, slugify } from '../model/document';
import { resolveDocumentTheme, type DocumentThemeTokens } from '../themes';

function escapeHtml(text: string): string {
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

const CALLOUT_COLORS: Record<CalloutKind, { border: string; label: string }> = {
    note: { border: '#3b82f6', label: 'Note' },
    tip: { border: '#10b981', label: 'Tip' },
    important: { border: '#8b5cf6', label: 'Important' },
    warning: { border: '#f59e0b', label: 'Warning' },
    caution: { border: '#ef4444', label: 'Caution' }
};

export interface RenderHtmlOptions {
    theme?: DocumentThemeTokens;
    standalone?: boolean;
    includeToc?: boolean;
    diffStyle?: 'redline' | 'clean-new' | 'clean-old';
    showPageChrome?: boolean;
}

function renderInlines(inlines: Inline[], doc: GDDocument, diffStyle: 'redline' | 'clean-new' | 'clean-old'): string {
    let out = '';
    for (const node of inlines) {
        switch (node.kind) {
            case 'text': {
                if (diffStyle === 'clean-new' && node.diff === 'removed') break;
                if (diffStyle === 'clean-old' && node.diff === 'added') break;
                const esc = escapeHtml(node.value);
                if (diffStyle === 'redline' && node.diff === 'added') out += `<ins class="gd-diff-add">${esc}</ins>`;
                else if (diffStyle === 'redline' && node.diff === 'removed') out += `<del class="gd-diff-del">${esc}</del>`;
                else out += esc;
                break;
            }
            case 'strong':
                out += `<strong>${renderInlines(node.children, doc, diffStyle)}</strong>`;
                break;
            case 'emphasis':
                out += `<em>${renderInlines(node.children, doc, diffStyle)}</em>`;
                break;
            case 'strikethrough':
                out += `<del>${renderInlines(node.children, doc, diffStyle)}</del>`;
                break;
            case 'underline':
                out += `<u>${renderInlines(node.children, doc, diffStyle)}</u>`;
                break;
            case 'superscript':
                out += `<sup>${renderInlines(node.children, doc, diffStyle)}</sup>`;
                break;
            case 'subscript':
                out += `<sub>${renderInlines(node.children, doc, diffStyle)}</sub>`;
                break;
            case 'code':
                out += `<code class="gd-inline-code">${escapeHtml(node.value)}</code>`;
                break;
            case 'math':
                out += `<span class="gd-math-inline" data-math="${escapeHtml(node.value)}">${escapeHtml(node.value)}</span>`;
                break;
            case 'link': {
                const title = node.title ? ` title="${escapeHtml(node.title)}"` : '';
                out += `<a href="${escapeHtml(node.url)}"${title}>${renderInlines(node.children, doc, diffStyle)}</a>`;
                break;
            }
            case 'image': {
                const asset = node.assetId ? doc.assets[node.assetId] : undefined;
                const src = node.url || (asset ? (asset.mimeType === 'image/svg+xml' && asset.data.trim().startsWith('<svg')
                    ? `data:image/svg+xml;utf8,${encodeURIComponent(asset.data)}`
                    : `data:${asset.mimeType};base64,${asset.data}`) : '');
                const alt = escapeHtml(node.alt || asset?.alt || '');
                out += `<img src="${escapeHtml(src)}" alt="${alt}" />`;
                break;
            }
            case 'footnoteRef':
                out += `<sup class="gd-fn-ref"><a href="#fn-${escapeHtml(node.id)}">[${escapeHtml(node.id)}]</a></sup>`;
                break;
            case 'citation':
                out += `<span class="gd-citation">[${escapeHtml(node.keys.join('; '))}]</span>`;
                break;
            case 'hardBreak':
                out += '<br />';
                break;
            case 'raw':
                if (node.format === 'html') out += node.value;
                break;
        }
    }
    return out;
}

function diffClass(diff: string | undefined, diffStyle: 'redline' | 'clean-new' | 'clean-old'): string {
    if (diffStyle !== 'redline' || !diff || diff === 'unchanged') return '';
    if (diff === 'added') return ' gd-block-add';
    if (diff === 'removed') return ' gd-block-del';
    if (diff === 'modified') return ' gd-block-mod';
    return '';
}

function renderBlocks(blocks: Block[], doc: GDDocument, diffStyle: 'redline' | 'clean-new' | 'clean-old', headingIds: Map<number, string>, offset = 0): string {
    const out: string[] = [];

    blocks.forEach((block, idx) => {
        if ('diff' in block) {
            if (diffStyle === 'clean-new' && block.diff === 'removed') return;
            if (diffStyle === 'clean-old' && block.diff === 'added') return;
        }

        const dCls = 'diff' in block ? diffClass(block.diff, diffStyle) : '';

        switch (block.kind) {
            case 'heading': {
                const id = headingIds.get(offset + idx) || block.id || slugify(inlinesToText(block.children));
                out.push(`<h${block.level} id="${escapeHtml(id)}" class="gd-h${block.level}${dCls}" data-block-index="${offset + idx}">${renderInlines(block.children, doc, diffStyle)}</h${block.level}>`);
                break;
            }
            case 'paragraph':
                out.push(`<p class="gd-p${dCls}" data-block-index="${offset + idx}">${renderInlines(block.children, doc, diffStyle)}</p>`);
                break;
            case 'list': {
                const tag = block.ordered ? 'ol' : 'ul';
                const startAttr = block.ordered && block.start && block.start !== 1 ? ` start="${block.start}"` : '';
                const lis = block.items.map(item => {
                    if (diffStyle === 'clean-new' && item.diff === 'removed') return '';
                    if (diffStyle === 'clean-old' && item.diff === 'added') return '';
                    const check = item.checked !== undefined
                        ? `<input type="checkbox" disabled ${item.checked ? 'checked' : ''} class="gd-task-cb" /> `
                        : '';
                    const itemCls = [
                        item.checked !== undefined ? 'gd-task-item' : '',
                        diffClass(item.diff, diffStyle).trim()
                    ].filter(Boolean).join(' ');
                    return `<li${itemCls ? ` class="${itemCls}"` : ''}>${check}${renderBlocks(item.children, doc, diffStyle, new Map())}</li>`;
                }).join('');
                const listDiffCls = block.diff === 'modified' ? '' : dCls;
                out.push(`<${tag}${startAttr} class="gd-list${listDiffCls}" data-block-index="${offset + idx}">${lis}</${tag}>`);
                break;
            }
            case 'table': {
                const renderRows = (rows: TableRow[], isHeader: boolean) => rows.map(row => {
                    const rowCls = diffClass(row.diff, diffStyle);
                    const cellTag = isHeader ? 'th' : 'td';
                    const tds = row.cells.map((cell, cIdx) => {
                        const align = block.alignments?.[cIdx];
                        const alignStyle = align && align !== 'none' ? ` style="text-align:${align}"` : '';
                        const span = (cell.colspan && cell.colspan > 1 ? ` colspan="${cell.colspan}"` : '') +
                            (cell.rowspan && cell.rowspan > 1 ? ` rowspan="${cell.rowspan}"` : '');
                        const cCls = diffClass(cell.diff, diffStyle);
                        return `<${cellTag}${alignStyle}${span}${cCls ? ` class="${cCls.trim()}"` : ''}>${renderBlocks(cell.children, doc, diffStyle, new Map())}</${cellTag}>`;
                    }).join('');
                    return `<tr${rowCls ? ` class="${rowCls.trim()}"` : ''}>${tds}</tr>`;
                }).join('');

                const thead = block.headers.length > 0 ? `<thead>${renderRows(block.headers, true)}</thead>` : '';
                const tbody = `<tbody>${renderRows(block.rows, false)}</tbody>`;
                const cap = block.caption ? `<caption>${renderInlines(block.caption, doc, diffStyle)}</caption>` : '';
                out.push(`<div class="gd-table-wrap${dCls}" data-block-index="${offset + idx}"><table class="gd-table">${cap}${thead}${tbody}</table></div>`);
                break;
            }
            case 'code': {
                const lang = block.language ? `<span class="gd-code-lang">${escapeHtml(block.language)}</span>` : '';
                out.push(`<div class="gd-code-block${dCls}" data-block-index="${offset + idx}">${lang}<pre><code>${escapeHtml(block.value)}</code></pre></div>`);
                break;
            }
            case 'math':
                out.push(`<div class="gd-math-block${dCls}" data-math="${escapeHtml(block.value)}" data-block-index="${offset + idx}">${escapeHtml(block.value)}</div>`);
                break;
            case 'blockquote':
                out.push(`<blockquote class="gd-quote${dCls}" data-block-index="${offset + idx}">${renderBlocks(block.children, doc, diffStyle, new Map())}</blockquote>`);
                break;
            case 'callout': {
                const meta = CALLOUT_COLORS[block.calloutKind] || CALLOUT_COLORS.note;
                const title = block.title || meta.label;
                out.push(`<aside class="gd-callout gd-callout-${block.calloutKind}${dCls}" style="--callout-color:${meta.border}" data-block-index="${offset + idx}"><div class="gd-callout-title">${escapeHtml(title)}</div><div class="gd-callout-body">${renderBlocks(block.children, doc, diffStyle, new Map())}</div></aside>`);
                break;
            }
            case 'figure': {
                const asset = block.assetId ? doc.assets[block.assetId] : undefined;
                const src = block.url || (asset ? (asset.mimeType === 'image/svg+xml' && asset.data.trim().startsWith('<svg')
                    ? `data:image/svg+xml;utf8,${encodeURIComponent(asset.data)}`
                    : `data:${asset.mimeType};base64,${asset.data}`) : '');
                const alt = escapeHtml(block.alt || asset?.alt || '');
                const widthStyle = block.width ? ` style="max-width:${escapeHtml(block.width)}"` : '';
                const cap = block.caption ? `<figcaption>${renderInlines(block.caption, doc, diffStyle)}</figcaption>` : '';
                out.push(`<figure class="gd-figure${dCls}" data-block-index="${offset + idx}"><img src="${escapeHtml(src)}" alt="${alt}"${widthStyle} />${cap}</figure>`);
                break;
            }
            case 'definitionList': {
                const dls = block.items.map(it =>
                    `<dt>${renderInlines(it.term, doc, diffStyle)}</dt>${it.definitions.map(d => `<dd>${renderBlocks(d, doc, diffStyle, new Map())}</dd>`).join('')}`
                ).join('');
                out.push(`<dl class="gd-deflist${dCls}" data-block-index="${offset + idx}">${dls}</dl>`);
                break;
            }
            case 'thematicBreak':
                out.push('<hr class="gd-hr" />');
                break;
            case 'pageBreak':
                out.push('<div class="gd-page-break"></div>');
                break;
            case 'raw':
                if (block.format === 'html') out.push(block.value);
                break;
        }
    });

    return out.join('\n');
}

export function buildDocumentCss(theme: DocumentThemeTokens): string {
    const marginMap = { normal: '0.9in', narrow: '0.55in', wide: '1.25in' };
    const spacingMap = { compact: '0.55em', normal: '0.85em', relaxed: '1.2em' };
    const margin = marginMap[theme.margins] || '0.9in';
    const pSpace = spacingMap[theme.paragraphSpacing] || '0.85em';

    const tableRules = theme.tableStyle === 'bordered'
        ? '.gd-table th, .gd-table td { border: 1px solid var(--doc-border); }'
        : theme.tableStyle === 'academic-booktabs'
            ? '.gd-table { border-top: 2px solid var(--doc-title); border-bottom: 2px solid var(--doc-title); } .gd-table thead th { border-bottom: 1px solid var(--doc-title); background: transparent; }'
            : theme.tableStyle === 'striped'
                ? '.gd-table tbody tr:nth-child(even) { background: var(--doc-surface); } .gd-table th, .gd-table td { border-bottom: 1px solid var(--doc-border); }'
                : '.gd-table th, .gd-table td { border-bottom: 1px solid var(--doc-border); }';

    return `
:root {
    --doc-bg: ${theme.background};
    --doc-surface: ${theme.surface};
    --doc-title: ${theme.titleColor};
    --doc-body: ${theme.bodyColor};
    --doc-muted: ${theme.mutedColor};
    --doc-accent: ${theme.accentColor};
    --doc-border: ${theme.borderColor};
    --doc-diff-add-bg: ${theme.diffAddedBg};
    --doc-diff-add-fg: ${theme.diffAddedFg};
    --doc-diff-del-bg: ${theme.diffRemovedBg};
    --doc-diff-del-fg: ${theme.diffRemovedFg};
}
@page {
    size: ${theme.pageSize};
    margin: ${margin};
}
.gd-doc-root {
    background: var(--doc-bg);
    color: var(--doc-body);
    font-family: ${theme.bodyFont};
    font-size: ${theme.bodySize}pt;
    line-height: ${theme.lineHeight};
    box-sizing: border-box;
}
.gd-doc-root * { box-sizing: border-box; }
.gd-doc-header {
    margin-bottom: 1.5em;
    padding-bottom: 1em;
    border-bottom: 2px solid var(--doc-border);
}
.gd-doc-title {
    margin: 0 0 0.25em 0;
    font-family: ${theme.headingFont};
    font-size: calc(2.1em * ${theme.headingScale});
    font-weight: 800;
    line-height: 1.15;
    color: var(--doc-title);
}
.gd-doc-subtitle {
    margin: 0 0 0.5em 0;
    font-size: 1.15em;
    color: var(--doc-muted);
}
.gd-doc-meta {
    font-size: 0.88em;
    color: var(--doc-muted);
    display: flex;
    flex-wrap: wrap;
    gap: 1em;
}
.gd-h1, .gd-h2, .gd-h3, .gd-h4, .gd-h5, .gd-h6 {
    font-family: ${theme.headingFont};
    color: var(--doc-title);
    font-weight: 700;
    line-height: 1.25;
    margin: 1.35em 0 0.5em 0;
    break-after: avoid;
}
.gd-h1 { font-size: calc(1.75em * ${theme.headingScale}); }
.gd-h2 { font-size: calc(1.4em * ${theme.headingScale}); border-bottom: 1px solid var(--doc-border); padding-bottom: 0.2em; }
.gd-h3 { font-size: calc(1.18em * ${theme.headingScale}); }
.gd-h4 { font-size: calc(1.05em * ${theme.headingScale}); }
.gd-p { margin: 0 0 ${pSpace} 0; }
.gd-doc-root a { color: var(--doc-accent); text-decoration: none; border-bottom: 1px solid color-mix(in srgb, var(--doc-accent) 40%, transparent); }
.gd-list { margin: 0 0 ${pSpace} 0; padding-left: 1.5em; }
.gd-list li { margin: 0.25em 0; }
.gd-list li > .gd-p:last-child { margin-bottom: 0; }
.gd-task-item { list-style: none; margin-left: -1.2em; }
.gd-inline-code {
    font-family: ${theme.codeFont};
    font-size: 0.88em;
    background: var(--doc-surface);
    border: 1px solid var(--doc-border);
    border-radius: 4px;
    padding: 0.1em 0.35em;
}
.gd-code-block {
    position: relative;
    background: var(--doc-surface);
    border: 1px solid var(--doc-border);
    border-radius: 6px;
    margin: 0 0 ${pSpace} 0;
    overflow: hidden;
    break-inside: avoid;
}
.gd-code-block pre {
    margin: 0;
    padding: 0.85em 1em;
    overflow-x: auto;
    font-family: ${theme.codeFont};
    font-size: 0.86em;
    line-height: 1.45;
}
.gd-code-lang {
    position: absolute;
    top: 4px;
    right: 8px;
    font-size: 0.72em;
    color: var(--doc-muted);
    text-transform: uppercase;
}
.gd-math-block {
    margin: 0 0 ${pSpace} 0;
    padding: 0.75em 1em;
    text-align: center;
    font-family: ${theme.codeFont};
    background: var(--doc-surface);
    border-radius: 6px;
}
.gd-quote {
    margin: 0 0 ${pSpace} 0;
    padding: 0.25em 1em;
    border-left: 3px solid var(--doc-accent);
    color: var(--doc-muted);
}
.gd-callout {
    margin: 0 0 ${pSpace} 0;
    padding: 0.75em 1em;
    background: var(--doc-surface);
    border-left: 4px solid var(--callout-color, var(--doc-accent));
    border-radius: 0 6px 6px 0;
    break-inside: avoid;
}
.gd-callout-title {
    font-weight: 700;
    color: var(--callout-color, var(--doc-accent));
    margin-bottom: 0.35em;
    font-size: 0.92em;
    text-transform: uppercase;
    letter-spacing: 0.03em;
}
.gd-table-wrap { margin: 0 0 ${pSpace} 0; overflow-x: auto; break-inside: avoid; }
.gd-table { width: 100%; border-collapse: collapse; font-size: 0.93em; }
.gd-table th, .gd-table td { padding: 0.5em 0.75em; text-align: left; vertical-align: top; }
.gd-table thead th { font-weight: 700; color: var(--doc-title); background: var(--doc-surface); }
${tableRules}
.gd-figure { margin: 1em 0; text-align: center; break-inside: avoid; }
.gd-figure img { max-width: 100%; height: auto; border-radius: 4px; }
.gd-figure figcaption { margin-top: 0.4em; font-size: 0.88em; color: var(--doc-muted); }
.gd-hr { border: none; border-top: 1px solid var(--doc-border); margin: 1.5em 0; }
.gd-page-break { page-break-after: always; break-after: page; height: 1px; }
.gd-toc {
    background: var(--doc-surface);
    border: 1px solid var(--doc-border);
    border-radius: 6px;
    padding: 0.85em 1.1em;
    margin: 0 0 1.4em 0;
}
.gd-toc-title { font-weight: 700; margin-bottom: 0.4em; color: var(--doc-title); }
.gd-toc ul { margin: 0; padding-left: 1.2em; list-style: none; }
.gd-toc li { margin: 0.2em 0; }
.gd-footnotes { margin-top: 2em; padding-top: 1em; border-top: 1px solid var(--doc-border); font-size: 0.88em; color: var(--doc-muted); }
.gd-diff-add { background: var(--doc-diff-add-bg); color: var(--doc-diff-add-fg); text-decoration: none; padding: 0 2px; border-radius: 2px; }
.gd-diff-del { background: var(--doc-diff-del-bg); color: var(--doc-diff-del-fg); padding: 0 2px; border-radius: 2px; }
.gd-block-add { background: var(--doc-diff-add-bg); border-left: 3px solid var(--doc-diff-add-fg); padding-left: 0.5em; }
.gd-block-del { background: var(--doc-diff-del-bg); border-left: 3px solid var(--doc-diff-del-fg); padding-left: 0.5em; opacity: 0.85; }
.gd-block-mod { border-left: 3px solid var(--doc-accent); padding-left: 0.5em; }
.gd-block-add .gd-block-add,
.gd-block-del .gd-block-del,
.gd-block-mod .gd-block-mod { border-left: none; padding-left: 0; }
`;
}

export function renderDocumentToHtml(doc: GDDocument, options: RenderHtmlOptions = {}): string {
    const theme = options.theme ?? resolveDocumentTheme();
    const diffStyle = options.diffStyle ?? 'redline';
    const outline = extractOutline(doc);
    const headingIds = new Map<number, string>(outline.map(o => [o.blockIndex, o.id]));

    const headerParts: string[] = [];
    if (doc.meta.title) headerParts.push(`<h1 class="gd-doc-title">${escapeHtml(doc.meta.title)}</h1>`);
    if (doc.meta.subtitle) headerParts.push(`<div class="gd-doc-subtitle">${escapeHtml(doc.meta.subtitle)}</div>`);
    const metaItems: string[] = [];
    if (doc.meta.authors?.length) metaItems.push(`<span>${escapeHtml(doc.meta.authors.join(', '))}</span>`);
    if (doc.meta.date) metaItems.push(`<span>${escapeHtml(doc.meta.date)}</span>`);
    if (metaItems.length > 0) headerParts.push(`<div class="gd-doc-meta">${metaItems.join('')}</div>`);
    const headerHtml = headerParts.length > 0 ? `<header class="gd-doc-header">${headerParts.join('')}</header>` : '';

    let tocHtml = '';
    if (options.includeToc && outline.length > 0) {
        const items = outline
            .map(o => `<li style="padding-left:${(o.level - 1) * 14}px"><a href="#${escapeHtml(o.id)}">${escapeHtml(o.title)}</a></li>`)
            .join('');
        tocHtml = `<nav class="gd-toc"><div class="gd-toc-title">Table of Contents</div><ul>${items}</ul></nav>`;
    }

    const bodyHtml = renderBlocks(doc.blocks, doc, diffStyle, headingIds);

    const fnKeys = Object.keys(doc.footnotes);
    const fnHtml = fnKeys.length > 0
        ? `<section class="gd-footnotes"><ol>${fnKeys.map(id => `<li id="fn-${escapeHtml(id)}">${renderBlocks(doc.footnotes[id], doc, diffStyle, new Map())}</li>`).join('')}</ol></section>`
        : '';

    const fragment = `<div class="gd-doc-root">${headerHtml}${tocHtml}${bodyHtml}${fnHtml}</div>`;
    if (options.standalone === false) return fragment;

    const css = buildDocumentCss(theme);
    const title = escapeHtml(doc.meta.title || 'Document');
    return `<!DOCTYPE html>
<html lang="${escapeHtml(doc.meta.language || 'en')}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${title}</title>
<style>
body { margin: 0; padding: 0; background: ${theme.background}; }
${css}
@media screen {
    .gd-doc-root { max-width: 820px; margin: 0 auto; padding: 48px 56px; }
}
</style>
</head>
<body>
${fragment}
</body>
</html>`;
}
