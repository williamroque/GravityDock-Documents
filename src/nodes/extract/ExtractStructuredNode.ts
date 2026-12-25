import { BaseNode } from '@gravitydock/types';
import type { InputDefinition, OutputDefinition, PropertyDefinition } from '@gravitydock/types';
import { DocumentsCategory } from '../../categories';
import { extractStructuredItems } from '../../core/extract';
import { isDocument } from '../../model/document';

export class ExtractStructuredNode extends BaseNode {
    readonly typeId = 'documents.extractItems';
    readonly displayName = 'Extract Structured Items';
    readonly description = 'Extracts links, code blocks, citations, equations, or footnotes from a document into a dataframe.';
    readonly category = DocumentsCategory;
    readonly visible = true;

    readonly inputs: InputDefinition[] = [
        { name: 'Document', acceptsType: 'core:document' }
    ];

    readonly outputs: OutputDefinition[] = [
        { name: 'Items', outputType: 'core:dataframe' }
    ];

    readonly properties: PropertyDefinition[] = [
        {
            name: 'itemKind',
            label: 'Extract',
            type: 'select',
            defaultValue: 'links',
            options: [
                { label: 'Hyperlinks', value: 'links' },
                { label: 'Code Blocks', value: 'code' },
                { label: 'Citations', value: 'citations' },
                { label: 'Math Equations', value: 'math' },
                { label: 'Footnotes', value: 'footnotes' }
            ]
        }
    ];

    async evaluate(inputs: Record<string, any>, properties: Record<string, any>): Promise<Record<string, any>> {
        const doc = inputs['Document'];
        if (!isDocument(doc)) throw new Error('Extract Structured Items requires a valid core:document input.');
        const kind = (properties['itemKind'] || 'links') as 'links' | 'code' | 'citations' | 'math' | 'footnotes';
        return { Items: extractStructuredItems(doc, kind) };
    }
}
