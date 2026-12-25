import { BaseNode } from '@gravitydock/types';
import type { InputDefinition, OutputDefinition, PropertyDefinition } from '@gravitydock/types';
import { DocumentsCategory } from '../../categories';
import { applyTextChunks } from '../../core/extract';
import { isDocument } from '../../model/document';

export class ApplyTextChunksNode extends BaseNode {
    readonly typeId = 'documents.applyChunks';
    readonly displayName = 'Apply Text Chunks';
    readonly description = 'Writes modified text chunks back into the corresponding blocks of a document.';
    readonly category = DocumentsCategory;
    readonly visible = true;

    readonly inputs: InputDefinition[] = [
        { name: 'Document', acceptsType: 'core:document' },
        { name: 'Chunks', acceptsType: 'core:string-array' }
    ];

    readonly outputs: OutputDefinition[] = [
        { name: 'Document', outputType: 'core:document' }
    ];

    readonly properties: PropertyDefinition[] = [];

    async evaluate(inputs: Record<string, any>): Promise<Record<string, any>> {
        const doc = inputs['Document'];
        if (!isDocument(doc)) throw new Error('Apply Text Chunks requires a valid core:document input.');
        const chunks = Array.isArray(inputs['Chunks']) ? inputs['Chunks'].map(String) : [];
        return { Document: applyTextChunks(doc, chunks) };
    }
}
