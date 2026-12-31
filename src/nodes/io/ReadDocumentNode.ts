import { ExecuteNode } from '@gravitydock/types';
import type { InputDefinition, OutputDefinition, PropertyDefinition } from '@gravitydock/types';
import { DocumentsCategory } from '../../categories';
import { decodeDocument } from '../../codecs';
import { readBytes } from '../../io/files';
import { computeDocumentStats } from '../../model/document';

export class ReadDocumentNode extends ExecuteNode {
    readonly typeId = 'documents.read';
    readonly displayName = 'Read Document';
    readonly description = 'Reads a document file from disk and decodes it with summary statistics and warnings.';
    readonly category = DocumentsCategory;
    readonly visible = true;
    readonly hydrationPolicy = 'lazy' as const;

    readonly inputs: InputDefinition[] = [
        { name: 'Path', acceptsType: ['core:path', 'core:string'] }
    ];

    readonly outputs: OutputDefinition[] = [
        { name: 'Document', outputType: 'core:document' },
        { name: 'Info', outputType: 'core:data' }
    ];

    readonly properties: PropertyDefinition[] = [
        { name: 'path', label: 'File Path', type: 'filepath', defaultValue: '' },
        {
            name: 'format',
            label: 'Format',
            type: 'select',
            defaultValue: 'auto',
            options: [
                { label: 'Auto-detect', value: 'auto' },
                { label: 'Markdown (.md)', value: 'markdown' },
                { label: 'Word Document (.docx)', value: 'docx' },
                { label: 'HTML (.html)', value: 'html' },
                { label: 'PDF (.pdf)', value: 'pdf' },
                { label: 'LaTeX (.tex)', value: 'latex' },
                { label: 'EPUB (.epub)', value: 'epub' },
                { label: 'Jupyter Notebook (.ipynb)', value: 'ipynb' },
                { label: 'GDDocument JSON (.gddoc.json)', value: 'json' },
                { label: 'Plain Text (.txt)', value: 'txt' }
            ]
        },
        {
            name: 'articleMode',
            label: 'HTML Article Mode (strip nav/footer)',
            type: 'boolean',
            defaultValue: false
        }
    ];

    async evaluate(inputs: Record<string, any>, properties: Record<string, any>): Promise<Record<string, any>> {
        const extractPath = (v: any): string => {
            if (typeof v === 'string') return v.trim();
            if (v && typeof v === 'object' && typeof v.path === 'string') return v.path.trim();
            return '';
        };
        const path = extractPath(inputs['Path']) || extractPath(properties['path']);
        if (!path) throw new Error('Read Document requires a file path.');

        const format = String(properties['format'] || 'auto');
        const bytes = await readBytes(path);
        const doc = await decodeDocument(bytes, format, {
            path,
            articleMode: Boolean(properties['articleMode'])
        });

        const stats = computeDocumentStats(doc);
        return {
            Document: doc,
            Info: {
                path,
                format: doc.meta.source?.format || format,
                title: doc.meta.title,
                ...stats,
                warnings: doc.meta.warnings
            }
        };
    }
}
