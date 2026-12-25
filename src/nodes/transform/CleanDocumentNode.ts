import { BaseNode } from '@gravitydock/types';
import type { InputDefinition, OutputDefinition, PropertyDefinition } from '@gravitydock/types';
import { DocumentsCategory } from '../../categories';
import { cleanDocument } from '../../core/clean';
import { isDocument } from '../../model/document';

export class CleanDocumentNode extends BaseNode {
    readonly typeId = 'documents.clean';
    readonly displayName = 'Clean & Normalize';
    readonly description = 'Drops empty paragraphs, optionally strips raw blocks, and normalizes smart quotes and spaces.';
    readonly category = DocumentsCategory;
    readonly visible = true;

    readonly inputs: InputDefinition[] = [
        { name: 'Document', acceptsType: 'core:document' }
    ];

    readonly outputs: OutputDefinition[] = [
        { name: 'Document', outputType: 'core:document' }
    ];

    readonly properties: PropertyDefinition[] = [
        { name: 'dropEmptyParagraphs', label: 'Drop Empty Paragraphs', type: 'boolean', defaultValue: true },
        { name: 'stripRaw', label: 'Strip Raw Blocks', type: 'boolean', defaultValue: false },
        { name: 'normalizeQuotes', label: 'Normalize Smart Quotes & NBSP', type: 'boolean', defaultValue: true }
    ];

    async evaluate(inputs: Record<string, any>, properties: Record<string, any>): Promise<Record<string, any>> {
        const doc = inputs['Document'];
        if (!isDocument(doc)) throw new Error('Clean & Normalize requires a valid core:document input.');
        return {
            Document: cleanDocument(doc, {
                dropEmptyParagraphs: Boolean(properties['dropEmptyParagraphs'] ?? true),
                stripRaw: Boolean(properties['stripRaw']),
                normalizeQuotes: Boolean(properties['normalizeQuotes'] ?? true)
            })
        };
    }
}
