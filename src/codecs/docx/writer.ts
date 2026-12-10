import { strToU8, zipSync } from 'fflate';
import type { Block, GDDocument, Inline, TableRow } from '@gravitydock/types';
import { inlinesToText } from '../../model/document';
import { resolveDocumentTheme } from '../../themes';
import type { DocumentEncodeOptions } from '../registry';
import { buildDocxPageSizeXml, buildDocxStylesXml } from './styles';

function escapeXml(text: string): string {
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

function base64ToBytes(b64: string): Uint8Array {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
}

export async function encodeDocx(doc: GDDocument, options: DocumentEncodeOptions): Promise<Uint8Array> {
    const theme = options.theme ?? resolveDocumentTheme();
    const diffStyle = options.diffStyle ?? 'redline';
    const zipEntries: Record<string, Uint8Array> = {};
    const rels: Array<{ id: string; type: string; target: string }> = [
        { id: 'rId1', type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles', target: 'styles.xml' },
        { id: 'rId2', type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering', target: 'numbering.xml' },
        { id: 'rId3', type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/footnotes', target: 'footnotes.xml' }
    ];
    let relSeq = 3;
    let revSeq = 0;
    let picSeq = 0;

    const extSet = new Set<string>();

    const registerAsset = (assetId: string): string | undefined => {
        const asset = doc.assets[assetId];
        if (!asset) return undefined;
        const ext = asset.mimeType.split('/')[1]?.replace('svg+xml', 'svg') || 'png';
        extSet.add(ext);
        const filename = `media/${assetId}.${ext}`;
        const bytes = asset.mimeType === 'image/svg+xml' && asset.data.trim().startsWith('<svg')
            ? strToU8(asset.data)
            : base64ToBytes(asset.data);
        zipEntries[`word/${filename}`] = bytes;
        const rId = `rId${++relSeq}`;
        rels.push({
            id: rId,
            type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image',
            target: filename
        });
        return rId;
    };

    const renderInlinesXml = (inlines: Inline[], rPrExtra = ''): string => {
        let xml = '';
        for (const node of inlines) {
            switch (node.kind) {
                case 'text': {
                    if (diffStyle === 'clean-new' && node.diff === 'removed') break;
                    if (diffStyle === 'clean-old' && node.diff === 'added') break;
                    const run = `<w:r>${rPrExtra ? `<w:rPr>${rPrExtra}</w:rPr>` : ''}<w:t xml:space="preserve">${escapeXml(node.value)}</w:t></w:r>`;
                    if (diffStyle === 'redline' && node.diff === 'added') {
                        xml += `<w:ins w:id="${++revSeq}" w:author="Gravity Dock">${run}</w:ins>`;
                    } else if (diffStyle === 'redline' && node.diff === 'removed') {
                        const delRun = `<w:r>${rPrExtra ? `<w:rPr>${rPrExtra}</w:rPr>` : ''}<w:delText xml:space="preserve">${escapeXml(node.value)}</w:delText></w:r>`;
                        xml += `<w:del w:id="${++revSeq}" w:author="Gravity Dock">${delRun}</w:del>`;
                    } else {
                        xml += run;
                    }
                    break;
                }
                case 'strong':
                    xml += renderInlinesXml(node.children, rPrExtra + '<w:b/>');
                    break;
                case 'emphasis':
                    xml += renderInlinesXml(node.children, rPrExtra + '<w:i/>');
                    break;
                case 'strikethrough':
                    xml += renderInlinesXml(node.children, rPrExtra + '<w:strike/>');
                    break;
                case 'underline':
                    xml += renderInlinesXml(node.children, rPrExtra + '<w:u w:val="single"/>');
                    break;
                case 'superscript':
                    xml += renderInlinesXml(node.children, rPrExtra + '<w:vertAlign w:val="superscript"/>');
                    break;
                case 'subscript':
                    xml += renderInlinesXml(node.children, rPrExtra + '<w:vertAlign w:val="subscript"/>');
                    break;
                case 'code':
                    xml += `<w:r><w:rPr><w:rStyle w:val="InlineCode"/>${rPrExtra}</w:rPr><w:t xml:space="preserve">${escapeXml(node.value)}</w:t></w:r>`;
                    break;
                case 'math':
                    xml += `<w:r><w:rPr><w:i/>${rPrExtra}</w:rPr><w:t xml:space="preserve">${escapeXml(node.value)}</w:t></w:r>`;
                    break;
                case 'link': {
                    const rId = `rId${++relSeq}`;
                    rels.push({
                        id: rId,
                        type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink',
                        target: node.url
                    });
                    xml += `<w:hyperlink r:id="${rId}">${renderInlinesXml(node.children, rPrExtra + '<w:u w:val="single"/><w:color w:val="2563EB"/>')}</w:hyperlink>`;
                    break;
                }
                case 'image': {
                    if (node.assetId) {
                        const rId = registerAsset(node.assetId);
                        if (rId) {
                            const id = ++picSeq;
                            xml += `<w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="4572000" cy="3048000"/><wp:docPr id="${id}" name="Image ${id}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="Image ${id}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="4572000" cy="3048000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
                        }
                    }
                    break;
                }
                case 'footnoteRef':
                    xml += `<w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:footnoteReference w:id="${escapeXml(node.id)}"/></w:r>`;
                    break;
                case 'citation':
                    xml += `<w:r><w:t xml:space="preserve">${escapeXml(`[${node.keys.join('; ')}]`)}</w:t></w:r>`;
                    break;
                case 'hardBreak':
                    xml += '<w:r><w:br/></w:r>';
                    break;
                case 'raw':
                    break;
            }
        }
        return xml;
    };

    const renderBlocksXml = (blocks: Block[]): string => {
        const parts: string[] = [];
        for (const block of blocks) {
            if ('diff' in block) {
                if (diffStyle === 'clean-new' && block.diff === 'removed') continue;
                if (diffStyle === 'clean-old' && block.diff === 'added') continue;
            }
            switch (block.kind) {
                case 'heading':
                    parts.push(`<w:p><w:pPr><w:pStyle w:val="Heading${block.level}"/></w:pPr>${renderInlinesXml(block.children)}</w:p>`);
                    break;
                case 'paragraph':
                    parts.push(`<w:p>${renderInlinesXml(block.children)}</w:p>`);
                    break;
                case 'list': {
                    const numId = block.ordered ? '2' : '1';
                    for (const item of block.items) {
                        const prefix = item.checked !== undefined ? (item.checked ? '☑ ' : '☐ ') : '';
                        const first = item.children[0];
                        if (first && first.kind === 'paragraph') {
                            parts.push(`<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="${numId}"/></w:numPr></w:pPr>${prefix ? `<w:r><w:t xml:space="preserve">${prefix}</w:t></w:r>` : ''}${renderInlinesXml(first.children)}</w:p>`);
                            parts.push(renderBlocksXml(item.children.slice(1)));
                        } else {
                            parts.push(renderBlocksXml(item.children));
                        }
                    }
                    break;
                }
                case 'table': {
                    const renderRows = (rows: TableRow[], isHeader: boolean) => rows.map(row => {
                        const tcs = row.cells.map(cell => {
                            const inner = renderBlocksXml(cell.children) || '<w:p/>';
                            const shd = isHeader ? '<w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/></w:tcPr>' : '';
                            return `<w:tc>${shd}${inner}</w:tc>`;
                        }).join('');
                        return `<w:tr>${tcs}</w:tr>`;
                    }).join('');
                    parts.push(`<w:tbl><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/></w:tblBorders></w:tblPr>${renderRows(block.headers, true)}${renderRows(block.rows, false)}</w:tbl>`);
                    break;
                }
                case 'code':
                    for (const line of block.value.split('\n')) {
                        parts.push(`<w:p><w:pPr><w:pStyle w:val="CodeBlock"/></w:pPr><w:r><w:t xml:space="preserve">${escapeXml(line)}</w:t></w:r></w:p>`);
                    }
                    break;
                case 'math':
                    parts.push(`<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:i/></w:rPr><w:t xml:space="preserve">${escapeXml(block.value)}</w:t></w:r></w:p>`);
                    break;
                case 'blockquote':
                case 'callout':
                    for (const inner of block.children) {
                        if (inner.kind === 'paragraph') {
                            parts.push(`<w:p><w:pPr><w:pStyle w:val="Quote"/></w:pPr>${renderInlinesXml(inner.children)}</w:p>`);
                        } else {
                            parts.push(renderBlocksXml([inner]));
                        }
                    }
                    break;
                case 'figure':
                    if (block.assetId) {
                        parts.push(`<w:p>${renderInlinesXml([{ kind: 'image', assetId: block.assetId, alt: block.alt }])}</w:p>`);
                    }
                    if (block.caption) {
                        parts.push(`<w:p><w:pPr><w:jc w:val="center"/></w:pPr>${renderInlinesXml(block.caption, '<w:i/>')}</w:p>`);
                    }
                    break;
                case 'thematicBreak':
                    parts.push('<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="CBD5E1"/></w:pBdr></w:pPr></w:p>');
                    break;
                case 'pageBreak':
                    parts.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
                    break;
                case 'definitionList':
                    for (const it of block.items) {
                        parts.push(`<w:p>${renderInlinesXml(it.term, '<w:b/>')}</w:p>`);
                        for (const def of it.definitions) parts.push(renderBlocksXml(def));
                    }
                    break;
                case 'raw':
                    break;
            }
        }
        return parts.join('');
    };

    const titleXml = doc.meta.title
        ? `<w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:t>${escapeXml(doc.meta.title)}</w:t></w:r></w:p>`
        : '';

    const bodyXml = renderBlocksXml(doc.blocks);
    const sectPr = buildDocxPageSizeXml(theme);

    const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
    <w:body>${titleXml}${bodyXml}${sectPr}</w:body>
</w:document>`;

    const numberingXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
    <w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum>
    <w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum>
    <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
    <w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>
</w:numbering>`;

    const fnXmlBody = Object.entries(doc.footnotes).map(([id, fnBlocks]) =>
        `<w:footnote w:id="${escapeXml(id)}">${renderBlocksXml(fnBlocks)}</w:footnote>`
    ).join('');
    const footnotesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:footnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${fnXmlBody}</w:footnotes>`;

    const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${rels.map(r => `<Relationship Id="${r.id}" Type="${r.type}" Target="${escapeXml(r.target)}"${r.target.startsWith('http') ? ' TargetMode="External"' : ''}/>`).join('\n')}
</Relationships>`;

    const imgDefaults = Array.from(extSet).map(ext =>
        `<Default Extension="${ext}" ContentType="image/${ext === 'svg' ? 'svg+xml' : ext === 'jpg' ? 'jpeg' : ext}"/>`
    ).join('');

    const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
    <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
    <Default Extension="xml" ContentType="application/xml"/>
    ${imgDefaults}
    <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
    <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
    <Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>
    <Override PartName="/word/footnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"/>
    <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
</Types>`;

    const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
    <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
    <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
</Relationships>`;

    const coreXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>${escapeXml(doc.meta.title || 'Document')}</dc:title>
    <dc:creator>${escapeXml(doc.meta.authors?.join(', ') || 'Gravity Dock')}</dc:creator>
</cp:coreProperties>`;

    zipEntries['[Content_Types].xml'] = strToU8(contentTypesXml);
    zipEntries['_rels/.rels'] = strToU8(rootRelsXml);
    zipEntries['docProps/core.xml'] = strToU8(coreXml);
    zipEntries['word/document.xml'] = strToU8(documentXml);
    zipEntries['word/styles.xml'] = strToU8(buildDocxStylesXml(theme));
    zipEntries['word/numbering.xml'] = strToU8(numberingXml);
    zipEntries['word/footnotes.xml'] = strToU8(footnotesXml);
    zipEntries['word/_rels/document.xml.rels'] = strToU8(relsXml);

    return zipSync(zipEntries, { level: 6 });
}
