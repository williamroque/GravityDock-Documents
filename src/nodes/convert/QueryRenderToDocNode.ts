import { BaseNode } from '@gravitydock/types';
import type { InputDefinition, OutputDefinition, PropertyDefinition } from '@gravitydock/types';
import { DocumentsCategory } from '../../categories';
import { queryRenderToDocument } from '../../core/extract';

export class QueryRenderToDocNode extends BaseNode {
    readonly typeId = 'documents.fromQueryRender';
    readonly displayName = 'Query Render to Document';
    readonly description = 'Converts a query render payload into a document.';
    readonly category = DocumentsCategory;
    readonly visible = true;

    readonly inputs: InputDefinition[] = [
        { name: 'QueryRender', acceptsType: 'core:query-render' }
    ];

    readonly outputs: OutputDefinition[] = [
        { name: 'Document', outputType: 'core:document' }
    ];

    readonly properties: PropertyDefinition[] = [];

    async evaluate(inputs: Record<string, any>): Promise<Record<string, any>> {
        return {
            Document: queryRenderToDocument(inputs['QueryRender'])
        };
    }
}
