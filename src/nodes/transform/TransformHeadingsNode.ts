import { BaseNode } from '@gravitydock/types';
import type { InputDefinition, OutputDefinition, PropertyDefinition } from '@gravitydock/types';
import { DocumentsCategory } from '../../categories';
import { transformHeadings } from '../../core/clean';
import { isDocument } from '../../model/document';

export class TransformHeadingsNode extends BaseNode {
    readonly typeId = 'documents.headings';
    readonly displayName = 'Transform Headings';
    readonly description = 'Shifts heading levels, auto-numbers sections, or fixes skipped heading hierarchy levels.';
    readonly category = DocumentsCategory;
    readonly visible = true;

    readonly inputs: InputDefinition[] = [
        { name: 'Document', acceptsType: 'core:document' }
    ];

    readonly outputs: OutputDefinition[] = [
        { name: 'Document', outputType: 'core:document' }
    ];

    readonly properties: PropertyDefinition[] = [
        { name: 'shift', label: 'Level Shift (-5 to +5)', type: 'number', defaultValue: 0, min: -5, max: 5, step: 1 },
        { name: 'renumber', label: 'Auto-Number Sections (1.2.3)', type: 'boolean', defaultValue: false },
        { name: 'normalizeHierarchy', label: 'Fix Skipped Heading Levels', type: 'boolean', defaultValue: false }
    ];

    async evaluate(inputs: Record<string, any>, properties: Record<string, any>): Promise<Record<string, any>> {
        const doc = inputs['Document'];
        if (!isDocument(doc)) throw new Error('Transform Headings requires a valid core:document input.');
        return {
            Document: transformHeadings(doc, {
                shift: Number(properties['shift']) || 0,
                renumber: Boolean(properties['renumber']),
                normalizeHierarchy: Boolean(properties['normalizeHierarchy'])
            })
        };
    }
}
