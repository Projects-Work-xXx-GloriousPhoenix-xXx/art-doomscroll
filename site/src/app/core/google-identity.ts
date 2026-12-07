let loading: Promise<void> | null = null;

export function loadGoogleIdentity(): Promise<void> {
    loading ??= new Promise<void>((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://accounts.google.com/gsi/client';
        script.async = true;
        script.onload = () => resolve();
        script.onerror = () => {
            loading = null;
            reject(new Error('Could not load Google Identity Services'));
        };
        document.head.append(script);
    });
    return loading;
}