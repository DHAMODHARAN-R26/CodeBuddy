const mongoose = require("mongoose");

// Cache connection state across warm serverless invocations (e.g. Vercel).
// Using globalThis ensures reuse within the same Node.js runtime instance.
const cache = globalThis.__codebuddyMongooseCache || (globalThis.__codebuddyMongooseCache = {
    conn: null,
    promise: null
});

const connectDB = async () => {
    const mongoUri = process.env.MONGO_URI;
    if (!mongoUri || typeof mongoUri !== "string" || !mongoUri.trim()) {
        throw new Error("MONGO_URI environment variable is not set.");
    }

    // Reuse an existing active connection immediately
    if (mongoose.connection.readyState === 1 && cache.conn) {
        return cache.conn;
    }

    // Deduplicate concurrent connection attempts during a cold start
    if (!cache.promise) {
        cache.promise = mongoose
            .connect(mongoUri, {
                serverSelectionTimeoutMS: 5000,
                maxPoolSize: 10
            })
            .then((mongooseInstance) => {
                cache.conn = mongooseInstance;
                console.log("MongoDB connected successfully!");
                return mongooseInstance;
            })
            .catch((error) => {
                // Clear cached promise so subsequent requests can retry cleanly
                cache.promise = null;
                cache.conn = null;
                throw error;
            });
    }

    try {
        cache.conn = await cache.promise;
        return cache.conn;
    } catch (error) {
        // Log only a safe error message (never log MONGO_URI or credentials)
        console.error("MongoDB connection failed:", error.message);
        throw error;
    }
};

module.exports = connectDB;
