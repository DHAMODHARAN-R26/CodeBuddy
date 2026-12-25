# Change Log

All notable changes to the **CodeBuddy** extension are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [1.0.0] - 2026-12-25

### Added
- Native **CodeBuddy Explorer** Activity Bar sidebar with **Explore Programs**, **Search Programs**, **Recently Published**, and **My Publications**.
- Multi-language publishing (`CodeBuddy: Publish Program`) with program title and optional description.
- Backward-compatible `CodeBuddy: Upload C Program` command for C files.
- GitHub authentication via VS Code's built-in provider exchanged for a signed CodeBuddy JWT stored in `SecretStorage` (`context.secrets`).
- Account commands: **Sign in with GitHub**, **Sign Out** (with server-side token revocation), and **Show Account**.
- Owner-only deletion with modal confirmation dialog.
- Native-themed **Program Details** panel with strict CSP, XSS escaping, **Download and Open**, **Copy Source Code**, **Refresh**, and conditional **Delete Publication**.
- Safe untitled document opening (never overwrites local files, never executes downloaded code).
- Pagination, independent language filtering, search clearing, and download-count tracking.
- Configurable `codebuddy.apiBaseUrl` setting with URL protocol validation and HTTPS enforcement for remote auth.
- 128×128 PNG Marketplace icon (`media/icon.png`) and GitHub Actions OIDC Trusted Publishing workflow (`.github/workflows/publish.yml`).
