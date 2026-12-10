import type { Block, DiffSummary, GDDocument, Inline, ListItem, TableRow } from '@gravitydock/types';
import { blockToText, createDocument, inlinesToText } from '../model/document';
import type { DataframeValue } from './extract';

type MyersOp<T> = { type: 'eq'; a: T; b: T } | { type: 'del'; a: T } | { type: 'ins'; b: T };

function myersDiff<T>(a: T[], b: T[], eq: (x: T, y: T) => boolean): MyersOp<T>[] {
    const n = a.length;
    const m = b.length;
    const max = n + m;
    if (max === 0) return [];

    const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
    for (let i = n - 1; i >= 0; i--) {
        for (let j = m - 1; j >= 0; j--) {
            dp[i][j] = eq(a[i], b[j]) ? 1 + dp[i + 1][j + 1] : Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
    }

    const ops: MyersOp<T>[] = [];
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
        if (eq(a[i], b[j])) {
            ops.push({ type: 'eq', a: a[i], b: b[j] });
            i++;
            j++;
        } else if (dp[i + 1][j] >= dp[i][j + 1]) {
            ops.push({ type: 'del', a: a[i] });
            i++;
        } else {
            ops.push({ type: 'ins', b: b[j] });
            j++;
        }
    }
    while (i < n) ops.push({ type: 'del', a: a[i++] });
    while (j < m) ops.push({ type: 'ins', b: b[j++] });
    return ops;
}

function jaccardSimilarity(a: string, b: string): number {
    const tokA = new Set(a.toLowerCase().split(/\s+/).filter(Boolean));
    const tokB = new Set(b.toLowerCase().split(/\s+/).filter(Boolean));
    if (tokA.size === 0 && tokB.size === 0) return 1;
    if (tokA.size === 0 || tokB.size === 0) return 0;
    let inter = 0;
    for (const t of tokA) if (tokB.has(t)) inter++;
    return inter / (tokA.size + tokB.size - inter);
}

function tokenizeWords(text: string): string[] {
    return text.split(/(\s+)/).filter(Boolean);
}

function diffInlines(a: Inline[], b: Inline[]): Inline[] {
    const tokensA = tokenizeWords(inlinesToText(a));
    const tokensB = tokenizeWords(inlinesToText(b));
    const ops = myersDiff(tokensA, tokensB, (x, y) => x === y);

    const out: Inline[] = [];
    const pushDiffText = (value: string, diff: 'added' | 'removed' | 'unchanged') => {
        const last = out[out.length - 1];
        if (last && last.kind === 'text' && last.diff === diff) {
            last.value += value;
        } else {
            out.push({ kind: 'text', value, diff });
        }
    };

    for (const op of ops) {
        if (op.type === 'eq') pushDiffText(op.b, 'unchanged');
        else if (op.type === 'del') pushDiffText(op.a, 'removed');
        else pushDiffText(op.b, 'added');
    }
    return out;
}

function markListItemDiff(item: ListItem, diff: 'added' | 'removed' | 'unchanged'): ListItem {
    return {
        ...item,
        diff,
        children: item.children.map(b => markBlockDiff(b, diff))
    };
}

function listItemText(item: ListItem): string {
    return item.children.map(blockToText).join('\n');
}

function diffBlockSequences(
    baseBlocks: Block[],
    targetBlocks: Block[],
    options: { granularity: 'word' | 'block'; threshold: number }
): {
    blocks: Block[];
    addedBlocks: number;
    removedBlocks: number;
    modifiedBlocks: number;
    unchangedBlocks: number;
    changeRows: Array<Record<string, unknown>>;
} {
    const ops = myersDiff(baseBlocks, targetBlocks, (a, b) => fingerprint(a) === fingerprint(b));
    const resultBlocks: Block[] = [];
    const changeRows: Array<Record<string, unknown>> = [];
    let addedBlocks = 0;
    let removedBlocks = 0;
    let modifiedBlocks = 0;
    let unchangedBlocks = 0;

    let i = 0;
    while (i < ops.length) {
        const op = ops[i];
        if (op.type === 'eq') {
            resultBlocks.push(markBlockDiff(op.b, 'unchanged'));
            unchangedBlocks++;
            i++;
            continue;
        }

        const dels: Block[] = [];
        const ins: Block[] = [];
        while (i < ops.length && ops[i].type !== 'eq') {
            const cur = ops[i];
            if (cur.type === 'del') dels.push(cur.a);
            else if (cur.type === 'ins') ins.push(cur.b);
            i++;
        }

        const usedIns = new Set<number>();
        for (const delBlock of dels) {
            let bestIdx = -1;
            let bestScore = options.threshold;
            const delTxt = blockToText(delBlock);

            ins.forEach((insBlock, idx) => {
                if (usedIns.has(idx) || insBlock.kind !== delBlock.kind) return;
                const score = jaccardSimilarity(delTxt, blockToText(insBlock));
                if (score >= bestScore) {
                    bestScore = score;
                    bestIdx = idx;
                }
            });

            if (bestIdx >= 0) {
                usedIns.add(bestIdx);
                const insBlock = ins[bestIdx];
                modifiedBlocks++;
                if (options.granularity === 'word' && (delBlock.kind === 'paragraph' || delBlock.kind === 'heading') && insBlock.kind === delBlock.kind) {
                    resultBlocks.push({
                        ...insBlock,
                        diff: 'modified',
                        children: diffInlines(delBlock.children, insBlock.children)
                    });
                } else if (delBlock.kind === 'table' && insBlock.kind === 'table') {
                    resultBlocks.push(diffTables(delBlock, insBlock));
                } else if (delBlock.kind === 'list' && insBlock.kind === 'list') {
                    resultBlocks.push(diffLists(delBlock, insBlock, options));
                } else if ((delBlock.kind === 'blockquote' || delBlock.kind === 'callout') && insBlock.kind === delBlock.kind) {
                    const inner = diffBlockSequences(delBlock.children, insBlock.children, options);
                    resultBlocks.push({ ...insBlock, diff: 'modified', children: inner.blocks });
                } else {
                    resultBlocks.push(markBlockDiff(delBlock, 'removed'));
                    resultBlocks.push(markBlockDiff(insBlock, 'added'));
                }
                changeRows.push({
                    index: resultBlocks.length - 1,
                    blockKind: insBlock.kind,
                    changeType: 'modified',
                    before: delTxt,
                    after: blockToText(insBlock)
                });
            } else {
                removedBlocks++;
                resultBlocks.push(markBlockDiff(delBlock, 'removed'));
                changeRows.push({
                    index: resultBlocks.length - 1,
                    blockKind: delBlock.kind,
                    changeType: 'removed',
                    before: delTxt,
                    after: ''
                });
            }
        }

        ins.forEach((insBlock, idx) => {
            if (usedIns.has(idx)) return;
            addedBlocks++;
            resultBlocks.push(markBlockDiff(insBlock, 'added'));
            changeRows.push({
                index: resultBlocks.length - 1,
                blockKind: insBlock.kind,
                changeType: 'added',
                before: '',
                after: blockToText(insBlock)
            });
        });
    }

    return { blocks: resultBlocks, addedBlocks, removedBlocks, modifiedBlocks, unchangedBlocks, changeRows };
}

function diffLists(
    a: Block & { kind: 'list' },
    b: Block & { kind: 'list' },
    options: { granularity: 'word' | 'block'; threshold: number }
): Block {
    const ops = myersDiff(
        a.items,
        b.items,
        (x, y) => listItemText(x).replace(/\s+/g, ' ').trim() === listItemText(y).replace(/\s+/g, ' ').trim()
    );
    const items: ListItem[] = [];
    let i = 0;

    while (i < ops.length) {
        const op = ops[i];
        if (op.type === 'eq') {
            items.push(markListItemDiff(op.b, 'unchanged'));
            i++;
            continue;
        }

        const dels: ListItem[] = [];
        const ins: ListItem[] = [];
        while (i < ops.length && ops[i].type !== 'eq') {
            const cur = ops[i];
            if (cur.type === 'del') dels.push(cur.a);
            else if (cur.type === 'ins') ins.push(cur.b);
            i++;
        }

        const usedIns = new Set<number>();
        for (const delItem of dels) {
            let bestIdx = -1;
            let bestScore = options.threshold;
            const delTxt = listItemText(delItem);

            ins.forEach((insItem, idx) => {
                if (usedIns.has(idx)) return;
                const score = jaccardSimilarity(delTxt, listItemText(insItem));
                if (score >= bestScore) {
                    bestScore = score;
                    bestIdx = idx;
                }
            });

            if (bestIdx >= 0) {
                usedIns.add(bestIdx);
                const insItem = ins[bestIdx];
                const inner = diffBlockSequences(delItem.children, insItem.children, options);
                items.push({ ...insItem, diff: 'modified', children: inner.blocks });
            } else {
                items.push(markListItemDiff(delItem, 'removed'));
            }
        }

        ins.forEach((insItem, idx) => {
            if (!usedIns.has(idx)) {
                items.push(markListItemDiff(insItem, 'added'));
            }
        });
    }

    return { ...b, items, diff: 'modified' };
}

function markBlockDiff(block: Block, diff: 'added' | 'removed' | 'unchanged'): Block {
    if (block.kind === 'thematicBreak' || block.kind === 'pageBreak') return block;
    if (block.kind === 'paragraph' || block.kind === 'heading') {
        const text = inlinesToText(block.children);
        if (diff === 'unchanged') return { ...block, diff: 'unchanged' };
        return { ...block, diff, children: [{ kind: 'text', value: text, diff }] };
    }
    if (block.kind === 'list') {
        return {
            ...block,
            diff,
            items: block.items.map(it => markListItemDiff(it, diff))
        };
    }
    return { ...block, diff };
}

function diffTables(a: Block & { kind: 'table' }, b: Block & { kind: 'table' }): Block {
    const rowText = (r: TableRow) => r.cells.map(c => c.children.map(blockToText).join(' ')).join(' | ');
    const ops = myersDiff(a.rows, b.rows, (x, y) => rowText(x) === rowText(y));
    const rows: TableRow[] = [];

    for (const op of ops) {
        if (op.type === 'eq') rows.push({ ...op.b, diff: 'unchanged' });
        else if (op.type === 'del') rows.push({ ...op.a, diff: 'removed' });
        else rows.push({ ...op.b, diff: 'added' });
    }

    return { ...b, rows, diff: 'modified' };
}

function fingerprint(block: Block): string {
    return `${block.kind}:${blockToText(block).replace(/\s+/g, ' ').trim()}`;
}

export interface DiffOptions {
    granularity?: 'word' | 'block';
    similarityThreshold?: number;
}

export interface DiffResult {
    document: GDDocument;
    changes: DataframeValue;
    summary: DiffSummary & { identical: boolean };
}

export function diffDocuments(base: GDDocument, target: GDDocument, options: DiffOptions = {}): DiffResult {
    const granularity = options.granularity ?? 'word';
    const threshold = options.similarityThreshold ?? 0.45;
    const {
        blocks: resultBlocks,
        addedBlocks,
        removedBlocks,
        modifiedBlocks,
        unchangedBlocks,
        changeRows
    } = diffBlockSequences(base.blocks, target.blocks, { granularity, threshold });

    const total = addedBlocks + removedBlocks + modifiedBlocks + unchangedBlocks;
    const similarity = total === 0 ? 1 : Number((unchangedBlocks / total).toFixed(4));
    const summary: DiffSummary = {
        baseTitle: base.meta.title,
        targetTitle: target.meta.title,
        addedBlocks,
        removedBlocks,
        modifiedBlocks,
        unchangedBlocks,
        similarity
    };

    const diffDoc = createDocument({
        meta: {
            ...target.meta,
            title: target.meta.title ? `Diff: ${target.meta.title}` : 'Document Diff',
            history: [...target.meta.history, 'diff']
        },
        blocks: resultBlocks,
        assets: { ...base.assets, ...target.assets },
        footnotes: { ...base.footnotes, ...target.footnotes },
        diffSummary: summary
    });

    return {
        document: diffDoc,
        changes: { __arqueroData: changeRows },
        summary: {
            ...summary,
            identical: addedBlocks === 0 && removedBlocks === 0 && modifiedBlocks === 0
        }
    };
}
