const path = require('path');
const vscode = require('vscode');

const { createApiClient, DEFAULT_API_BASE_URL } = require('./apiClient');
const { createAuthManager } = require('./authManager');
const { FILTER_LANGUAGES, toDisplayLanguage, toVsCodeLanguageId } = require('./languages');
const { CodeBuddySidebarProvider } = require('./sidebarProvider');
const { createDetailsPanelManager } = require('./detailsPanel');

function getConfiguredApiBaseUrl() {
    const config = vscode.workspace.getConfiguration('codebuddy');
    return config.get('apiBaseUrl', DEFAULT_API_BASE_URL);
}

/**
 * Unwrap a program object whether a command was invoked from a TreeItem or directly.
 */
function extractProgram(target) {
    if (!target) {
        return null;
    }
    if (target.program && target.program.shareId) {
        return target.program;
    }
    if (target.shareId) {
        return target;
    }
    return null;
}

function activate(context) {
    let authManager;
    let sidebarProvider;
    let detailsPanel;

    const apiClient = createApiClient(
        getConfiguredApiBaseUrl,
        () => (authManager ? authManager.getToken() : null)
    );

    authManager = createAuthManager({
        secrets: context.secrets,
        apiClient,
        getApiBaseUrl: getConfiguredApiBaseUrl,
        onAuthChanged: (user) => {
            if (sidebarProvider) {
                sidebarProvider.setAuthUser(user);
            }
            if (detailsPanel) {
                detailsPanel.refreshAuthState();
            }
        }
    });

    sidebarProvider = new CodeBuddySidebarProvider(apiClient, {
        onUnauthorized: async () => {
            await authManager.handleUnauthorized();
            vscode.window.showWarningMessage(
                'Your CodeBuddy session expired. Please sign in with GitHub again.'
            );
        }
    });

    const treeView = vscode.window.createTreeView('codebuddy.explorer', {
        treeDataProvider: sidebarProvider,
        showCollapseAll: true
    });

    function isProgramOwnedByCurrentUser(program) {
        const user = authManager.getUser();
        if (!user || !program || !program.ownerId) {
            return false;
        }
        return String(program.ownerId) === String(user.id);
    }

    async function runSignIn() {
        try {
            const user = await vscode.window.withProgress(
                {
                    location: vscode.ProgressLocation.Notification,
                    title: 'Signing in to CodeBuddy with GitHub...',
                    cancellable: false
                },
                async () => authManager.signInWithGitHub()
            );

            vscode.window.showInformationMessage(
                `Signed in to CodeBuddy as @${user.username}.`
            );
            return user;
        } catch (error) {
            vscode.window.showErrorMessage(error.message);
            return null;
        }
    }

    async function ensureAuthenticatedForAction(actionLabel) {
        if (authManager.isAuthenticated()) {
            return true;
        }

        const choice = await vscode.window.showInformationMessage(
            `Please sign in with GitHub to ${actionLabel}.`,
            'Sign in with GitHub',
            'Cancel'
        );

        if (choice !== 'Sign in with GitHub') {
            return false;
        }

        const user = await runSignIn();
        return Boolean(user);
    }

    async function downloadAndOpenProgram(programLike) {
        const program = extractProgram(programLike);
        if (!program) {
            vscode.window.showErrorMessage('Select a program from CodeBuddy Explorer first.');
            return;
        }

        try {
            const retrieved = await vscode.window.withProgress(
                {
                    location: vscode.ProgressLocation.Notification,
                    title: `Downloading "${program.title || program.fileName}" from CodeBuddy...`,
                    cancellable: false
                },
                async () => apiClient.getProgram(program.shareId, { trackDownload: true })
            );

            const fullProgram = retrieved && retrieved.program;
            if (!fullProgram || typeof fullProgram.sourceCode !== 'string') {
                vscode.window.showErrorMessage('Server returned an invalid program payload.');
                return;
            }

            const languageId = toVsCodeLanguageId(fullProgram.language);

            // Open as an untitled document so local files are never overwritten
            // and untrusted code is never executed automatically.
            const document = await vscode.workspace.openTextDocument({
                content: fullProgram.sourceCode,
                language: languageId
            });

            await vscode.window.showTextDocument(document, {
                preview: false
            });

            sidebarProvider.updateProgramStats(fullProgram);
            detailsPanel.updateIfShowing(fullProgram);

            vscode.window.showInformationMessage(
                `Opened "${fullProgram.title || fullProgram.fileName}" (${fullProgram.fileName}) in a new untitled tab.`
            );
        } catch (error) {
            vscode.window.showErrorMessage(error.message);
        }
    }

    async function copyProgramSource(programLike) {
        const program = extractProgram(programLike);
        if (!program) {
            vscode.window.showErrorMessage('Select a program from CodeBuddy Explorer first.');
            return;
        }

        try {
            const sourceCode = typeof program.sourceCode === 'string'
                ? program.sourceCode
                : (await apiClient.getProgram(program.shareId, { trackDownload: false }))?.program?.sourceCode;

            if (typeof sourceCode !== 'string') {
                vscode.window.showErrorMessage('Could not retrieve source code to copy.');
                return;
            }

            await vscode.env.clipboard.writeText(sourceCode);
            vscode.window.showInformationMessage(
                `Copied source code for "${program.title || program.fileName}" to clipboard.`
            );
        } catch (error) {
            vscode.window.showErrorMessage(error.message);
        }
    }

    async function deleteProgramWithConfirmation(programLike) {
        const program = extractProgram(programLike);
        if (!program) {
            vscode.window.showErrorMessage('Select a publication from My Publications first.');
            return;
        }

        const isAuthed = await ensureAuthenticatedForAction('delete a publication');
        if (!isAuthed) {
            return;
        }

        const confirm = await vscode.window.showWarningMessage(
            'Are you sure you want to delete this publication?',
            { modal: true },
            'Delete'
        );

        if (confirm !== 'Delete') {
            return;
        }

        try {
            await vscode.window.withProgress(
                {
                    location: vscode.ProgressLocation.Notification,
                    title: `Deleting "${program.title || program.fileName}"...`,
                    cancellable: false
                },
                async () => apiClient.deleteProgram(program.shareId)
            );

            detailsPanel.closeIfShowing(program.shareId);
            sidebarProvider.refreshAll();

            vscode.window.showInformationMessage(
                `Deleted "${program.title || program.fileName}".`
            );
        } catch (error) {
            if (error && error.status === 401) {
                await authManager.handleUnauthorized();
                vscode.window.showWarningMessage(
                    'Your session expired. Please sign in with GitHub and try again.'
                );
                return;
            }
            vscode.window.showErrorMessage(error.message);
        }
    }

    async function fetchProgramDetails(programLike) {
        const program = extractProgram(programLike);
        if (!program) {
            return null;
        }

        try {
            const data = await apiClient.getProgram(program.shareId, { trackDownload: false });
            const detailed = data?.program;
            if (!detailed) {
                vscode.window.showErrorMessage('Program details could not be loaded.');
                return null;
            }
            sidebarProvider.updateProgramStats(detailed);
            return detailed;
        } catch (error) {
            vscode.window.showErrorMessage(error.message);
            return null;
        }
    }

    detailsPanel = createDetailsPanelManager({
        onDownload: downloadAndOpenProgram,
        onCopy: copyProgramSource,
        onRefresh: fetchProgramDetails,
        onDelete: deleteProgramWithConfirmation,
        canDeleteProgram: isProgramOwnedByCurrentUser
    });

    async function publishActiveDocument({ requireC = false } = {}) {
        try {
            const editor = vscode.window.activeTextEditor;
            if (!editor) {
                vscode.window.showErrorMessage(
                    requireC ? 'Please open a C file first!' : 'Please open a source file first!'
                );
                return;
            }

            const document = editor.document;
            if (requireC && document.languageId !== 'c') {
                vscode.window.showErrorMessage('Please select a C program!');
                return;
            }

            const fileName = path.basename(document.fileName || 'untitled.txt');
            const sourceCode = document.getText();

            if (!sourceCode.trim()) {
                vscode.window.showErrorMessage('Cannot upload an empty file!');
                return;
            }

            const isAuthed = await ensureAuthenticatedForAction('publish a program');
            if (!isAuthed) {
                return;
            }

            const language = requireC ? 'C' : toDisplayLanguage(document.languageId);

            let title = fileName;
            let description = '';

            if (!requireC) {
                const defaultTitle = path.basename(fileName, path.extname(fileName)) || fileName;
                const titleInput = await vscode.window.showInputBox({
                    title: 'CodeBuddy: Publish Program (1/2)',
                    prompt: 'Enter a clear title for your public program',
                    value: defaultTitle,
                    validateInput: (value) => {
                        if (!value || !value.trim()) {
                            return 'Title cannot be empty.';
                        }
                        if (value.trim().length > 120) {
                            return 'Title must be at most 120 characters.';
                        }
                        return null;
                    }
                });

                if (titleInput === undefined) {
                    return;
                }
                title = titleInput.trim();

                const descriptionInput = await vscode.window.showInputBox({
                    title: 'CodeBuddy: Publish Program (2/2)',
                    prompt: 'Optional description (press Enter to skip)',
                    placeHolder: 'Explain what this program does...',
                    validateInput: (value) => {
                        if (value && value.length > 1000) {
                            return 'Description must be at most 1000 characters.';
                        }
                        return null;
                    }
                });

                if (descriptionInput === undefined) {
                    return;
                }
                description = descriptionInput.trim();
            }

            const result = await vscode.window.withProgress(
                {
                    location: vscode.ProgressLocation.Notification,
                    title: `Publishing "${title}" to CodeBuddy...`,
                    cancellable: false
                },
                async () => apiClient.publishProgram({
                    title,
                    description,
                    fileName,
                    language,
                    sourceCode
                })
            );

            const published = result?.program;
            const shareId = published?.shareId;

            if (!shareId) {
                vscode.window.showErrorMessage(
                    'Publish succeeded, but the server returned an unexpected response.'
                );
                return;
            }

            sidebarProvider.refreshAll();

            if (requireC) {
                vscode.window.showInformationMessage(
                    `Successfully uploaded ${fileName}! Share ID: ${shareId}`
                );
            } else {
                vscode.window.showInformationMessage(
                    `Published "${title}" (${language}) to the CodeBuddy public library!`
                );
            }
        } catch (error) {
            if (error && error.status === 401) {
                await authManager.handleUnauthorized();
                vscode.window.showWarningMessage(
                    'Your session expired. Please sign in with GitHub and try again.'
                );
                return;
            }
            vscode.window.showErrorMessage(error.message);
        }
    }

    const subscriptions = [
        treeView,

        vscode.commands.registerCommand('codebuddy.signIn', async () => {
            await runSignIn();
        }),

        vscode.commands.registerCommand('codebuddy.signOut', async () => {
            if (!authManager.getToken() && !authManager.getUser()) {
                vscode.window.showInformationMessage('You are not currently signed in.');
                return;
            }

            const { serverRevoked } = await authManager.signOut();
            if (serverRevoked) {
                vscode.window.showInformationMessage('Signed out of CodeBuddy and revoked your session.');
            } else {
                vscode.window.showInformationMessage('Signed out locally from CodeBuddy.');
            }
        }),

        vscode.commands.registerCommand('codebuddy.showAccount', async () => {
            const user = authManager.getUser();
            if (!user) {
                const picked = await vscode.window.showQuickPick(
                    [{ label: '$(github) Sign in with GitHub', action: 'signIn' }],
                    { title: 'CodeBuddy Account', placeHolder: 'Not signed in' }
                );
                if (picked && picked.action === 'signIn') {
                    await runSignIn();
                }
                return;
            }

            const picked = await vscode.window.showQuickPick(
                [
                    { label: `$(account) Signed in as @${user.username}`, description: user.displayName, action: 'none' },
                    { label: '$(repo) View My Publications', action: 'mine' },
                    { label: '$(sign-out) Sign Out', action: 'signOut' }
                ],
                { title: 'CodeBuddy Account' }
            );

            if (!picked) {
                return;
            }
            if (picked.action === 'signOut') {
                await vscode.commands.executeCommand('codebuddy.signOut');
            } else if (picked.action === 'mine') {
                await vscode.commands.executeCommand('codebuddy.explorer.focus');
                const mineSection = sidebarProvider.getSectionItem('mine');
                if (mineSection) {
                    try {
                        await treeView.reveal(mineSection, { expand: true, focus: false });
                    } catch {
                        // Ignore if tree view is still initializing
                    }
                }
            }
        }),

        vscode.commands.registerCommand('codebuddy.uploadCProgram', async () => {
            await publishActiveDocument({ requireC: true });
        }),

        vscode.commands.registerCommand('codebuddy.publishProgram', async () => {
            await publishActiveDocument({ requireC: false });
        }),

        vscode.commands.registerCommand('codebuddy.explorePrograms', async () => {
            await vscode.commands.executeCommand('codebuddy.explorer.focus');
            sidebarProvider.refreshAll();
        }),

        vscode.commands.registerCommand('codebuddy.refreshExplorer', () => {
            sidebarProvider.refreshAll();
        }),

        vscode.commands.registerCommand('codebuddy.searchPrograms', async () => {
            const query = await vscode.window.showInputBox({
                title: 'CodeBuddy: Search Public Programs',
                prompt: 'Search by program title or filename (leave empty to clear)',
                value: sidebarProvider.searchQuery,
                placeHolder: 'e.g. sorting, binary search, main.c'
            });

            if (query === undefined) {
                return;
            }

            const trimmed = query.trim();
            sidebarProvider.setSearchQuery(trimmed);
            await vscode.commands.executeCommand('codebuddy.explorer.focus');

            if (!trimmed) {
                vscode.window.showInformationMessage('Search cleared.');
                return;
            }

            const searchSection = sidebarProvider.getSectionItem('search');
            if (searchSection) {
                try {
                    await treeView.reveal(searchSection, { expand: true, focus: false });
                } catch {
                    // Ignore if tree view is still initializing
                }
            }
        }),

        vscode.commands.registerCommand('codebuddy.filterByLanguage', async () => {
            const picked = await vscode.window.showQuickPick(FILTER_LANGUAGES, {
                title: 'CodeBuddy: Filter Programs by Language',
                placeHolder: `Current filter: ${sidebarProvider.selectedLanguage}`
            });

            if (!picked) {
                return;
            }

            sidebarProvider.setLanguageFilter(picked);
            await vscode.commands.executeCommand('codebuddy.explorer.focus');
        }),

        vscode.commands.registerCommand('codebuddy.clearSearch', () => {
            sidebarProvider.clearSearch();
        }),

        vscode.commands.registerCommand('codebuddy.clearLanguageFilter', () => {
            sidebarProvider.clearLanguageFilter();
        }),

        vscode.commands.registerCommand('codebuddy.clearFilters', () => {
            sidebarProvider.clearFilters();
        }),

        vscode.commands.registerCommand('codebuddy.loadMorePrograms', async (section) => {
            if (section === 'search') {
                await sidebarProvider.loadSearchPage(sidebarProvider.searchState.page + 1, { notifyStart: true });
            } else if (section === 'mine') {
                await sidebarProvider.loadMyPublicationsPage(sidebarProvider.mineState.page + 1, { notifyStart: true });
            } else {
                await sidebarProvider.loadExplorePage(sidebarProvider.exploreState.page + 1, { notifyStart: true });
            }
        }),

        vscode.commands.registerCommand('codebuddy.viewProgramDetails', async (programLike) => {
            const detailed = await fetchProgramDetails(programLike);
            if (detailed) {
                await detailsPanel.show(detailed);
            }
        }),

        vscode.commands.registerCommand('codebuddy.downloadProgram', async (programLike) => {
            await downloadAndOpenProgram(programLike);
        }),

        vscode.commands.registerCommand('codebuddy.copyProgramCode', async (programLike) => {
            await copyProgramSource(programLike);
        }),

        vscode.commands.registerCommand('codebuddy.deleteProgram', async (programLike) => {
            await deleteProgramWithConfirmation(programLike);
        })
    ];

    context.subscriptions.push(...subscriptions);

    // Restore and verify any saved JWT asynchronously without blocking activation
    authManager.restoreSession().catch(() => {
        // Handled safely inside restoreSession
    });

    // Expose authManager only for automated tests when invoked via module export
    return { authManager, sidebarProvider };
}

function deactivate() {}

module.exports = {
    activate,
    deactivate
};
