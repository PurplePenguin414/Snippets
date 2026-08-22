// Thin wrapper around BookStack's REST API. This app has no database of its
// own — every snippet is a BookStack page inside one dedicated book, so
// BookStack's own versioning/backups/search cover snippets too.

const BOOKSTACK_API_URL = (process.env.BOOKSTACK_API_URL || '').replace(/\/$/, '');
const BOOKSTACK_TOKEN_ID = process.env.BOOKSTACK_TOKEN_ID || '';
const BOOKSTACK_TOKEN_SECRET = process.env.BOOKSTACK_TOKEN_SECRET || '';
const SNIPPETS_BOOK_ID = process.env.BOOKSTACK_SNIPPETS_BOOK_ID || '';

function isConfigured() {
  return !!(BOOKSTACK_API_URL && BOOKSTACK_TOKEN_ID && BOOKSTACK_TOKEN_SECRET && SNIPPETS_BOOK_ID);
}

async function bookstackFetch(path, options = {}) {
  if (!isConfigured()) {
    throw new Error('BookStack is not configured — set BOOKSTACK_API_URL, BOOKSTACK_TOKEN_ID, BOOKSTACK_TOKEN_SECRET, and BOOKSTACK_SNIPPETS_BOOK_ID in .env');
  }
  const res = await fetch(`${BOOKSTACK_API_URL}${path}`, {
    ...options,
    headers: {
      'Authorization': `Token ${BOOKSTACK_TOKEN_ID}:${BOOKSTACK_TOKEN_SECRET}`,
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`BookStack API returned ${res.status}: ${body}`);
  }
  if (res.status === 204) return null; // DELETE returns no body
  return res.json();
}

// Builds the markdown body stored in BookStack from a snippet's parts, and
// parses it back apart on read. Keeping this symmetric in one place avoids
// the read/write logic drifting apart.
function buildMarkdown({ description, language, code }) {
  const desc = description ? description.trim() + '\n\n' : '';
  const lang = language || '';
  return `${desc}\`\`\`${lang}\n${code || ''}\n\`\`\`\n`;
}

function parseMarkdown(markdown) {
  const fenceMatch = markdown.match(/```([a-zA-Z0-9_+-]*)\n([\s\S]*?)\n```/);
  if (!fenceMatch) {
    // No fenced block found — treat the whole thing as the code, no description.
    return { description: '', language: '', code: markdown.trim() };
  }
  const [fullMatch, language, code] = fenceMatch;
  const description = markdown.slice(0, fenceMatch.index).trim();
  return { description, language: language || '', code };
}

function getTagValue(tags, name) {
  const tag = (tags || []).find(t => t.name.toLowerCase() === name.toLowerCase());
  return tag ? tag.value : '';
}

async function listSnippets() {
  const data = await bookstackFetch(`/api/pages?filter[book_id]=${SNIPPETS_BOOK_ID}&count=500&sort=name`);

  // Fetch page details in small batches rather than all at once — firing
  // hundreds of simultaneous requests can overwhelm BookStack's server and
  // cause connection timeouts, especially as the book grows.
  const BATCH_SIZE = 8;
  const pages = [];
  for (let i = 0; i < data.data.length; i += BATCH_SIZE) {
    const batch = data.data.slice(i, i + BATCH_SIZE);
    const results = await Promise.all(batch.map(p => bookstackFetch(`/api/pages/${p.id}`)));
    pages.push(...results);
  }

  return pages.map(p => {
    const { description, language, code } = parseMarkdown(p.markdown || '');
    return {
      id: p.id,
      title: p.name,
      category: getTagValue(p.tags, 'Category'),
      language,
      description,
      code, // full code included so the list view can copy instantly, no extra fetch needed
      code_preview: code.split('\n').slice(0, 2).join('\n')
    };
  });
}

async function getSnippet(id) {
  const p = await bookstackFetch(`/api/pages/${id}`);
  const { description, language, code } = parseMarkdown(p.markdown || '');
  return {
    id: p.id,
    title: p.name,
    category: getTagValue(p.tags, 'Category'),
    language,
    description,
    code
  };
}

async function createSnippet({ title, category, language, description, code }) {
  const markdown = buildMarkdown({ description, language, code });
  const p = await bookstackFetch('/api/pages', {
    method: 'POST',
    body: JSON.stringify({
      book_id: parseInt(SNIPPETS_BOOK_ID, 10),
      name: title,
      markdown,
      tags: category ? [{ name: 'Category', value: category }] : []
    })
  });
  return getSnippet(p.id);
}

async function updateSnippet(id, { title, category, language, description, code }) {
  const markdown = buildMarkdown({ description, language, code });
  const p = await bookstackFetch(`/api/pages/${id}`, {
    method: 'PUT',
    body: JSON.stringify({
      name: title,
      markdown,
      tags: category ? [{ name: 'Category', value: category }] : []
    })
  });
  return getSnippet(p.id);
}

async function deleteSnippet(id) {
  await bookstackFetch(`/api/pages/${id}`, { method: 'DELETE' });
}

module.exports = { isConfigured, listSnippets, getSnippet, createSnippet, updateSnippet, deleteSnippet };
