import { BaseNode } from '@gravitydock/types';
import type { InputDefinition, OutputDefinition, PropertyDefinition } from '@gravitydock/types';
import { DocumentsCategory } from '../../categories';
import { decodeDocument } from '../../codecs';

export class ParseDocumentNode extends BaseNode {
    readonly typeId = 'documents.parse';
    readonly displayName = 'Parse Document';
    readonly description = 'Parses text in Markdown, HTML, LaTeX, Jupyter, JSON, or plain text format into a document.';
    readonly category = DocumentsCategory;
    readonly visible = true;

    readonly inputs: InputDefinition[] = [
        { name: 'Text', acceptsType: 'core:string' }
    ];

    readonly outputs: OutputDefinition[] = [
        { name: 'Document', outputType: 'core:document' }
    ];

    readonly properties: PropertyDefinition[] = [
        {
            name: 'format',
            label: 'Format',
            type: 'select',
            defaultValue: 'auto',
            options: [
                { label: 'Auto-detect', value: 'auto' },
                { label: 'Markdown', value: 'markdown' },
                { label: 'HTML', value: 'html' },
                { label: 'LaTeX', value: 'latex' },
                { label: 'Jupyter Notebook', value: 'ipynb' },
                { label: 'GDDocument JSON', value: 'json' },
                { label: 'Plain Text', value: 'txt' }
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
        const text = String(inputs['Text'] ?? '');
        const format = String(properties['format'] || 'auto');
        const doc = await decodeDocument(text, format === 'auto' ? undefined : format, {
            articleMode: Boolean(properties['articleMode'])
        });
        return { Document: doc };
    }
}
