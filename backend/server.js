const path = require("path");
const { randomBytes } = require("crypto");
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
if (!process.env.VERCEL) {
    require("dotenv").config({ path: path.join(__dirname, ".env") });
}

const Program = require("./models/Program");
const User = require("./models/User");
const connectDB = require("./config/db");
const {
    getJwtConfig,
    serializeUser,
    signUserToken,
    defaultVerifyGitHubToken,
    enforceHttpsInProduction,
    requireAuth
} = require("./auth");

// --- Configuration & Constants ---
const MAX_SOURCE_CODE_LENGTH = 100000;
const MAX_FILE_NAME_LENGTH = 150;
const MAX_LANGUAGE_LENGTH = 40;
const MAX_TITLE_LENGTH = 120;
const MAX_DESCRIPTION_LENGTH = 1000;
const DEFAULT_PAGE_SIZE = 10;
const MAX_PAGE_SIZE = 50;
const SHARE_ID_PATTERN = /^[a-f0-9]{12}$/i;

const PUBLIC_VISIBILITY_FILTER = {
    $or: [{ visibility: "public" }, { visibility: { $exists: false } }]
};

const ALLOWED_ORIGINS = process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(",").map((origin) => origin.trim()).filter(Boolean)
    : null;

// --- Pure-JS In-Memory Rate Limiter (no extra dependencies) ---
function createRateLimiter({ windowMs, maxRequests, message }) {
    const buckets = new Map();

    const cleanupTimer = setInterval(() => {
        const now = Date.now();
        for (const [key, entry] of buckets.entries()) {
            if (entry.resetAt <= now) {
                buckets.delete(key);
            }
        }
    }, windowMs);
    if (typeof cleanupTimer.unref === "function") {
        cleanupTimer.unref();
    }

    return (req, res, next) => {
        const clientKey = req.ip || req.socket?.remoteAddress || "unknown";
        const now = Date.now();
        let entry = buckets.get(clientKey);

        if (!entry || entry.resetAt <= now) {
            entry = { count: 0, resetAt: now + windowMs };
            buckets.set(clientKey, entry);
        }

        entry.count += 1;

        if (entry.count > maxRequests) {
            const retryAfterSeconds = Math.ceil((entry.resetAt - now) / 1000);
            res.setHeader("Retry-After", String(Math.max(retryAfterSeconds, 1)));
            return res.status(429).json({
                message: message || "Too many requests. Please try again later."
            });
        }

        return next();
    };
}

// --- Helpers ---
function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parsePagination(query) {
    const parsedPage = Number.parseInt(query.page, 10);
    const parsedLimit = Number.parseInt(query.limit, 10);

    const page = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1;
    const limit = Number.isFinite(parsedLimit) && parsedLimit > 0
        ? Math.min(parsedLimit, MAX_PAGE_SIZE)
        : DEFAULT_PAGE_SIZE;

    return {
        page,
        limit,
        skip: (page - 1) * limit
    };
}

function serializeProgramSummary(doc) {
    return {
        shareId: doc.shareId,
        title: doc.title && doc.title.trim() ? doc.title.trim() : doc.fileName,
        description: doc.description || "",
        fileName: doc.fileName,
        language: doc.language,
        ownerId: doc.ownerId ? String(doc.ownerId) : null,
        publisher: {
            username: doc.publisher?.username || "",
            displayName: doc.publisher?.displayName || doc.publisher?.username || "Anonymous"
        },
        downloadCount: typeof doc.downloadCount === "number" ? doc.downloadCount : 0,
        visibility: doc.visibility || "public",
        createdAt: doc.createdAt,
        updatedAt: doc.updatedAt
    };
}

function serializeProgramDetail(doc) {
    return {
        ...serializeProgramSummary(doc),
        sourceCode: doc.sourceCode
    };
}

function buildPublicFilter({ language, searchQuery } = {}) {
    const conditions = [PUBLIC_VISIBILITY_FILTER];

    if (language && typeof language === "string" && language.trim() && language.trim().toLowerCase() !== "all") {
        const safeLang = escapeRegex(language.trim());
        conditions.push({ language: new RegExp(`^${safeLang}$`, "i") });
    }

    if (searchQuery && typeof searchQuery === "string" && searchQuery.trim()) {
        const safeQuery = escapeRegex(searchQuery.trim());
        const regex = new RegExp(safeQuery, "i");
        conditions.push({
            $or: [{ title: regex }, { fileName: regex }]
        });
    }

    return conditions.length === 1 ? conditions[0] : { $and: conditions };
}

function normalizeLanguageName(rawLanguage) {
    const cleaned = rawLanguage.trim();
    const map = {
        c: "C",
        cpp: "C++",
        "c++": "C++",
        cc: "C++",
        cxx: "C++",
        java: "Java",
        python: "Python",
        py: "Python",
        javascript: "JavaScript",
        js: "JavaScript",
        javascriptreact: "JavaScript",
        jsx: "JavaScript",
        typescript: "TypeScript",
        ts: "TypeScript",
        typescriptreact: "TypeScript",
        tsx: "TypeScript",
        html: "HTML",
        css: "CSS",
        json: "JSON",
        csharp: "C#",
        "c#": "C#",
        go: "Go",
        rust: "Rust",
        php: "PHP",
        ruby: "Ruby",
        sql: "SQL",
        shellscript: "Shell",
        bash: "Shell",
        powershell: "PowerShell",
        markdown: "Markdown",
        yaml: "YAML",
        xml: "XML",
        plaintext: "Plain Text"
    };

    return map[cleaned.toLowerCase()] || cleaned;
}

/**
 * Create the Express app. Accepts optional dependency injection for tests.
 */
function createApp({ verifyGitHubTokenFn = defaultVerifyGitHubToken, enableRateLimits = true } = {}) {
    const app = express();

    if (process.env.NODE_ENV === "production" || process.env.VERCEL === "1") {
        app.set("trust proxy", 1);
    }

    const noopMiddleware = (_req, _res, next) => next();

    const apiRateLimiter = enableRateLimits
        ? createRateLimiter({
            windowMs: 60 * 1000,
            maxRequests: 120,
            message: "Too many requests. Please slow down and try again shortly."
        })
        : noopMiddleware;

    const authRateLimiter = enableRateLimits
        ? createRateLimiter({
            windowMs: 60 * 1000,
            maxRequests: 15,
            message: "Too many authentication attempts. Please wait a minute and try again."
        })
        : noopMiddleware;

    const uploadRateLimiter = enableRateLimits
        ? createRateLimiter({
            windowMs: 60 * 1000,
            maxRequests: 20,
            message: "Upload rate limit reached. Please wait a minute before publishing again."
        })
        : noopMiddleware;

    // --- Middleware ---
    app.use(cors({
        origin(origin, callback) {
            if (!origin || !ALLOWED_ORIGINS) {
                return callback(null, true);
            }
            if (ALLOWED_ORIGINS.includes(origin)) {
                return callback(null, true);
            }
            return callback(new Error("CORS policy blocked this origin"));
        }
    }));

    app.use(express.json({ limit: "256kb" }));

    app.use((req, res, next) => {
        // Log only method and path; never log Authorization headers or request bodies
        console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`);
        next();
    });

    app.use("/api", apiRateLimiter);

    // Ensure MongoDB connection is established before database-dependent routes
    async function ensureDatabase(req, res, next) {
        try {
            await connectDB();
            return next();
        } catch {
            return res.status(503).json({
                message: "Database is temporarily unavailable. Please try again shortly."
            });
        }
    }

    // --- Health & Info Endpoints ---
    app.get("/", (req, res) => {
        res.send("Welcome to CodeBuddy Backend!");
    });

    app.get("/health", async (req, res) => {
        let dbConnected = mongoose.connection.readyState === 1;
        if (!dbConnected) {
            try {
                await connectDB();
                dbConnected = mongoose.connection.readyState === 1;
            } catch {
                dbConnected = false;
            }
        }

        res.status(dbConnected ? 200 : 503).json({
            status: dbConnected ? "ok" : "degraded",
            database: dbConnected ? "connected" : "disconnected",
            uptime: Math.floor(process.uptime())
        });
    });

    app.get("/api/test", (req, res) => {
        res.json({
            message: "CodeBuddy API is working!",
            route: "/api/test"
        });
    });

    // --- Authentication Endpoints ---
    app.post("/api/auth/github", authRateLimiter, enforceHttpsInProduction, ensureDatabase, async (req, res) => {
        try {
            const body = req.body;
            if (!body || typeof body !== "object" || typeof body.githubToken !== "string" || !body.githubToken.trim()) {
                return res.status(400).json({
                    message: "githubToken is required."
                });
            }

            // Independently verify token with GitHub; ignore any client-supplied profile fields
            const githubProfile = await verifyGitHubTokenFn(body.githubToken);

            const user = await User.findOneAndUpdate(
                { githubId: githubProfile.githubId },
                {
                    $set: {
                        username: githubProfile.username,
                        displayName: githubProfile.displayName,
                        avatarUrl: githubProfile.avatarUrl
                    },
                    $setOnInsert: {
                        githubId: githubProfile.githubId,
                        tokenVersion: 0
                    }
                },
                {
                    upsert: true,
                    returnDocument: "after",
                    runValidators: true
                }
            ).lean();

            const { token, expiresIn } = signUserToken(user);

            return res.status(200).json({
                message: "Signed in with GitHub successfully!",
                token,
                expiresIn,
                user: serializeUser(user)
            });
        } catch (error) {
            const statusCode = error && typeof error.statusCode === "number" ? error.statusCode : 500;
            const message = statusCode < 500 || statusCode === 502
                ? error.message
                : "Authentication failed.";
            if (statusCode >= 500) {
                console.error("GitHub auth error:", error?.message || "Unknown error");
            }
            return res.status(statusCode).json({ message });
        }
    });

    app.get("/api/auth/me", enforceHttpsInProduction, ensureDatabase, requireAuth, (req, res) => {
        return res.status(200).json({
            user: {
                id: req.user.id,
                username: req.user.username,
                displayName: req.user.displayName,
                avatarUrl: req.user.avatarUrl,
                createdAt: req.user.createdAt
            }
        });
    });

    app.post("/api/auth/logout", enforceHttpsInProduction, ensureDatabase, requireAuth, async (req, res) => {
        try {
            // Increment tokenVersion so all previously issued JWTs are immediately revoked server-side
            await User.updateOne(
                { _id: req.user.id },
                { $inc: { tokenVersion: 1 } }
            );

            return res.status(200).json({
                message: "Signed out successfully. Existing session tokens have been revoked."
            });
        } catch (error) {
            console.error("Logout error:", error.message);
            return res.status(500).json({
                message: "Failed to revoke session."
            });
        }
    });

    // --- Authenticated Program Publishing ---
    app.post("/api/programs", uploadRateLimiter, enforceHttpsInProduction, ensureDatabase, requireAuth, async (req, res) => {
        try {
            const body = req.body || {};
            // Intentionally ignore any client-supplied ownerId, publisherName, username, or githubId
            const { fileName, language, sourceCode, title, description } = body;

            if (
                typeof fileName !== "string" ||
                typeof language !== "string" ||
                typeof sourceCode !== "string"
            ) {
                return res.status(400).json({
                    message: "fileName, language, and sourceCode must be non-empty strings."
                });
            }

            const safeFileName = path.basename(fileName.trim());
            const normalizedLanguage = normalizeLanguageName(language);

            if (!safeFileName || !normalizedLanguage || !sourceCode.trim()) {
                return res.status(400).json({
                    message: "All required fields (fileName, language, sourceCode) must be provided."
                });
            }

            if (safeFileName.length > MAX_FILE_NAME_LENGTH) {
                return res.status(400).json({
                    message: `fileName must be at most ${MAX_FILE_NAME_LENGTH} characters.`
                });
            }

            if (normalizedLanguage.length > MAX_LANGUAGE_LENGTH) {
                return res.status(400).json({
                    message: `language must be at most ${MAX_LANGUAGE_LENGTH} characters.`
                });
            }

            if (sourceCode.length > MAX_SOURCE_CODE_LENGTH) {
                return res.status(413).json({
                    message: `Source code exceeds maximum allowed size (${MAX_SOURCE_CODE_LENGTH} characters).`
                });
            }

            const safeTitle = typeof title === "string" ? title.trim() : "";
            const safeDescription = typeof description === "string" ? description.trim() : "";

            if (safeTitle.length > MAX_TITLE_LENGTH) {
                return res.status(400).json({
                    message: `title must be at most ${MAX_TITLE_LENGTH} characters.`
                });
            }

            if (safeDescription.length > MAX_DESCRIPTION_LENGTH) {
                return res.status(400).json({
                    message: `description must be at most ${MAX_DESCRIPTION_LENGTH} characters.`
                });
            }

            const shareId = randomBytes(6).toString("hex");

            const newProgram = new Program({
                title: safeTitle || safeFileName,
                description: safeDescription,
                fileName: safeFileName,
                language: normalizedLanguage,
                sourceCode,
                shareId,
                ownerId: req.user.id,
                publisher: {
                    username: req.user.username,
                    displayName: req.user.displayName || req.user.username
                },
                downloadCount: 0,
                visibility: "public"
            });

            await newProgram.save();

            return res.status(201).json({
                message: "Program uploaded successfully!",
                program: serializeProgramDetail(newProgram)
            });
        } catch (error) {
            console.error("Upload error:", error.message);
            return res.status(500).json({
                message: "Failed to publish program."
            });
        }
    });

    // --- Public Program Listing ---
    app.get("/api/programs", ensureDatabase, async (req, res) => {
        try {
            const { page, limit, skip } = parsePagination(req.query);
            const filter = buildPublicFilter({ language: req.query.language });

            const [programs, total] = await Promise.all([
                Program.find(filter)
                    .select("-sourceCode")
                    .sort({ createdAt: -1 })
                    .skip(skip)
                    .limit(limit)
                    .lean(),
                Program.countDocuments(filter)
            ]);

            const totalPages = Math.max(Math.ceil(total / limit), 1);

            return res.status(200).json({
                message: "Programs retrieved successfully!",
                programs: programs.map(serializeProgramSummary),
                pagination: {
                    page,
                    limit,
                    total,
                    totalPages,
                    hasMore: page < totalPages
                }
            });
        } catch (error) {
            console.error("List error:", error.message);
            return res.status(500).json({
                message: "Failed to retrieve programs."
            });
        }
    });

    // --- Public Search (must be declared BEFORE /api/programs/:shareId) ---
    app.get("/api/programs/search", ensureDatabase, async (req, res) => {
        try {
            const searchQuery = typeof req.query.q === "string" ? req.query.q.trim() : "";

            if (searchQuery.length > 100) {
                return res.status(400).json({
                    message: "Search query must be at most 100 characters."
                });
            }

            const { page, limit, skip } = parsePagination(req.query);
            const filter = buildPublicFilter({
                language: req.query.language,
                searchQuery
            });

            const [programs, total] = await Promise.all([
                Program.find(filter)
                    .select("-sourceCode")
                    .sort({ createdAt: -1 })
                    .skip(skip)
                    .limit(limit)
                    .lean(),
                Program.countDocuments(filter)
            ]);

            const totalPages = Math.max(Math.ceil(total / limit), 1);

            return res.status(200).json({
                message: "Search completed successfully!",
                query: searchQuery,
                programs: programs.map(serializeProgramSummary),
                pagination: {
                    page,
                    limit,
                    total,
                    totalPages,
                    hasMore: page < totalPages
                }
            });
        } catch (error) {
            console.error("Search error:", error.message);
            return res.status(500).json({
                message: "Failed to search programs."
            });
        }
    });

    // --- Authenticated User Publications (must be declared BEFORE /api/programs/:shareId) ---
    app.get("/api/programs/mine", enforceHttpsInProduction, ensureDatabase, requireAuth, async (req, res) => {
        try {
            const { page, limit, skip } = parsePagination(req.query);
            const filter = { ownerId: req.user.id };

            const [programs, total] = await Promise.all([
                Program.find(filter)
                    .select("-sourceCode")
                    .sort({ createdAt: -1 })
                    .skip(skip)
                    .limit(limit)
                    .lean(),
                Program.countDocuments(filter)
            ]);

            const totalPages = Math.max(Math.ceil(total / limit), 1);

            return res.status(200).json({
                message: "Your publications retrieved successfully!",
                programs: programs.map(serializeProgramSummary),
                pagination: {
                    page,
                    limit,
                    total,
                    totalPages,
                    hasMore: page < totalPages
                }
            });
        } catch (error) {
            console.error("My publications error:", error.message);
            return res.status(500).json({
                message: "Failed to retrieve your publications."
            });
        }
    });

    // --- Single Public Program Retrieval ---
    app.get("/api/programs/:shareId", ensureDatabase, async (req, res) => {
        try {
            const { shareId } = req.params;

            if (!SHARE_ID_PATTERN.test(shareId)) {
                return res.status(400).json({
                    message: "Invalid program identifier format."
                });
            }

            const filter = {
                $and: [{ shareId }, PUBLIC_VISIBILITY_FILTER]
            };

            const isDownload = req.query.download === "1" || req.query.download === "true";

            const program = isDownload
                ? await Program.findOneAndUpdate(
                    filter,
                    { $inc: { downloadCount: 1 } },
                    { returnDocument: "after" }
                ).lean()
                : await Program.findOne(filter).lean();

            if (!program) {
                return res.status(404).json({
                    message: "Program not found"
                });
            }

            return res.status(200).json({
                message: "Program retrieved successfully!",
                program: serializeProgramDetail(program)
            });
        } catch (error) {
            console.error("Retrieval error:", error.message);
            return res.status(500).json({
                message: "Failed to retrieve program."
            });
        }
    });

    // --- Owner-Only Program Deletion ---
    app.delete("/api/programs/:shareId", enforceHttpsInProduction, ensureDatabase, requireAuth, async (req, res) => {
        try {
            const { shareId } = req.params;

            if (!SHARE_ID_PATTERN.test(shareId)) {
                return res.status(400).json({
                    message: "Invalid program identifier format."
                });
            }

            // Strictly match both shareId AND verified ownerId from JWT
            const deleted = await Program.findOneAndDelete({
                shareId,
                ownerId: req.user.id
            }).lean();

            if (!deleted) {
                return res.status(404).json({
                    message: "Program not found"
                });
            }

            return res.status(200).json({
                message: "Program deleted successfully!",
                shareId: deleted.shareId
            });
        } catch (error) {
            console.error("Delete error:", error.message);
            return res.status(500).json({
                message: "Failed to delete program."
            });
        }
    });

    // --- 404 Handler for Unknown API Routes ---
    app.use("/api", (req, res) => {
        return res.status(404).json({
            message: `API endpoint not found: ${req.method} ${req.originalUrl}`
        });
    });

    // --- Error Handling Middleware ---
    app.use((error, req, res, next) => {
        if (error && error.type === "entity.parse.failed") {
            return res.status(400).json({
                message: "Invalid JSON payload."
            });
        }

        if (error && error.type === "entity.too.large") {
            return res.status(413).json({
                message: "Request payload is too large."
            });
        }

        if (error && error.message === "CORS policy blocked this origin") {
            return res.status(403).json({
                message: "Origin is not allowed by CORS policy."
            });
        }

        console.error("Unhandled server error:", error?.message || "Unknown error");
        return res.status(500).json({
            message: "Internal server error."
        });
    });

    return app;
}

const PORT = process.env.PORT || 5001;
const HOST = "0.0.0.0";

// Default Express application instance exported for Vercel serverless functions
const app = createApp();

const startServer = async () => {
    // Fail fast in local/long-running mode if JWT_SECRET or MONGO_URI is missing/invalid
    getJwtConfig();
    await connectDB();

    app.listen(PORT, HOST, () => {
        console.log(`CodeBuddy server running on http://${HOST}:${PORT}`);
    });
};

if (require.main === module) {
    startServer().catch((err) => {
        console.error("Startup failed:", err.message);
        process.exit(1);
    });
}

// Export Express app directly for Vercel (@vercel/node), while preserving helpers for tests
app.createApp = createApp;
app.startServer = startServer;

module.exports = app;
