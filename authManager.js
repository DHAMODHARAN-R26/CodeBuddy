const vscode = require('vscode');

const JWT_SECRET_KEY = 'codebuddy.jwtToken';

/**
 * Determine whether sending a GitHub token to the given API URL is permitted.
 * Production remote hosts must use HTTPS; localhost / 127.0.0.1 / [::1] allowed for local dev.
 */
function isSecureAuthUrl(rawUrl) {
    try {
        const parsed = new URL(rawUrl);
        if (parsed.protocol === 'https:') {
            return true;
        }
        if (parsed.protocol === 'http:') {
            const host = parsed.hostname.toLowerCase();
            return host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]';
        }
        return false;
    } catch {
        return false;
    }
}

/**
 * Manage CodeBuddy JWT storage strictly inside VS Code SecretStorage (context.secrets).
 * Never stores tokens in globalState, workspaceState, settings.json, or plain files.
 * Never logs GitHub access tokens or CodeBuddy JWTs.
 */
function createAuthManager({ secrets, apiClient, getApiBaseUrl, onAuthChanged }) {
    let currentToken = null;
    let currentUser = null;

    function notify() {
        if (typeof onAuthChanged === 'function') {
            onAuthChanged(currentUser);
        }
    }

    async function clearLocalSession() {
        currentToken = null;
        currentUser = null;
        await secrets.delete(JWT_SECRET_KEY);
        notify();
    }

    return {
        getToken() {
            return currentToken;
        },

        getUser() {
            return currentUser;
        },

        isAuthenticated() {
            return Boolean(currentToken && currentUser);
        },

        /**
         * Restore saved JWT from SecretStorage on activation and validate via /api/auth/me.
         * Clears the stored token safely if expired, invalid, or revoked (401).
         */
        async restoreSession() {
            const savedToken = await secrets.get(JWT_SECRET_KEY);
            if (!savedToken) {
                currentToken = null;
                currentUser = null;
                notify();
                return null;
            }

            currentToken = savedToken;

            try {
                const data = await apiClient.getMe();
                if (!data || !data.user || !data.user.id) {
                    await clearLocalSession();
                    return null;
                }
                currentUser = data.user;
                notify();
                return currentUser;
            } catch (error) {
                if (error && (error.status === 401 || error.status === 403)) {
                    await clearLocalSession();
                } else {
                    // Backend may be temporarily offline; do not delete a potentially valid token
                    currentUser = null;
                    notify();
                }
                return null;
            }
        },

        /**
         * Sign in using VS Code's native GitHub authentication provider and exchange
         * the GitHub token for a CodeBuddy JWT on the backend.
         */
        async signInWithGitHub() {
            const baseUrl = getApiBaseUrl();
            if (!isSecureAuthUrl(baseUrl)) {
                throw new Error(
                    'Refusing to send GitHub credentials over an insecure HTTP connection. Use HTTPS for remote backends.'
                );
            }

            const session = await vscode.authentication.getSession(
                'github',
                ['read:user'],
                { createIfNone: true }
            );

            if (!session || !session.accessToken) {
                throw new Error('GitHub sign-in was cancelled or did not return an access token.');
            }

            // Exchange GitHub token immediately; never persist the GitHub token locally
            const authResult = await apiClient.exchangeGitHubToken(session.accessToken);
            if (!authResult || !authResult.token || !authResult.user) {
                throw new Error('Authentication succeeded, but the server returned an incomplete response.');
            }

            currentToken = authResult.token;
            currentUser = authResult.user;
            await secrets.store(JWT_SECRET_KEY, authResult.token);
            notify();

            return currentUser;
        },

        /**
         * Revoke the JWT server-side (best effort) and always clear local SecretStorage.
         */
        async signOut() {
            const hadToken = Boolean(currentToken);
            let serverRevoked = false;

            if (hadToken) {
                try {
                    await apiClient.logout();
                    serverRevoked = true;
                } catch {
                    // Local sign-out must still complete even if the backend is unreachable
                }
            }

            await clearLocalSession();
            return { serverRevoked };
        },

        async handleUnauthorized() {
            await clearLocalSession();
        }
    };
}

module.exports = {
    JWT_SECRET_KEY,
    isSecureAuthUrl,
    createAuthManager
};
