# CodeBuddy

**CodeBuddy – Public Code Library Directly Inside Visual Studio Code.**

Publish source code, explore public community programs, search by title or filename, filter by language, and open downloaded code directly in a VS Code editor tab — no browser, website, or manual share links required.

## Features

- **Publish Programs** (`CodeBuddy: Publish Program`): Publish C, C++, Java, Python, JavaScript, TypeScript, HTML, CSS, JSON, and other text-based languages with a title and optional description.
- **Backward-Compatible C Upload** (`CodeBuddy: Upload C Program`): Preserves the original right-click C upload workflow.
- **CodeBuddy Explorer Sidebar**:
  - **Explore Programs** (paginated, filterable by language)
  - **Search Programs** (search by title or filename)
  - **Recently Published**
  - **My Publications** (placeholder until secure authentication is enabled)
- **Program Details Panel**: Native VS Code themed view showing title, description, filename, language, publisher, publication date, and download count with **Download and Open**, **Copy Source Code**, and **Refresh** actions.
- **Safe Download & Open**: Opens downloaded programs as untitled editor documents with the matching language identifier — never overwrites local files and never executes code automatically.

## Local Development

1. Start the CodeBuddy backend (runs on port `5001` by default):
   ```bash
   cd backend
   npm start
   ```
2. Open this folder in VS Code and press **`F5`** to launch the Extension Development Host.
3. Click the **CodeBuddy** icon in the Activity Bar to open **CodeBuddy Explorer**.

## Backend Configuration

Configure the extension's API URL in VS Code Settings:

- Setting: `codebuddy.apiBaseUrl`
- Default: `http://127.0.0.1:5001`

### Backend Environment Variables (`backend/.env`)

- `PORT` — HTTP port (`5001` locally; Render assigns this automatically in production).
- `MONGO_URI` — MongoDB Atlas connection string (keep private; never commit or package).
- `ALLOWED_ORIGINS` — Optional comma-separated list of allowed browser origins for CORS.
- `NODE_ENV` — Set to `production` on Render so proxy headers (`trust proxy`) are respected.

### Render Deployment Checklist

- Root directory: `backend`
- Build command: `npm install`
- Start command: `npm start`
- Health check path: `/health`
- Server binds to `0.0.0.0` and reads `process.env.PORT`.

## API Endpoints

| Method | Path | Purpose |
| :--- | :--- | :--- |
| `GET` | `/health` | Health and MongoDB status check |
| `GET` | `/api/test` | Basic API check |
| `POST` | `/api/programs` | Publish a program |
| `GET` | `/api/programs` | List public programs (supports `page`, `limit`, `language`) |
| `GET` | `/api/programs/search` | Search by title or filename (supports `q`, `page`, `limit`, `language`) |
| `GET` | `/api/programs/:shareId` | Retrieve a single program (pass `?download=1` to increment download count) |
| `GET` | `/api/programs/mine` | Reserved (`401` until secure authentication is enabled) |
| `DELETE` | `/api/programs/:shareId` | Reserved (`401` until secure authentication is enabled) |

## Security Notes

- `.env` and `backend/**` are excluded from VSIX packages via `.vscodeignore`.
- Request validation, payload/source-code size limits, regex escaping, and rate limiting are enabled.
- Downloaded code is treated as untrusted text and is never executed automatically.
- Account-specific management (`My Publications` and `DELETE`) fails closed (`401 Unauthorized`) until real authentication and ownership verification are implemented.

## License

MIT
