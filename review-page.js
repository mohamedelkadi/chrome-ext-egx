// Review page logic - communicates with background script via chrome.runtime

let pdfs = []; // Stores all fetched PDFs
let newsTypesMap = {}; // ID -> Name (for labels)
let newsTypesList = []; // Array of news type objects (for dropdowns)
let processState = {
    currentPage: 1,
    totalPages: 1
};
let loadMoreInProgress = false;
let lastNextCursor = null;
let currentReviewItem = null; // Item currently being reviewed

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    setupEventListeners();
    // Fetch news types then fetch URLs
    fetchNewsTypes().then(() => {
        fetchUrls();
    });
});

function setupEventListeners() {
    document.getElementById('applyFiltersBtn').addEventListener('click', () => {
        processState.currentPage = 1;
        lastNextCursor = null;
        fetchUrls();
    });

    document.getElementById('prevPageBtn').addEventListener('click', () => goToPage(processState.currentPage - 1));
    document.getElementById('nextPageBtn').addEventListener('click', () => goToPage(processState.currentPage + 1));
    document.getElementById('loadMoreBtn').addEventListener('click', loadMore);

    // Modal actions
    document.getElementById('modalCancelBtn').addEventListener('click', closeModal);
    document.getElementById('modalApproveBtn').addEventListener('click', approveReview);

    // Infinite scroll
    const sentinel = document.getElementById('loadMoreSentinel');
    if (sentinel && typeof IntersectionObserver !== 'undefined') {
        const observer = new IntersectionObserver(
            (entries) => {
                const entry = entries[0];
                if (!entry || !entry.isIntersecting) return;
                if (loadMoreInProgress) return;
                if (!lastNextCursor && processState.currentPage >= processState.totalPages) return;
                if (document.getElementById('loading').style.display === 'block') return;
                loadMore();
            },
            { root: null, rootMargin: '200px', threshold: 0 }
        );
        observer.observe(sentinel);
    }
}

function sendToBackground(message, callback) {
    chrome.runtime.sendMessage(message, callback);
}

function fetchNewsTypes() {
    return new Promise((resolve) => {
        sendToBackground({ type: 'fetchNewsTypes' }, (response) => {
            if (response && response.success) {
                let typesArray = response.newsTypes;
                if (!Array.isArray(typesArray)) {
                    if (typesArray && Array.isArray(typesArray.items)) typesArray = typesArray.items;
                    else if (typesArray && Array.isArray(typesArray.data)) typesArray = typesArray.data;
                }

                if (typesArray) {
                    newsTypesList = typesArray; // Store for modal
                    const dropdown = document.getElementById('newsTypeFilter');

                    // Populate map and filter dropdown
                    newsTypesMap = {};
                    typesArray.forEach(t => {
                        newsTypesMap[t.news_type_code] = t.news_type_en_name || t.name || `Type ${t.news_type_code}`;
                    });

                    // Sort and populate filter dropdown
                    const sorted = [...typesArray].sort((a, b) => (parseInt(a.news_type_code) || 0) - (parseInt(b.news_type_code) || 0));

                    // Reset dropdown
                    dropdown.innerHTML = '<option value="">All</option>';
                    sorted.forEach(type => {
                        if (type.news_type_code) {
                            const option = document.createElement('option');
                            option.value = type.news_type_code;
                            option.textContent = `${type.news_type_code} - ${newsTypesMap[type.news_type_code]}`;
                            dropdown.appendChild(option);
                        }
                    });
                }
            }
            resolve();
        });
    });
}

function fetchUrls(options = {}) {
    const loading = document.getElementById('loading');
    const errorMsg = document.getElementById('errorMessage');
    const append = options.append === true;

    if (loadMoreInProgress) return;
    loadMoreInProgress = true;

    loading.style.display = 'block';
    errorMsg.style.display = 'none';
    if (!append) {
        document.getElementById('pdfList').innerHTML = '';
    }

    const newsTypeFilter = document.getElementById('newsTypeFilter').value;
    const reutersCodeFilter = document.getElementById('reutersCodeFilter').value.trim();
    const sequenceIdStartFilter = (document.getElementById('sequenceIdStartFilter') && document.getElementById('sequenceIdStartFilter').value.trim()) || '';
    const sequenceIdEndFilter = (document.getElementById('sequenceIdEndFilter') && document.getElementById('sequenceIdEndFilter').value.trim()) || '';
    const identifierFilter = (document.getElementById('identifierFilter') && document.getElementById('identifierFilter').value.trim()) || '';

    function handleResponse(response) {
        loading.style.display = 'none';
        loadMoreInProgress = false;

        if (response && response.success) {
            const newItems = response.urlsWithIds || [];

            if (append) {
                pdfs = [...pdfs, ...newItems];
            } else {
                pdfs = newItems;
            }

            lastNextCursor = response.nextCursor != null ? response.nextCursor : null;
            if (response.page != null) processState.currentPage = response.page;
            if (response.totalPages != null) processState.totalPages = response.totalPages;
            if (response.hasMore && (response.totalPages == null || response.totalPages <= 1)) {
                processState.totalPages = Math.max(processState.totalPages, processState.currentPage + 1);
            }
            if (response.total != null) {
                document.getElementById('totalCount').textContent = response.total;
            } else {
                document.getElementById('totalCount').textContent = pdfs.length;
            }

            renderList(append, newItems);
            updatePaginationUI();
        } else {
            errorMsg.textContent = response && response.error ? response.error : 'Failed to fetch data';
            errorMsg.style.display = 'block';
        }
    }

    if (identifierFilter && !append) {
        sendToBackground({
            type: 'fetchPdfByIdentifier',
            identifier: identifierFilter
        }, handleResponse);
        return;
    }

    sendToBackground({
        type: 'fetchUrlsFromEndpoint',
        status: 'completed',
        newsSectorId: newsTypeFilter || null,
        reutersCode: reutersCodeFilter || null,
        page: processState.currentPage,
        nextCursor: append ? lastNextCursor : undefined,
        startSequenceId: sequenceIdStartFilter || null,
        endSequenceId: sequenceIdEndFilter || null
    }, handleResponse);
}

function renderList(append, itemsToRender) {
    const list = document.getElementById('pdfList');
    if (!append) list.innerHTML = '';

    const startIndex = append ? pdfs.length - itemsToRender.length : 0;
    const items = append ? itemsToRender : pdfs;

    if (items.length === 0 && !append) {
        list.innerHTML = '<li style="padding: 20px; text-align: center; color: #666;">No completed PDFs found matching that criteria.</li>';
        return;
    }

    items.forEach((item, i) => {
        const li = document.createElement('li');
        li.className = 'pdf-item';

        // Store item data for review
        li.dataset.item = JSON.stringify(item);

        const index = startIndex + i + 1;
        const filename = item.url ? item.url.split('/').pop() : `Document ${item.recordId}`;
        const driveUrl = item.scrappedPdfFileUrl || '#';
        const newsTypeName = newsTypesMap[item.newsSectorId] || `Type ${item.newsSectorId}`;
        const escapedReuters = (item.reutersCode || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const reviewedAt = item.reviewedByHumanAt || null;
        const reviewedAtFormatted = reviewedAt ? (function () {
            try {
                const d = new Date(reviewedAt);
                return isNaN(d.getTime()) ? reviewedAt : d.toLocaleString();
            } catch (_) { return reviewedAt; }
        })() : '';

        li.innerHTML = `
      <div class="pdf-header">
        <div class="pdf-name">${index}. ${filename}</div>
        <span class="news-type-badge">${newsTypeName}</span>
      </div>
      
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
        ${driveUrl !== '#' ?
                `<a href="${driveUrl}" target="_blank" class="drive-link">
             View on Drive ↗️
           </a>` :
                `<span style="color: #999;">No Drive URL available</span>`
            }
        <button class="btn-secondary btn-review" data-index="${startIndex + i}">
          Review 📝
        </button>
      </div>
      
      <div style="font-size: 12px; color: #666;">
        ${escapedReuters ? `Reuters: <strong>${escapedReuters}</strong>` : ''}
      </div>
      ${reviewedAt ? `<div style="font-size: 12px; color: #2e7d32; font-weight: 600; margin-top: 4px;">Reviewed: ${reviewedAtFormatted.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</div>` : ''}
    `;

        // Add event listener to the button
        const reviewBtn = li.querySelector('.btn-review');
        reviewBtn.addEventListener('click', (e) => {
            const idx = parseInt(e.target.dataset.index);
            openReviewModal(pdfs[idx]);
        });

        list.appendChild(li);
    });
}

function loadMore() {
    if (!lastNextCursor && processState.currentPage >= processState.totalPages) return;
    processState.currentPage++;
    fetchUrls({ append: true });
}

function goToPage(page) {
    if (page < 1) return;
    processState.currentPage = page;
    fetchUrls();
}

function updatePaginationUI() {
    const bar = document.getElementById('paginationBar');
    const info = document.getElementById('paginationInfo');
    const prevBtn = document.getElementById('prevPageBtn');
    const nextBtn = document.getElementById('nextPageBtn');
    const loadMoreContainer = document.getElementById('loadMoreContainer');

    if (processState.currentPage >= 1) {
        if (bar) bar.style.display = 'flex';
        info.textContent = `Page ${processState.currentPage}`;
        prevBtn.disabled = processState.currentPage <= 1;
        nextBtn.disabled = (!lastNextCursor && processState.currentPage >= processState.totalPages);
    } else {
        if (bar) bar.style.display = 'none';
    }

    if (lastNextCursor || (processState.totalPages > 1 && processState.currentPage < processState.totalPages)) {
        if (loadMoreContainer) loadMoreContainer.style.display = 'block';
    } else {
        if (loadMoreContainer) loadMoreContainer.style.display = 'none';
    }
}

// Modal Logic
function openReviewModal(item) {
    currentReviewItem = item;

    // Populate fields
    document.getElementById('modalReutersCode').value = item.reutersCode || '';
    document.getElementById('modalComment').value = ''; // Reset comment

    // Populate Modal News Type Dropdown
    const modalSelect = document.getElementById('modalNewsType');
    modalSelect.innerHTML = '';

    // Sort logic same as filter
    const sorted = [...newsTypesList].sort((a, b) => (parseInt(a.news_type_code) || 0) - (parseInt(b.news_type_code) || 0));

    sorted.forEach(type => {
        if (type.news_type_code) {
            const option = document.createElement('option');
            option.value = type.news_type_code;
            option.textContent = `${type.news_type_code} - ${newsTypesMap[type.news_type_code]}`;
            if (String(item.newsSectorId) === String(type.news_type_code)) {
                option.selected = true;
            }
            modalSelect.appendChild(option);
        }
    });

    // Show modal
    const modal = document.getElementById('reviewModal');
    modal.classList.add('active');
}

function closeModal() {
    const modal = document.getElementById('reviewModal');
    modal.classList.remove('active');
    currentReviewItem = null;
}

function approveReview() {
    if (!currentReviewItem) return;

    const reutersCode = document.getElementById('modalReutersCode').value.trim();
    const newsSectorId = document.getElementById('modalNewsType').value;
    const comment = document.getElementById('modalComment').value.trim();
    const reviewedAt = new Date().toISOString();

    const updateData = {
        reuters_code: reutersCode,
        news_sector_id: newsSectorId,
        comment: comment,
        reviewed_by_human_at: reviewedAt
    };

    const approveBtn = document.getElementById('modalApproveBtn');
    const originalText = approveBtn.textContent;
    approveBtn.textContent = 'Saving...';
    approveBtn.disabled = true;

    sendToBackground({
        type: 'updateApiRecord',
        recordId: currentReviewItem.recordId,
        data: updateData
    }, (response) => {
        approveBtn.textContent = originalText;
        approveBtn.disabled = false;

        if (response && response.success) {
            alert('Review saved successfully! ✅');
            // Update local item data
            currentReviewItem.reutersCode = reutersCode;
            currentReviewItem.newsSectorId = newsSectorId;
            currentReviewItem.reviewedByHumanAt = reviewedAt;
            closeModal();
            const idx = pdfs.findIndex(p => p.recordId === currentReviewItem.recordId);
            if (idx !== -1) {
                pdfs[idx].reutersCode = reutersCode;
                pdfs[idx].newsSectorId = newsSectorId;
                pdfs[idx].reviewedByHumanAt = reviewedAt;
                renderList(false, pdfs);
            }
        } else {
            alert(`Error saving review: ${response.error || 'Unknown error'}`);
        }
    });
}
