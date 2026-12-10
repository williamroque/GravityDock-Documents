import type { PropertyDefinition, ThemeSection } from '@gravitydock/types';

export const PKG_ID = 'com.gravitydock.documents';

export type DocumentPageSize = 'Letter' | 'A4' | 'Legal';
export type DocumentMargins = 'normal' | 'narrow' | 'wide';
export type DocumentHeaderFooter = 'none' | 'page-numbers' | 'title-and-page' | 'full';
export type DocumentTableStyle = 'minimal' | 'striped' | 'bordered' | 'academic-booktabs';
export type DocumentParagraphSpacing = 'compact' | 'normal' | 'relaxed';

export interface DocumentThemeTokens {
    background: string;
    surface: string;
    titleColor: string;
    bodyColor: string;
    mutedColor: string;
    accentColor: string;
    borderColor: string;
    diffAddedBg: string;
    diffAddedFg: string;
    diffRemovedBg: string;
    diffRemovedFg: string;
    headingFont: string;
    bodyFont: string;
    codeFont: string;
    bodySize: number;
    lineHeight: number;
    headingScale: number;
    pageSize: DocumentPageSize;
    margins: DocumentMargins;
    headerFooter: DocumentHeaderFooter;
    tableStyle: DocumentTableStyle;
    paragraphSpacing: DocumentParagraphSpacing;
}

export const DocumentThemeSections: ThemeSection[] = [
    {
        name: 'Documents: Colors',
        packageId: PKG_ID,
        variables: [
            { key: 'docBackground', label: 'Page Background', type: 'color', defaultValue: '#ffffff', section: 'Documents: Colors', packageId: PKG_ID },
            { key: 'docSurface', label: 'Surface (Code / Callout / Header)', type: 'color', defaultValue: '#f8fafc', section: 'Documents: Colors', packageId: PKG_ID },
            { key: 'docTitleColor', label: 'Heading & Title Color', type: 'color', defaultValue: '#0f172a', section: 'Documents: Colors', packageId: PKG_ID },
            { key: 'docBodyColor', label: 'Body Text Color', type: 'color', defaultValue: '#1e293b', section: 'Documents: Colors', packageId: PKG_ID },
            { key: 'docMutedColor', label: 'Muted / Caption Color', type: 'color', defaultValue: '#64748b', section: 'Documents: Colors', packageId: PKG_ID },
            { key: 'docAccentColor', label: 'Accent Color', type: 'color', defaultValue: '#3b82f6', section: 'Documents: Colors', packageId: PKG_ID },
            { key: 'docBorderColor', label: 'Border / Rule Color', type: 'color', defaultValue: '#e2e8f0', section: 'Documents: Colors', packageId: PKG_ID },
            { key: 'docDiffAddedBg', label: 'Diff Added Background', type: 'color', defaultValue: '#dcfce7', section: 'Documents: Colors', packageId: PKG_ID },
            { key: 'docDiffAddedFg', label: 'Diff Added Text', type: 'color', defaultValue: '#166534', section: 'Documents: Colors', packageId: PKG_ID },
            { key: 'docDiffRemovedBg', label: 'Diff Removed Background', type: 'color', defaultValue: '#fee2e2', section: 'Documents: Colors', packageId: PKG_ID },
            { key: 'docDiffRemovedFg', label: 'Diff Removed Text', type: 'color', defaultValue: '#991b1b', section: 'Documents: Colors', packageId: PKG_ID }
        ]
    },
    {
        name: 'Documents: Typography',
        packageId: PKG_ID,
        variables: [
            {
                key: 'docHeadingFont',
                label: 'Heading Font',
                type: 'font',
                defaultValue: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
                section: 'Documents: Typography',
                packageId: PKG_ID
            },
            {
                key: 'docBodyFont',
                label: 'Body Font',
                type: 'font',
                defaultValue: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
                section: 'Documents: Typography',
                packageId: PKG_ID
            },
            {
                key: 'docCodeFont',
                label: 'Code Font',
                type: 'font',
                defaultValue: '"JetBrains Mono", "SF Mono", Menlo, Monaco, Consolas, monospace',
                section: 'Documents: Typography',
                packageId: PKG_ID
            },
            { key: 'docBodySize', label: 'Body Size (pt)', type: 'number', defaultValue: '11', section: 'Documents: Typography', packageId: PKG_ID },
            { key: 'docLineHeight', label: 'Line Height', type: 'number', defaultValue: '1.55', section: 'Documents: Typography', packageId: PKG_ID },
            { key: 'docHeadingScale', label: 'Heading Scale', type: 'number', defaultValue: '1', section: 'Documents: Typography', packageId: PKG_ID }
        ]
    },
    {
        name: 'Documents: Page & Layout',
        packageId: PKG_ID,
        variables: [
            {
                key: 'docPageSize',
                label: 'Page Size',
                type: 'select',
                defaultValue: 'Letter',
                options: [
                    { label: 'US Letter (8.5 × 11 in)', value: 'Letter' },
                    { label: 'A4 (210 × 297 mm)', value: 'A4' },
                    { label: 'US Legal (8.5 × 14 in)', value: 'Legal' }
                ],
                section: 'Documents: Page & Layout',
                packageId: PKG_ID
            },
            {
                key: 'docMargins',
                label: 'Margins',
                type: 'select',
                defaultValue: 'normal',
                options: [
                    { label: 'Normal (1 in)', value: 'normal' },
                    { label: 'Narrow (0.6 in)', value: 'narrow' },
                    { label: 'Wide (1.25 in)', value: 'wide' }
                ],
                section: 'Documents: Page & Layout',
                packageId: PKG_ID
            },
            {
                key: 'docHeaderFooter',
                label: 'Header & Footer',
                type: 'select',
                defaultValue: 'page-numbers',
                options: [
                    { label: 'None', value: 'none' },
                    { label: 'Page Numbers', value: 'page-numbers' },
                    { label: 'Title & Page Numbers', value: 'title-and-page' },
                    { label: 'Full (Title, Date, Page)', value: 'full' }
                ],
                section: 'Documents: Page & Layout',
                packageId: PKG_ID
            },
            {
                key: 'docTableStyle',
                label: 'Table Style',
                type: 'select',
                defaultValue: 'striped',
                options: [
                    { label: 'Striped', value: 'striped' },
                    { label: 'Minimal', value: 'minimal' },
                    { label: 'Bordered Grid', value: 'bordered' },
                    { label: 'Academic (Booktabs)', value: 'academic-booktabs' }
                ],
                section: 'Documents: Page & Layout',
                packageId: PKG_ID
            },
            {
                key: 'docParagraphSpacing',
                label: 'Paragraph Spacing',
                type: 'select',
                defaultValue: 'normal',
                options: [
                    { label: 'Compact', value: 'compact' },
                    { label: 'Normal', value: 'normal' },
                    { label: 'Relaxed', value: 'relaxed' }
                ],
                section: 'Documents: Page & Layout',
                packageId: PKG_ID
            }
        ]
    }
];

const defaults: DocumentThemeTokens = {
    background: '#ffffff',
    surface: '#f8fafc',
    titleColor: '#0f172a',
    bodyColor: '#1e293b',
    mutedColor: '#64748b',
    accentColor: '#3b82f6',
    borderColor: '#e2e8f0',
    diffAddedBg: '#dcfce7',
    diffAddedFg: '#166534',
    diffRemovedBg: '#fee2e2',
    diffRemovedFg: '#991b1b',
    headingFont: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    bodyFont: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    codeFont: '"JetBrains Mono", "SF Mono", Menlo, Monaco, Consolas, monospace',
    bodySize: 11,
    lineHeight: 1.55,
    headingScale: 1,
    pageSize: 'Letter',
    margins: 'normal',
    headerFooter: 'page-numbers',
    tableStyle: 'striped',
    paragraphSpacing: 'normal'
};

function readToken(props: Record<string, any> | undefined, key: string, fallback: string): string {
    const raw = props?.[key];
    if (typeof raw !== 'string' || !raw.trim() || raw.startsWith('theme:') || raw === '#00000000') return fallback;
    return raw;
}

function readEnum<T extends string>(props: Record<string, any> | undefined, key: string, allowed: readonly T[], fallback: T): T {
    const val = readToken(props, key, fallback);
    return (allowed as readonly string[]).includes(val) ? (val as T) : fallback;
}

function readNum(props: Record<string, any> | undefined, key: string, fallback: number): number {
    const raw = props?.[key];
    if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
    if (typeof raw === 'string' && !raw.startsWith('theme:') && raw !== '#00000000') {
        const n = Number(raw);
        if (Number.isFinite(n) && n > 0) return n;
    }
    return fallback;
}

export function resolveDocumentTheme(props?: Record<string, any>): DocumentThemeTokens {
    return {
        background: readToken(props, 'docBackground', defaults.background),
        surface: readToken(props, 'docSurface', defaults.surface),
        titleColor: readToken(props, 'docTitleColor', defaults.titleColor),
        bodyColor: readToken(props, 'docBodyColor', defaults.bodyColor),
        mutedColor: readToken(props, 'docMutedColor', defaults.mutedColor),
        accentColor: readToken(props, 'docAccentColor', defaults.accentColor),
        borderColor: readToken(props, 'docBorderColor', defaults.borderColor),
        diffAddedBg: readToken(props, 'docDiffAddedBg', defaults.diffAddedBg),
        diffAddedFg: readToken(props, 'docDiffAddedFg', defaults.diffAddedFg),
        diffRemovedBg: readToken(props, 'docDiffRemovedBg', defaults.diffRemovedBg),
        diffRemovedFg: readToken(props, 'docDiffRemovedFg', defaults.diffRemovedFg),
        headingFont: readToken(props, 'docHeadingFont', defaults.headingFont),
        bodyFont: readToken(props, 'docBodyFont', defaults.bodyFont),
        codeFont: readToken(props, 'docCodeFont', defaults.codeFont),
        bodySize: readNum(props, 'docBodySize', defaults.bodySize),
        lineHeight: readNum(props, 'docLineHeight', defaults.lineHeight),
        headingScale: readNum(props, 'docHeadingScale', defaults.headingScale),
        pageSize: readEnum(props, 'docPageSize', ['Letter', 'A4', 'Legal'] as const, defaults.pageSize),
        margins: readEnum(props, 'docMargins', ['normal', 'narrow', 'wide'] as const, defaults.margins),
        headerFooter: readEnum(props, 'docHeaderFooter', ['none', 'page-numbers', 'title-and-page', 'full'] as const, defaults.headerFooter),
        tableStyle: readEnum(props, 'docTableStyle', ['minimal', 'striped', 'bordered', 'academic-booktabs'] as const, defaults.tableStyle),
        paragraphSpacing: readEnum(props, 'docParagraphSpacing', ['compact', 'normal', 'relaxed'] as const, defaults.paragraphSpacing)
    };
}

export function buildDocumentStyleProperties(): PropertyDefinition[] {
    const props: PropertyDefinition[] = [];
    for (const section of DocumentThemeSections) {
        for (const v of section.variables) {
            let styleType: PropertyDefinition['styleType'] = undefined;
            if (v.type === 'color') styleType = 'color';
            else if (v.type === 'number') styleType = 'size';
            else if (v.type === 'font') styleType = 'font';
            else if (v.type === 'select') styleType = 'select';

            props.push({
                name: v.key,
                label: v.label,
                type: 'style',
                styleType,
                category: 'style',
                defaultValue: `theme:${PKG_ID}.${v.key}`,
                options: v.options
            });
        }
    }
    return props;
}
