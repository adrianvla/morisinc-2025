# Writing on morisinc.net

A post is an HTML fragment in `src/assets/writing/posts/`. The **`<h1>` starts the entry**. Everything until the next `<h1>` belongs to that entry. You can keep one entry per file, or several in one file; each becomes its own page, listing item, and RSS item.

```html
<h1 data-slug="a-stable-slug" data-date="2026-10-19" data-toc="Short title">A title worth clicking</h1>
<p>Start with the actual thing you found, built, or want to argue about.</p>
<h2>Details</h2>
<p>Continue writing. Existing site shortcodes such as [direct_a href="/project?mLearn"]mLearn[/direct_a] work here.</p>
```

- **`data-slug`** is required, lowercase, and stays the same when you edit the title. It determines the URL: `/project?Writing--a-stable-slug`.
- **`data-toc`** is an optional short sidebar title (20 characters maximum). Set it when the full `<h1>` title is long. The article and RSS retain the full title.
- **`data-date`** is the actual publication date, `YYYY-MM-DD`. The feed uses that exact date. An old undated piece can instead have `data-period="2024–2025"`; no RSS date is invented.
- **`data-summary`** is optional. Without it, the first paragraph becomes the index and RSS excerpt.
- **`data-tags`** is optional, comma-separated.
- The build accepts any number of `<h1>` entries per file, but each needs a unique `data-slug`.
- Edit or delete an entry in the source HTML, then regenerate. Generated pages and metadata follow automatically.

## Commands

```bash
npm run writing             # rebuild writing index, pages, JSON, RSS
npm run dev                 # predev runs the writing builder
npm run build               # prebuild runs the writing builder
```

The build writes:

- `src/assets/site-content/publications.html` — the Writing page; **every `<h1>` is an entry**.
- `src/assets/site-content/writing-posts/*.html` — individual article pages.
- `src/assets/projects.json` — hidden route records for the articles.
- `src/assets/writing.json` — machine-readable article list.
- `src/assets/rss.xml` — RSS 2.0 feed at `https://morisinc.net/assets/rss.xml`; `postbuild` also places it in `dist/assets/rss.xml`.
- `src/assets/site-content/lang-{fr,de,jp,ru}/publications.html` — entries visible from other language settings; the posts remain in their original language.

The report about the 64-bit processor is in `posts/2024-tm-report.html`. Add your real essays as you write them. This builder doesn't generate articles or attempt to guess publication dates.

**Publication boundary:** the `posts/` folder is part of the public website's source assets. Keep unfinished/private writing in an untracked directory *outside* `src/assets`, and move it into `posts/` when ready.

The builder uses only built-in Node.js modules. No CMS account, database, or new runtime dependency.
