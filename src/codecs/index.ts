import { docxCodec } from './docx';
import { epubCodec } from './epub';
import { htmlCodec } from './html';
import { ipynbCodec } from './ipynb';
import { jsonAstCodec } from './json';
import { latexCodec } from './latex';
import { markdownCodec } from './markdown';
import { pdfCodec } from './pdf';
import { registerCodec } from './registry';
import { textCodec } from './text';

export function registerBuiltinCodecs(): void {
    registerCodec(jsonAstCodec);
    registerCodec(ipynbCodec);
    registerCodec(docxCodec);
    registerCodec(epubCodec);
    registerCodec(pdfCodec);
    registerCodec(latexCodec);
    registerCodec(htmlCodec);
    registerCodec(markdownCodec);
    registerCodec(textCodec);
}

export * from './registry';
