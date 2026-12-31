import { StaleRefError, type DocumentRef, type GDDocument } from '@gravitydock/types';
import { computeDocumentStats } from './document';

interface StoreEntry {
    doc: GDDocument;
    bytes: number;
}

const epoch = Math.random().toString(36).slice(2, 10);
let seq = 0;

class DocumentStore {
    private entries = new Map<string, StoreEntry>();
    private totalBytes = 0;
    private budgetBytes = 512 * 1024 * 1024;

    setBudgetMB(mb: number): void {
        if (Number.isFinite(mb) && mb > 0) {
            this.budgetBytes = Math.floor(mb * 1024 * 1024);
            this.evictIfNeeded();
        }
    }

    private estimateBytes(doc: GDDocument): number {
        let assetBytes = 0;
        for (const asset of Object.values(doc.assets)) {
            assetBytes += asset.data.length * 2;
        }
        return assetBytes + doc.blocks.length * 256 + 1024;
    }

    private evictIfNeeded(): void {
        while (this.totalBytes > this.budgetBytes && this.entries.size > 1) {
            const oldestKey = this.entries.keys().next().value;
            if (!oldestKey) break;
            const entry = this.entries.get(oldestKey);
            if (entry) {
                this.totalBytes -= entry.bytes;
                this.entries.delete(oldestKey);
            }
        }
    }

    put(doc: GDDocument): DocumentRef {
        const id = `doc_${++seq}`;
        const bytes = this.estimateBytes(doc);
        this.entries.set(id, { doc, bytes });
        this.totalBytes += bytes;
        this.evictIfNeeded();

        const stats = computeDocumentStats(doc);
        return {
            __gdRef: 1,
            kind: 'core:document',
            __documentRef: 1,
            id,
            epoch,
            title: doc.meta.title,
            blockCount: stats.blockCount,
            wordCount: stats.wordCount,
            assetCount: stats.assetCount,
            approxBytes: bytes,
            ...(doc.diffSummary ? { isDiff: true } : {})
        };
    }

    get(ref: DocumentRef): GDDocument {
        if (ref.epoch !== epoch) {
            throw new StaleRefError(ref?.id, 'Document reference is from a previous session. Re-run the upstream node.');
        }
        const entry = this.entries.get(ref.id);
        if (!entry) {
            throw new StaleRefError(ref?.id, `Document '${ref.id}' was evicted from memory. Increase 'Document memory budget (MB)' in package settings or re-run.`);
        }
        this.entries.delete(ref.id);
        this.entries.set(ref.id, entry);
        return entry.doc;
    }

    release(ids: string[]): void {
        for (const id of ids) {
            const entry = this.entries.get(id);
            if (!entry) continue;
            this.entries.delete(id);
            this.totalBytes -= entry.bytes;
        }
    }
}

export const documentStore = new DocumentStore();
