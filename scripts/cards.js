// Card view: go through the filtered wordlist one entry at a time and rescore it.

const DEFAULT_PRESETS = [25, 40, 50, 60];

const cardEls = {
    toggleBtn: document.getElementById('cardToggleBtn'),
    view: document.getElementById('cardView'),
    progress: document.getElementById('cardProgress'),
    hideSeen: document.getElementById('hideSeenToggle'),
    card: document.getElementById('card'),
    word: document.getElementById('cardWord'),
    length: document.getElementById('cardLength'),
    note: document.getElementById('cardNote'),
    scoreRow: document.getElementById('cardScoreRow'),
    score: document.getElementById('cardScore'),
    presets: document.getElementById('cardPresets'),
    backBtn: document.getElementById('cardBackBtn'),
    nextBtn: document.getElementById('cardNextBtn'),
    editPresetsBtn: document.getElementById('editPresetsBtn'),
    resetSeenBtn: document.getElementById('resetSeenBtn'),
    presetEditor: document.getElementById('presetEditor'),
    presetInputs: document.querySelectorAll('.preset-input'),
    presetError: document.getElementById('presetError'),
    savePresetsBtn: document.getElementById('savePresetsBtn'),
    defaultPresetsBtn: document.getElementById('defaultPresetsBtn')
};

let isCardView = false;
let deck = null;         // Order is fixed when the deck is built; null means rebuild
let deckIndex = 0;
let deckHistory = [];    // One entry per card passed, for the back button
let shownScore = null;   // Score of the current card when it was first shown
let presets = getStoredPresets();
let seenKey = '';
let seenWords = new Set();
let seenSaveFailed = false;

function getStoredPresets() {
    try {
        const stored = JSON.parse(localStorage.getItem('score_presets'));
        if (Array.isArray(stored) && stored.length === 4 && stored.every(Number.isInteger)) {
            return stored;
        }
    } catch (error) {
        // Fall through to the defaults
    }
    return [...DEFAULT_PRESETS];
}

// Seen words are kept per wordlist, in this browser only
function loadSeenWords(listId) {
    seenKey = `seen_words:${listId}`;
    const stored = localStorage.getItem(seenKey);
    seenWords = new Set(stored ? stored.split('\n') : []);
}

// Waits while there are unsaved scores, so a reload can't lose a score but still
// hide the word. Called again once the wordlist is saved.
function saveSeenWords() {
    if (hasChanges) return;
    try {
        if (seenWords.size > 0) {
            localStorage.setItem(seenKey, [...seenWords].join('\n'));
        } else {
            localStorage.removeItem(seenKey);
        }
    } catch (error) {
        if (!seenSaveFailed) {
            seenSaveFailed = true;
            showNotification("Your browser's storage is full, so seen words won't be remembered after you leave this page.");
        }
    }
}

// Start a new set of cards, now or the next time the card view is opened
function resetDeck() {
    deck = null;
    if (isCardView) {
        buildDeck();
        renderCard();
    }
}

function buildDeck() {
    deck = cardEls.hideSeen.checked
        ? filteredWordlist.filter(item => !seenWords.has(item.word))
        : [...filteredWordlist];
    deckIndex = 0;
    deckHistory = [];
}

function setCardView(show) {
    isCardView = show;
    document.body.classList.toggle('card-mode', show);
    cardEls.toggleBtn.textContent = show ? 'table_rows' : 'style';
    cardEls.toggleBtn.title = show ? 'Table view' : 'Card view';
    cardEls.toggleBtn.setAttribute('aria-label', cardEls.toggleBtn.title);
    cardEls.view.style.display = show ? 'flex' : 'none';
    elements.tableContainer.style.display = show ? 'none' : 'block';

    if (show) {
        elements.pagination.style.display = 'none';
        if (!deck) buildDeck();
        renderCard();
        cardEls.view.scrollIntoView({ block: 'nearest' });
    } else {
        applyFilter(false);  // Pick up scores changed on the cards
    }
}

function renderCard() {
    const item = deck[deckIndex];

    cardEls.backBtn.disabled = deckHistory.length === 0;
    cardEls.nextBtn.disabled = !item;
    cardEls.scoreRow.style.display = item ? 'flex' : 'none';
    cardEls.card.classList.toggle('card-done', !item);

    if (item) {
        shownScore = item.score;
        cardEls.progress.textContent = `${deckIndex + 1} of ${deck.length}`;
        cardEls.word.textContent = item.word;
        cardEls.length.textContent = `${item.word.length} letters`;
        cardEls.note.textContent = item.note || '';
        cardEls.score.value = item.score;
    } else {
        const seenHidden = deck.length === 0 && filteredWordlist.length > 0;
        cardEls.progress.textContent = `${deck.length} of ${deck.length}`;
        cardEls.word.textContent = deck.length > 0 ? 'All done!' : 'No cards';
        cardEls.length.textContent = '';
        cardEls.note.textContent = deck.length > 0
            ? "You've gone through every word in this set."
            : seenHidden
                ? "You've already seen every word that matches your filters."
                : 'No words match your filters.';
    }
    renderPresets();
}

function renderPresets() {
    const item = deck && deck[deckIndex];
    [...cardEls.presets.children].forEach((btn, i) => {
        btn.textContent = presets[i];
        btn.disabled = !item;
        btn.classList.toggle('current', !!item && item.score === presets[i]);
    });
}

function setCardScore(item, score) {
    if (item.score === score) return;
    item.score = score;
    markChanged();
}

// Apply whatever is typed in the score box, ignoring anything that isn't a number
function commitTypedScore() {
    const item = deck && deck[deckIndex];
    if (!item) return;
    const score = parseInt(cardEls.score.value);
    if (score >= 0) setCardScore(item, score);
    cardEls.score.value = item.score;
    renderPresets();
}

function nextCard() {
    const item = deck[deckIndex];
    if (!item) return;

    deckHistory.push({ score: shownScore, wasSeen: seenWords.has(item.word) });
    seenWords.add(item.word);
    saveSeenWords();
    deckIndex++;
    renderCard();
}

function scoreCard(score) {
    const item = deck[deckIndex];
    if (!item) return;
    setCardScore(item, score);
    nextCard();
}

// Return to the previous card, undoing its score change and seen mark
function previousCard() {
    if (deckHistory.length === 0) return;
    const { score, wasSeen } = deckHistory.pop();
    deckIndex--;
    const item = deck[deckIndex];
    setCardScore(item, score);
    if (!wasSeen) {
        seenWords.delete(item.word);
        saveSeenWords();
    }
    renderCard();
}

function showPresetEditor(show) {
    cardEls.presetEditor.style.display = show ? 'flex' : 'none';
    cardEls.presetError.textContent = '';
    cardEls.presetInputs.forEach((input, i) => { input.value = presets[i]; });
}

function savePresets(values) {
    if (!values.every(value => Number.isInteger(value) && value >= 0)) {
        cardEls.presetError.textContent = 'Please enter a number for all four buttons';
        return;
    }
    presets = values;
    localStorage.setItem('score_presets', JSON.stringify(presets));
    showPresetEditor(false);
    renderPresets();
}

function resetSeen() {
    showConfirm(
        'Reset Seen Words',
        `Forget the ${seenWords.size} words you've seen in this wordlist? Scores won't change.`,
        () => {
            seenWords.clear();
            localStorage.removeItem(seenKey);
            resetDeck();
        }
    );
}

function isModalOpen() {
    return [elements.duplicateModal, elements.notificationModal, elements.confirmModal, elements.inputModal]
        .some(modal => modal.style.display !== 'none');
}

function handleCardKeys(e) {
    if (!isCardView || e.repeat || e.ctrlKey || e.metaKey || e.altKey || isModalOpen()) return;
    if (e.target.closest('input, select, textarea')) return;

    if (e.key >= '1' && e.key <= '4') {
        scoreCard(presets[e.key - 1]);
    } else if ((e.key === ' ' || e.key === 'Enter') && !e.target.closest('button, a')) {
        e.preventDefault();
        nextCard();
    } else if (e.key.toLowerCase() === 'z') {
        previousCard();
    }
}

cardEls.toggleBtn.addEventListener('click', () => setCardView(!isCardView));
[...cardEls.presets.children].forEach((btn, i) => {
    btn.addEventListener('click', () => scoreCard(presets[i]));
});
cardEls.nextBtn.addEventListener('click', nextCard);
cardEls.backBtn.addEventListener('click', previousCard);
cardEls.score.addEventListener('focus', () => cardEls.score.select());
cardEls.score.addEventListener('change', commitTypedScore);
cardEls.score.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
        e.preventDefault();
        commitTypedScore();
        cardEls.score.blur();
        nextCard();
    }
});

cardEls.hideSeen.checked = localStorage.getItem('hide_seen') !== 'false';
cardEls.hideSeen.addEventListener('change', () => {
    localStorage.setItem('hide_seen', cardEls.hideSeen.checked);
    resetDeck();
});
cardEls.resetSeenBtn.addEventListener('click', resetSeen);
cardEls.editPresetsBtn.addEventListener('click', () => {
    showPresetEditor(cardEls.presetEditor.style.display === 'none');
});
cardEls.savePresetsBtn.addEventListener('click', () => {
    savePresets([...cardEls.presetInputs].map(input => parseInt(input.value)));
});
cardEls.defaultPresetsBtn.addEventListener('click', () => savePresets([...DEFAULT_PRESETS]));

// Drop focus after a mouse/touch click so space and Enter mean "next", not "press that button again"
cardEls.view.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (btn && e.detail > 0) btn.blur();
});
cardEls.toggleBtn.addEventListener('click', (e) => {
    if (e.detail > 0) cardEls.toggleBtn.blur();
});
document.addEventListener('keydown', handleCardKeys);

renderPresets();
