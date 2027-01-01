import { iconText } from '@/utils/icons';
import styles from './quick-button.css?inline';

export interface QuickResult {
    status: string;
    undo?: () => Promise<void>;
}

export interface QuickButton {
    element: HTMLElement;
    markSaved(status: string): void;
    setStatus(status: string | null): void;
}

export function createQuickButton(label: string, onClick: () => Promise<QuickResult>): QuickButton {
    const host = document.createElement('span');
    const shadow = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = styles;
    const button = document.createElement('button');
    button.type = 'button';
    button.replaceChildren(...iconText(label));
    shadow.append(style, button);

    let undo: (() => Promise<void>) | null = null;
    let busy = false;

    button.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (button.disabled) return;

        busy = true;
        button.disabled = true;
        button.textContent = '…';
        button.title = '';

        try {
            if (undo) {
                await undo();
                undo = null;
                button.replaceChildren(...iconText(label));
                button.disabled = false;
            } else {
                const result = await onClick();
                button.replaceChildren(...iconText(`✓ ${result.status}`));
                if (result.undo) {
                    undo = result.undo;
                    button.disabled = false;
                    button.title = 'Click to undo';
                }
            }
        } catch (err) {
            button.replaceChildren(...iconText('⚠ Retry'));
            button.title = String(err);
            button.disabled = false;
        }

        busy = false;
    });

    return {
        element: host,
        markSaved(status) {
            if (button.disabled || undo) return;
            button.replaceChildren(...iconText(`✓ ${status}`));
            button.disabled = true;
        },
        setStatus(status) {
            if (busy) return;
            undo = null;
            button.title = '';
            if (status === null) {
                button.replaceChildren(...iconText(label));
                button.disabled = false;
            } else {
                button.replaceChildren(...iconText(`✓ ${status}`));
                button.disabled = true;
            }
        },
    };
}