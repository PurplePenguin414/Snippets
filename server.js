require('dotenv').config();
const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const path = require('path');
const bookstack = require('./bookstack');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.use(session({
  secret: process.env.SESSION_SECRET || 'change-this-secret-in-env',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 1000 * 60 * 60 * 24 * 30, httpOnly: true }
}));

function requireAuth(req, res, next) {
  if (req.session && req.session.loggedIn) return next();
  if (req.path.startsWith('/api/')) return res.status(401).json({ error: 'Not authenticated' });
  return res.redirect('/login.html');
}

// ---- Auth (single shared password, matching the original MedsTracker pattern —
// no per-user accounts needed for a single-user tool like this) ----
app.post('/api/login', (req, res) => {
  const { password } = req.body;
  const hash = process.env.APP_PASSWORD_HASH || '';
  if (!hash || !bcrypt.compareSync(password || '', hash)) {
    return res.status(401).json({ error: 'Invalid password' });
  }
  req.session.loggedIn = true;
  res.json({ success: true });
});

app.post('/api/logout', (req, res) => {
  req.session.destroy(() => res.json({ success: true }));
});

app.get('/api/session', (req, res) => {
  res.json({ authenticated: !!(req.session && req.session.loggedIn) });
});

app.get('/', requireAuth, (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

// ---- Snippets (proxied to BookStack) ----
app.get('/api/status', requireAuth, (req, res) => {
  res.json({ configured: bookstack.isConfigured() });
});

app.get('/api/snippets', requireAuth, async (req, res) => {
  try {
    const snippets = await bookstack.listSnippets(req.query.refresh === 'true');
    res.json(snippets);
  } catch (err) {
    console.error('List snippets error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/snippets/:id', requireAuth, async (req, res) => {
  try {
    const snippet = await bookstack.getSnippet(req.params.id);
    res.json(snippet);
  } catch (err) {
    console.error('Get snippet error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/snippets', requireAuth, async (req, res) => {
  const { title, category, language, description, code } = req.body;
  if (!title || !code) return res.status(400).json({ error: 'title and code are required' });
  try {
    const snippet = await bookstack.createSnippet({ title, category, language, description, code });
    res.status(201).json(snippet);
  } catch (err) {
    console.error('Create snippet error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/snippets/:id', requireAuth, async (req, res) => {
  const { title, category, language, description, code } = req.body;
  if (!title || !code) return res.status(400).json({ error: 'title and code are required' });
  try {
    const snippet = await bookstack.updateSnippet(req.params.id, { title, category, language, description, code });
    res.json(snippet);
  } catch (err) {
    console.error('Update snippet error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/snippets/:id', requireAuth, async (req, res) => {
  try {
    await bookstack.deleteSnippet(req.params.id);
    res.json({ success: true });
  } catch (err) {
    console.error('Delete snippet error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`Snippet Manager running on port ${PORT}`);
  console.log(bookstack.isConfigured() ? 'BookStack connection configured.' : 'WARNING: BookStack is not configured — set the BOOKSTACK_* env vars.');
});
