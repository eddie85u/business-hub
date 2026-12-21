// Signed papers: what we accept. Used by the server, the page and the tests.
export const KINDS = ['agreement', 'amendment', 'NDA', 'tax form', 'other'];
export const MAX = 5 * 1024 * 1024;
// A PDF says so in its first five bytes. The name and the type a browser sends prove nothing.
export const isPdf = (bytes) => String.fromCharCode(...new Uint8Array(bytes).subarray(0, 5)) === '%PDF-';
// A tax form carries a tax number, and an old paper is no longer the one that counts: a client never sees either.
export const canShow = (f) => f.state === 'in use' && f.kind !== 'tax form';
export const sizeText = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
