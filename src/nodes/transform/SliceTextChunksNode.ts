import { BaseNode } from '@gravitydock/types';
import type { InputDefinition, OutputDefinition, PropertyDefinition } from '@gravitydock/types';
import { DocumentsCategory } from '../../categories';
import { sliceTextChunks } from '../../core/extract';
import { isDocument } from '../../model/document';

export class SliceTextChunksNode extends BaseNode {
    readonly typeId = 'documents.chunks';
    readonly displayName = 'Slice Text Chunks';
    readonly description = 'Slices a document into an array of text chunks along with a metadata dataframe.';
    readonly category = DocumentsCategory;
    readonly visible = true;

    readonly inputs: InputDefinition[] = [
        { name: 'Document', acceptsType: 'core:document' }
    ];

    readonly outputs: OutputDefinition[] = [
        { name: 'Chunks', outputType: 'core:string-array' },
        { name: 'Meta', outputType: 'core:dataframe' }
    ];

    readonly properties: PropertyDefinition[] = [];

    async evaluate(inputs: Record<string, any>): Promise<Record<string, any>> {
        const doc = inputs['Document'];
        if (!isDocument(doc)) throw new Error('Slice Text Chunks requires a valid core:document input.');
        const res = sliceTextChunks(doc);
        return { Chunks: res.chunks, Meta: res.meta };
    }
}
