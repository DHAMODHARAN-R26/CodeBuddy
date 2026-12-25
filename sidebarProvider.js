const vscode = require('vscode');

const PAGE_SIZE = 10;

function formatShortDate(isoDate) {
    if (!isoDate) {
        return 'Unknown date';
    }
    const date = new Date(isoDate);
    if (Number.isNaN(date.getTime())) {
        return 'Unknown date';
    }
    return date.toLocaleDateString();
}

/**
 * Build a safe tooltip without interpolating untrusted strings as Markdown.
 * Using appendText prevents phishing links or broken markup from user data.
 */
function buildProgramTooltip(program) {
    const md = new vscode.MarkdownString();
    md.isTrusted = false;

    const title = program.title || program.fileName || 'Untitled Program';
    const publisher = program.publisher?.displayName || program.publisher?.username || 'Anonymous';
    const downloads = typeof program.downloadCount === 'number' ? program.downloadCount : 0;

    md.appendText(title);
    md.appendText('\n');
    if (program.description && program.description.trim()) {
        md.appendText(`\n${program.description.trim()}\n`);
    }
    md.appendText(`\nFile: ${program.fileName || 'unknown'}`);
    md.appendText(`\nLanguage: ${program.language || 'Plain Text'}`);
    md.appendText(`\nPublisher: ${publisher}`);
    md.appendText(`\nPublished: ${formatShortDate(program.createdAt)}`);
    md.appendText(`\nDownloads: ${downloads}`);
    md.appendText('\n\nClick to view details, download, or copy.');
    return md;
}

class SectionItem extends vscode.TreeItem {
    constructor(sectionId, label, description, iconId, collapsibleState, tooltipText = '') {
        super(label, collapsibleState);
        this.id = `codebuddy:section:${sectionId}`;
        this.kind = 'section';
        this.sectionId = sectionId;
        this.description = description || '';
        this.iconPath = new vscode.ThemeIcon(iconId);
        this.contextValue = `section-${sectionId}`;
        if (tooltipText) {
            this.tooltip = tooltipText;
        }
    }
}

class ProgramItem extends vscode.TreeItem {
    constructor(program, sectionId, { isOwned = false } = {}) {
        const title = program.title || program.fileName || 'Untitled Program';
        const publisher = program.publisher?.displayName || program.publisher?.username || 'Anonymous';
        const language = program.language || 'Plain Text';
        const publishedDate = formatShortDate(program.createdAt);

        super(title, vscode.TreeItemCollapsibleState.None);
        this.id = `codebuddy:program:${sectionId}:${program.shareId}`;
        this.kind = 'program';
        this.sectionId = sectionId;
        this.program = program;
        this.description = `${language} · ${publisher} · ${publishedDate}`;
        this.tooltip = buildProgramTooltip(program);
        this.iconPath = new vscode.ThemeIcon('file-code');
        this.contextValue = isOwned ? 'myProgram' : 'program';
        this.accessibilityInformation = {
            label: `${title}, ${language}, published by ${publisher} on ${publishedDate}`
        };
        this.command = {
            command: 'codebuddy.viewProgramDetails',
            title: 'View Program Details',
            arguments: [program]
        };
    }
}

class ActionItem extends vscode.TreeItem {
    constructor(label, iconId, commandId, args = [], description = '', idSuffix = '') {
        super(label, vscode.TreeItemCollapsibleState.None);
        if (idSuffix) {
            this.id = `codebuddy:action:${idSuffix}`;
        }
        this.kind = 'action';
        this.description = description;
        this.iconPath = new vscode.ThemeIcon(iconId);
        this.contextValue = 'action';
        if (commandId) {
            this.command = {
                command: commandId,
                title: label,
                arguments: args
            };
        }
    }
}

class MessageItem extends vscode.TreeItem {
    constructor(label, iconId, description = '', tooltipText = '') {
        super(label, vscode.TreeItemCollapsibleState.None);
        this.kind = 'message';
        this.description = description;
        this.iconPath = new vscode.ThemeIcon(iconId);
        this.contextValue = 'message';
        if (tooltipText) {
            this.tooltip = tooltipText;
        }
    }
}

/**
 * Native VS Code TreeDataProvider powering the CodeBuddy Explorer sidebar.
 */
class CodeBuddySidebarProvider {
    constructor(apiClient, { onUnauthorized } = {}) {
        this.apiClient = apiClient;
        this.onUnauthorized = onUnauthorized;
        this._onDidChangeTreeData = new vscode.EventEmitter();
        this.onDidChangeTreeData = this._onDidChangeTreeData.event;

        this.selectedLanguage = 'All Languages';
        this.searchQuery = '';
        this.currentUser = null;

        this.exploreState = this._emptyPagedState();
        this.recentState = this._emptySimpleState();
        this.searchState = this._emptyPagedState();
        this.mineState = this._emptyPagedState();

        this.sectionItems = new Map();
    }

    _emptyPagedState() {
        return {
            items: [],
            page: 0,
            total: 0,
            hasMore: false,
            loaded: false,
            loading: false,
            error: null
        };
    }

    _emptySimpleState() {
        return {
            items: [],
            loaded: false,
            loading: false,
            error: null
        };
    }

    fireChange(element) {
        this._onDidChangeTreeData.fire(element);
    }

    getSectionItem(sectionId) {
        return this.sectionItems.get(sectionId) || null;
    }

    setAuthUser(user) {
        this.currentUser = user || null;
        this.mineState = this._emptyPagedState();
        this.fireChange(undefined);
    }

    refreshAll() {
        this.exploreState = this._emptyPagedState();
        this.recentState = this._emptySimpleState();
        if (this.searchQuery) {
            this.searchState = this._emptyPagedState();
        }
        if (this.currentUser) {
            this.mineState = this._emptyPagedState();
        }
        this.fireChange(undefined);
    }

    refreshMyPublications() {
        this.mineState = this._emptyPagedState();
        this.fireChange(undefined);
    }

    setLanguageFilter(language) {
        this.selectedLanguage = language || 'All Languages';
        this.exploreState = this._emptyPagedState();
        if (this.searchQuery) {
            this.searchState = this._emptyPagedState();
        }
        this.fireChange(undefined);
    }

    clearLanguageFilter() {
        this.selectedLanguage = 'All Languages';
        this.exploreState = this._emptyPagedState();
        if (this.searchQuery) {
            this.searchState = this._emptyPagedState();
        }
        this.fireChange(undefined);
    }

    setSearchQuery(query) {
        this.searchQuery = (query || '').trim();
        this.searchState = this._emptyPagedState();
        this.fireChange(undefined);
    }

    clearSearch() {
        this.searchQuery = '';
        this.searchState = this._emptyPagedState();
        this.fireChange(undefined);
    }

    clearFilters() {
        this.selectedLanguage = 'All Languages';
        this.searchQuery = '';
        this.refreshAll();
    }

    updateProgramStats(updatedProgram) {
        if (!updatedProgram || !updatedProgram.shareId) {
            return;
        }
        const applyUpdate = (list) => {
            const idx = list.findIndex((p) => p.shareId === updatedProgram.shareId);
            if (idx !== -1) {
                list[idx] = {
                    ...list[idx],
                    downloadCount: typeof updatedProgram.downloadCount === 'number'
                        ? updatedProgram.downloadCount
                        : list[idx].downloadCount,
                    title: updatedProgram.title || list[idx].title,
                    description: updatedProgram.description ?? list[idx].description
                };
            }
        };
        applyUpdate(this.exploreState.items);
        applyUpdate(this.recentState.items);
        applyUpdate(this.searchState.items);
        applyUpdate(this.mineState.items);
        this.fireChange(undefined);
    }

    async loadExplorePage(page = 1, { notifyStart = false } = {}) {
        if (this.exploreState.loading) {
            return;
        }
        this.exploreState.loading = true;
        this.exploreState.error = null;
        if (notifyStart) {
            this.fireChange(undefined);
        }

        try {
            const data = await this.apiClient.listPrograms({
                page,
                limit: PAGE_SIZE,
                language: this.selectedLanguage
            });
            const incoming = Array.isArray(data.programs) ? data.programs : [];
            const pagination = data.pagination || {};

            this.exploreState.items = page === 1
                ? incoming
                : [...this.exploreState.items, ...incoming];
            this.exploreState.page = pagination.page || page;
            this.exploreState.total = typeof pagination.total === 'number'
                ? pagination.total
                : this.exploreState.items.length;
            this.exploreState.hasMore = Boolean(pagination.hasMore);
            this.exploreState.loaded = true;
        } catch (error) {
            this.exploreState.error = error.message;
            this.exploreState.loaded = true;
        } finally {
            this.exploreState.loading = false;
            this.fireChange(undefined);
        }
    }

    async loadRecent({ notifyStart = false } = {}) {
        if (this.recentState.loading) {
            return;
        }
        this.recentState.loading = true;
        this.recentState.error = null;
        if (notifyStart) {
            this.fireChange(undefined);
        }

        try {
            const data = await this.apiClient.listPrograms({ page: 1, limit: PAGE_SIZE });
            this.recentState.items = Array.isArray(data.programs) ? data.programs : [];
            this.recentState.loaded = true;
        } catch (error) {
            this.recentState.error = error.message;
            this.recentState.loaded = true;
        } finally {
            this.recentState.loading = false;
            this.fireChange(undefined);
        }
    }

    async loadSearchPage(page = 1, { notifyStart = false } = {}) {
        if (!this.searchQuery || this.searchState.loading) {
            return;
        }
        this.searchState.loading = true;
        this.searchState.error = null;
        if (notifyStart) {
            this.fireChange(undefined);
        }

        try {
            const data = await this.apiClient.searchPrograms({
                query: this.searchQuery,
                page,
                limit: PAGE_SIZE,
                language: this.selectedLanguage
            });
            const incoming = Array.isArray(data.programs) ? data.programs : [];
            const pagination = data.pagination || {};

            this.searchState.items = page === 1
                ? incoming
                : [...this.searchState.items, ...incoming];
            this.searchState.page = pagination.page || page;
            this.searchState.total = typeof pagination.total === 'number'
                ? pagination.total
                : this.searchState.items.length;
            this.searchState.hasMore = Boolean(pagination.hasMore);
            this.searchState.loaded = true;
        } catch (error) {
            this.searchState.error = error.message;
            this.searchState.loaded = true;
        } finally {
            this.searchState.loading = false;
            this.fireChange(undefined);
        }
    }

    async loadMyPublicationsPage(page = 1, { notifyStart = false } = {}) {
        if (!this.currentUser || this.mineState.loading) {
            return;
        }
        this.mineState.loading = true;
        this.mineState.error = null;
        if (notifyStart) {
            this.fireChange(undefined);
        }

        try {
            const data = await this.apiClient.listMyPrograms({ page, limit: PAGE_SIZE });
            const incoming = Array.isArray(data.programs) ? data.programs : [];
            const pagination = data.pagination || {};

            this.mineState.items = page === 1
                ? incoming
                : [...this.mineState.items, ...incoming];
            this.mineState.page = pagination.page || page;
            this.mineState.total = typeof pagination.total === 'number'
                ? pagination.total
                : this.mineState.items.length;
            this.mineState.hasMore = Boolean(pagination.hasMore);
            this.mineState.loaded = true;
        } catch (error) {
            if (error && error.status === 401 && typeof this.onUnauthorized === 'function') {
                await this.onUnauthorized();
                return;
            }
            this.mineState.error = error.message;
            this.mineState.loaded = true;
        } finally {
            this.mineState.loading = false;
            this.fireChange(undefined);
        }
    }

    getParent(element) {
        if (!element || element.kind === 'section') {
            return undefined;
        }
        if (element.sectionId) {
            return this.sectionItems.get(element.sectionId);
        }
        return undefined;
    }

    getTreeItem(element) {
        return element;
    }

    async getChildren(element) {
        if (!element) {
            const filterTag = this.selectedLanguage !== 'All Languages'
                ? this.selectedLanguage
                : '';
            const searchTag = this.searchQuery ? `"${this.searchQuery}"` : '';

            const exploreDescription = filterTag
                ? (this.exploreState.loaded && !this.exploreState.error
                    ? `${filterTag} (${this.exploreState.total})`
                    : filterTag)
                : (this.exploreState.loaded && !this.exploreState.error
                    ? `${this.exploreState.total}`
                    : '');

            const mineDescription = this.currentUser
                ? `@${this.currentUser.username}`
                : 'Sign in';

            const sections = [
                new SectionItem(
                    'explore',
                    'Explore Programs',
                    exploreDescription,
                    'globe',
                    vscode.TreeItemCollapsibleState.Expanded,
                    'Browse publicly published programs from the CodeBuddy community'
                ),
                new SectionItem(
                    'search',
                    'Search Programs',
                    searchTag,
                    'search',
                    this.searchQuery
                        ? vscode.TreeItemCollapsibleState.Expanded
                        : vscode.TreeItemCollapsibleState.Collapsed,
                    'Search public programs by title or filename'
                ),
                new SectionItem(
                    'recent',
                    'Recently Published',
                    this.recentState.loaded && !this.recentState.error ? `${this.recentState.items.length}` : '',
                    'history',
                    vscode.TreeItemCollapsibleState.Collapsed,
                    'View the most recently published programs'
                ),
                new SectionItem(
                    'mine',
                    'My Publications',
                    mineDescription,
                    this.currentUser ? 'account' : 'sign-in',
                    vscode.TreeItemCollapsibleState.Collapsed,
                    this.currentUser
                        ? `Signed in as @${this.currentUser.username}. View or delete your published programs.`
                        : 'Sign in with GitHub to view and manage your published programs.'
                )
            ];

            this.sectionItems.clear();
            for (const section of sections) {
                this.sectionItems.set(section.sectionId, section);
            }

            return sections;
        }

        if (element.kind === 'section') {
            if (element.sectionId === 'explore') {
                return this.getExploreChildren();
            }
            if (element.sectionId === 'search') {
                return this.getSearchChildren();
            }
            if (element.sectionId === 'recent') {
                return this.getRecentChildren();
            }
            if (element.sectionId === 'mine') {
                return this.getMineChildren();
            }
        }

        return [];
    }

    getExploreChildren() {
        const items = [];

        if (this.selectedLanguage !== 'All Languages') {
            items.push(
                new ActionItem(
                    `Filtered by: ${this.selectedLanguage}`,
                    'filter-filled',
                    'codebuddy.filterByLanguage',
                    [],
                    'Change',
                    'explore-filter'
                )
            );
            items.push(
                new ActionItem(
                    'Clear Language Filter',
                    'clear-all',
                    'codebuddy.clearLanguageFilter',
                    [],
                    '',
                    'explore-clear-filter'
                )
            );
        }

        if (!this.exploreState.loaded && !this.exploreState.loading) {
            this.loadExplorePage(1, { notifyStart: false });
            items.push(new MessageItem('Loading public programs…', 'loading~spin'));
            return items;
        }

        if (this.exploreState.loading && this.exploreState.items.length === 0) {
            items.push(new MessageItem('Loading public programs…', 'loading~spin'));
            return items;
        }

        if (this.exploreState.error && this.exploreState.items.length === 0) {
            items.push(
                new MessageItem(
                    'Failed to load programs',
                    'error',
                    this.exploreState.error,
                    this.exploreState.error
                )
            );
            items.push(new ActionItem('Retry', 'refresh', 'codebuddy.refreshExplorer', [], '', 'explore-retry'));
            return items;
        }

        if (this.exploreState.items.length === 0) {
            const emptyLabel = this.selectedLanguage !== 'All Languages'
                ? `No ${this.selectedLanguage} programs found`
                : 'No published programs found';
            items.push(new MessageItem(emptyLabel, 'info'));
            items.push(new ActionItem('Publish a Program', 'cloud-upload', 'codebuddy.publishProgram', [], '', 'explore-publish'));
            return items;
        }

        for (const program of this.exploreState.items) {
            items.push(new ProgramItem(program, 'explore'));
        }

        if (this.exploreState.hasMore) {
            items.push(
                new ActionItem(
                    this.exploreState.loading ? 'Loading more…' : 'Load More Programs…',
                    this.exploreState.loading ? 'loading~spin' : 'ellipsis',
                    'codebuddy.loadMorePrograms',
                    ['explore'],
                    `${this.exploreState.items.length}/${this.exploreState.total}`,
                    'explore-load-more'
                )
            );
        }

        return items;
    }

    getSearchChildren() {
        const items = [
            new ActionItem(
                this.searchQuery ? `Search: "${this.searchQuery}"` : 'Search by Title or Filename…',
                'search',
                'codebuddy.searchPrograms',
                [],
                '',
                'search-prompt'
            )
        ];

        if (!this.searchQuery) {
            items.push(new MessageItem('Enter a query to search the public library', 'info'));
            return items;
        }

        if (!this.searchState.loaded && !this.searchState.loading) {
            this.loadSearchPage(1, { notifyStart: false });
            items.push(new MessageItem('Searching…', 'loading~spin'));
            return items;
        }

        if (this.searchState.loading && this.searchState.items.length === 0) {
            items.push(new MessageItem('Searching…', 'loading~spin'));
            return items;
        }

        if (this.searchState.error) {
            items.push(
                new MessageItem(
                    'Search failed',
                    'error',
                    this.searchState.error,
                    this.searchState.error
                )
            );
            items.push(new ActionItem('Retry Search', 'refresh', 'codebuddy.searchPrograms', [], '', 'search-retry'));
            return items;
        }

        if (this.searchState.items.length === 0) {
            const filterNote = this.selectedLanguage !== 'All Languages'
                ? ` in ${this.selectedLanguage}`
                : '';
            items.push(new MessageItem(`No matches for "${this.searchQuery}"${filterNote}`, 'info'));
            items.push(new ActionItem('Clear Search', 'clear-all', 'codebuddy.clearSearch', [], '', 'search-clear-empty'));
            return items;
        }

        for (const program of this.searchState.items) {
            items.push(new ProgramItem(program, 'search'));
        }

        if (this.searchState.hasMore) {
            items.push(
                new ActionItem(
                    this.searchState.loading ? 'Loading more…' : 'Load More Results…',
                    this.searchState.loading ? 'loading~spin' : 'ellipsis',
                    'codebuddy.loadMorePrograms',
                    ['search'],
                    `${this.searchState.items.length}/${this.searchState.total}`,
                    'search-load-more'
                )
            );
        }

        items.push(new ActionItem('Clear Search', 'clear-all', 'codebuddy.clearSearch', [], '', 'search-clear'));
        return items;
    }

    getRecentChildren() {
        if (!this.recentState.loaded && !this.recentState.loading) {
            this.loadRecent({ notifyStart: false });
            return [new MessageItem('Loading recent programs…', 'loading~spin')];
        }

        if (this.recentState.loading) {
            return [new MessageItem('Loading recent programs…', 'loading~spin')];
        }

        if (this.recentState.error) {
            return [
                new MessageItem(
                    'Failed to load recent programs',
                    'error',
                    this.recentState.error,
                    this.recentState.error
                ),
                new ActionItem('Retry', 'refresh', 'codebuddy.refreshExplorer', [], '', 'recent-retry')
            ];
        }

        if (this.recentState.items.length === 0) {
            return [new MessageItem('No programs published yet', 'info')];
        }

        return this.recentState.items.map((program) => new ProgramItem(program, 'recent'));
    }

    getMineChildren() {
        if (!this.currentUser) {
            return [
                new ActionItem(
                    'Sign in with GitHub',
                    'github',
                    'codebuddy.signIn',
                    [],
                    '',
                    'mine-signin'
                )
            ];
        }

        const items = [];

        if (!this.mineState.loaded && !this.mineState.loading) {
            this.loadMyPublicationsPage(1, { notifyStart: false });
            items.push(new MessageItem('Loading your publications…', 'loading~spin'));
            return items;
        }

        if (this.mineState.loading && this.mineState.items.length === 0) {
            items.push(new MessageItem('Loading your publications…', 'loading~spin'));
            return items;
        }

        if (this.mineState.error && this.mineState.items.length === 0) {
            items.push(
                new MessageItem(
                    'Failed to load your publications',
                    'error',
                    this.mineState.error,
                    this.mineState.error
                )
            );
            items.push(new ActionItem('Retry', 'refresh', 'codebuddy.refreshExplorer', [], '', 'mine-retry'));
            return items;
        }

        if (this.mineState.items.length === 0) {
            items.push(new MessageItem('You have not published any programs yet', 'info'));
        } else {
            for (const program of this.mineState.items) {
                items.push(new ProgramItem(program, 'mine', { isOwned: true }));
            }

            if (this.mineState.hasMore) {
                items.push(
                    new ActionItem(
                        this.mineState.loading ? 'Loading more…' : 'Load More Publications…',
                        this.mineState.loading ? 'loading~spin' : 'ellipsis',
                        'codebuddy.loadMorePrograms',
                        ['mine'],
                        `${this.mineState.items.length}/${this.mineState.total}`,
                        'mine-load-more'
                    )
                );
            }
        }

        items.push(new ActionItem('Publish a Program', 'cloud-upload', 'codebuddy.publishProgram', [], '', 'mine-publish'));
        items.push(new ActionItem(`Account: @${this.currentUser.username}`, 'account', 'codebuddy.showAccount', [], '', 'mine-account'));
        items.push(new ActionItem('Sign Out', 'sign-out', 'codebuddy.signOut', [], '', 'mine-signout'));

        return items;
    }
}

module.exports = {
    CodeBuddySidebarProvider,
    buildProgramTooltip
};
