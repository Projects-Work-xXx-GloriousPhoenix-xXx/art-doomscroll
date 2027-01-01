import { storage } from 'wxt/utils/storage';

// Signed out, as a page starts: read from storage, not asked of the background. In Firefox the background may still
// be starting (or going to sleep), and a page waiting for its answer would have no panel. A failed read counts as
// signed in: the first API request tells.
export async function isSignedOut(): Promise<boolean> {
    try {
        return !(await storage.getItem('local:session'));
    } catch {
        return false;
    }
}
