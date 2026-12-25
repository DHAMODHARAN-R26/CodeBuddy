const mongoose = require("mongoose");

const ProgramSchema = new mongoose.Schema(
    {
        title: {
            type: String,
            trim: true,
            maxlength: 120,
            default: ""
        },

        description: {
            type: String,
            trim: true,
            maxlength: 1000,
            default: ""
        },

        fileName: {
            type: String,
            required: true,
            trim: true,
            maxlength: 150
        },

        language: {
            type: String,
            required: true,
            trim: true,
            maxlength: 40
        },

        sourceCode: {
            type: String,
            required: true,
            maxlength: 100000
        },

        shareId: {
            type: String,
            required: true,
            unique: true,
            trim: true
        },

        publisher: {
            username: {
                type: String,
                trim: true,
                maxlength: 80,
                default: ""
            },
            displayName: {
                type: String,
                trim: true,
                maxlength: 100,
                default: "Anonymous"
            }
        },

        // Null for legacy public programs uploaded before authentication was added
        ownerId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null
        },

        downloadCount: {
            type: Number,
            default: 0,
            min: 0
        },

        visibility: {
            type: String,
            enum: ["public", "private"],
            default: "public"
        }
    },
    {
        timestamps: true
    }
);

// Indexes for public discovery, language filtering, search, and recency.
// shareId already has a unique index from `unique: true` above.
ProgramSchema.index({ visibility: 1, createdAt: -1 });
ProgramSchema.index({ language: 1, visibility: 1, createdAt: -1 });
ProgramSchema.index({ ownerId: 1, createdAt: -1 });
ProgramSchema.index({ title: 1 });

const Program = mongoose.model("Program", ProgramSchema);

module.exports = Program;
