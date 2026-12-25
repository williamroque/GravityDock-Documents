import { BaseNode } from '@gravitydock/types';
import type { InputDefinition, OutputDefinition, PropertyDefinition } from '@gravitydock/types';
import { DocumentsCategory } from '../../categories';
import { findAndReplaceInDoc } from '../../core/clean';
import { isDocument } from '../../model/document';

export class FindReplaceNode extends BaseNode {
    readonly typeId = 'documents.replace';
    readonly displayName = 'Find & Replace';
    readonly description = 'Finds and replaces text or regex matches across prose, headings, or all document blocks.';
    readonly category = DocumentsCategory;
    readonly visible = true;

    readonly inputs: InputDefinition[] = [
        { name: 'Document', acceptsType: 'core:document' },
        { name: 'Find', acceptsType: 'core:string' },
        { name: 'Replace', acceptsType: 'core:string' }
    ];

    readonly outputs: OutputDefinition[] = [
        { name: 'Document', outputType: 'core:document' },
        { name: 'Count', outputType: 'core:number' }
    ];

    readonly properties: PropertyDefinition[] = [
        { name: 'find', label: 'Find', type: 'string', defaultValue: '' },
        { name: 'replace', label: 'Replace With', type: 'string', defaultValue: '' },
        { name: 'useRegex', label: 'Regular Expression', type: 'boolean', defaultValue: false },
        { name: 'caseSensitive', label: 'Case Sensitive', type: 'boolean', defaultValue: false },
        {
            name: 'scope',
            label: 'Scope',
            type: 'select',
            defaultValue: 'prose',
            options: [
                { label: 'Prose & Headings (skip code/math)', value: 'prose' },
                { label: 'Headings Only', value: 'headings' },
                { label: 'All (including code)', value: 'all' }
            ]
        }
    ];

    async evaluate(inputs: Record<string, any>, properties: Record<string, any>): Promise<Record<string, any>> {
        const doc = inputs['Document'];
        if (!isDocument(doc)) throw new Error('Find & Replace requires a valid core:document input.');
        const find = String(inputs['Find'] ?? properties['find'] ?? '');
        const replace = String(inputs['Replace'] ?? properties['replace'] ?? '');
        const res = findAndReplaceInDoc(doc, find, replace, {
            useRegex: Boolean(properties['useRegex']),
            caseSensitive: Boolean(properties['caseSensitive']),
            scope: (properties['scope'] || 'prose') as 'prose' | 'headings' | 'all'
        });
        return { Document: res.doc, Count: res.count };
    }
}
