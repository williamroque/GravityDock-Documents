import { BaseNode } from '@gravitydock/types';
import type { InputDefinition, OutputDefinition, PropertyDefinition } from '@gravitydock/types';
import { DocumentsCategory } from '../../categories';
import { computeDocumentStats, extractOutline, isDocument } from '../../model/document';

export class DocumentInfoNode extends BaseNode {
    readonly typeId = 'documents.info';
    readonly displayName = 'Document Info';
    readonly description = 'Computes metadata, statistics, heading outline, and codec warnings for a document.';
    readonly category = DocumentsCategory;
    readonly visible = true;

    readonly inputs: InputDefinition[] = [
        { name: 'Document', acceptsType: 'core:document' }
    ];

    readonly outputs: OutputDefinition[] = [
        { name: 'Info', outputType: 'core:data' },
        { name: 'Outline', outputType: 'core:dataframe' },
        { name: 'Warnings', outputType: 'core:string-array' }
    ];

    readonly properties: PropertyDefinition[] = [];

    async evaluate(inputs: Record<string, any>): Promise<Record<string, any>> {
        const doc = inputs['Document'];
        if (!isDocument(doc)) throw new Error('Document Info requires a valid core:document input.');

        const stats = computeDocumentStats(doc);
        const outline = extractOutline(doc);
        const warnings = doc.meta.warnings.map(w => `[${w.codec}] ${w.message}`);

        return {
            Info: {
                title: doc.meta.title ?? null,
                subtitle: doc.meta.subtitle ?? null,
                authors: doc.meta.authors ?? [],
                date: doc.meta.date ?? null,
                language: doc.meta.language ?? null,
                source: doc.meta.source ?? null,
                history: doc.meta.history,
                ...stats,
                ...(doc.diffSummary ? { diffSummary: doc.diffSummary } : {})
            },
            Outline: {
                __arqueroData: outline.map(o => ({
                    level: o.level,
                    title: o.title,
                    id: o.id,
                    blockIndex: o.blockIndex
                }))
            },
            Warnings: warnings
        };
    }
}
