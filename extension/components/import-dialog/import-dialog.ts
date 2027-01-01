import { iconText } from '@/utils/icons';
import '@/components/import-dialog/import-dialog.css';
import type { ContentScriptContext } from 'wxt/utils/content-script-context';

// The import dialogs' shared parts (Import from Pixiv, Import from X): the dialog over the page, its elements, and
// whether one is open (the panel's hotkeys are off then: L or D would change the work behind it).

let openCount = 0;

export function isImportOpen(): boolean {
    return openCount > 0;
}

export interface ImportDialog {
    content: HTMLElement;
    buttons: HTMLElement;
    remove(): void;
}

export async function mountImportDialog(ctx: ContentScriptContext, title: string): Promise<ImportDialog> {
    const ui = await createShadowRootUi(ctx, {
        name: 'art-doomscroll-import',
        position: 'overlay',
        anchor: 'body',
        onMount(container) {
            // A constant template; values go in with textContent (Firefox's add-on linter, as in the panel).
            container.innerHTML = `
                <div class="backdrop">
                    <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="ad-import-title">
                        <h2 id="ad-import-title"></h2>
                        <div class="content"></div>
                        <div class="buttons"></div>
                    </div>
                </div>
            `;
        },
    });
    ui.mount();
    openCount++;
    const root = ui.uiContainer;
    root.querySelector('h2')!.textContent = title;
    let removed = false;
    return {
        content: root.querySelector<HTMLElement>('.content')!,
        buttons: root.querySelector<HTMLElement>('.buttons')!,
        remove() {
            if (removed) return;
            removed = true;
            ui.remove();
            openCount--;
        },
    };
}

export function p(text: string, className?: string): HTMLParagraphElement {
    const el = document.createElement('p');
    el.textContent = text;
    if (className) el.className = className;
    return el;
}

export function button(label: string, onClick: () => void, className?: string): HTMLButtonElement {
    const el = document.createElement('button');
    el.type = 'button';
    el.textContent = label;
    if (className) el.className = className;
    el.addEventListener('click', onClick);
    return el;
}

export function checkbox(label: string, checked: boolean, disabled: boolean, onChange: (value: boolean) => void): HTMLLabelElement {
    const el = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = checked;
    input.disabled = disabled;
    input.addEventListener('change', () => onChange(input.checked));
    el.append(input, ' ', ...iconText(label));
    return el;
}

export function progress(value: number, max: number | null): HTMLProgressElement {
    const bar = document.createElement('progress');
    // No total (X's bookmarks): an indeterminate bar.
    if (max !== null) {
        bar.max = Math.max(max, 1);
        bar.value = Math.min(value, bar.max);
    }
    return bar;
}
