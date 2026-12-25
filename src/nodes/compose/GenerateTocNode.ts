import { BaseNode } from '@gravitydock/types';
import type { InputDefinition, OutputDefinition, PropertyDefinition } from '@gravitydock/types';
import { DocumentsCategory } from '../../categories';
import { insertToc } from '../../core/merge';
import { isDocument } from '../../model/document';

export class GenerateTocNode extends BaseNode {
    readonly typeId = 'documents.toc';
    readonly displayName = 'Generate TOC';
    readonly description = 'Inserts a table of contents built from document headings up to a chosen depth.';
    readonly category = DocumentsCategory;
    readonly visible = true;

    readonly inputs: InputDefinition[] = [
        { name: 'Document', acceptsType: 'core:document' }
    ];

    readonly outputs: OutputDefinition[] = [
        { name: 'Document', outputType: 'core:document' }
    ];

    readonly properties: PropertyDefinition[] = [
        { name: 'maxDepth', label: 'Max Heading Depth', type: 'number', defaultValue: 3, min: 1, max: 6, step: 1 },
        {
            name: 'position',
            label: 'Placement',
            type: 'select',
            defaultValue: 'top',
            options: [
                { label: 'Top of Document', value: 'top' },
                { label: 'After First H1', value: 'after-first-h1' }
            ]
        }
    ];

    async evaluate(inputs: Record<string, any>, properties: Record<string, any>): Promise<Record<string, any>> {
        const doc = inputs['Document'];
        if (!isDocument(doc)) throw new Error('Generate TOC requires a valid core:document input.');
        return {
            Document: insertToc(doc, {
                maxDepth: Number(properties['maxDepth']) || 3,
                position: (properties['position'] || 'top') as 'top' | 'after-first-h1'
            })
        };
    }
}
