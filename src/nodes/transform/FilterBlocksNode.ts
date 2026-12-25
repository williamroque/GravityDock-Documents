import { BaseNode } from '@gravitydock/types';
import type { InputDefinition, OutputDefinition, PropertyDefinition } from '@gravitydock/types';
import { DocumentsCategory } from '../../categories';
import { filterBlocks } from '../../core/clean';
import { isDocument } from '../../model/document';

export class FilterBlocksNode extends BaseNode {
    readonly typeId = 'documents.filter';
    readonly displayName = 'Filter Blocks';
    readonly description = 'Keeps or drops document blocks matching a comma-separated list of block kinds.';
    readonly category = DocumentsCategory;
    readonly visible = true;

    readonly inputs: InputDefinition[] = [
        { name: 'Document', acceptsType: 'core:document' }
    ];

    readonly outputs: OutputDefinition[] = [
        { name: 'Document', outputType: 'core:document' }
    ];

    readonly properties: PropertyDefinition[] = [
        {
            name: 'mode',
            label: 'Mode',
            type: 'select',
            defaultValue: 'drop',
            options: [
                { label: 'Drop matching kinds', value: 'drop' },
                { label: 'Keep only matching kinds', value: 'keep' }
            ]
        },
        {
            name: 'kinds',
            label: 'Block Kinds (comma-separated)',
            type: 'string',
            defaultValue: 'raw, pageBreak'
        }
    ];

    async evaluate(inputs: Record<string, any>, properties: Record<string, any>): Promise<Record<string, any>> {
        const doc = inputs['Document'];
        if (!isDocument(doc)) throw new Error('Filter Blocks requires a valid core:document input.');
        const kinds = new Set(
            String(properties['kinds'] || '')
                .split(',')
                .map(s => s.trim())
                .filter(Boolean)
        );
        return {
            Document: filterBlocks(doc, (properties['mode'] || 'drop') as 'keep' | 'drop', kinds)
        };
    }
}
