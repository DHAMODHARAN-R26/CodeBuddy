const jwt = require("jsonwebtoken");
const User = require("./models/User");

const JWT_ALGORITHM = "HS256";
const JWT_ISSUER = "codebuddy";
const JWT_AUDIENCE = "codebuddy-extension";
const MIN_JWT_SECRET_LENGTH = 32;
const GITHUB_USER_API_URL = "https://api.github.com/user";
const GITHUB_TIMEOUT_MS = 10000;

/**
 * Read and validate JWT configuration from environment variables.
 * Never falls back to a hardcoded or weak secret.
 */
function getJwtConfig() {
    const secret = process.env.JWT_SECRET;
    if (!secret || typeof secret !== "string" || secret.length < MIN_JWT_SECRET_LENGTH) {
        throw new Error(
            `JWT_SECRET must be set and at least ${MIN_JWT_SECRET_LENGTH} characters long.`
        );
    }

    const expiresIn = process.env.JWT_EXPIRES_IN && process.env.JWT_EXPIRES_IN.trim()
        ? process.env.JWT_EXPIRES_IN.trim()
        : "7d";

    return { secret, expiresIn };
}

/**
 * Return a minimal, safe user profile object without internal fields.
 */
function serializeUser(user) {
    return {
        id: String(user._id),
        username: user.username,
        displayName: user.displayName || user.username,
        avatarUrl: user.avatarUrl || "",
        createdAt: user.createdAt
    };
}

/**
 * Issue a signed CodeBuddy JWT bound to the user's current tokenVersion.
 */
function signUserToken(user) {
    const { secret, expiresIn } = getJwtConfig();
    const payload = {
        sub: String(user._id),
        tv: typeof user.tokenVersion === "number" ? user.tokenVersion : 0
    };

    const token = jwt.sign(payload, secret, {
        algorithm: JWT_ALGORITHM,
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
        expiresIn
    });

    return { token, expiresIn };
}

/**
 * Independently verify a GitHub access token against GitHub's official HTTPS API.
 * Never trusts client-supplied usernames or IDs and never logs tokens.
 */
async function defaultVerifyGitHubToken(githubToken) {
    if (!githubToken || typeof githubToken !== "string" || !githubToken.trim()) {
        const err = new Error("GitHub access token is required.");
        err.statusCode = 400;
        throw err;
    }

    let response;
    try {
        response = await fetch(GITHUB_USER_API_URL, {
            method: "GET",
            headers: {
                Authorization: `Bearer ${githubToken.trim()}`,
                Accept: "application/vnd.github+json",
                "User-Agent": "CodeBuddy-Backend",
                "X-GitHub-Api-Version": "2022-11-28"
            },
            signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS)
        });
    } catch {
        const err = new Error("Unable to verify GitHub authentication right now.");
        err.statusCode = 502;
        throw err;
    }

    if (response.status === 401 || response.status === 403) {
        const err = new Error("Invalid or expired GitHub access token.");
        err.statusCode = 401;
        throw err;
    }

    if (!response.ok) {
        const err = new Error("GitHub authentication verification failed.");
        err.statusCode = 502;
        throw err;
    }

    const data = await response.json();
    if (!data || !data.id || typeof data.login !== "string" || !data.login.trim()) {
        const err = new Error("GitHub returned an incomplete user profile.");
        err.statusCode = 502;
        throw err;
    }

    const safeAvatarUrl = typeof data.avatar_url === "string" && data.avatar_url.startsWith("https://")
        ? data.avatar_url.trim().slice(0, 500)
        : "";

    return {
        githubId: String(data.id),
        username: data.login.trim().slice(0, 80),
        displayName: typeof data.name === "string" && data.name.trim()
            ? data.name.trim().slice(0, 100)
            : data.login.trim().slice(0, 100),
        avatarUrl: safeAvatarUrl
    };
}

/**
 * Extract Bearer token strictly from the Authorization header.
 */
function extractBearerToken(req) {
    const header = req.headers?.authorization;
    if (!header || typeof header !== "string") {
        return null;
    }
    const parts = header.split(" ");
    if (parts.length !== 2 || parts[0] !== "Bearer" || !parts[1].trim()) {
        return null;
    }
    return parts[1].trim();
}

/**
 * Enforce HTTPS on authentication routes in production while allowing localhost in dev.
 */
function enforceHttpsInProduction(req, res, next) {
    if (process.env.NODE_ENV !== "production") {
        return next();
    }

    const forwardedProto = req.get("x-forwarded-proto");
    const isHttps = req.secure || (forwardedProto && forwardedProto.split(",")[0].trim() === "https");

    if (!isHttps) {
        return res.status(403).json({
            message: "HTTPS is required for authentication in production."
        });
    }

    return next();
}

/**
 * Express middleware requiring a valid, unexpired, non-revoked CodeBuddy JWT.
 */
async function requireAuth(req, res, next) {
    const token = extractBearerToken(req);
    if (!token) {
        return res.status(401).json({
            message: "Authentication required. Please sign in with GitHub."
        });
    }

    let payload;
    try {
        const { secret } = getJwtConfig();
        payload = jwt.verify(token, secret, {
            algorithms: [JWT_ALGORITHM],
            issuer: JWT_ISSUER,
            audience: JWT_AUDIENCE
        });
    } catch (error) {
        const message = error && error.name === "TokenExpiredError"
            ? "Session expired. Please sign in with GitHub again."
            : "Invalid authentication token.";
        return res.status(401).json({ message });
    }

    if (!payload || typeof payload.sub !== "string" || typeof payload.tv !== "number") {
        return res.status(401).json({
            message: "Invalid authentication token."
        });
    }

    try {
        const user = await User.findById(payload.sub).lean();
        if (!user || (user.tokenVersion || 0) !== payload.tv) {
            return res.status(401).json({
                message: "Session has been revoked. Please sign in with GitHub again."
            });
        }

        req.user = {
            id: String(user._id),
            githubId: user.githubId,
            username: user.username,
            displayName: user.displayName || user.username,
            avatarUrl: user.avatarUrl || "",
            createdAt: user.createdAt
        };
        return next();
    } catch {
        return res.status(401).json({
            message: "Invalid authentication token."
        });
    }
}

module.exports = {
    JWT_ALGORITHM,
    JWT_ISSUER,
    JWT_AUDIENCE,
    getJwtConfig,
    serializeUser,
    signUserToken,
    defaultVerifyGitHubToken,
    extractBearerToken,
    enforceHttpsInProduction,
    requireAuth
};
