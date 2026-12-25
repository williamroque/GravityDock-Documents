import { BaseNode } from '@gravitydock/types';
import type { InputDefinition, OutputDefinition, PropertyDefinition } from '@gravitydock/types';
import { DocumentsCategory } from '../../categories';
import { extractSections } from '../../core/extract';
import { isDocument } from '../../model/document';

export class ExtractSectionsNode extends BaseNode {
    readonly typeId = 'documents.extractSections';
    readonly displayName = 'Extract Sections';
    readonly description = 'Extracts document sections matching an optional heading regex at the selected heading level.';
    readonly category = DocumentsCategory;
    readonly visible = true;

    readonly inputs: InputDefinition[] = [
        { name: 'Document', acceptsType: 'core:document' }
    ];

    readonly outputs: OutputDefinition[] = [
        { name: 'Sections', outputType: 'core:document-array' },
        { name: 'Titles', outputType: 'core:string-array' }
    ];

    readonly properties: PropertyDefinition[] = [
        { name: 'pattern', label: 'Heading Filter (Regex)', type: 'string', defaultValue: '' },
        {
            name: 'maxLevel',
            label: 'Split Level',
            type: 'select',
            defaultValue: '2',
            options: [
                { label: 'H1 Sections', value: '1' },
                { label: 'H1–H2 Sections', value: '2' },
                { label: 'H1–H3 Sections', value: '3' }
            ]
        }
    ];

    async evaluate(inputs: Record<string, any>, properties: Record<string, any>): Promise<Record<string, any>> {
        const doc = inputs['Document'];
        if (!isDocument(doc)) throw new Error('Extract Sections requires a valid core:document input.');
        const level = (Number(properties['maxLevel']) || 2) as 1 | 2 | 3;
        const sections = extractSections(doc, String(properties['pattern'] || ''), level);
        return {
            Sections: sections,
            Titles: sections.map(s => s.meta.title || '')
        };
    }
}
