let allSnippets = [];
let currentEditId = null;

document.addEventListener('DOMContentLoaded', async () => {
  await checkSession();
  initTheme();
  bindTopbar();
  bindToolbar();
  bindModal();
  await checkConfigStatus();
  await loadSnippets();
});

async function checkSession() {
  const res = await fetch('/api/session');
  const data = await res.json();
  if (!data.authenticated) window.location.href = '/login.html';
}

async function checkConfigStatus() {
  const res = await fetch('/api/status');
  const data = await res.json();
  document.getElementById('configWarning').classList.toggle('hidden', data.configured);
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str == null ? '' : str;
  return div.innerHTML;
}

// ---- Theme ----
function initTheme() {
  const saved = localStorage.getItem('theme') || 'light';
  document.documentElement.setAttribute('data-theme', saved);
  document.getElementById('darkModeToggle').textContent = saved === 'dark' ? '☀️' : '🌙';
}

function bindTopbar() {
  document.getElementById('darkModeToggle').addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('theme', next);
    document.getElementById('darkModeToggle').textContent = next === 'dark' ? '☀️' : '🌙';
  });
  document.getElementById('logoutBtn').addEventListener('click', async () => {
    await fetch('/api/logout', { method: 'POST' });
    window.location.href = '/login.html';
  });
}

// ---- Load & render ----
async function loadSnippets(forceRefresh = false) {
  const listEl = document.getElementById('snippetList');
  const loadingEl = document.getElementById('loadingState');
  const emptyEl = document.getElementById('emptyState');
  listEl.innerHTML = '';
  emptyEl.classList.add('hidden');
  loadingEl.classList.remove('hidden');

  try {
    const res = await fetch(`/api/snippets${forceRefresh ? '?refresh=true' : ''}`);
    if (!res.ok) throw new Error((await res.json()).error || 'Failed to load snippets');
    allSnippets = await res.json();
    loadingEl.classList.add('hidden');
    populateFilters();
    renderSnippets();
  } catch (err) {
    loadingEl.classList.add('hidden');
    listEl.innerHTML = `<div class="empty-state">Error loading snippets: ${escapeHtml(err.message)}</div>`;
  }
}

function populateFilters() {
  const categories = [...new Set(allSnippets.map(s => s.category).filter(Boolean))].sort();
  const languages = [...new Set(allSnippets.map(s => s.language).filter(Boolean))].sort();

  const catSelect = document.getElementById('categoryFilter');
  const currentCat = catSelect.value;
  catSelect.innerHTML = '<option value="">All categories</option>' + categories.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
  catSelect.value = currentCat;

  const langSelect = document.getElementById('languageFilter');
  const currentLang = langSelect.value;
  langSelect.innerHTML = '<option value="">All languages</option>' + languages.map(l => `<option value="${escapeHtml(l)}">${escapeHtml(l)}</option>`).join('');
  langSelect.value = currentLang;

  document.getElementById('categoryList').innerHTML = categories.map(c => `<option value="${escapeHtml(c)}">`).join('');
  document.getElementById('languageList').innerHTML = languages.map(l => `<option value="${escapeHtml(l)}">`).join('');
}

function renderSnippets() {
  const query = document.getElementById('searchBox').value.toLowerCase().trim();
  const category = document.getElementById('categoryFilter').value;
  const language = document.getElementById('languageFilter').value;

  const filtered = allSnippets.filter(s => {
    if (category && s.category !== category) return false;
    if (language && s.language !== language) return false;
    if (query) {
      const haystack = `${s.title} ${s.category} ${s.language} ${s.description} ${s.code_preview}`.toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });

  const listEl = document.getElementById('snippetList');
  const emptyEl = document.getElementById('emptyState');

  if (!filtered.length) {
    listEl.innerHTML = '';
    emptyEl.classList.remove('hidden');
    emptyEl.textContent = allSnippets.length ? 'No snippets match your search.' : 'No snippets yet — add your first one.';
    return;
  }
  emptyEl.classList.add('hidden');

  listEl.innerHTML = filtered.map(s => `
    <div class="snippet-card" data-id="${s.id}">
      <div class="snippet-card-top">
        <span class="snippet-card-title">${escapeHtml(s.title)}</span>
        <div class="snippet-card-actions">
          <div class="snippet-badges">
            ${s.category ? `<span class="badge category">${escapeHtml(s.category)}</span>` : ''}
            ${s.language ? `<span class="badge">${escapeHtml(s.language)}</span>` : ''}
          </div>
          <button type="button" class="copy-icon-btn" data-id="${s.id}" title="Copy to clipboard">📋</button>
        </div>
      </div>
      ${s.code_preview ? `<div class="snippet-preview">${escapeHtml(s.code_preview)}</div>` : ''}
    </div>
  `).join('');

  listEl.querySelectorAll('.snippet-card').forEach(card => {
    card.addEventListener('click', () => openSnippetModal(card.dataset.id));
  });

  listEl.querySelectorAll('.copy-icon-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation(); // don't also open the modal
      const snippet = filtered.find(s => String(s.id) === btn.dataset.id);
      if (!snippet) return;
      navigator.clipboard.writeText(snippet.code).then(() => {
        const original = btn.textContent;
        btn.textContent = '✅';
        setTimeout(() => { btn.textContent = original; }, 1200);
      });
    });
  });
}

function bindToolbar() {
  document.getElementById('searchBox').addEventListener('input', renderSnippets);
  document.getElementById('categoryFilter').addEventListener('change', renderSnippets);
  document.getElementById('languageFilter').addEventListener('change', renderSnippets);
  document.getElementById('addSnippetBtn').addEventListener('click', () => openSnippetModal(null));
  document.getElementById('refreshBtn').addEventListener('click', () => loadSnippets(true));
}

// ---- Modal ----
function bindModal() {
  document.getElementById('closeModalBtn').addEventListener('click', closeModal);
  document.getElementById('snippetModal').addEventListener('click', (e) => { if (e.target.id === 'snippetModal') closeModal(); });
  document.getElementById('snippetForm').addEventListener('submit', saveSnippet);
  document.getElementById('deleteSnippetBtn').addEventListener('click', deleteSnippet);
  document.getElementById('copySnippetBtn').addEventListener('click', copyCurrentCode);
}

async function openSnippetModal(id) {
  const form = document.getElementById('snippetForm');
  form.reset();
  currentEditId = id;

  document.getElementById('deleteSnippetBtn').classList.toggle('hidden', !id);
  document.getElementById('copySnippetBtn').classList.toggle('hidden', !id);

  if (id) {
    document.getElementById('modalTitle').textContent = 'Edit Snippet';
    try {
      const res = await fetch(`/api/snippets/${id}`);
      const s = await res.json();
      document.getElementById('snippetId').value = s.id;
      document.getElementById('snippetTitle').value = s.title;
      document.getElementById('snippetCategory').value = s.category || '';
      document.getElementById('snippetLanguage').value = s.language || '';
      document.getElementById('snippetDescription').value = s.description || '';
      document.getElementById('snippetCode').value = s.code || '';
    } catch (err) {
      alert('Failed to load snippet: ' + err.message);
      return;
    }
  } else {
    document.getElementById('modalTitle').textContent = 'New Snippet';
    document.getElementById('snippetId').value = '';
  }

  document.getElementById('snippetModal').classList.remove('hidden');
}

function closeModal() {
  document.getElementById('snippetModal').classList.add('hidden');
}

async function saveSnippet(e) {
  e.preventDefault();
  const id = document.getElementById('snippetId').value;
  const payload = {
    title: document.getElementById('snippetTitle').value,
    category: document.getElementById('snippetCategory').value,
    language: document.getElementById('snippetLanguage').value,
    description: document.getElementById('snippetDescription').value,
    code: document.getElementById('snippetCode').value
  };

  const btn = e.target.querySelector('.primary-btn');
  const original = btn.textContent;
  btn.textContent = 'Saving…';
  btn.disabled = true;

  try {
    const res = id
      ? await fetch(`/api/snippets/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      : await fetch('/api/snippets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Save failed');
    closeModal();
    await loadSnippets();
  } catch (err) {
    alert('Error saving snippet: ' + err.message);
  } finally {
    btn.textContent = original;
    btn.disabled = false;
  }
}

async function deleteSnippet() {
  const id = document.getElementById('snippetId').value;
  if (!id) return;
  if (!confirm('Delete this snippet? This removes the page from BookStack too.')) return;
  try {
    const res = await fetch(`/api/snippets/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error((await res.json()).error || 'Delete failed');
    closeModal();
    await loadSnippets();
  } catch (err) {
    alert('Error deleting snippet: ' + err.message);
  }
}

function copyCurrentCode() {
  const code = document.getElementById('snippetCode').value;
  navigator.clipboard.writeText(code).then(() => {
    const btn = document.getElementById('copySnippetBtn');
    const original = btn.textContent;
    btn.textContent = '✅ Copied!';
    setTimeout(() => { btn.textContent = original; }, 1500);
  });
}
