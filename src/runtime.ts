import type { GravityDockAPI } from '@gravitydock/types';
import { documentStore } from './model/store';

declare const gravityDock: GravityDockAPI;

export async function initRuntime(): Promise<void> {
    const settings = (gravityDock as any).settings;
    if (!settings || typeof settings.get !== 'function') return;
    try {
        const budget = Number(await settings.get('memoryBudgetMB'));
        if (Number.isFinite(budget) && budget > 0) documentStore.setBudgetMB(budget);
    } catch (err) {
        console.error('Failed to load Documents settings:', err);
    }
}
