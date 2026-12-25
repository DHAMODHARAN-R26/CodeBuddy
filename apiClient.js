const axios = require('axios');

const DEFAULT_API_BASE_URL = 'https://codedsa.vercel.app';
const REQUEST_TIMEOUT_MS = 15000;

/**
 * Normalize and validate base URL (only http:// and https:// are permitted).
 * @param {string | undefined} rawUrl
 * @returns {string}
 */
function normalizeBaseUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string' || !rawUrl.trim()) {
        return DEFAULT_API_BASE_URL;
    }

    const trimmed = rawUrl.trim().replace(/\/+$/, '');
    let parsed;
    try {
        parsed = new URL(trimmed);
    } catch {
        throw new Error(`Invalid CodeBuddy API URL: "${trimmed}". Expected an http:// or https:// URL.`);
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error(`Unsupported CodeBuddy API URL protocol "${parsed.protocol}". Use http:// or https://.`);
    }

    return trimmed;
}

/**
 * Build a readable error message for JSON, HTML, or network failures.
 * Never includes Authorization headers or tokens.
 * @param {any} error
 * @param {string} baseUrl
 * @returns {string}
 */
function formatApiError(error, baseUrl = DEFAULT_API_BASE_URL) {
    if (error && error.response) {
        const { status, statusText, data } = error.response;

        if (data && typeof data === 'object' && typeof data.message === 'string' && data.message.trim()) {
            return `Server Error (${status}): ${data.message.trim()}`;
        }

        if (typeof data === 'string' && data.trim()) {
            const trimmed = data.trim();
            const isHtml = /<!doctype html|<html|<body|<title|<h1/i.test(trimmed);

            if (isHtml) {
                const titleMatch = trimmed.match(/<title[^>]*>([^<]+)<\/title>/i);
                const detail = titleMatch
                    ? titleMatch[1].trim()
                    : (statusText || 'Unexpected HTML response from server');
                return `Server Error (${status}): ${detail}`;
            }

            const summary = trimmed.length > 150 ? `${trimmed.slice(0, 150)}...` : trimmed;
            return `Server Error (${status}): ${summary}`;
        }

        return `Server Error (${status}): ${statusText || error.message || 'Unknown error'}`;
    }

    if (error && error.request) {
        const code = error.code ? ` (${error.code})` : '';
        return `Unable to reach CodeBuddy server at ${baseUrl}${code}. Make sure the backend is running.`;
    }

    return (error && error.message) || 'An unexpected error occurred.';
}

/**
 * Create a lightweight Axios-based client for CodeBuddy backend APIs.
 * Attaches `Authorization: Bearer <token>` only on authenticated requests.
 * @param {() => string} getBaseUrl
 * @param {() => string | null} [getAuthToken]
 */
function createApiClient(getBaseUrl, getAuthToken = () => null) {
    function client({ requireAuth = false } = {}) {
        const baseURL = normalizeBaseUrl(getBaseUrl());
        const headers = {};

        if (requireAuth) {
            const token = getAuthToken();
            if (!token) {
                const err = new Error('Authentication required. Please sign in with GitHub.');
                err.status = 401;
                throw err;
            }
            headers.Authorization = `Bearer ${token}`;
        }

        return {
            baseURL,
            http: axios.create({
                baseURL,
                timeout: REQUEST_TIMEOUT_MS,
                headers
            })
        };
    }

    async function request(fn, { requireAuth = false } = {}) {
        const { baseURL, http } = client({ requireAuth });
        try {
            return await fn(http);
        } catch (error) {
            const formatted = new Error(formatApiError(error, baseURL));
            if (error && error.response && typeof error.response.status === 'number') {
                formatted.status = error.response.status;
            }
            throw formatted;
        }
    }

    return {
        /**
         * Exchange a GitHub access token for a CodeBuddy JWT.
         */
        async exchangeGitHubToken(githubToken) {
            return request(async (http) => {
                const response = await http.post('/api/auth/github', { githubToken });
                return response.data;
            });
        },

        /**
         * Fetch the currently authenticated user's profile.
         */
        async getMe() {
            return request(async (http) => {
                const response = await http.get('/api/auth/me');
                return response.data;
            }, { requireAuth: true });
        },

        /**
         * Revoke the current user's JWTs server-side.
         */
        async logout() {
            return request(async (http) => {
                const response = await http.post('/api/auth/logout');
                return response.data;
            }, { requireAuth: true });
        },

        /**
         * Publish a program to the public CodeBuddy library (requires authentication).
         */
        async publishProgram(programData) {
            return request(async (http) => {
                const response = await http.post('/api/programs', programData);
                return response.data;
            }, { requireAuth: true });
        },

        /**
         * List public programs with pagination and optional language filter.
         */
        async listPrograms({ page = 1, limit = 10, language } = {}) {
            return request(async (http) => {
                const params = { page, limit };
                if (language && language !== 'All Languages') {
                    params.language = language;
                }
                const response = await http.get('/api/programs', { params });
                return response.data;
            });
        },

        /**
         * List programs owned by the currently authenticated user.
         */
        async listMyPrograms({ page = 1, limit = 10 } = {}) {
            return request(async (http) => {
                const response = await http.get('/api/programs/mine', {
                    params: { page, limit }
                });
                return response.data;
            }, { requireAuth: true });
        },

        /**
         * Search public programs by title or filename.
         */
        async searchPrograms({ query = '', page = 1, limit = 10, language } = {}) {
            return request(async (http) => {
                const params = { q: query, page, limit };
                if (language && language !== 'All Languages') {
                    params.language = language;
                }
                const response = await http.get('/api/programs/search', { params });
                return response.data;
            });
        },

        /**
         * Fetch full program details. Set trackDownload=true to increment downloadCount.
         */
        async getProgram(shareId, { trackDownload = false } = {}) {
            return request(async (http) => {
                const params = trackDownload ? { download: 1 } : undefined;
                const response = await http.get(`/api/programs/${encodeURIComponent(shareId)}`, { params });
                return response.data;
            });
        },

        /**
         * Delete a program owned by the authenticated user.
         */
        async deleteProgram(shareId) {
            return request(async (http) => {
                const response = await http.delete(`/api/programs/${encodeURIComponent(shareId)}`);
                return response.data;
            }, { requireAuth: true });
        }
    };
}

module.exports = {
    DEFAULT_API_BASE_URL,
    formatApiError,
    createApiClient
};
