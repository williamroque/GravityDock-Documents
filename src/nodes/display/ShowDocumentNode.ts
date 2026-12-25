import { RenderNode } from '@gravitydock/types';
import type { GDDocument, InputDefinition, OutputDefinition, PropertyDefinition } from '@gravitydock/types';
import { DocumentsCategory } from '../../categories';
import { encodeDocument } from '../../codecs';
import { buildDocumentCss, renderDocumentToHtml } from '../../core/renderHtml';
import { computeDocumentStats, extractOutline, isDocument } from '../../model/document';
import { buildDocumentStyleProperties, resolveDocumentTheme, type DocumentThemeTokens } from '../../themes';

export interface DocumentPreviewItem {
    title: string;
    subtitle?: string;
    authors?: string[];
    date?: string;
    source?: { format: string; path?: string; pages?: number };
    history: string[];
    warnings: Array<{ codec: string; message: string; location?: string }>;
    stats: ReturnType<typeof computeDocumentStats>;
    outline: ReturnType<typeof extractOutline>;
    htmlFragment: string;
    htmlNewFragment?: string;
    htmlOldFragment?: string;
    standaloneHtml: string;
    markdownText: string;
    diffSummary?: GDDocument['diffSummary'];
    ast: GDDocument;
}

export interface DocumentPreviewData {
    type: 'core:document-preview';
    documents: DocumentPreviewItem[];
    activeIndex: number;
    viewMode: 'paginated' | 'reader' | 'diff-redline' | 'diff-side-by-side' | 'diff-changes' | 'ast';
    showOutline: boolean;
    theme: DocumentThemeTokens;
    css: string;
}

export class ShowDocumentNode extends RenderNode {
    readonly typeId = 'documents.show';
    readonly displayName = 'Show Document';
    readonly description = 'Renders one or more documents as a styled preview with paginated, reader, diff, or AST views.';
    readonly category = DocumentsCategory;
    readonly visible = true;

    readonly inputs: InputDefinition[] = [
        { name: 'Document', acceptsType: ['core:document', 'core:document-array'] }
    ];

    readonly outputs: OutputDefinition[] = [
        { name: 'Render', outputType: 'core:render' }
    ];

    readonly properties: PropertyDefinition[] = [
        {
            name: 'viewMode',
            label: 'Default View Mode',
            type: 'select',
            defaultValue: 'paginated',
            options: [
                { label: 'Paginated (Print Layout)', value: 'paginated' },
                { label: 'Continuous Reader', value: 'reader' },
                { label: 'Diff: Redline', value: 'diff-redline' },
                { label: 'Diff: Side-by-Side', value: 'diff-side-by-side' },
                { label: 'Diff: Changes Only', value: 'diff-changes' },
                { label: 'AST Inspector', value: 'ast' }
            ]
        },
        { name: 'showOutline', label: 'Show Outline Sidebar', type: 'boolean', defaultValue: false },
        { name: 'includeToc', label: 'Include Table of Contents', type: 'boolean', defaultValue: false },
        { name: 'index', label: 'Active Document Index', type: 'number', defaultValue: 0, min: 0, step: 1 },
        ...buildDocumentStyleProperties()
    ];

    async evaluate(inputs: Record<string, any>, properties: Record<string, any>): Promise<Record<string, any>> {
        const raw = inputs['Document'];
        const docs: GDDocument[] = Array.isArray(raw) ? raw.filter(isDocument) : (isDocument(raw) ? [raw] : []);
        if (docs.length === 0) {
            return { Render: null };
        }

        const theme = resolveDocumentTheme(properties);
        const includeToc = Boolean(properties['includeToc']);
        const css = buildDocumentCss(theme);

        const items: DocumentPreviewItem[] = await Promise.all(docs.map(async doc => {
            const stats = computeDocumentStats(doc);
            const outline = extractOutline(doc);
            const htmlFragment = renderDocumentToHtml(doc, {
                theme,
                standalone: false,
                includeToc,
                diffStyle: 'redline'
            });
            const standaloneHtml = renderDocumentToHtml(doc, {
                theme,
                standalone: true,
                includeToc,
                diffStyle: 'redline'
            });
            const markdownOut = await encodeDocument(doc, 'markdown', { standalone: true, diffStyle: 'redline' });
            const markdownText = typeof markdownOut === 'string' ? markdownOut : new TextDecoder('utf-8').decode(markdownOut);

            let htmlNewFragment: string | undefined;
            let htmlOldFragment: string | undefined;
            if (doc.diffSummary) {
                htmlNewFragment = renderDocumentToHtml(doc, { theme, standalone: false, includeToc, diffStyle: 'clean-new' });
                htmlOldFragment = renderDocumentToHtml(doc, { theme, standalone: false, includeToc, diffStyle: 'clean-old' });
            }

            return {
                title: doc.meta.title || 'Untitled Document',
                subtitle: doc.meta.subtitle,
                authors: doc.meta.authors,
                date: doc.meta.date,
                source: doc.meta.source,
                history: doc.meta.history,
                warnings: doc.meta.warnings,
                stats,
                outline,
                htmlFragment,
                ...(htmlNewFragment ? { htmlNewFragment, htmlOldFragment } : {}),
                standaloneHtml,
                markdownText,
                ...(doc.diffSummary ? { diffSummary: doc.diffSummary } : {}),
                ast: doc
            };
        }));

        const rawIdx = Math.floor(Number(properties['index']) || 0);
        const activeIndex = Math.max(0, Math.min(items.length - 1, rawIdx));
        const requestedMode = String(properties['viewMode'] || 'paginated') as DocumentPreviewData['viewMode'];
        const hasDiff = Boolean(items[activeIndex]?.diffSummary);
        const viewMode = hasDiff && requestedMode === 'paginated' ? 'diff-redline' : requestedMode;

        const payload: DocumentPreviewData = {
            type: 'core:document-preview',
            documents: items,
            activeIndex,
            viewMode,
            showOutline: Boolean(properties['showOutline'] ?? false),
            theme,
            css
        };

        return { Render: payload };
    }
}
