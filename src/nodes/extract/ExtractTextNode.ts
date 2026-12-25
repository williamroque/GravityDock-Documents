import { BaseNode } from '@gravitydock/types';
import type { InputDefinition, OutputDefinition, PropertyDefinition } from '@gravitydock/types';
import { DocumentsCategory } from '../../categories';
import { blockToText, isDocument } from '../../model/document';

export class ExtractTextNode extends BaseNode {
    readonly typeId = 'documents.extractText';
    readonly displayName = 'Extract Plain Text';
    readonly description = 'Extracts plain text and paragraph strings from a document, optionally including code and tables.';
    readonly category = DocumentsCategory;
    readonly visible = true;

    readonly inputs: InputDefinition[] = [
        { name: 'Document', acceptsType: 'core:document' }
    ];

    readonly outputs: OutputDefinition[] = [
        { name: 'Text', outputType: 'core:string' },
        { name: 'Paragraphs', outputType: 'core:string-array' }
    ];

    readonly properties: PropertyDefinition[] = [
        { name: 'includeCode', label: 'Include Code Blocks', type: 'boolean', defaultValue: true },
        { name: 'includeTables', label: 'Include Tables', type: 'boolean', defaultValue: true }
    ];

    async evaluate(inputs: Record<string, any>, properties: Record<string, any>): Promise<Record<string, any>> {
        const doc = inputs['Document'];
        if (!isDocument(doc)) throw new Error('Extract Plain Text requires a valid core:document input.');
        const includeCode = Boolean(properties['includeCode'] ?? true);
        const includeTables = Boolean(properties['includeTables'] ?? true);

        const paragraphs: string[] = [];
        for (const block of doc.blocks) {
            if (!includeCode && block.kind === 'code') continue;
            if (!includeTables && block.kind === 'table') continue;
            const txt = blockToText(block).trim();
            if (txt) paragraphs.push(txt);
        }

        return { Text: paragraphs.join('\n\n'), Paragraphs: paragraphs };
    }
}
