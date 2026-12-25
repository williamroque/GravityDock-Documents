import { BaseNode } from '@gravitydock/types';
import type { InputDefinition, OutputDefinition, PropertyDefinition } from '@gravitydock/types';
import { DocumentsCategory } from '../../categories';
import { splitDocument } from '../../core/merge';
import { isDocument } from '../../model/document';

export class SplitDocumentNode extends BaseNode {
    readonly typeId = 'documents.split';
    readonly displayName = 'Split Document';
    readonly description = 'Splits a document into multiple documents by heading level, page break, or horizontal rule.';
    readonly category = DocumentsCategory;
    readonly visible = true;

    readonly inputs: InputDefinition[] = [
        { name: 'Document', acceptsType: 'core:document' }
    ];

    readonly outputs: OutputDefinition[] = [
        { name: 'Documents', outputType: 'core:document-array' },
        { name: 'Titles', outputType: 'core:string-array' }
    ];

    readonly properties: PropertyDefinition[] = [
        {
            name: 'splitBy',
            label: 'Split By',
            type: 'select',
            defaultValue: 'h1',
            options: [
                { label: 'Heading 1 (H1)', value: 'h1' },
                { label: 'Heading 2 (H1–H2)', value: 'h2' },
                { label: 'Heading 3 (H1–H3)', value: 'h3' },
                { label: 'Page Break', value: 'pageBreak' },
                { label: 'Horizontal Rule (---)', value: 'thematicBreak' }
            ]
        }
    ];

    async evaluate(inputs: Record<string, any>, properties: Record<string, any>): Promise<Record<string, any>> {
        const doc = inputs['Document'];
        if (!isDocument(doc)) throw new Error('Split Document requires a valid core:document input.');
        const docs = splitDocument(doc, (properties['splitBy'] || 'h1') as any);
        return {
            Documents: docs,
            Titles: docs.map(d => d.meta.title || '')
        };
    }
}
