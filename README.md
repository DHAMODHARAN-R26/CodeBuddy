# CodeBuddy

**A public community code library directly inside Visual Studio Code.**

Publish source code, explore programs shared by other developers, search by title or filename, filter by language, view download counts, and open community code straight into an untitled VS Code editor tab — with no browser, external website, or manual Share IDs required.

---

## Features

- **Explore Public Programs:** Browse recently published community programs directly inside the **CodeBuddy Explorer** sidebar with pagination and **Load More**.
- **Search & Language Filtering:** Search by program title or filename, filter by programming language, and clear filters independently.
- **Program Details Panel:** Native VS Code themed view showing title, description, filename, language, publisher, publication date, and download count.
- **Safe Download & Open:** Opens downloaded source code in a new **untitled** VS Code tab with the matching syntax highlighting — never overwrites local files and never executes code automatically.
- **Copy Source Code:** Copy the full source code of any public program directly to your clipboard.
- **Publish Programs (Multi-Language):** Publish C, C++, Java, Python, JavaScript, TypeScript, HTML, CSS, JSON, C#, Go, Rust, PHP, Ruby, SQL, Shell, PowerShell, Markdown, YAML, XML, and plain text files with a title and optional description.
- **GitHub Sign-In & My Publications:** Sign in using VS Code's built-in GitHub authentication provider to publish programs, browse **My Publications**, and delete your own publications with confirmation.
- **C Upload Command Included:** Preserves the original **CodeBuddy: Upload C Program** command in the editor context menu for C files.

---

## Installation

Once published to the Visual Studio Code Marketplace:

1. Open Visual Studio Code.
2. Open the **Extensions** view (`Ctrl+Shift+X` / `Cmd+Shift+X`).
3. Search for **CodeBuddy**.
4. Click **Install**.
5. Click the **CodeBuddy (`</>`)** icon in the Activity Bar.

---

## Getting Started

### 1. Sign in with GitHub

Browsing, searching, viewing details, downloading, and copying public programs work **without** signing in. To publish or manage your own publications:

1. Open **CodeBuddy** from the Activity Bar.
2. Expand **My Publications** and click **Sign in with GitHub** (or run **CodeBuddy: Sign in with GitHub** from the Command Palette).
3. Complete VS Code's native GitHub authorization prompt.
4. Your GitHub username appears next to **My Publications** once signed in.

To sign out at any time, run **CodeBuddy: Sign Out** or click **Sign Out** under **My Publications**. Signing out revokes your CodeBuddy session server-side and clears your stored token locally.

### 2. Publish a Program

1. Open any source file in VS Code.
2. Right-click inside the editor and select **CodeBuddy: Publish Program** (or click the upload icon in **CodeBuddy Explorer**).
3. If you are not signed in, CodeBuddy prompts you to sign in with GitHub first.
4. Enter a **program title** and an **optional description**.
5. Your program is published publicly and immediately becomes discoverable in **Explore Programs** and **My Publications**.

### 3. Explore Public Programs

- Open the **CodeBuddy** view in the Activity Bar.
- Expand **Explore Programs** to browse community code newest-first.
- Expand **Recently Published** to quickly jump to the latest uploads.
- Click **Load More Programs…** when additional pages are available.
- Click the refresh icon in the view title bar to reload.

### 4. Search & Filter

- Click **Search** (magnifying glass icon) in the sidebar title bar to search by title or filename.
- Click **Filter** (funnel icon) to filter by programming language.
- Search and language filters can be combined and cleared independently.

### 5. Download and Open

1. Click any program in **CodeBuddy Explorer** to open its **Program Details** panel, or use the inline **Download and Open** icon on the row.
2. CodeBuddy fetches the source code, detects the language, increments the download count, and opens it in a new **untitled** editor tab.
3. Click **Copy Source Code** to copy the complete source code to your clipboard without incrementing the download count.

### 6. My Publications & Deleting Your Own Programs

1. Expand **My Publications** while signed in.
2. View only programs owned by your verified GitHub account.
3. Click the trash icon on one of your publications (or **Delete Publication** in its Details panel).
4. Confirm the warning dialog (**"Are you sure you want to delete this publication?"**). Deletion is permanent on the server and never deletes local files.

---

## Configuration

| Setting | Default | Description |
| :--- | :--- | :--- |
| `codebuddy.apiBaseUrl` | `https://codedsa.vercel.app` | Base URL for the CodeBuddy backend API. For local development, override with `http://127.0.0.1:5001`. Remote hosts must use `https://`. |

---

## Privacy & Security

- **Minimal GitHub scope:** Requests only `read:user` via VS Code's built-in GitHub authentication provider to verify your GitHub ID, username, display name, and avatar URL.
- **Secure token storage:** Your GitHub access token is exchanged once with the backend for a signed CodeBuddy JWT and is **never** persisted locally. Only the CodeBuddy JWT is stored in VS Code `SecretStorage` (OS keychain) — never in `settings.json`, `globalState`, or plain files.
- **HTTPS enforced remotely:** CodeBuddy refuses to send GitHub tokens over plain `http://` to remote servers (`localhost` / `127.0.0.1` is permitted only for local development).
- **Verified ownership:** Program ownership and deletion rights are determined exclusively by the backend from your verified JWT — client-supplied usernames or owner IDs are ignored.
- **Safe viewing:** Downloaded programs always open as untitled text documents and are **never** executed automatically or written over local files.
- **Public visibility:** Programs you publish are visible to all CodeBuddy users. Do not publish secrets, API keys, passwords, or private code.
- **Webview isolation:** The Program Details panel enforces a strict nonce-based Content Security Policy (`default-src 'none'`) and escapes all dynamic content.

---

## Backend Availability

- The production API endpoint is hosted on Vercel at `https://codedsa.vercel.app` (backed by MongoDB Atlas).
- Public availability depends on that hosted service and database.
- If the backend is temporarily unreachable, CodeBuddy displays a clear error message with a **Retry** action in the sidebar.

---

## Troubleshooting

- **"Unable to reach CodeBuddy server…":** Check your internet connection or verify `codebuddy.apiBaseUrl` in VS Code Settings.
- **"Session expired":** Run **CodeBuddy: Sign in with GitHub** again. Expired or revoked tokens are cleared automatically.
- **"Refusing to send GitHub credentials over an insecure HTTP connection":** Use an `https://` URL for any remote backend.
- **No results when searching:** Check whether a **Language Filter** is also active and clear it if needed.

---

## Repository & Issues

- GitHub: https://github.com/DHAMODHARAN-R26/CodeBuddy
- Issues: https://github.com/DHAMODHARAN-R26/CodeBuddy/issues

## License

MIT License — Copyright (c) 2026 Dhamodharan. See [LICENSE](https://github.com/DHAMODHARAN-R26/CodeBuddy/blob/main/LICENSE).
