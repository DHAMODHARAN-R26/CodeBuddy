const LANGUAGE_DISPLAY_BY_ID = {
    c: 'C',
    cpp: 'C++',
    java: 'Java',
    python: 'Python',
    javascript: 'JavaScript',
    javascriptreact: 'JavaScript',
    typescript: 'TypeScript',
    typescriptreact: 'TypeScript',
    html: 'HTML',
    css: 'CSS',
    json: 'JSON',
    jsonc: 'JSON',
    csharp: 'C#',
    go: 'Go',
    rust: 'Rust',
    php: 'PHP',
    ruby: 'Ruby',
    sql: 'SQL',
    shellscript: 'Shell',
    powershell: 'PowerShell',
    markdown: 'Markdown',
    yaml: 'YAML',
    xml: 'XML',
    plaintext: 'Plain Text'
};

const LANGUAGE_ID_BY_DISPLAY = {
    c: 'c',
    'c++': 'cpp',
    cpp: 'cpp',
    java: 'java',
    python: 'python',
    javascript: 'javascript',
    typescript: 'typescript',
    html: 'html',
    css: 'css',
    json: 'json',
    'c#': 'csharp',
    csharp: 'csharp',
    go: 'go',
    rust: 'rust',
    php: 'php',
    ruby: 'ruby',
    sql: 'sql',
    shell: 'shellscript',
    shellscript: 'shellscript',
    powershell: 'powershell',
    markdown: 'markdown',
    yaml: 'yaml',
    xml: 'xml',
    'plain text': 'plaintext',
    plaintext: 'plaintext'
};

const FILTER_LANGUAGES = [
    'All Languages',
    'C',
    'C++',
    'Java',
    'Python',
    'JavaScript',
    'TypeScript',
    'HTML',
    'CSS',
    'JSON',
    'C#',
    'Go',
    'Rust',
    'PHP',
    'Ruby',
    'SQL',
    'Shell',
    'Markdown',
    'YAML',
    'XML',
    'Plain Text'
];

/**
 * Convert a VS Code document languageId into a clean display name for the backend.
 * @param {string} languageId
 * @returns {string}
 */
function toDisplayLanguage(languageId) {
    if (!languageId || typeof languageId !== 'string') {
        return 'Plain Text';
    }
    const key = languageId.trim().toLowerCase();
    return LANGUAGE_DISPLAY_BY_ID[key] || languageId.trim();
}

/**
 * Convert a backend display language name into a VS Code languageId.
 * @param {string} displayLanguage
 * @returns {string}
 */
function toVsCodeLanguageId(displayLanguage) {
    if (!displayLanguage || typeof displayLanguage !== 'string') {
        return 'plaintext';
    }
    const key = displayLanguage.trim().toLowerCase();
    return LANGUAGE_ID_BY_DISPLAY[key] || 'plaintext';
}

module.exports = {
    FILTER_LANGUAGES,
    toDisplayLanguage,
    toVsCodeLanguageId
};
