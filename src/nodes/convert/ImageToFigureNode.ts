import { BaseNode } from '@gravitydock/types';
import type { InputDefinition, OutputDefinition, PropertyDefinition } from '@gravitydock/types';
import { DocumentsCategory } from '../../categories';
import { imageToDocument } from '../../core/extract';

export class ImageToFigureNode extends BaseNode {
    readonly typeId = 'documents.fromImage';
    readonly displayName = 'Image to Figure';
    readonly description = 'Wraps an image into a document containing a figure block and optional caption.';
    readonly category = DocumentsCategory;
    readonly visible = true;

    readonly inputs: InputDefinition[] = [
        { name: 'Image', acceptsType: 'core:image' },
        { name: 'Caption', acceptsType: 'core:string' }
    ];

    readonly outputs: OutputDefinition[] = [
        { name: 'Document', outputType: 'core:document' }
    ];

    readonly properties: PropertyDefinition[] = [
        { name: 'caption', label: 'Figure Caption', type: 'string', defaultValue: '' }
    ];

    async evaluate(inputs: Record<string, any>, properties: Record<string, any>): Promise<Record<string, any>> {
        const img = inputs['Image'];
        if (!img || img.__image !== 1) {
            throw new Error('Image to Figure requires a valid core:image input.');
        }
        const caption = String(inputs['Caption'] ?? properties['caption'] ?? '').trim() || undefined;
        return {
            Document: imageToDocument(img, caption)
        };
    }
}
