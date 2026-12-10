import { strToU8, unzipSync, zipSync } from 'fflate';
import type { Block, GDDocument } from '@gravitydock/types';
import { createDocument } from '../model/document';
import { htmlCodec } from './html';
import type { DocumentCodec } from './registry';

function escapeXml(text: string): string {
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export const epubCodec: DocumentCodec = {
    id: 'epub',
    label: 'EPUB eBook (.epub)',
    extensions: ['epub'],
    mimeTypes: ['application/epub+zip'],
    capabilities: {
        read: true,
        write: true,
        styledWrite: true,
        binary: true,
        preservesAssets: false
    },
    sniff(head): boolean {
        return head.length >= 4 && head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04;
    },
    async decode(input, options): Promise<GDDocument> {
        if (typeof input === 'string') throw new Error('EPUB decoder requires binary bytes.');
        const files = unzipSync(input);
        const dec = new TextDecoder('utf-8');
        const parser = new DOMParser();

        let opfPath = '';
        const containerBytes = files['META-INF/container.xml'];
        if (containerBytes) {
            const cDoc = parser.parseFromString(dec.decode(containerBytes), 'application/xml');
            opfPath = cDoc.querySelector('rootfile')?.getAttribute('full-path') || '';
        }

        const blocks: Block[] = [];
        let title: string | undefined;
        let authors: string[] | undefined;

        if (opfPath && files[opfPath]) {
            const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
            const opfDoc = parser.parseFromString(dec.decode(files[opfPath]), 'application/xml');
            title = opfDoc.getElementsByTagName('dc:title')[0]?.textContent?.trim() || undefined;
            const creator = opfDoc.getElementsByTagName('dc:creator')[0]?.textContent?.trim();
            if (creator) authors = [creator];

            const manifest = new Map<string, string>();
            opfDoc.querySelectorAll('manifest > item').forEach(it => {
                const id = it.getAttribute('id');
                const href = it.getAttribute('href');
                if (id && href) manifest.set(id, opfDir + href);
            });

            const spineItems = Array.from(opfDoc.querySelectorAll('spine > itemref'))
                .map(ir => ir.getAttribute('idref'))
                .filter((id): id is string => Boolean(id && manifest.has(id)));

            for (const idref of spineItems) {
                const chapPath = manifest.get(idref)!;
                const chapBytes = files[chapPath];
                if (!chapBytes || !htmlCodec.decode) continue;
                const chapDoc = await htmlCodec.decode(chapBytes, {});
                if (blocks.length > 0 && chapDoc.blocks.length > 0) {
                    blocks.push({ kind: 'pageBreak' });
                }
                blocks.push(...chapDoc.blocks);
            }
        }

        return createDocument({
            meta: {
                ...(title ? { title } : {}),
                ...(authors ? { authors } : {}),
                source: { format: 'epub', ...(options.path ? { path: options.path } : {}) },
                warnings: [],
                history: ['read:epub']
            },
            blocks
        });
    },
    async encode(doc, options): Promise<Uint8Array> {
        const html = await htmlCodec.encode!(doc, { ...options, standalone: true });
        const htmlStr = typeof html === 'string' ? html : new TextDecoder('utf-8').decode(html);
        const title = escapeXml(doc.meta.title || 'Document');
        const author = escapeXml(doc.meta.authors?.join(', ') || 'Gravity Dock');
        const uuid = `urn:uuid:${Date.now()}`;

        const opf = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="uid">${uuid}</dc:identifier>
    <dc:title>${title}</dc:title>
    <dc:creator>${author}</dc:creator>
    <dc:language>${escapeXml(doc.meta.language || 'en')}</dc:language>
  </metadata>
  <manifest>
    <item id="content" href="content.xhtml" media-type="application/xhtml+xml"/>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
  </manifest>
  <spine>
    <itemref idref="content"/>
  </spine>
</package>`;

        const nav = `<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head><title>${title}</title></head>
<body><nav epub:type="toc"><ol><li><a href="content.xhtml">${title}</a></li></ol></nav></body>
</html>`;

        return zipSync({
            mimetype: [strToU8('application/epub+zip'), { level: 0 }],
            'META-INF/container.xml': strToU8('<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'),
            'OEBPS/content.opf': strToU8(opf),
            'OEBPS/nav.xhtml': strToU8(nav),
            'OEBPS/content.xhtml': strToU8(htmlStr)
        });
    }
};
