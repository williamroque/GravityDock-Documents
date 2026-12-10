import type { DocumentCodec } from '../registry';
import { decodeDocx } from './reader';
import { encodeDocx } from './writer';

export const docxCodec: DocumentCodec = {
    id: 'docx',
    label: 'Word Document (.docx)',
    extensions: ['docx'],
    mimeTypes: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    capabilities: {
        read: true,
        write: true,
        styledWrite: true,
        binary: true,
        preservesAssets: true
    },
    sniff(head): boolean {
        return head.length >= 4 && head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04;
    },
    async decode(input, options) {
        if (typeof input === 'string') {
            throw new Error('DOCX decoder requires binary bytes.');
        }
        return decodeDocx(input, options);
    },
    async encode(doc, options) {
        return encodeDocx(doc, options);
    }
};
