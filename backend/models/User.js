const mongoose = require("mongoose");

const UserSchema = new mongoose.Schema(
    {
        githubId: {
            type: String,
            required: true,
            unique: true,
            trim: true
        },

        username: {
            type: String,
            required: true,
            trim: true,
            maxlength: 80
        },

        displayName: {
            type: String,
            trim: true,
            maxlength: 100,
            default: ""
        },

        avatarUrl: {
            type: String,
            trim: true,
            maxlength: 500,
            default: ""
        },

        // Incremented on logout to revoke previously issued JWTs immediately
        tokenVersion: {
            type: Number,
            default: 0,
            min: 0
        }
    },
    {
        timestamps: true
    }
);

const User = mongoose.model("User", UserSchema);

module.exports = User;
