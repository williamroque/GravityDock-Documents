import { BaseNode } from '@gravitydock/types';
import type { InputDefinition, OutputDefinition, PropertyDefinition } from '@gravitydock/types';
import { DocumentsCategory } from '../../categories';
import { fillTemplate } from '../../core/template';
import { isDocument } from '../../model/document';

export class TemplateFillNode extends BaseNode {
    readonly typeId = 'documents.template';
    readonly displayName = 'Template Fill';
    readonly description = 'Populates template placeholders in a document using input data and static JSON values.';
    readonly category = DocumentsCategory;
    readonly visible = true;

    readonly inputs: InputDefinition[] = [
        { name: 'Template', acceptsType: 'core:document' },
        { name: 'Values', acceptsType: 'core:data' }
    ];

    readonly outputs: OutputDefinition[] = [
        { name: 'Document', outputType: 'core:document' }
    ];

    readonly properties: PropertyDefinition[] = [
        { name: 'valuesJson', label: 'Static Values (JSON)', type: 'text', defaultValue: '{}' }
    ];

    async evaluate(inputs: Record<string, any>, properties: Record<string, any>): Promise<Record<string, any>> {
        const tpl = inputs['Template'];
        if (!isDocument(tpl)) throw new Error('Template Fill requires a valid core:document Template.');

        let staticVals: Record<string, unknown> = {};
        try {
            const parsed = JSON.parse(String(properties['valuesJson'] || '{}'));
            if (parsed && typeof parsed === 'object') staticVals = parsed;
        } catch {
            staticVals = {};
        }

        const inputVals = inputs['Values'] && typeof inputs['Values'] === 'object' ? inputs['Values'] : {};
        return {
            Document: fillTemplate(tpl, { ...staticVals, ...inputVals })
        };
    }
}
