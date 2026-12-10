// Zipline (v4) storage for generated graphs.
// Configured via env: ZIPLINE_URL, ZIPLINE_TOKEN, ZIPLINE_FOLDER (default "Graph-Bot").
// If ZIPLINE_URL or ZIPLINE_TOKEN is missing, uploads are disabled and the bot works as before.

const baseUrl = (process.env.ZIPLINE_URL || '').replace(/\/+$/, '');
const token = process.env.ZIPLINE_TOKEN || '';
const folderName = process.env.ZIPLINE_FOLDER || 'Graph-Bot';

const enabled = Boolean(baseUrl && token);
let folderIdPromise = null;

async function api(path, options = {}) {
    const res = await fetch(`${baseUrl}${path}`, {
        ...options,
        headers: { authorization: token, ...options.headers }
    });
    if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new Error(`Zipline ${options.method || 'GET'} ${path} failed: ${res.status} ${body.slice(0, 200)}`);
    }
    return res.json();
}

// Find the folder by name, creating it if it does not exist. Cached after first success.
function getFolderId() {
    if (!folderIdPromise) {
        folderIdPromise = (async () => {
            const folders = await api('/api/user/folders?noincl=true');
            const existing = folders.find(f => f.name === folderName);
            if (existing) return existing.id;

            const created = await api('/api/user/folders', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ name: folderName, isPublic: false })
            });
            console.log(`📁 Created Zipline folder "${folderName}" (${created.id})`);
            return created.id;
        })().catch(err => {
            folderIdPromise = null; // retry on next upload
            throw err;
        });
    }
    return folderIdPromise;
}

// Upload a buffer to Zipline inside the bot's folder.
// Returns { url, rawUrl } (rawUrl serves the file itself, usable as an image src), or null if disabled.
async function uploadToZipline(buffer, filename, mimetype = 'image/png') {
    if (!enabled) return null;

    const folderId = await getFolderId();
    const form = new FormData();
    form.append('file', new Blob([buffer], { type: mimetype }), filename);

    const result = await api('/api/upload', {
        method: 'POST',
        headers: {
            'x-zipline-folder': folderId,
            'x-zipline-original-name': 'true'
        },
        body: form
    });
    const file = result.files?.[0];
    if (!file?.url) throw new Error('Zipline upload returned no file URL');
    return { url: file.url, rawUrl: `${baseUrl}/raw/${encodeURIComponent(file.name)}` };
}

module.exports = { uploadToZipline, getFolderId, ziplineEnabled: enabled };
