import type { Block, GDDocument, Inline, ListItem, TableRow } from '@gravitydock/types';
import { createDocument, inlinesToText, slugify } from '../model/document';
import { resolveDocumentTheme } from '../themes';
import type { DocumentCodec } from './registry';

function decodeUtf8(input: Uint8Array | string): string {
    return typeof input === 'string' ? input : new TextDecoder('utf-8').decode(input);
}

function escapeLatex(text: string): string {
    return text
        .replace(/\\/g, '\\textbackslash{}')
        .replace(/([&%$#_{}])/g, '\\$1')
        .replace(/~/g, '\\textasciitilde{}')
        .replace(/\^/g, '\\textasciicircum{}');
}

function serializeInlinesTex(inlines: Inline[]): string {
    let out = '';
    for (const node of inlines) {
        switch (node.kind) {
            case 'text': {
                const esc = escapeLatex(node.value);
                if (node.diff === 'added') out += `\\textcolor{gdDiffAdd}{${esc}}`;
                else if (node.diff === 'removed') out += `\\textcolor{gdDiffDel}{\\sout{${esc}}}`;
                else out += esc;
                break;
            }
            case 'strong':
                out += `\\textbf{${serializeInlinesTex(node.children)}}`;
                break;
            case 'emphasis':
                out += `\\textit{${serializeInlinesTex(node.children)}}`;
                break;
            case 'strikethrough':
                out += `\\sout{${serializeInlinesTex(node.children)}}`;
                break;
            case 'underline':
                out += `\\underline{${serializeInlinesTex(node.children)}}`;
                break;
            case 'superscript':
                out += `\\textsuperscript{${serializeInlinesTex(node.children)}}`;
                break;
            case 'subscript':
                out += `\\textsubscript{${serializeInlinesTex(node.children)}}`;
                break;
            case 'code':
                out += `\\texttt{${escapeLatex(node.value)}}`;
                break;
            case 'math':
                out += `$${node.value}$`;
                break;
            case 'link':
                out += `\\href{${node.url}}{${serializeInlinesTex(node.children)}}`;
                break;
            case 'image':
                out += `\\includegraphics[width=0.8\\linewidth]{${node.url || node.assetId || 'image'}}`;
                break;
            case 'footnoteRef':
                out += `\\footnotemark[${node.id}]`;
                break;
            case 'citation':
                out += `\\cite{${node.keys.join(',')}}`;
                break;
            case 'hardBreak':
                out += ' \\\\\n';
                break;
            case 'raw':
                if (node.format === 'latex') out += node.value;
                break;
        }
    }
    return out;
}

function serializeBlocksTex(blocks: Block[], diffStyle: 'redline' | 'clean-new' | 'clean-old'): string {
    const out: string[] = [];
    const secCmds = ['section', 'subsection', 'subsubsection', 'paragraph', 'subparagraph', 'subparagraph'];

    for (const block of blocks) {
        if ('diff' in block) {
            if (diffStyle === 'clean-new' && block.diff === 'removed') continue;
            if (diffStyle === 'clean-old' && block.diff === 'added') continue;
        }
        switch (block.kind) {
            case 'heading': {
                const cmd = secCmds[Math.min(block.level - 1, secCmds.length - 1)];
                out.push(`\\${cmd}{${serializeInlinesTex(block.children)}}`);
                break;
            }
            case 'paragraph':
                out.push(serializeInlinesTex(block.children));
                break;
            case 'list': {
                const env = block.ordered ? 'enumerate' : 'itemize';
                const items = block.items.map(it => `  \\item ${serializeBlocksTex(it.children, diffStyle)}`).join('\n');
                out.push(`\\begin{${env}}\n${items}\n\\end{${env}}`);
                break;
            }
            case 'table': {
                const colCount = Math.max(block.headers[0]?.cells.length || 0, ...block.rows.map(r => r.cells.length), 1);
                const spec = Array.from({ length: colCount }, (_, i) => {
                    const a = block.alignments?.[i];
                    return a === 'center' ? 'c' : a === 'right' ? 'r' : 'l';
                }).join('');
                const renderRow = (r: TableRow) =>
                    r.cells.map(c => serializeBlocksTex(c.children, diffStyle).replace(/\n+/g, ' ')).join(' & ') + ' \\\\';
                const head = block.headers.map(renderRow).join('\n');
                const body = block.rows.map(renderRow).join('\n');
                out.push(`\\begin{table}[h]\n\\centering\n\\begin{tabular}{${spec}}\n\\toprule\n${head}\n\\midrule\n${body}\n\\bottomrule\n\\end{tabular}\n\\end{table}`);
                break;
            }
            case 'code':
                out.push(`\\begin{lstlisting}${block.language ? `[language=${block.language}]` : ''}\n${block.value}\n\\end{lstlisting}`);
                break;
            case 'math':
                out.push(`\\[\n${block.value}\n\\]`);
                break;
            case 'blockquote':
                out.push(`\\begin{quote}\n${serializeBlocksTex(block.children, diffStyle)}\n\\end{quote}`);
                break;
            case 'callout':
                out.push(`\\begin{quote}\n\\textbf{${escapeLatex(block.title || block.calloutKind.toUpperCase())}:} ${serializeBlocksTex(block.children, diffStyle)}\n\\end{quote}`);
                break;
            case 'figure': {
                const target = block.url || block.assetId || 'figure';
                const cap = block.caption ? `\n\\caption{${serializeInlinesTex(block.caption)}}` : '';
                out.push(`\\begin{figure}[h]\n\\centering\n\\includegraphics[width=0.85\\linewidth]{${target}}${cap}\n\\end{figure}`);
                break;
            }
            case 'definitionList':
                out.push(`\\begin{description}\n${block.items.map(it => `  \\item[${serializeInlinesTex(it.term)}] ${it.definitions.map(d => serializeBlocksTex(d, diffStyle)).join(' ')}`).join('\n')}\n\\end{description}`);
                break;
            case 'thematicBreak':
                out.push('\\hrulefill');
                break;
            case 'pageBreak':
                out.push('\\newpage');
                break;
            case 'raw':
                if (block.format === 'latex') out.push(block.value);
                break;
        }
    }

    return out.join('\n\n');
}

function parseTexInlines(text: string): Inline[] {
    const out: Inline[] = [];
    let i = 0;

    const pushText = (val: string) => {
        if (!val) return;
        const last = out[out.length - 1];
        if (last && last.kind === 'text' && !last.diff) last.value += val;
        else out.push({ kind: 'text', value: val });
    };

    const readBraced = (start: number): { content: string; next: number } | null => {
        if (text[start] !== '{') return null;
        let depth = 0;
        for (let k = start; k < text.length; k++) {
            if (text[k] === '{' && text[k - 1] !== '\\') depth++;
            else if (text[k] === '}' && text[k - 1] !== '\\') {
                depth--;
                if (depth === 0) return { content: text.slice(start + 1, k), next: k + 1 };
            }
        }
        return null;
    };

    while (i < text.length) {
        if (text[i] === '$' && text[i + 1] !== '$') {
            const close = text.indexOf('$', i + 1);
            if (close > i + 1) {
                out.push({ kind: 'math', value: text.slice(i + 1, close) });
                i = close + 1;
                continue;
            }
        }

        if (text[i] === '\\') {
            const cmdMatch = /^\\([A-Za-z]+)/.exec(text.slice(i));
            if (cmdMatch) {
                const cmd = cmdMatch[1];
                let pos = i + 1 + cmd.length;
                if (cmd === 'textbf' || cmd === 'emph' || cmd === 'textit' || cmd === 'texttt' || cmd === 'underline' || cmd === 'sout') {
                    const arg = readBraced(pos);
                    if (arg) {
                        if (cmd === 'textbf') out.push({ kind: 'strong', children: parseTexInlines(arg.content) });
                        else if (cmd === 'emph' || cmd === 'textit') out.push({ kind: 'emphasis', children: parseTexInlines(arg.content) });
                        else if (cmd === 'texttt') out.push({ kind: 'code', value: arg.content });
                        else if (cmd === 'underline') out.push({ kind: 'underline', children: parseTexInlines(arg.content) });
                        else out.push({ kind: 'strikethrough', children: parseTexInlines(arg.content) });
                        i = arg.next;
                        continue;
                    }
                }
                if (cmd === 'href') {
                    const urlArg = readBraced(pos);
                    const lblArg = urlArg ? readBraced(urlArg.next) : null;
                    if (urlArg && lblArg) {
                        out.push({ kind: 'link', url: urlArg.content, children: parseTexInlines(lblArg.content) });
                        i = lblArg.next;
                        continue;
                    }
                }
                if (cmd === 'cite' || cmd === 'citep' || cmd === 'citet') {
                    const arg = readBraced(pos);
                    if (arg) {
                        out.push({ kind: 'citation', keys: arg.content.split(',').map(s => s.trim()).filter(Boolean) });
                        i = arg.next;
                        continue;
                    }
                }
                const arg = readBraced(pos);
                if (arg) {
                    out.push({ kind: 'raw', format: 'latex', value: text.slice(i, arg.next) });
                    i = arg.next;
                    continue;
                }
                out.push({ kind: 'raw', format: 'latex', value: `\\${cmd}` });
                i = pos;
                continue;
            }
        }

        pushText(text[i]);
        i++;
    }

    return out;
}

export const latexCodec: DocumentCodec = {
    id: 'latex',
    label: 'LaTeX (.tex)',
    extensions: ['tex', 'latex'],
    mimeTypes: ['application/x-tex'],
    capabilities: {
        read: true,
        write: true,
        styledWrite: true,
        binary: false,
        preservesAssets: false,
        lossyRead: true
    },
    sniff(_head, textSample = ''): boolean {
        return /\\(documentclass|begin\{document\}|section\{)/.test(textSample);
    },
    async decode(input, options): Promise<GDDocument> {
        const raw = decodeUtf8(input);
        const titleMatch = /\\title\{([^}]*)\}/.exec(raw);
        const authorMatch = /\\author\{([^}]*)\}/.exec(raw);
        const docBodyMatch = /\\begin\{document\}([\s\S]*?)\\end\{document\}/.exec(raw);
        const body = (docBodyMatch ? docBodyMatch[1] : raw)
            .replace(/%.*$/gm, '')
            .replace(/\\maketitle\b/g, '');

        const blocks: Block[] = [];
        const chunks = body.split(/\n{2,}/).map(s => s.trim()).filter(Boolean);
        const secMap: Record<string, 1 | 2 | 3 | 4 | 5> = {
            section: 1,
            subsection: 2,
            subsubsection: 3,
            paragraph: 4,
            subparagraph: 5
        };

        for (const chunk of chunks) {
            const secM = /^\\(section|subsection|subsubsection|paragraph|subparagraph)\*?\{([\s\S]*)\}$/.exec(chunk);
            if (secM) {
                const level = secMap[secM[1]];
                const children = parseTexInlines(secM[2]);
                blocks.push({ kind: 'heading', id: slugify(inlinesToText(children)), level, children });
                continue;
            }
            const mathM = /^\\\[([\s\S]*?)\\\]$|^\$\$([\s\S]*?)\$\$$/.exec(chunk);
            if (mathM) {
                blocks.push({ kind: 'math', value: (mathM[1] || mathM[2] || '').trim() });
                continue;
            }
            const listM = /^\\begin\{(itemize|enumerate)\}([\s\S]*?)\\end\{\1\}$/.exec(chunk);
            if (listM) {
                const ordered = listM[1] === 'enumerate';
                const items: ListItem[] = listM[2]
                    .split(/\\item\b/)
                    .map(s => s.trim())
                    .filter(Boolean)
                    .map(it => ({ children: [{ kind: 'paragraph', children: parseTexInlines(it) }] }));
                blocks.push({ kind: 'list', ordered, items });
                continue;
            }
            const quoteM = /^\\begin\{quote\}([\s\S]*?)\\end\{quote\}$/.exec(chunk);
            if (quoteM) {
                blocks.push({ kind: 'blockquote', children: [{ kind: 'paragraph', children: parseTexInlines(quoteM[1].trim()) }] });
                continue;
            }
            const codeM = /^\\begin\{(?:lstlisting|verbatim)\}(?:\[[^\]]*\])?\n?([\s\S]*?)\\end\{(?:lstlisting|verbatim)\}$/.exec(chunk);
            if (codeM) {
                blocks.push({ kind: 'code', value: codeM[1].replace(/\n$/, '') });
                continue;
            }
            if (chunk === '\\newpage' || chunk === '\\clearpage') {
                blocks.push({ kind: 'pageBreak' });
                continue;
            }
            if (chunk.startsWith('\\begin{')) {
                blocks.push({ kind: 'raw', format: 'latex', value: chunk });
                continue;
            }
            blocks.push({ kind: 'paragraph', children: parseTexInlines(chunk) });
        }

        return createDocument({
            meta: {
                ...(titleMatch ? { title: titleMatch[1].trim() } : {}),
                ...(authorMatch ? { authors: [authorMatch[1].trim()] } : {}),
                source: { format: 'latex', ...(options.path ? { path: options.path } : {}) },
                warnings: [
                    { codec: 'latex', message: 'LaTeX reader supports standard document constructs; custom macros are preserved as raw blocks.' }
                ],
                history: ['read:latex']
            },
            blocks
        });
    },
    async encode(doc, options): Promise<string> {
        const theme = options.theme ?? resolveDocumentTheme();
        const diffStyle = options.diffStyle ?? 'redline';
        const docClass = options.documentClass || 'article';
        const paper = theme.pageSize === 'A4' ? 'a4paper' : theme.pageSize === 'Legal' ? 'legalpaper' : 'letterpaper';
        const margin = theme.margins === 'narrow' ? '0.6in' : theme.margins === 'wide' ? '1.25in' : '1in';
        const body = serializeBlocksTex(doc.blocks, diffStyle);

        if (options.standalone === false) return body;

        const accentHex = theme.accentColor.replace(/^#/, '');
        const titleBlock = doc.meta.title
            ? `\\title{${escapeLatex(doc.meta.title)}}\n${doc.meta.authors?.length ? `\\author{${escapeLatex(doc.meta.authors.join(', '))}}\n` : ''}${doc.meta.date ? `\\date{${escapeLatex(doc.meta.date)}}\n` : ''}`
            : '';

        return `\\documentclass[${Math.round(theme.bodySize)}pt,${paper}]{${docClass}}
\\usepackage[utf8]{inputenc}
\\usepackage[T1]{fontenc}
\\usepackage[margin=${margin}]{geometry}
\\usepackage{amsmath,amssymb,graphicx,booktabs,hyperref,listings,xcolor}
\\usepackage[normalem]{ulem}
\\definecolor{gdAccent}{HTML}{${/^[0-9a-fA-F]{6}$/.test(accentHex) ? accentHex : '3B82F6'}}
\\definecolor{gdDiffAdd}{HTML}{166534}
\\definecolor{gdDiffDel}{HTML}{991B1B}
\\hypersetup{colorlinks=true,linkcolor=gdAccent,urlcolor=gdAccent}
${titleBlock}\\begin{document}
${doc.meta.title ? '\\maketitle\n' : ''}${options.includeToc ? '\\tableofcontents\n\\newpage\n' : ''}${body}
\\end{document}
`;
    }
};
