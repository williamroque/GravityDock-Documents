import { BaseNode } from '@gravitydock/types';
import type { DocumentAsset, InputDefinition, OutputDefinition, PropertyDefinition, TRImage } from '@gravitydock/types';
import { DocumentsCategory } from '../../categories';
import { isDocument } from '../../model/document';

function decodeAssetToTRImage(asset: DocumentAsset): Promise<TRImage | null> {
    return new Promise(resolve => {
        const src = asset.mimeType === 'image/svg+xml' && asset.data.trim().startsWith('<svg')
            ? `data:image/svg+xml;utf8,${encodeURIComponent(asset.data)}`
            : `data:${asset.mimeType};base64,${asset.data}`;
        const img = new Image();
        img.onload = () => {
            const width = img.naturalWidth || asset.width || 1;
            const height = img.naturalHeight || asset.height || 1;
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
                resolve(null);
                return;
            }
            ctx.drawImage(img, 0, 0, width, height);
            const pixels = new Uint8Array(ctx.getImageData(0, 0, width, height).data.buffer);
            resolve({
                __image: 1,
                width,
                height,
                channels: 4,
                model: 'rgba',
                dtype: 'uint8',
                data: pixels,
                meta: {
                    source: { format: asset.mimeType, ...(asset.filename ? { path: asset.filename } : {}) },
                    history: ['extracted-from-document']
                }
            });
        };
        img.onerror = () => resolve(null);
        img.src = src;
    });
}

export class ExtractImagesNode extends BaseNode {
    readonly typeId = 'documents.extractImages';
    readonly displayName = 'Extract Images';
    readonly description = 'Extracts embedded image assets from a document along with their captions.';
    readonly category = DocumentsCategory;
    readonly visible = true;

    readonly inputs: InputDefinition[] = [
        { name: 'Document', acceptsType: 'core:document' }
    ];

    readonly outputs: OutputDefinition[] = [
        { name: 'Images', outputType: 'core:image-array' },
        { name: 'Captions', outputType: 'core:string-array' }
    ];

    readonly properties: PropertyDefinition[] = [];

    async evaluate(inputs: Record<string, any>): Promise<Record<string, any>> {
        const doc = inputs['Document'];
        if (!isDocument(doc)) throw new Error('Extract Images requires a valid core:document input.');

        const images: TRImage[] = [];
        const captions: string[] = [];

        for (const asset of Object.values(doc.assets)) {
            const decoded = await decodeAssetToTRImage(asset);
            if (decoded) {
                images.push(decoded);
                captions.push(asset.alt || asset.filename || asset.id);
            }
        }

        return { Images: images, Captions: captions };
    }
}
