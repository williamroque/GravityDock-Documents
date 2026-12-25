import { BaseNode } from '@gravitydock/types';
import type { InputDefinition, OutputDefinition, PropertyDefinition } from '@gravitydock/types';
import { DocumentsCategory } from '../../categories';
import { extractTables } from '../../core/extract';
import { isDocument } from '../../model/document';

export class ExtractTablesNode extends BaseNode {
    readonly typeId = 'documents.extractTables';
    readonly displayName = 'Extract Tables';
    readonly description = 'Extracts all tables from a document into an array of dataframes with optional type coercion.';
    readonly category = DocumentsCategory;
    readonly visible = true;

    readonly inputs: InputDefinition[] = [
        { name: 'Document', acceptsType: 'core:document' }
    ];

    readonly outputs: OutputDefinition[] = [
        { name: 'Tables', outputType: 'core:dataframe-array' },
        { name: 'Count', outputType: 'core:number' }
    ];

    readonly properties: PropertyDefinition[] = [
        { name: 'coerceNumbers', label: 'Auto-Parse Numbers & Booleans', type: 'boolean', defaultValue: true }
    ];

    async evaluate(inputs: Record<string, any>, properties: Record<string, any>): Promise<Record<string, any>> {
        const doc = inputs['Document'];
        if (!isDocument(doc)) throw new Error('Extract Tables requires a valid core:document input.');
        const tables = extractTables(doc, Boolean(properties['coerceNumbers'] ?? true));
        return { Tables: tables, Count: tables.length };
    }
}
