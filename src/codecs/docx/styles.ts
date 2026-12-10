import type { DocumentThemeTokens } from '../../themes';

function hex6(color: string, fallback: string): string {
    const clean = color.trim().replace(/^#/, '');
    if (/^[0-9a-fA-F]{6}$/.test(clean)) return clean.toUpperCase();
    if (/^[0-9a-fA-F]{3}$/.test(clean)) {
        return clean.split('').map(c => c + c).join('').toUpperCase();
    }
    return fallback;
}

function primaryFont(stack: string, fallback: string): string {
    const first = stack.split(',')[0]?.trim().replace(/^['"]|['"]$/g, '');
    return first || fallback;
}

export function buildDocxStylesXml(theme: DocumentThemeTokens): string {
    const bodyFont = primaryFont(theme.bodyFont, 'Calibri');
    const headingFont = primaryFont(theme.headingFont, bodyFont);
    const codeFont = primaryFont(theme.codeFont, 'Consolas');
    const bodyHalfPts = Math.round((theme.bodySize || 11) * 2);
    const bodyColor = hex6(theme.bodyColor, '1E293B');
    const titleColor = hex6(theme.titleColor, '0F172A');
    const mutedColor = hex6(theme.mutedColor, '64748B');
    const accentColor = hex6(theme.accentColor, '3B82F6');
    const surfaceColor = hex6(theme.surface, 'F8FAFC');
    const lineRule = Math.round((theme.lineHeight || 1.5) * 240);

    const headingSizes = [2.0, 1.6, 1.35, 1.15, 1.05, 1.0].map(m =>
        Math.round(bodyHalfPts * m * (theme.headingScale || 1))
    );

    const headingStyles = headingSizes.map((sz, idx) => {
        const level = idx + 1;
        return `<w:style w:type="paragraph" w:styleId="Heading${level}">
            <w:name w:val="heading ${level}"/>
            <w:basedOn w:val="Normal"/>
            <w:next w:val="Normal"/>
            <w:pPr><w:keepNext/><w:spacing w:before="${240 - idx * 20}" w:after="100"/></w:pPr>
            <w:rPr>
                <w:rFonts w:ascii="${headingFont}" w:hAnsi="${headingFont}"/>
                <w:b/>
                <w:color w:val="${titleColor}"/>
                <w:sz w:val="${sz}"/>
                <w:szCs w:val="${sz}"/>
            </w:rPr>
        </w:style>`;
    }).join('\n');

    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
    <w:docDefaults>
        <w:rPrDefault>
            <w:rPr>
                <w:rFonts w:ascii="${bodyFont}" w:hAnsi="${bodyFont}"/>
                <w:color w:val="${bodyColor}"/>
                <w:sz w:val="${bodyHalfPts}"/>
                <w:szCs w:val="${bodyHalfPts}"/>
            </w:rPr>
        </w:rPrDefault>
        <w:pPrDefault>
            <w:pPr><w:spacing w:after="140" w:line="${lineRule}" w:lineRule="auto"/></w:pPr>
        </w:pPrDefault>
    </w:docDefaults>
    <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
        <w:name w:val="Normal"/>
    </w:style>
    <w:style w:type="paragraph" w:styleId="Title">
        <w:name w:val="Title"/>
        <w:basedOn w:val="Normal"/>
        <w:pPr><w:spacing w:before="0" w:after="160"/></w:pPr>
        <w:rPr>
            <w:rFonts w:ascii="${headingFont}" w:hAnsi="${headingFont}"/>
            <w:b/>
            <w:color w:val="${titleColor}"/>
            <w:sz w:val="${Math.round(bodyHalfPts * 2.3)}"/>
        </w:rPr>
    </w:style>
    ${headingStyles}
    <w:style w:type="paragraph" w:styleId="Quote">
        <w:name w:val="Quote"/>
        <w:basedOn w:val="Normal"/>
        <w:pPr>
            <w:ind w:left="480"/>
            <w:pBdr><w:left w:val="single" w:sz="18" w:space="12" w:color="${accentColor}"/></w:pBdr>
        </w:pPr>
        <w:rPr><w:i/><w:color w:val="${mutedColor}"/></w:rPr>
    </w:style>
    <w:style w:type="paragraph" w:styleId="CodeBlock">
        <w:name w:val="Code Block"/>
        <w:basedOn w:val="Normal"/>
        <w:pPr>
            <w:shd w:val="clear" w:color="auto" w:fill="${surfaceColor}"/>
            <w:spacing w:after="120" w:line="260" w:lineRule="auto"/>
        </w:pPr>
        <w:rPr>
            <w:rFonts w:ascii="${codeFont}" w:hAnsi="${codeFont}"/>
            <w:sz w:val="${Math.max(16, bodyHalfPts - 3)}"/>
        </w:rPr>
    </w:style>
    <w:style w:type="character" w:styleId="InlineCode">
        <w:name w:val="Inline Code"/>
        <w:rPr>
            <w:rFonts w:ascii="${codeFont}" w:hAnsi="${codeFont}"/>
            <w:shd w:val="clear" w:color="auto" w:fill="${surfaceColor}"/>
        </w:rPr>
    </w:style>
</w:styles>`;
}

export function buildDocxPageSizeXml(theme: DocumentThemeTokens): string {
    const sizes: Record<string, { w: number; h: number }> = {
        Letter: { w: 12240, h: 15840 },
        A4: { w: 11906, h: 16838 },
        Legal: { w: 12240, h: 20160 }
    };
    const margins: Record<string, number> = {
        normal: 1440,
        narrow: 864,
        wide: 1800
    };
    const sz = sizes[theme.pageSize] || sizes.Letter;
    const m = margins[theme.margins] || margins.normal;
    return `<w:sectPr><w:pgSz w:w="${sz.w}" w:h="${sz.h}"/><w:pgMar w:top="${m}" w:right="${m}" w:bottom="${m}" w:left="${m}" w:header="720" w:footer="720"/></w:sectPr>`;
}
