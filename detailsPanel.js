const crypto = require('crypto');
const vscode = require('vscode');

/**
 * Escape text safely before interpolating into HTML.
 * @param {unknown} value
 * @returns {string}
 */
function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/**
 * Format an ISO timestamp into a concise local date string.
 * @param {string | undefined} isoDate
 * @returns {string}
 */
function formatDate(isoDate) {
    if (!isoDate) {
        return 'Unknown';
    }
    const date = new Date(isoDate);
    if (Number.isNaN(date.getTime())) {
        return 'Unknown';
    }
    return date.toLocaleString();
}

function formatPanelTitle(program) {
    const raw = `CodeBuddy: ${program.title || program.fileName || 'Program Details'}`;
    return raw.length > 60 ? `${raw.slice(0, 57)}...` : raw;
}

/**
 * Render the Program Details native-themed VS Code webview HTML.
 * All dynamic fields are escaped and a strict nonce-based CSP is enforced.
 */
function renderDetailsHtml(program, { canDelete = false } = {}) {
    const nonce = crypto.randomBytes(16).toString('base64');
    const title = program.title || program.fileName || 'Untitled Program';
    const description = program.description && program.description.trim()
        ? program.description.trim()
        : 'No description provided.';
    const fileName = program.fileName || 'unknown';
    const language = program.language || 'Plain Text';
    const publisher = program.publisher?.displayName || program.publisher?.username || 'Anonymous';
    const publishedAt = formatDate(program.createdAt);
    const downloads = typeof program.downloadCount === 'number' ? program.downloadCount : 0;

    const deleteButtonHtml = canDelete
        ? `<button id="deleteBtn" type="button" class="danger">Delete Publication</button>`
        : '';

    const deleteScriptHtml = canDelete
        ? `const deleteBtn = document.getElementById('deleteBtn');
        if (deleteBtn) {
            deleteBtn.addEventListener('click', () => {
                vscode.postMessage({ type: 'delete' });
            });
        }`
        : '';

    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; form-action 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${escapeHtml(title)}</title>
    <style>
        body {
            font-family: var(--vscode-font-family);
            color: var(--vscode-foreground);
            background-color: var(--vscode-editor-background);
            padding: 20px 24px;
            line-height: 1.5;
            max-width: 760px;
        }
        h1 {
            font-size: 1.5em;
            margin: 0 0 8px 0;
            color: var(--vscode-foreground);
        }
        .badge {
            display: inline-block;
            padding: 2px 8px;
            border-radius: 3px;
            font-size: 0.85em;
            background-color: var(--vscode-badge-background);
            color: var(--vscode-badge-foreground);
            margin-bottom: 16px;
        }
        .description {
            margin: 12px 0 20px 0;
            padding: 12px 14px;
            background-color: var(--vscode-textBlockQuote-background);
            border-left: 3px solid var(--vscode-textBlockQuote-border);
            white-space: pre-wrap;
        }
        .meta {
            display: grid;
            grid-template-columns: 160px 1fr;
            gap: 8px 16px;
            margin-bottom: 24px;
            padding: 14px;
            border: 1px solid var(--vscode-panel-border);
            border-radius: 4px;
        }
        .meta-label {
            color: var(--vscode-descriptionForeground);
            font-weight: 600;
        }
        .actions {
            display: flex;
            flex-wrap: wrap;
            gap: 10px;
            margin-top: 8px;
        }
        button {
            font-family: var(--vscode-font-family);
            font-size: 0.95em;
            padding: 7px 14px;
            border: none;
            border-radius: 2px;
            cursor: pointer;
            background-color: var(--vscode-button-background);
            color: var(--vscode-button-foreground);
        }
        button:hover {
            background-color: var(--vscode-button-hoverBackground);
        }
        button.secondary {
            background-color: var(--vscode-button-secondaryBackground);
            color: var(--vscode-button-secondaryForeground);
        }
        button.secondary:hover {
            background-color: var(--vscode-button-secondaryHoverBackground);
        }
        button.danger {
            background-color: var(--vscode-inputValidation-errorBackground);
            color: var(--vscode-errorForeground);
            border: 1px solid var(--vscode-inputValidation-errorBorder);
        }
        .notice {
            margin-top: 22px;
            font-size: 0.85em;
            color: var(--vscode-descriptionForeground);
        }
    </style>
</head>
<body>
    <h1>${escapeHtml(title)}</h1>
    <span class="badge">${escapeHtml(language)}</span>

    <div class="description">${escapeHtml(description)}</div>

    <div class="meta">
        <div class="meta-label">Filename</div>
        <div>${escapeHtml(fileName)}</div>

        <div class="meta-label">Language</div>
        <div>${escapeHtml(language)}</div>

        <div class="meta-label">Publisher</div>
        <div>${escapeHtml(publisher)}</div>

        <div class="meta-label">Published</div>
        <div>${escapeHtml(publishedAt)}</div>

        <div class="meta-label">Downloads</div>
        <div>${escapeHtml(downloads)}</div>
    </div>

    <div class="actions">
        <button id="downloadBtn" type="button">Download and Open</button>
        <button id="copyBtn" type="button" class="secondary">Copy Source Code</button>
        <button id="refreshBtn" type="button" class="secondary">Refresh</button>
        ${deleteButtonHtml}
    </div>

    <p class="notice">
        Downloaded code opens in a new untitled editor tab without overwriting local files or executing automatically.
    </p>

    <script nonce="${nonce}">
        const vscode = acquireVsCodeApi();
        document.getElementById('downloadBtn').addEventListener('click', () => {
            vscode.postMessage({ type: 'download' });
        });
        document.getElementById('copyBtn').addEventListener('click', () => {
            vscode.postMessage({ type: 'copy' });
        });
        document.getElementById('refreshBtn').addEventListener('click', () => {
            vscode.postMessage({ type: 'refresh' });
        });
        ${deleteScriptHtml}
    </script>
</body>
</html>`;
}

/**
 * Open or update a native-themed Program Details panel for the given program.
 */
function createDetailsPanelManager({ onDownload, onCopy, onRefresh, onDelete, canDeleteProgram }) {
    let activePanel = null;
    let currentProgram = null;

    function getCanDelete(program) {
        return typeof canDeleteProgram === 'function' ? Boolean(canDeleteProgram(program)) : false;
    }

    async function show(program) {
        currentProgram = program;
        const panelTitle = formatPanelTitle(program);
        const html = renderDetailsHtml(program, { canDelete: getCanDelete(program) });

        if (activePanel) {
            activePanel.title = panelTitle;
            activePanel.webview.html = html;
            activePanel.reveal(vscode.ViewColumn.Active);
            return;
        }

        activePanel = vscode.window.createWebviewPanel(
            'codebuddyProgramDetails',
            panelTitle,
            vscode.ViewColumn.Active,
            {
                enableScripts: true,
                retainContextWhenHidden: false
            }
        );

        activePanel.webview.html = html;

        activePanel.webview.onDidReceiveMessage(async (message) => {
            if (!message || typeof message !== 'object' || !currentProgram) {
                return;
            }
            if (message.type === 'download') {
                await onDownload(currentProgram);
            } else if (message.type === 'copy') {
                await onCopy(currentProgram);
            } else if (message.type === 'refresh') {
                const updated = await onRefresh(currentProgram);
                if (updated && activePanel) {
                    currentProgram = updated;
                    activePanel.title = formatPanelTitle(updated);
                    activePanel.webview.html = renderDetailsHtml(updated, { canDelete: getCanDelete(updated) });
                }
            } else if (message.type === 'delete' && typeof onDelete === 'function') {
                await onDelete(currentProgram);
            }
        });

        activePanel.onDidDispose(() => {
            activePanel = null;
            currentProgram = null;
        });
    }

    function updateIfShowing(program) {
        if (activePanel && currentProgram && currentProgram.shareId === program.shareId) {
            currentProgram = program;
            activePanel.title = formatPanelTitle(program);
            activePanel.webview.html = renderDetailsHtml(program, { canDelete: getCanDelete(program) });
        }
    }

    function refreshAuthState() {
        if (activePanel && currentProgram) {
            activePanel.webview.html = renderDetailsHtml(currentProgram, { canDelete: getCanDelete(currentProgram) });
        }
    }

    function closeIfShowing(shareId) {
        if (activePanel && currentProgram && currentProgram.shareId === shareId) {
            activePanel.dispose();
        }
    }

    return { show, updateIfShowing, refreshAuthState, closeIfShowing };
}

module.exports = {
    createDetailsPanelManager,
    renderDetailsHtml,
    escapeHtml
};
