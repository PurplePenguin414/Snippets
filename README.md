# Snippet Manager

Fast search-and-copy tool for command/code snippets. No database of its own —
every snippet is stored as a page inside a dedicated "Snippets" book in
BookStack, so you get BookStack's own backups/versioning for free.

## Stack
Node.js/Express, bcrypt/session auth (single shared password, like the
original MedsTracker), vanilla HTML/CSS/JS, Docker. Talks to BookStack over
its own public URL (no shared Docker network needed, since BookStack lives
on a different server).

## BookStack setup (do this first)

1. Log into BookStack (wiki.thenextwaveit.com) and create a new **Book**
   called "Snippets" (or whatever you like — the name doesn't matter, just
   the ID).
2. Open that book and note its **ID** — it's in the URL, e.g.
   `wiki.thenextwaveit.com/books/snippets` doesn't show the numeric ID
   directly, but you can find it via **Settings → check the page source**,
   or simplest: go to `https://wiki.thenextwaveit.com/api/books` in your
   browser after generating a token (step 3) and find the "Snippets" book's
   `id` in the JSON response.
3. Go to your BookStack user profile (click your avatar → Edit Profile) →
   scroll to **API Tokens** → **Create Token**. Give it any name. You'll get
   a **Token ID** and **Token Secret** — copy both immediately, the secret
   is only shown once.

## First-time setup

1. Copy the env template:
   ```
   cp .env.example .env
   ```
2. Generate your login password hash:
   ```
   node hash-password.js "yourpassword"
   ```
   Paste the output into `.env` as `APP_PASSWORD_HASH`.
3. Fill in `SESSION_SECRET` (any long random string), and the four
   `BOOKSTACK_*` values from the setup steps above.
4. Build and start:
   ```
   docker compose up -d --build
   ```
5. Open the app, log in, start adding snippets.

## How it works

- Each snippet becomes a BookStack page inside the configured book.
- The snippet's **category** is stored as a BookStack tag (`Category`), so
  it's filterable both in this app and in BookStack's own UI.
- The page content combines your description and the code (in a fenced
  code block) into one markdown page — readable directly in BookStack too,
  not just through this app.
- Deleting a snippet here deletes the underlying BookStack page.

## Notes

- No shared Docker network needed — this talks to BookStack over its normal
  public HTTPS URL, so it can be deployed on a different server than
  BookStack itself without any special networking.
- Single shared password (not per-user accounts) — matches the simplest
  version of the auth pattern used across these tools, appropriate for a
  single-user utility like this.
