import { BaseNode } from '@gravitydock/types';
import type { InputDefinition, OutputDefinition, PropertyDefinition } from '@gravitydock/types';
import { DocumentsCategory } from '../../categories';
import { dataframeToDocument } from '../../core/extract';

export class DataframeToTableNode extends BaseNode {
    readonly typeId = 'documents.fromDataframe';
    readonly displayName = 'DataFrame to Table';
    readonly description = 'Converts a dataframe into a document containing a formatted table and optional caption.';
    readonly category = DocumentsCategory;
    readonly visible = true;

    readonly inputs: InputDefinition[] = [
        { name: 'DataFrame', acceptsType: 'core:dataframe' },
        { name: 'Caption', acceptsType: 'core:string' }
    ];

    readonly outputs: OutputDefinition[] = [
        { name: 'Document', outputType: 'core:document' }
    ];

    readonly properties: PropertyDefinition[] = [
        { name: 'caption', label: 'Table Caption', type: 'string', defaultValue: '' },
        { name: 'maxRows', label: 'Max Rows (0 = all)', type: 'number', defaultValue: 0, min: 0, step: 10 }
    ];

    async evaluate(inputs: Record<string, any>, properties: Record<string, any>): Promise<Record<string, any>> {
        const df = inputs['DataFrame'];
        if (!df || !Array.isArray(df.__arqueroData)) {
            throw new Error('DataFrame to Table requires a valid core:dataframe input.');
        }
        const caption = String(inputs['Caption'] ?? properties['caption'] ?? '').trim() || undefined;
        const maxRows = Number(properties['maxRows']) || 0;
        return {
            Document: dataframeToDocument(df, { caption, maxRows })
        };
    }
}
