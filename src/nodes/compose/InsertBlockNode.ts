import { BaseNode } from '@gravitydock/types';
import type { GDDocument, InputDefinition, OutputDefinition, PropertyDefinition } from '@gravitydock/types';
import { DocumentsCategory } from '../../categories';
import { parseMarkdownBlocks } from '../../codecs/markdown';
import { dataframeToDocument, imageToDocument, queryRenderToDocument } from '../../core/extract';
import { insertIntoDocument } from '../../core/merge';
import { createDocument, isDocument } from '../../model/document';

export class InsertBlockNode extends BaseNode {
    readonly typeId = 'documents.insert';
    readonly displayName = 'Insert Content';
    readonly description = 'Inserts a document, Markdown text, dataframe, image, or query render at a chosen position.';
    readonly category = DocumentsCategory;
    readonly visible = true;

    readonly inputs: InputDefinition[] = [
        { name: 'Document', acceptsType: 'core:document' },
        { name: 'Content', acceptsType: ['core:document', 'core:string', 'core:dataframe', 'core:image', 'core:query-render'] }
    ];

    readonly outputs: OutputDefinition[] = [
        { name: 'Document', outputType: 'core:document' }
    ];

    readonly properties: PropertyDefinition[] = [
        {
            name: 'position',
            label: 'Position',
            type: 'select',
            defaultValue: 'end',
            options: [
                { label: 'End of Document', value: 'end' },
                { label: 'Start of Document', value: 'start' },
                { label: 'Before Heading', value: 'before-heading' },
                { label: 'After Heading', value: 'after-heading' }
            ]
        },
        { name: 'headingPattern', label: 'Heading Anchor (Regex)', type: 'string', defaultValue: '' }
    ];

    async evaluate(inputs: Record<string, any>, properties: Record<string, any>): Promise<Record<string, any>> {
        const doc = inputs['Document'];
        if (!isDocument(doc)) throw new Error('Insert Content requires a valid core:document input.');
        const raw = inputs['Content'];
        if (raw === undefined || raw === null) return { Document: doc };

        let addition: GDDocument;
        if (isDocument(raw)) addition = raw;
        else if (typeof raw === 'string') addition = createDocument({ blocks: parseMarkdownBlocks(raw) });
        else if (raw && typeof raw === 'object' && '__arqueroData' in raw) addition = dataframeToDocument(raw);
        else if (raw && typeof raw === 'object' && raw.__image === 1) addition = imageToDocument(raw);
        else addition = queryRenderToDocument(raw);

        return {
            Document: insertIntoDocument(
                doc,
                addition,
                (properties['position'] || 'end') as any,
                String(properties['headingPattern'] || '').trim() || undefined
            )
        };
    }
}
