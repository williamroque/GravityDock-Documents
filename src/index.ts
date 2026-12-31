import type { DocumentRef, GravityDockAPI } from '@gravitydock/types';
import { encodeDocument, registerBuiltinCodecs } from './codecs';
import { renderDocumentToHtml } from './core/renderHtml';
import { documentStore } from './model/store';
import { initRuntime } from './runtime';
import { unwrapInputs, wrapOutputs } from './transport';
import { DocumentThemeSections } from './themes';
import { ReadDocumentNode } from './nodes/io/ReadDocumentNode';
import { WriteDocumentNode } from './nodes/io/WriteDocumentNode';
import { ParseDocumentNode } from './nodes/io/ParseDocumentNode';
import { SerializeDocumentNode } from './nodes/io/SerializeDocumentNode';
import { DocumentInfoNode } from './nodes/io/DocumentInfoNode';
import { CreateDocumentNode } from './nodes/compose/CreateDocumentNode';
import { MergeDocumentsNode } from './nodes/compose/MergeDocumentsNode';
import { SplitDocumentNode } from './nodes/compose/SplitDocumentNode';
import { InsertBlockNode } from './nodes/compose/InsertBlockNode';
import { TemplateFillNode } from './nodes/compose/TemplateFillNode';
import { GenerateTocNode } from './nodes/compose/GenerateTocNode';
import { FilterBlocksNode } from './nodes/transform/FilterBlocksNode';
import { TransformHeadingsNode } from './nodes/transform/TransformHeadingsNode';
import { FindReplaceNode } from './nodes/transform/FindReplaceNode';
import { CleanDocumentNode } from './nodes/transform/CleanDocumentNode';
import { SliceTextChunksNode } from './nodes/transform/SliceTextChunksNode';
import { ApplyTextChunksNode } from './nodes/transform/ApplyTextChunksNode';
import { ExtractSectionsNode } from './nodes/extract/ExtractSectionsNode';
import { ExtractTablesNode } from './nodes/extract/ExtractTablesNode';
import { ExtractImagesNode } from './nodes/extract/ExtractImagesNode';
import { ExtractStructuredNode } from './nodes/extract/ExtractStructuredNode';
import { ExtractTextNode } from './nodes/extract/ExtractTextNode';
import { DataframeToTableNode } from './nodes/convert/DataframeToTableNode';
import { ImageToFigureNode } from './nodes/convert/ImageToFigureNode';
import { QueryRenderToDocNode } from './nodes/convert/QueryRenderToDocNode';
import { DiffDocumentsNode } from './nodes/compare/DiffDocumentsNode';
import { ShowDocumentNode } from './nodes/display/ShowDocumentNode';

declare const gravityDock: GravityDockAPI;

registerBuiltinCodecs();
void initRuntime();

const nodes = [
    new ReadDocumentNode(),
    new WriteDocumentNode(),
    new ParseDocumentNode(),
    new SerializeDocumentNode(),
    new DocumentInfoNode(),
    new CreateDocumentNode(),
    new MergeDocumentsNode(),
    new SplitDocumentNode(),
    new InsertBlockNode(),
    new TemplateFillNode(),
    new GenerateTocNode(),
    new FilterBlocksNode(),
    new TransformHeadingsNode(),
    new FindReplaceNode(),
    new CleanDocumentNode(),
    new SliceTextChunksNode(),
    new ApplyTextChunksNode(),
    new ExtractSectionsNode(),
    new ExtractTablesNode(),
    new ExtractImagesNode(),
    new ExtractStructuredNode(),
    new ExtractTextNode(),
    new DataframeToTableNode(),
    new ImageToFigureNode(),
    new QueryRenderToDocNode(),
    new DiffDocumentsNode(),
    new ShowDocumentNode()
];

const serializableNodes = nodes.map(n => ({
    typeId: n.typeId,
    displayName: n.displayName,
    description: n.description,
    nodeInterface: n.nodeInterface,
    category: n.category,
    visible: n.visible,
    packageId: n.packageId,
    inputs: n.inputs,
    outputs: n.outputs,
    properties: n.properties,
    dynamicInputs: n.dynamicInputs,
    dynamicOutputs: n.dynamicOutputs,
    hydrationPolicy: (n as any).hydrationPolicy,
    cacheKey: (n as any).cacheKey
}));

gravityDock.registerNodes(serializableNodes);
gravityDock.registerThemeSections(DocumentThemeSections);

gravityDock.registerRefProvider?.({
    resolve: async (ref) => {
        return documentStore.get(ref as DocumentRef);
    },
    toClipboard: async (ref) => {
        const doc = documentStore.get(ref as DocumentRef);
        const html = renderDocumentToHtml(doc);
        let text = '';
        try {
            const md = await encodeDocument(doc, 'markdown');
            text = typeof md === 'string' ? md : new TextDecoder('utf-8').decode(md);
        } catch {
            text = html.replace(/<[^>]*>/g, '').trim();
        }
        return { text, html };
    },
    release: (ids) => {
        documentStore.release(ids);
    }
});

gravityDock.onEvaluateNode(async ({ typeId, inputs, properties }) => {
    const node = nodes.find(n => n.typeId === typeId);
    if (!node) {
        throw new Error(`Unknown node type: ${typeId}`);
    }
    const result = await node.evaluate(unwrapInputs(inputs) as Record<string, any>, properties);
    return wrapOutputs(result);
});
