import { BaseNode } from '@gravitydock/types';
import type { InputDefinition, OutputDefinition, PropertyDefinition } from '@gravitydock/types';
import { DocumentsCategory } from '../../categories';
import { diffDocuments } from '../../core/diff';
import { isDocument } from '../../model/document';

export class DiffDocumentsNode extends BaseNode {
    readonly typeId = 'documents.diff';
    readonly displayName = 'Diff Documents';
    readonly description = 'Compares two documents at word or block level and outputs a diff document, changes table, and summary.';
    readonly category = DocumentsCategory;
    readonly visible = true;

    readonly inputs: InputDefinition[] = [
        { name: 'Base', acceptsType: 'core:document' },
        { name: 'Target', acceptsType: 'core:document' }
    ];

    readonly outputs: OutputDefinition[] = [
        { name: 'Diff', outputType: 'core:document' },
        { name: 'Changes', outputType: 'core:dataframe' },
        { name: 'Summary', outputType: 'core:data' }
    ];

    readonly properties: PropertyDefinition[] = [
        {
            name: 'granularity',
            label: 'Diff Granularity',
            type: 'select',
            defaultValue: 'word',
            options: [
                { label: 'Word-level (Inline + Block)', value: 'word' },
                { label: 'Block-level only', value: 'block' }
            ]
        },
        { name: 'similarityThreshold', label: 'Modification Pairing Threshold', type: 'number', defaultValue: 0.45, min: 0.1, max: 0.95, step: 0.05 }
    ];

    async evaluate(inputs: Record<string, any>, properties: Record<string, any>): Promise<Record<string, any>> {
        const base = inputs['Base'];
        const target = inputs['Target'];
        if (!isDocument(base) || !isDocument(target)) {
            throw new Error('Diff Documents requires valid Base and Target core:document inputs.');
        }

        const res = diffDocuments(base, target, {
            granularity: (properties['granularity'] || 'word') as 'word' | 'block',
            similarityThreshold: Number(properties['similarityThreshold']) || 0.45
        });

        return {
            Diff: res.document,
            Changes: res.changes,
            Summary: res.summary
        };
    }
}
