let wordlist = [];
let filteredWordlist = [];
let currentFileName = 'wordlist.dict';
let hasChanges = false;
let changeCount = 0;
let sortDirection = { word: 1, score: -1 };
let currentSort = "word";  // "word", "score", or "random"
let sortBeforeRandom = "word";
let currentPage = 1;
let itemsPerPage = 100;
let isSearchActive = false;
let searchDebounceTimer = null;
let isGitHubMode = false;

const SEARCH_DEBOUNCE_MS = 300;

const wordCollator = new Intl.Collator();

const AUTH_CHECK_FAILED_MESSAGE = "Couldn't check your GitHub login. Check your connection and try again.";

// Error codes sent back by /api/auth/callback
const LOGIN_ERRORS = {
    invalid_state: 'GitHub login expired or was interrupted. Please try again.',
    oauth_failed: 'GitHub login failed. Please try again.',
    invalid_callback: 'GitHub login was cancelled or did not complete. Please try again.'
};

const fileInput = document.createElement('input');
fileInput.type = 'file';
fileInput.accept = '.dict, .txt';
fileInput.style.display = 'none';
document.body.appendChild(fileInput);

const elements = {
    loadBtn: document.getElementById('loadBtn'),
    saveBtn: document.getElementById('saveBtn'),
    searchBox: document.getElementById('searchBox'),
    newWord: document.getElementById('newWord'),
    newScore: document.getElementById('newScore'),
    addBtn: document.getElementById('addBtn'),
    tableContainer: document.getElementById('tableContainer'),
    wordTableBody: document.getElementById('wordTableBody'),
    wordCount: document.getElementById('wordCount'),
    fileName: document.getElementById('fileName'),
    pagination: document.getElementById('pagination'),
    paginationInfo: document.getElementById('paginationInfo'),
    pageInput: document.getElementById('pageInput'),
    totalPagesSpan: document.getElementById('totalPages'),
    firstPageBtn: document.getElementById('firstPageBtn'),
    prevPageBtn: document.getElementById('prevPageBtn'),
    nextPageBtn: document.getElementById('nextPageBtn'),
    lastPageBtn: document.getElementById('lastPageBtn'),
    itemsPerPageSelect: document.getElementById('itemsPerPage'),
    minLength: document.getElementById('minLength'),
    maxLength: document.getElementById('maxLength'),
    minScore: document.getElementById('minScore'),
    maxScore: document.getElementById('maxScore'),
    clearFiltersBtn: document.getElementById('clearFiltersBtn'),
    settingsPanel: document.getElementById('settingsPanel'),
    githubRepoOwner: document.getElementById('githubRepoOwner'),
    githubRepoName: document.getElementById('githubRepoName'),
    githubBranch: document.getElementById('githubBranch'),
    githubFilePath: document.getElementById('githubFilePath'),
    settingsStatus: document.getElementById('settingsStatus'),
    modeToggle: document.getElementById('modeToggle'),
    githubSettingsBtn: document.getElementById('githubSettingsBtn'),
    githubLoginBtn: document.getElementById('githubLoginBtn'),
    githubLogoutBtn: document.getElementById('githubLogoutBtn'),
    loginInfo: document.getElementById('loginInfo'),
    loggedInInfo: document.getElementById('loggedInInfo'),
    saveSettingsBtn: document.getElementById('saveSettingsBtn'),
    filterToggleBtn: document.getElementById('filterToggleBtn'),
    shuffleBtn: document.getElementById('shuffleBtn'),
    addToggleBtn: document.getElementById('addToggleBtn'),
    duplicateModal: document.getElementById('duplicateModal'),
    duplicateMessage: document.getElementById('duplicateMessage'),
    updateScoreBtn: document.getElementById('updateScoreBtn'),
    cancelDuplicateBtn: document.getElementById('cancelDuplicateBtn'),
    notificationModal: document.getElementById('notificationModal'),
    notificationMessage: document.getElementById('notificationMessage'),
    closeNotificationBtn: document.getElementById('closeNotificationBtn'),
    confirmModal: document.getElementById('confirmModal'),
    confirmTitle: document.getElementById('confirmTitle'),
    confirmMessage: document.getElementById('confirmMessage'),
    confirmYesBtn: document.getElementById('confirmYesBtn'),
    confirmNoBtn: document.getElementById('confirmNoBtn'),
    inputModal: document.getElementById('inputModal'),
    inputTitle: document.getElementById('inputTitle'),
    inputMessage: document.getElementById('inputMessage'),
    inputField: document.getElementById('inputField'),
    inputError: document.getElementById('inputError'),
    inputOkBtn: document.getElementById('inputOkBtn'),
    inputCancelBtn: document.getElementById('inputCancelBtn'),
    filterPanel: document.getElementById('filterPanel'),
    addWordPanel: document.getElementById('addWordPanel')
};

function toggleMode() {
    isGitHubMode = elements.modeToggle.checked;

    if (isGitHubMode) {
        elements.githubSettingsBtn.style.display = 'inline-block';
        elements.settingsPanel.style.display = 'block';
        elements.loadBtn.classList.remove('btn-local');
        elements.loadBtn.classList.add('btn-github');
        elements.saveBtn.classList.remove('btn-local');
        elements.saveBtn.classList.add('btn-github');
    } else {
        elements.githubSettingsBtn.style.display = 'none';
        elements.settingsPanel.style.display = 'none';
        elements.settingsStatus.style.display = 'none';
        elements.loadBtn.classList.remove('btn-github');
        elements.loadBtn.classList.add('btn-local');
        elements.saveBtn.classList.remove('btn-github');
        elements.saveBtn.classList.add('btn-local');
    }
}

function toggleSettings() {
    const panel = elements.settingsPanel;
    if (panel.style.display === 'none') {
        panel.style.display = 'block';
    } else {
        panel.style.display = 'none';
    }
}

function toggleFilterPanel() {
    const filterPanel = elements.filterPanel;
    const addWordPanel = elements.addWordPanel;

    if (filterPanel.style.display === 'none') {
        filterPanel.style.display = 'flex';
        addWordPanel.style.display = 'none';
    } else {
        filterPanel.style.display = 'none';
    }
}

function toggleAddWordPanel() {
    const filterPanel = elements.filterPanel;
    const addWordPanel = elements.addWordPanel;

    if (addWordPanel.style.display === 'none') {
        addWordPanel.style.display = 'flex';
        filterPanel.style.display = 'none';
    } else {
        addWordPanel.style.display = 'none';
    }
}

// Lines are "word;score", optionally followed by ";note". The note is kept
// exactly as written so saving doesn't lose it.
function parseWordlist(content) {
    return content.trim().split('\n').map(line => {
        const [word, score, ...rest] = line.replace(/\r$/, '').split(';');
        const item = { word: word.trim(), score: parseInt(score) || 0 };
        if (rest.length > 0) item.note = rest.join(';');
        return item;
    }).filter(item => item.word);
}

function serializeWordlist(words) {
    return words
        .map(({ word, score, note }) => note === undefined ? `${word};${score}` : `${word};${score};${note}`)
        .join('\n');
}

function initializeWordlist(words, fileName, source, listId) {
    wordlist = words;
    if (currentSort === 'random') shuffleWords();
    loadSeenWords(listId);
    hasChanges = false;
    elements.saveBtn.disabled = true;  // Explicitly disable on fresh load
    currentFileName = fileName;
    elements.fileName.textContent = `${fileName} ${source}`;
    enableControls();
    applyFilter(true);
    updateStats();
}

function loadFile() {
    if (hasChanges) {
        showConfirm(
            'Unsaved Changes',
            'Loading a wordlist will discard your unsaved changes. Continue?',
            startLoad
        );
    } else {
        startLoad();
    }
}

function startLoad() {
    if (isGitHubMode) {
        loadFromGitHub();
    } else {
        fileInput.value = '';  // Allow picking the same file again
        fileInput.click();
    }
}

fileInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    try {
        const content = decodeText(new Uint8Array(await file.arrayBuffer()));

        const words = parseWordlist(content);

        initializeWordlist(words, file.name, '(local file)', `local:${file.name}`);
    } catch (error) {
        showNotification('Error loading file: ' + error.message);
    }
});

function saveFile() {
    if (isGitHubMode) {
        pushToGitHub();
    } else {
        const content = serializeWordlist(wordlist);

        const blob = new Blob([content], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = currentFileName.split('/').pop();
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        hasChanges = false;
        elements.saveBtn.disabled = true;
        showNotification('File downloaded! Replace your original wordlist file with the downloaded file.');
        saveSeenWords();
    }
}

function enableControls() {
    elements.searchBox.disabled = false;
    elements.filterToggleBtn.disabled = false;
    elements.addToggleBtn.disabled = false;
    elements.shuffleBtn.disabled = false;
    cardEls.toggleBtn.disabled = false;
}

function clearFilters() {
    elements.searchBox.value = '';
    elements.minLength.value = '';
    elements.maxLength.value = '';
    elements.minScore.value = '';
    elements.maxScore.value = '';
    applyFilter(true);
}

function showDuplicateConfirmation(word, currentScore, newScore, existingIndex) {
    elements.duplicateMessage.innerHTML = `
        The word <strong>"${word}"</strong> already exists.<br>
        Current score: <strong>${currentScore}</strong><br>
        New score: <strong>${newScore}</strong><br><br>
        Do you want to update the score?
    `;

    elements.duplicateModal.style.display = 'flex';

    // Store the data for the update action
    elements.updateScoreBtn.onclick = () => {
        wordlist[existingIndex].score = newScore;
        elements.duplicateModal.style.display = 'none';

        // Clear inputs
        elements.newWord.value = '';
        elements.newScore.value = '50';

        // Update UI
        markChanged();
        applyFilter(false);
        updateStats();
        sortTable(currentSort, false);
    };

    elements.cancelDuplicateBtn.onclick = () => {
        elements.duplicateModal.style.display = 'none';
    };
}

function showNotification(message) {
    elements.notificationMessage.textContent = message;
    elements.notificationModal.style.display = 'flex';

    elements.closeNotificationBtn.onclick = () => {
        elements.notificationModal.style.display = 'none';
    };
}

function showConfirm(title, message, onConfirm, onCancel) {
    elements.confirmTitle.textContent = title;
    elements.confirmMessage.textContent = message;
    elements.confirmModal.style.display = 'flex';

    elements.confirmYesBtn.onclick = () => {
        elements.confirmModal.style.display = 'none';
        if (onConfirm) onConfirm();
    };

    elements.confirmNoBtn.onclick = () => {
        elements.confirmModal.style.display = 'none';
        if (onCancel) onCancel();
    };
}

function showInput(title, message, defaultValue, emptyMessage, onSubmit, onCancel) {
    elements.inputTitle.textContent = title;
    elements.inputMessage.textContent = message;
    elements.inputField.value = defaultValue || '';
    elements.inputError.textContent = '';
    elements.inputModal.style.display = 'flex';

    // Focus the input field
    setTimeout(() => elements.inputField.focus(), 100);

    const handleSubmit = () => {
        const value = elements.inputField.value.trim();
        if (!value) {
            elements.inputError.textContent = emptyMessage;
            elements.inputField.focus();
            return;
        }
        elements.inputModal.style.display = 'none';
        if (onSubmit) onSubmit(value);
    };

    elements.inputOkBtn.onclick = handleSubmit;

    elements.inputField.onkeypress = (e) => {
        if (e.key === 'Enter') {
            handleSubmit();
        }
    };

    elements.inputCancelBtn.onclick = () => {
        elements.inputModal.style.display = 'none';
        if (onCancel) onCancel();
    };
}

function markChanged() {
    hasChanges = true;
    changeCount++;
    // Only enable save button if a wordlist is loaded
    elements.saveBtn.disabled = wordlist.length === 0;
}

function addWord() {
    const word = elements.newWord.value.trim();
    const score = parseInt(elements.newScore.value) || 50;

    if (!word) {
        showNotification('Please enter a word');
        return;
    }

    const existingIndex = wordlist.findIndex(item => item.word.toUpperCase() === word.toUpperCase());

    if (existingIndex !== -1) {
        const currentScore = wordlist[existingIndex].score;

        if (currentScore === score) {
            showNotification(`The word "${word}" already exists with score ${score}.`);
        } else {
            // option to update with new score or cancel
            showDuplicateConfirmation(word, currentScore, score, existingIndex);
        }
        return;
    }

    wordlist.push({ word, score, random: Math.random() });
    wordlist.sort((a, b) => a.word.localeCompare(b.word));

    elements.newWord.value = '';
    elements.newScore.value = '50';

    markChanged();
    applyFilter(false);
    updateStats();
    sortTable(currentSort, false);
}

function deleteWord(word) {
    showConfirm(
        'Delete Word',
        `Are you sure you want to delete "${word}"?`,
        () => {
            const index = wordlist.findIndex(item => item.word === word);
            if (index !== -1) {
                wordlist.splice(index, 1);
                resetDeck();
                markChanged();
                applyFilter(false);
                updateStats();
                sortTable(currentSort, false);
            }
        }
    );
}

function updateScore(word, newScore) {
    const item = wordlist.find(item => item.word === word);
    if (item) {
        item.score = parseInt(newScore) || 0;
        markChanged();
    }
}

function applyFilter(resetPage) {
    const searchTerm = elements.searchBox.value.toUpperCase();
    const minLen = parseInt(elements.minLength.value) || 0;
    const maxLen = parseInt(elements.maxLength.value) || Infinity;
    const minScr = parseInt(elements.minScore.value) || 0;
    const maxScr = parseInt(elements.maxScore.value) || Infinity;

    isSearchActive = searchTerm.length > 0 || minLen > 0 || maxLen < Infinity ||
                     minScr > 0 || maxScr < Infinity;

    filteredWordlist = wordlist.filter(item => {
        const matchesSearch = item.word.toUpperCase().includes(searchTerm);
        const matchesLength = item.word.length >= minLen && item.word.length <= maxLen;
        const matchesScore = item.score >= minScr && item.score <= maxScr;

        return matchesSearch && matchesLength && matchesScore;
    });

    orderFilteredWords();

    if (resetPage) {
        currentPage = 1;
        resetDeck();
    } else {
        const totalPages = Math.ceil(filteredWordlist.length / itemsPerPage);
        currentPage = Math.max(1, Math.min(currentPage, totalPages));
    }

    renderTable();
    updatePagination();
}

function debouncedSearch() {
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = setTimeout(() => {
        applyFilter(true);
    }, SEARCH_DEBOUNCE_MS);
}

function sortTable(column, change) {
    if (change && column === currentSort) {
        sortDirection[column] *= -1;
    }
    currentSort = column;
    elements.shuffleBtn.setAttribute('aria-pressed', column === 'random');

    orderFilteredWords();
    if (change) resetDeck();

    renderTable();
    updatePagination();
}

function orderFilteredWords() {
    const direction = sortDirection[currentSort];
    if (currentSort === 'word') {
        filteredWordlist.sort((a, b) => wordCollator.compare(a.word, b.word) * direction);
    } else if (currentSort === 'score') {
        filteredWordlist.sort((a, b) => (a.score - b.score) * direction);
    } else {
        filteredWordlist.sort((a, b) => a.random - b.random);
    }
}

// Each word keeps its random position until the next shuffle, so filtering
// or editing doesn't change the order
function shuffleWords() {
    wordlist.forEach(item => { item.random = Math.random(); });
}

function toggleRandom() {
    if (currentSort === 'random') {
        currentSort = sortBeforeRandom;
        elements.shuffleBtn.setAttribute('aria-pressed', false);
    } else {
        sortBeforeRandom = currentSort;
        currentSort = 'random';
        elements.shuffleBtn.setAttribute('aria-pressed', true);
        shuffleWords();
    }
    applyFilter(true);
}

function renderTable() {
    if (filteredWordlist.length === 0) {
        elements.wordTableBody.innerHTML = `
            <tr>
                <td colspan="3" class="no-results">No words found</td>
            </tr>
        `;
        return;
    }

    const startIndex = (currentPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    const itemsToRender = filteredWordlist.slice(startIndex, endIndex);

    elements.wordTableBody.innerHTML = itemsToRender.map(item => `
        <tr>
            <td class="word-cell">${item.word} <span class="word-length">(${item.word.length})</span></td>
            <td>
                <input
                    type="number"
                    class="score-input"
                    value="${item.score}"
                    min="0"
                    max="100"
                    data-word="${item.word}"
                >
            </td>
            <td class="actions">
                <button class="btn btn-danger" data-delete="${item.word}">Delete</button>
            </td>
        </tr>
    `).join('');

    attachEventListeners();
}

function attachEventListeners() {
    document.querySelectorAll('.score-input').forEach(input => {
        input.addEventListener('change', (e) => {
            updateScore(e.target.dataset.word, e.target.value);
        });
    });

    document.querySelectorAll('[data-delete]').forEach(btn => {
        btn.addEventListener('click', (e) => {
            deleteWord(e.target.dataset.delete);
        });
    });
}

function updateStats() {
    elements.wordCount.textContent = `${wordlist.length} words`;
}

function showStatus(message, isError = false) {
    elements.settingsStatus.textContent = message;
    elements.settingsStatus.className = 'settings-status ' + (isError ? 'error' : 'success');
    elements.settingsStatus.style.display = 'block';
}

async function saveSettings() {
    const repoOwner = elements.githubRepoOwner.value.trim();
    const repoName = elements.githubRepoName.value.trim();
    const filePath = elements.githubFilePath.value.trim();
    const branch = elements.githubBranch.value.trim() || 'main';

    if (!repoOwner || !repoName) {
        showStatus('Please enter repository owner and name', true);
        return;
    }

    setStoredRepoOwner(repoOwner);
    setStoredRepoName(repoName);
    setStoredFilePath(filePath);
    setStoredBranch(branch);
    showStatus('Settings saved successfully!');
}

async function handleLogin() {
    window.location.href = '/api/auth/login';
}

async function handleLogout() {
    const success = await logout();
    if (success) {
        updateAuthUI(false);
        showStatus('Logged out successfully');
    } else {
        showStatus('Failed to log out. Please try again.', true);
    }
}

function updateAuthUI(isAuthenticated) {
    if (isAuthenticated) {
        elements.loginInfo.style.display = 'none';
        elements.loggedInInfo.style.display = 'block';
    } else {
        elements.loginInfo.style.display = 'block';
        elements.loggedInInfo.style.display = 'none';
    }
}

// Check login before a GitHub action, showing what went wrong if it can't go ahead
async function requireAuth() {
    const authStatus = await checkAuth();
    if (authStatus === 'ok') {
        updateAuthUI(true);
        return true;
    }

    if (authStatus === 'logged-out') {
        updateAuthUI(false);
        elements.settingsPanel.style.display = 'block';
        showStatus('Please login with GitHub first', true);
    } else {
        showStatus(AUTH_CHECK_FAILED_MESSAGE, true);
    }
    return false;
}

async function loadFromGitHub() {
    if (!await requireAuth()) return;

    const repoOwner = getStoredRepoOwner();
    const repoName = getStoredRepoName();
    const filePath = getStoredFilePath();
    const branch = getStoredBranch();

    if (!repoOwner || !repoName) {
        elements.settingsPanel.style.display = 'block';
        showStatus('Please save your GitHub settings first', true);
        return;
    }

    elements.loadBtn.classList.add('loading');
    elements.loadBtn.disabled = true;

    try {
        const api = new GitHubAPI(repoOwner, repoName, branch);
        const result = await api.loadFromGitHub(filePath);

        const words = parseWordlist(result.content);

        initializeWordlist(words, filePath, '(from GitHub)', `github:${repoOwner}/${repoName}/${branch}:${filePath}`);
        showStatus(`Loaded ${words.length} words from GitHub`);
    } catch (error) {
        showStatus(error.message, true);
    } finally {
        elements.loadBtn.classList.remove('loading');
        elements.loadBtn.disabled = false;
    }
}

async function pushToGitHub() {
    if (!await requireAuth()) return;

    const repoOwner = getStoredRepoOwner();
    const repoName = getStoredRepoName();
    const filePath = getStoredFilePath();
    const branch = getStoredBranch();

    if (!repoOwner || !repoName) {
        elements.settingsPanel.style.display = 'block';
        showStatus('Please save your GitHub settings first', true);
        return;
    }

    showInput(
        'Commit Message',
        'Enter a commit message for this update:',
        'Update wordlist',
        'Please enter a commit message',
        async (commitMessage) => {
            elements.saveBtn.classList.add('loading');
            elements.saveBtn.disabled = true;

            try {
                const content = serializeWordlist(wordlist);
                const savedChangeCount = changeCount;

                const api = new GitHubAPI(repoOwner, repoName, branch);
                await api.saveToGitHub(filePath, content, commitMessage);

                hasChanges = changeCount !== savedChangeCount;  // Keep edits made while pushing
                saveSeenWords();
                showStatus('Successfully pushed to GitHub!');
            } catch (error) {
                showStatus(error.message, true);
            } finally {
                elements.saveBtn.classList.remove('loading');
                elements.saveBtn.disabled = !hasChanges;
            }
        }
    );
}

async function initializeGitHub() {
    const repoOwner = getStoredRepoOwner();
    const repoName = getStoredRepoName();
    const filePath = getStoredFilePath();
    const branch = getStoredBranch();

    if (repoOwner) {
        elements.githubRepoOwner.value = repoOwner;
    }

    if (repoName) {
        elements.githubRepoName.value = repoName;
    }

    if (filePath) {
        elements.githubFilePath.value = filePath;
    }

    if (branch) {
        elements.githubBranch.value = branch;
    }

    // Coming back from a login attempt: return to GitHub mode and show the result
    const params = new URLSearchParams(window.location.search);
    const loginError = params.get('error');
    const loginSucceeded = params.get('login') === 'success';

    if (loginError || loginSucceeded) {
        window.history.replaceState(null, '', window.location.pathname);
        elements.modeToggle.checked = true;
        toggleMode();
    }

    if (loginError) {
        showStatus(Object.hasOwn(LOGIN_ERRORS, loginError) ? LOGIN_ERRORS[loginError] : LOGIN_ERRORS.oauth_failed, true);
    }

    // Check if user is authenticated
    const authStatus = await checkAuth();
    updateAuthUI(authStatus === 'ok');

    if (loginSucceeded) {
        if (authStatus === 'ok') {
            showStatus('Logged in with GitHub');
        } else if (authStatus === 'logged-out') {
            showStatus(LOGIN_ERRORS.oauth_failed, true);
        } else {
            showStatus(AUTH_CHECK_FAILED_MESSAGE, true);
        }
    }
}

function updatePagination() {
    elements.pagination.style.display = isCardView ? 'none' : 'flex';

    const totalPages = Math.ceil(filteredWordlist.length / itemsPerPage);
    const startIndex = (currentPage - 1) * itemsPerPage + 1;
    const endIndex = Math.min(currentPage * itemsPerPage, filteredWordlist.length);

    let infoText = `Showing ${startIndex}-${endIndex} of ${filteredWordlist.length}`;
    if (isSearchActive) {
        infoText += ` matching words (${wordlist.length} total)`;
    } else {
        infoText += ' words';
    }

    elements.paginationInfo.textContent = infoText;
    elements.pageInput.value = currentPage;
    elements.pageInput.max = totalPages;
    elements.totalPagesSpan.textContent = totalPages;

    elements.firstPageBtn.disabled = currentPage === 1;
    elements.prevPageBtn.disabled = currentPage === 1;
    elements.nextPageBtn.disabled = currentPage === totalPages;
    elements.lastPageBtn.disabled = currentPage === totalPages;
}

function goToPage(page) {
    const totalPages = Math.ceil(filteredWordlist.length / itemsPerPage);
    currentPage = Math.max(1, Math.min(page, totalPages));
    renderTable();
    tableContainer.scrollTop = 0;
    updatePagination();
}

function changeItemsPerPage(newItemsPerPage) {
    itemsPerPage = parseInt(newItemsPerPage);
    currentPage = 1;
    renderTable();
    updatePagination();
}

elements.loadBtn.addEventListener('click', loadFile);
elements.saveBtn.addEventListener('click', saveFile);
elements.addBtn.addEventListener('click', addWord);
elements.searchBox.addEventListener('input', debouncedSearch);

elements.minLength.addEventListener('input', debouncedSearch);
elements.maxLength.addEventListener('input', debouncedSearch);
elements.minScore.addEventListener('input', debouncedSearch);
elements.maxScore.addEventListener('input', debouncedSearch);
elements.clearFiltersBtn.addEventListener('click', clearFilters);

elements.modeToggle.addEventListener('change', toggleMode);
elements.githubSettingsBtn.addEventListener('click', toggleSettings);
elements.filterToggleBtn.addEventListener('click', toggleFilterPanel);
elements.shuffleBtn.addEventListener('click', toggleRandom);
elements.addToggleBtn.addEventListener('click', toggleAddWordPanel);

elements.saveSettingsBtn.addEventListener('click', saveSettings);
elements.githubLoginBtn.addEventListener('click', handleLogin);
elements.githubLogoutBtn.addEventListener('click', handleLogout);

elements.newWord.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') addWord();
});

document.querySelectorAll('.sort-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
        sortTable(e.target.dataset.sort, true);
    });
});

elements.firstPageBtn.addEventListener('click', () => goToPage(1));
elements.prevPageBtn.addEventListener('click', () => goToPage(currentPage - 1));
elements.nextPageBtn.addEventListener('click', () => goToPage(currentPage + 1));
elements.lastPageBtn.addEventListener('click', () => {
    const totalPages = Math.ceil(filteredWordlist.length / itemsPerPage);
    goToPage(totalPages);
});
elements.itemsPerPageSelect.addEventListener('change', (e) => {
    changeItemsPerPage(e.target.value);
});

elements.pageInput.addEventListener('change', (e) => {
    const pageNumber = parseInt(e.target.value);
    if (!isNaN(pageNumber)) {
        goToPage(pageNumber);
    }
});

elements.pageInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
        const pageNumber = parseInt(e.target.value);
        if (!isNaN(pageNumber)) {
            goToPage(pageNumber);
        }
    }
});

window.addEventListener('beforeunload', (e) => {
    if (hasChanges) {
        e.preventDefault();
        e.returnValue = '';
    }
});

// Initialize mode to Local on page load
elements.modeToggle.checked = false;
isGitHubMode = false;
elements.githubSettingsBtn.style.display = 'none';
elements.loadBtn.classList.add('btn-local');
elements.saveBtn.classList.add('btn-local');

initializeGitHub();
