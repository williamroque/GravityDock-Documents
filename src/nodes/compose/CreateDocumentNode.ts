import { BaseNode } from '@gravitydock/types';
import type { InputDefinition, OutputDefinition, PropertyDefinition } from '@gravitydock/types';
import { DocumentsCategory } from '../../categories';
import { parseMarkdownBlocks } from '../../codecs/markdown';
import { createDocument } from '../../model/document';

export class CreateDocumentNode extends BaseNode {
    readonly typeId = 'documents.create';
    readonly displayName = 'Create Document';
    readonly description = 'Creates a document from title, metadata, and Markdown body text.';
    readonly category = DocumentsCategory;
    readonly visible = true;

    readonly inputs: InputDefinition[] = [
        { name: 'Title', acceptsType: 'core:string' },
        { name: 'Body', acceptsType: 'core:string' },
        { name: 'Metadata', acceptsType: 'core:data' }
    ];

    readonly outputs: OutputDefinition[] = [
        { name: 'Document', outputType: 'core:document' }
    ];

    readonly properties: PropertyDefinition[] = [
        { name: 'title', label: 'Title', type: 'string', defaultValue: '' },
        { name: 'subtitle', label: 'Subtitle', type: 'string', defaultValue: '' },
        { name: 'authors', label: 'Authors (comma-separated)', type: 'string', defaultValue: '' },
        { name: 'body', label: 'Markdown Body', type: 'text', defaultValue: '' }
    ];

    async evaluate(inputs: Record<string, any>, properties: Record<string, any>): Promise<Record<string, any>> {
        const title = String(inputs['Title'] ?? properties['title'] ?? '').trim() || undefined;
        const subtitle = String(properties['subtitle'] ?? '').trim() || undefined;
        const authorsRaw = String(properties['authors'] ?? '').trim();
        const authors = authorsRaw ? authorsRaw.split(',').map(s => s.trim()).filter(Boolean) : undefined;
        const body = String(inputs['Body'] ?? properties['body'] ?? '');
        const extraMeta = inputs['Metadata'] && typeof inputs['Metadata'] === 'object' ? inputs['Metadata'] : {};

        const footnotes = {};
        const blocks = body.trim() ? parseMarkdownBlocks(body, footnotes) : [];

        const doc = createDocument({
            meta: {
                ...extraMeta,
                ...(title ? { title } : {}),
                ...(subtitle ? { subtitle } : {}),
                ...(authors ? { authors } : {}),
                warnings: [],
                history: ['create']
            },
            blocks,
            footnotes
        });

        return { Document: doc };
    }
}
