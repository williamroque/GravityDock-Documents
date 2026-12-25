import { BaseNode } from '@gravitydock/types';
import type { GDDocument, InputDefinition, OutputDefinition, PropertyDefinition } from '@gravitydock/types';
import { DocumentsCategory } from '../../categories';
import { mergeDocuments } from '../../core/merge';
import { isDocument } from '../../model/document';

export class MergeDocumentsNode extends BaseNode {
    readonly typeId = 'documents.merge';
    readonly displayName = 'Merge Documents';
    readonly description = 'Combines multiple documents into one with optional separators, heading shifts, and a TOC.';
    readonly category = DocumentsCategory;
    readonly visible = true;

    readonly inputs: InputDefinition[] = [];
    readonly dynamicInputs = {
        baseName: 'Doc',
        acceptsType: ['core:document', 'core:document-array'] as any,
        minCount: 2
    };

    readonly outputs: OutputDefinition[] = [
        { name: 'Document', outputType: 'core:document' }
    ];

    readonly properties: PropertyDefinition[] = [
        { name: 'title', label: 'Merged Title', type: 'string', defaultValue: '' },
        {
            name: 'separator',
            label: 'Separator Between Docs',
            type: 'select',
            defaultValue: 'none',
            options: [
                { label: 'None', value: 'none' },
                { label: 'Horizontal Rule', value: 'hr' },
                { label: 'Page Break', value: 'pageBreak' }
            ]
        },
        { name: 'shiftHeadings', label: 'Shift Heading Levels', type: 'number', defaultValue: 0, min: -5, max: 5, step: 1 },
        { name: 'includeToc', label: 'Generate Table of Contents', type: 'boolean', defaultValue: false }
    ];

    async evaluate(inputs: Record<string, any>, properties: Record<string, any>): Promise<Record<string, any>> {
        const docs: GDDocument[] = [];
        for (const key of Object.keys(inputs).sort()) {
            const val = inputs[key];
            if (Array.isArray(val)) docs.push(...val.filter(isDocument));
            else if (isDocument(val)) docs.push(val);
        }
        return {
            Document: mergeDocuments(docs, {
                title: String(properties['title'] || '').trim() || undefined,
                separator: (properties['separator'] || 'none') as 'none' | 'hr' | 'pageBreak',
                shiftHeadings: Number(properties['shiftHeadings']) || 0,
                includeToc: Boolean(properties['includeToc'])
            })
        };
    }
}
