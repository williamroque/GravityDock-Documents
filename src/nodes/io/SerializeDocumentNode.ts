import { BaseNode } from '@gravitydock/types';
import type { InputDefinition, OutputDefinition, PropertyDefinition } from '@gravitydock/types';
import { DocumentsCategory } from '../../categories';
import { encodeDocument } from '../../codecs';
import { isDocument } from '../../model/document';
import { resolveDocumentTheme } from '../../themes';

export class SerializeDocumentNode extends BaseNode {
    readonly typeId = 'documents.serialize';
    readonly displayName = 'Serialize Document';
    readonly description = 'Serializes a document to Markdown, HTML, LaTeX, Jupyter Notebook, JSON, or plain text.';
    readonly category = DocumentsCategory;
    readonly visible = true;

    readonly inputs: InputDefinition[] = [
        { name: 'Document', acceptsType: 'core:document' }
    ];

    readonly outputs: OutputDefinition[] = [
        { name: 'Text', outputType: 'core:string' }
    ];

    readonly properties: PropertyDefinition[] = [
        {
            name: 'format',
            label: 'Format',
            type: 'select',
            defaultValue: 'markdown',
            options: [
                { label: 'Markdown', value: 'markdown' },
                { label: 'HTML (Standalone)', value: 'html' },
                { label: 'HTML (Fragment)', value: 'html-fragment' },
                { label: 'LaTeX (.tex)', value: 'latex' },
                { label: 'Jupyter Notebook (.ipynb)', value: 'ipynb' },
                { label: 'GDDocument JSON', value: 'json' },
                { label: 'Plain Text', value: 'txt' }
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
        }
    ];

    async evaluate(inputs: Record<string, any>, properties: Record<string, any>): Promise<Record<string, any>> {
        const doc = inputs['Document'];
        if (!isDocument(doc)) throw new Error('Serialize Document requires a valid core:document input.');

        const rawFmt = String(properties['format'] || 'markdown');
        const isFragment = rawFmt === 'html-fragment';
        const format = isFragment ? 'html' : rawFmt;

        const out = await encodeDocument(doc, format, {
            theme: resolveDocumentTheme(properties),
            standalone: !isFragment,
            includeToc: Boolean(properties['includeToc']),
            diffStyle: (properties['diffStyle'] || 'redline') as 'redline' | 'clean-new' | 'clean-old'
        });

        return {
            Text: typeof out === 'string' ? out : new TextDecoder('utf-8').decode(out)
        };
    }
}
