import { ExecuteNode } from '@gravitydock/types';
import type { GravityDockAPI, InputDefinition, OutputDefinition, PropertyDefinition } from '@gravitydock/types';
import { DocumentsCategory } from '../../categories';
import { encodeDocument, extensionOf } from '../../codecs';
import { renderDocumentToHtml } from '../../core/renderHtml';
import { writeBytes, writeText } from '../../io/files';
import { isDocument } from '../../model/document';
import { buildDocumentStyleProperties, resolveDocumentTheme } from '../../themes';

declare const gravityDock: GravityDockAPI;

export class WriteDocumentNode extends ExecuteNode {
    readonly typeId = 'documents.write';
    readonly displayName = 'Write Document';
    readonly description = 'Writes a document to disk as PDF, DOCX, HTML, Markdown, LaTeX, EPUB, IPYNB, JSON, or text.';
    readonly category = DocumentsCategory;
    readonly visible = true;

    readonly inputs: InputDefinition[] = [
        { name: 'Document', acceptsType: 'core:document' },
        { name: 'Path', acceptsType: ['core:path', 'core:string'] }
    ];

    readonly outputs: OutputDefinition[] = [
        { name: 'Path', outputType: 'core:path' },
        { name: 'Bytes', outputType: 'core:number' }
    ];

    readonly properties: PropertyDefinition[] = [
        { name: 'path', label: 'Output Path', type: 'filepath', defaultValue: '' },
        {
            name: 'format',
            label: 'Format',
            type: 'select',
            defaultValue: 'auto',
            options: [
                { label: 'Auto (from extension)', value: 'auto' },
                { label: 'PDF (.pdf)', value: 'pdf' },
                { label: 'Word Document (.docx)', value: 'docx' },
                { label: 'HTML (.html)', value: 'html' },
                { label: 'Markdown (.md)', value: 'markdown' },
                { label: 'LaTeX (.tex)', value: 'latex' },
                { label: 'EPUB (.epub)', value: 'epub' },
                { label: 'Jupyter Notebook (.ipynb)', value: 'ipynb' },
                { label: 'GDDocument JSON (.gddoc.json)', value: 'json' },
                { label: 'Plain Text (.txt)', value: 'txt' }
            ]
        },
        { name: 'includeToc', label: 'Include Table of Contents', type: 'boolean', defaultValue: false },
        {
            name: 'diffStyle',
            label: 'Diff Output Mode',
            type: 'select',
            defaultValue: 'redline',
            options: [
                { label: 'Redline (show changes)', value: 'redline' },
                { label: 'Clean New (accept all)', value: 'clean-new' },
                { label: 'Clean Old (reject all)', value: 'clean-old' }
            ]
        },
        ...buildDocumentStyleProperties()
    ];

    async evaluate(inputs: Record<string, any>, properties: Record<string, any>): Promise<Record<string, any>> {
        const doc = inputs['Document'];
        if (!isDocument(doc)) throw new Error('Write Document requires a valid core:document input.');

        const path = String(inputs['Path'] ?? properties['path'] ?? '').trim();
        if (!path) throw new Error('Write Document requires an output path.');

        const requested = String(properties['format'] || 'auto');
        const format = requested === 'auto' ? (extensionOf(path) || 'markdown') : requested;
        const theme = resolveDocumentTheme(properties);
        const includeToc = Boolean(properties['includeToc']);
        const diffStyle = (properties['diffStyle'] || 'redline') as 'redline' | 'clean-new' | 'clean-old';

        if (format === 'pdf') {
            const html = renderDocumentToHtml(doc, { theme, standalone: true, includeToc, diffStyle });
            const pdfApi = (gravityDock as any).document;
            if (pdfApi && typeof pdfApi.printHtmlToPdf === 'function') {
                const bytes: Uint8Array = await pdfApi.printHtmlToPdf({
                    html,
                    path,
                    pageSize: theme.pageSize,
                    margins: theme.margins
                });
                return { Path: path, Bytes: bytes?.byteLength ?? 0 };
            }
            throw new Error('Host PDF print bridge is unavailable in this environment.');
        }

        const encoded = await encodeDocument(doc, format, {
            theme,
            standalone: true,
            includeToc,
            diffStyle
        });

        if (typeof encoded === 'string') {
            await writeText(path, encoded);
            return { Path: path, Bytes: new TextEncoder().encode(encoded).byteLength };
        }
        await writeBytes(path, encoded);
        return { Path: path, Bytes: encoded.byteLength };
    }
}
