import type { GravityDockAPI } from '@gravitydock/types';

declare const gravityDock: GravityDockAPI;

function toBytes(raw: any): Uint8Array {
    if (typeof raw === 'string') {
        return new TextEncoder().encode(raw);
    }
    if (ArrayBuffer.isView(raw)) return new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
    if (Object.prototype.toString.call(raw) === '[object ArrayBuffer]') return new Uint8Array(raw);
    if (raw && raw.type === 'Buffer' && Array.isArray(raw.data)) return Uint8Array.from(raw.data);
    throw new Error('Unexpected file data returned by the host.');
}

export async function readBytes(path: string): Promise<Uint8Array> {
    const raw = await gravityDock.fs.readFile(path, null as any);
    return toBytes(raw);
}

export async function writeBytes(path: string, bytes: Uint8Array): Promise<void> {
    await gravityDock.fs.writeFile(path, bytes);
}

export async function readText(path: string): Promise<string> {
    const raw = await gravityDock.fs.readFile(path, 'utf8');
    if (typeof raw === 'string') return raw;
    return new TextDecoder('utf-8').decode(toBytes(raw));
}

export async function writeText(path: string, text: string): Promise<void> {
    await gravityDock.fs.writeFile(path, text);
}
