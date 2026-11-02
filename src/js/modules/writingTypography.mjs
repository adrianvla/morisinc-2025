/**
 * The Sterion ASCII hyphen glyph is a decorative wordmark. Keep the stored
 * title unchanged; substitute only visible text nodes when rendering a
 * generated Writing article. The font's normal letter glyphs remain in use.
 */
export function normalizeWritingTitles(doc) {
  for (const heading of doc.querySelectorAll('section.project.hero h1, section.content h1')) {
    const walker = doc.createTreeWalker(heading, 4); // NodeFilter.SHOW_TEXT
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.nodeValue.includes('-')) node.nodeValue = node.nodeValue.replace(/-/g, '\u2011');
    }
  }
}

/** Scope the display font to Writing articles. Toggle on every project navigation. */
export function markWritingArticle(main, routeName, projectName = '') {
  if (!main) return false;
  const active = [routeName, projectName].some(
    name => typeof name === 'string' && name.startsWith('Writing--')
  );
  main.classList.toggle('is-writing-article', active);
  return active;
}

/**
 * Make display punctuation an independent glyph run, never a Sterion glyph.
 * Sterion's U+002D is a decorative wordmark; the U+2011 fallback can also
 * depend on browser font matching. Explicitly styling the punctuation node
 * avoids both cases without changing the canonical project title or font files.
 */
export function protectWritingPunctuation(doc) {
  const selector = 'main.is-writing-article section.project.hero h1, main.is-writing-article section.content h1';
  for (const heading of doc.querySelectorAll(selector)) {
    const walker = doc.createTreeWalker(heading, 4); // NodeFilter.SHOW_TEXT
    const toWrap = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (/[-\u2011]/.test(node.nodeValue) && !node.parentElement?.closest('.writing-heading-punctuation')) {
        toWrap.push(node);
      }
    }
    for (const node of toWrap) {
      const fragment = doc.createDocumentFragment();
      for (const part of node.nodeValue.split(/([-\u2011])/g)) {
        if (!part) continue;
        if (part === '-' || part === '\u2011') {
          const span = doc.createElement('span');
          span.className = 'writing-heading-punctuation';
          span.style.setProperty('font-family', "'PP Neue Montreal Mono', monospace", 'important');
          span.textContent = part;
          fragment.appendChild(span);
        } else {
          fragment.appendChild(doc.createTextNode(part));
        }
      }
      node.replaceWith(fragment);
    }
  }
}
