import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const load = () => import('../src/js/modules/writingTypography.mjs');
const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

class TestText {
  nodeType = 3;
  constructor(value) { this.nodeValue = value; this.parentElement = null; }
  get textContent() { return this.nodeValue; }
  replaceWith(fragment) {
    const parent = this.parentElement;
    const idx = parent.children.indexOf(this);
    const replacement = fragment.children;
    parent.children.splice(idx, 1, ...replacement);
    replacement.forEach(item => {item.parentElement = parent;});
  }
}
class TestElement {
  nodeType = 1;
  constructor(tagName = 'SPAN') {
    this.tagName = tagName;
    this.className = '';
    this.children = [];
    this.styleValues = new Map();
    this.style = {setProperty: (key, value, priority) => this.styleValues.set(key, {value, priority})};
    this.parentElement = null;
  }
  appendChild(child) {this.children.push(child); child.parentElement = this;}
  append(...parts) {for (const part of parts) this.appendChild(part);}
  closest(selector) {return selector === '.writing-heading-punctuation' && this.className === 'writing-heading-punctuation' ? this : this.parentElement?.closest?.(selector) ?? null;}
  get textContent() {return this.children.map(child => child.textContent).join('');}
  set textContent(value) {this.children = []; this.appendChild(new TestText(value));}
}
function fakeDocument(headings) {
  return {
    querySelectorAll(selector) {
      assert.equal(selector, 'main.is-writing-article section.project.hero h1, main.is-writing-article section.content h1');
      return headings;
    },
    createTreeWalker(root, mask) {
      assert.equal(mask, 4);
      const result = [];
      const visit = node => { if (node.nodeType === 3) result.push(node); else for (const child of node.children) visit(child); };
      visit(root);
      return {nextNode: () => result.shift() ?? null};
    },
    createDocumentFragment: () => new TestElement('FRAGMENT'),
    createElement: tag => new TestElement(tag.toUpperCase()),
    createTextNode: value => new TestText(value)
  };
}

test('Writing punctuation has an explicit font, without modifying neighboring Sterion glyphs', async () => {
  const {normalizeWritingTitles, protectWritingPunctuation} = await load();
  assert.equal(typeof protectWritingPunctuation, 'function');
  const hero = new TestElement('H1'); hero.appendChild(new TestText('64-bit CPU report'));
  const article = new TestElement('H1'); article.appendChild(new TestText('64‑bit CPU report'));
  const doc = fakeDocument([hero, article]);
  // Existing v32 behavior is retained: normalization precedes explicit font protection.
  normalizeWritingTitles({ ...doc, querySelectorAll: () => [hero, article] });
  protectWritingPunctuation(doc);
  for (const heading of [hero, article]) {
    assert.equal(heading.textContent, '64‑bit CPU report');
    const punct = heading.children.find(el => el.className === 'writing-heading-punctuation');
    assert.ok(punct, 'punctuation must be rendered as an independent glyph run');
    assert.equal(punct.textContent, '‑');
    assert.equal(punct.styleValues.get('font-family')?.priority, 'important');
    assert.match(punct.styleValues.get('font-family')?.value, /PP Neue Montreal Mono/);
    assert.equal(heading.children.filter(el => el.className === 'writing-heading-punctuation').length, 1);
  }
  protectWritingPunctuation(doc);
  assert.equal(hero.children.filter(el => el.className === 'writing-heading-punctuation').length, 1, 'repeat navigation must not nest wrappers');
});

test('Writing-only hook executes after v32 normalization and before auto-fit', () => {
  const source = read('src/js/modules/projects.js');
  assert.match(source, /import\s*\{\s*protectWritingPunctuation\s*\}\s*from\s*['"]\.\/writingTypography\.mjs['"]/);
  const i = source.indexOf("normalizeWritingTitles(document);");
  const j = source.indexOf('protectWritingPunctuation(document);');
  const k = source.indexOf('        initAutoFitText();', i);
  assert.ok(i >= 0 && j > i && k > j);
});
