import type { Block, Inline } from '@gravitydock/types';

export function mapInlines(inlines: Inline[], fn: (node: Inline) => Inline | Inline[]): Inline[] {
    const out: Inline[] = [];
    for (const node of inlines) {
        let mapped = node;
        if ('children' in node && Array.isArray(node.children)) {
            mapped = { ...node, children: mapInlines(node.children, fn) } as Inline;
        }
        const res = fn(mapped);
        if (Array.isArray(res)) out.push(...res);
        else out.push(res);
    }
    return out;
}

export function mapBlocks(blocks: Block[], fn: (block: Block) => Block | Block[] | null): Block[] {
    const out: Block[] = [];
    for (const block of blocks) {
        let current: Block = block;
        if (block.kind === 'blockquote' || block.kind === 'callout') {
            current = { ...block, children: mapBlocks(block.children, fn) };
        } else if (block.kind === 'list') {
            current = {
                ...block,
                items: block.items.map(it => ({ ...it, children: mapBlocks(it.children, fn) }))
            };
        } else if (block.kind === 'table') {
            current = {
                ...block,
                headers: block.headers.map(r => ({
                    ...r,
                    cells: r.cells.map(c => ({ ...c, children: mapBlocks(c.children, fn) }))
                })),
                rows: block.rows.map(r => ({
                    ...r,
                    cells: r.cells.map(c => ({ ...c, children: mapBlocks(c.children, fn) }))
                }))
            };
        }

        const res = fn(current);
        if (res === null) continue;
        if (Array.isArray(res)) out.push(...res);
        else out.push(res);
    }
    return out;
}
