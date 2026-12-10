import { unzlibSync } from 'fflate';
import type { Block, GDDocument } from '@gravitydock/types';
import { createDocument } from '../model/document';
import type { DocumentCodec } from './registry';

function decodePdfLiteralString(raw: string): string {
    let out = '';
    for (let i = 0; i < raw.length; i++) {
        if (raw[i] === '\\' && i + 1 < raw.length) {
            const next = raw[i + 1];
            if (next === 'n') { out += '\n'; i++; }
            else if (next === 'r') { out += '\r'; i++; }
            else if (next === 't') { out += '\t'; i++; }
            else if (next === '(' || next === ')' || next === '\\') { out += next; i++; }
            else if (/[0-7]/.test(next)) {
                const oct = raw.slice(i + 1, i + 4).match(/^[0-7]{1,3}/)?.[0] || '';
                if (oct) {
                    out += String.fromCharCode(Number.parseInt(oct, 8));
                    i += oct.length;
                }
            } else {
                out += next;
                i++;
            }
        } else {
            out += raw[i];
        }
    }
    return out;
}

function extractTextFromContentStream(streamText: string): string[] {
    const lines: string[] = [];
    const btEtRegex = /BT\b([\s\S]*?)\bET/g;
    let match: RegExpExecArray | null;

    while ((match = btEtRegex.exec(streamText)) !== null) {
        const block = match[1];
        const parts: string[] = [];
        const tjRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj|\[(.*?)\]\s*TJ/gs;
        let tjMatch: RegExpExecArray | null;

        while ((tjMatch = tjRegex.exec(block)) !== null) {
            if (tjMatch[1] !== undefined) {
                parts.push(decodePdfLiteralString(tjMatch[1]));
            } else if (tjMatch[2] !== undefined) {
                const innerRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
                let inner: RegExpExecArray | null;
                while ((inner = innerRegex.exec(tjMatch[2])) !== null) {
                    parts.push(decodePdfLiteralString(inner[1]));
                }
            }
        }
        const joined = parts.join('').replace(/\s+/g, ' ').trim();
        if (joined) lines.push(joined);
    }
    return lines;
}

function extractPdfTextBlocks(bytes: Uint8Array): { lines: string[]; pageCount: number } {
    const latin = new TextDecoder('latin1').decode(bytes);
    const pageMatches = latin.match(/\/Type\s*\/Page\b/g);
    const pageCount = pageMatches ? Math.max(1, pageMatches.length) : 1;

    const allLines: string[] = [];
    const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
    let match: RegExpExecArray | null;

    while ((match = streamRegex.exec(latin)) !== null) {
        const rawStr = match[1];
        const rawBytes = new Uint8Array(rawStr.length);
        for (let i = 0; i < rawStr.length; i++) rawBytes[i] = rawStr.charCodeAt(i);

        let decodedText = rawStr;
        if (rawBytes.length >= 2 && rawBytes[0] === 0x78) {
            try {
                const inflated = unzlibSync(rawBytes);
                decodedText = new TextDecoder('latin1').decode(inflated);
            } catch {
                decodedText = rawStr;
            }
        }
        allLines.push(...extractTextFromContentStream(decodedText));
    }

    return { lines: allLines, pageCount };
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
        const { lines, pageCount } = extractPdfTextBlocks(input);
        const blocks: Block[] = lines.map(line => ({
            kind: 'paragraph',
            children: [{ kind: 'text', value: line }]
        }));

        const warnings = [
            {
                codec: 'pdf',
                message: 'PDF structure is heuristically extracted; complex layouts, custom font encodings, or scanned pages may be incomplete.'
            }
        ];
        if (blocks.length === 0) {
            warnings.push({
                codec: 'pdf',
                message: 'No extractable text streams were found (the PDF may be image-only or use custom CMap font encoding).'
            });
        }

        return createDocument({
            meta: {
                source: { format: 'pdf', pages: pageCount, ...(options.path ? { path: options.path } : {}) },
                warnings,
                history: ['read:pdf']
            },
            blocks
        });
    }
};
