/**
 * Writing builder. Each <h1> in src/assets/writing/posts/*.html is a post.
 * One source of truth: post fragments. Outputs are deterministic and can be committed.
 * Requires Node.js 18+, no external packages.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const assets = path.join(root, 'src/assets');
const postsDir = path.join(assets, 'writing/posts');
const pagesDir = path.join(assets, 'site-content/writing-posts');
const jsonFile = path.join(assets, 'projects.json');
const RSS_URL = 'https://morisinc.net/assets/rss.xml';
const SITE_URL = 'https://morisinc.net';
const GENERATED_PREFIX = 'Writing--';

function escapeXml(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
}
function escapeHtml(s) { return escapeXml(s); }
function attribute(attrs, key) {
  const match = attrs.match(new RegExp(`\\b${key}\\s*=\\s*(["'])(.*?)\\1`, 's'));
  return match?.[2] ?? '';
}
function plainText(html) {
  return html.replace(/<[^>]*>/g,' ').replace(/\[(?:\/?[a-z_]+)(?:[^\]]*)\]/g,'').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&#39;/g,"'").replace(/&quot;/g,'"').replace(/\s+/g,' ').trim();
}
function excerpt(s, limit=240) {
  const text = plainText(s);
  if (text.length <= limit) return text;
  const cut = text.slice(0,limit).lastIndexOf(' ');
  return text.slice(0,Math.max(cut,limit - 35)).trimEnd() + '…';
}
function dates(date, period, file, title) {
  if (date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T12:00:00Z`)) || new Date(`${date}T12:00:00Z`).toISOString().slice(0,10) !== date) {
      throw new Error(`Bad data-date in ${file}: ${title} (${date})`);
    }
  }
  if (date && period) throw new Error(`Use data-date or data-period, not both (${file})`);
  if (!date && !period) throw new Error(`Missing data-date or data-period on <h1> in ${file}`);
}
function parsePosts() {
  if (!fs.existsSync(postsDir)) return [];
  const files = fs.readdirSync(postsDir).filter(n => n.endsWith('.html') && !n.startsWith('_')).sort();
  const posts = [], slugs = new Set();
  for (const file of files) {
    const src = fs.readFileSync(path.join(postsDir,file),'utf8').trim();
    const pattern = /<h1\b([^>]*)>([\s\S]*?)<\/h1>/gi;
    const matches = [...src.matchAll(pattern)];
    if (!matches.length) throw new Error(`No <h1> entry in ${file}`);
    if (src.slice(0,matches[0].index).replace(/<!--[\s\S]*?-->/g,'').trim()) {
      throw new Error(`Begin ${file} with <h1> (no wrapper or introductory prose)`);
    }
    matches.forEach((m, i) => {
      const attrs = m[1];
      const slug = attribute(attrs,'data-slug');
      const date = attribute(attrs,'data-date');
      const period = attribute(attrs,'data-period');
      const tags = attribute(attrs,'data-tags').split(',').map(s=>s.trim()).filter(Boolean);
      const title = plainText(m[2]);
      const toc = attribute(attrs,'data-toc') || title;
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new Error(`Invalid data-slug in ${file}: ${slug}`);
      if (!title) throw new Error(`Empty title in ${file}`);
      if (Array.from(toc).length > 20) throw new Error(`Shorten data-toc in ${file} (max 20 characters): ${toc}`);
      if (slugs.has(slug)) throw new Error(`Duplicate writing slug: ${slug}`);
      dates(date,period,file,title);
      slugs.add(slug);
      const end = (matches[i+1]?.index ?? src.length);
      const body = src.slice(m.index+m[0].length,end).trim();
      const p = body.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i)?.[1] || '';
      const summary = excerpt(attribute(attrs,'data-summary') || p || title);
      const link = `/project?${GENERATED_PREFIX}${slug}`;
      posts.push({slug,date,period,tags,title,toc,summary,body,url:link,fullTitleHtml:m[2]});
    });
  }
  posts.sort((a,b) => (b.date||'').localeCompare(a.date||'') || a.slug.localeCompare(b.slug));
  return posts;
}

function writingIndex(posts, lang='en') {
  const intro = {
    en: 'Notes, essays, experiments, and the occasional rather long report. New entries appear here when I finish writing them.',
    fr: 'Notes, essais, expériences et rapports. Les articles paraissent ici dans leur langue d’origine.',
    de: 'Notizen, Essays, Experimente und Berichte. Die Beiträge erscheinen in ihrer Originalsprache.',
    ru: 'Заметки, эссе, эксперименты и отчёты. Записи публикуются на языке оригинала.',
    jp: 'メモ、エッセイ、実験記録や技術レポート。記事は原文のまま掲載しています。',
  }[lang];
  const entries = posts.map(p => {
    const time = p.date ? `<time datetime="${p.date}">${p.date}</time>` : escapeHtml(p.period);
    const ts = p.tags.length ? ` · ${escapeHtml(p.tags.join(', '))}` : '';
    return `  <h1 id="${p.slug}" data-toc="${escapeHtml(p.toc)}">[direct_a href="${p.url}"]${escapeHtml(p.title)}[/direct_a]</h1>\n  <p><small>${time}${ts}</small></p>\n  <p>${escapeHtml(p.summary)}</p>\n`;
  }).join('\n');
  return `<div>\n  <p>${intro} [a href="/assets/rss.xml"]RSS[/a]</p>\n\n${entries}</div>\n`;
}

function rssArticle(body) {
  return body
    .replace(/\[(?:direct_a|a) href="([^"]+)"\]([\s\S]*?)\[\/(?:direct_a|a)\]/g,(_m,url,text)=>`<a href="${escapeHtml(url.startsWith('/')?SITE_URL+url:url)}">${text}</a>`)
    .replace(/\[reader src="([^"]+)"(?: pdf="([^"]+)")?\]([\s\S]*?)\[\/reader\]/g,(_m,src,pdf,title)=>`<p><a href="${escapeHtml(SITE_URL+(pdf||src))}">${title}</a></p>`)
    .replace(/\[img src="([^"]+)"\]([\s\S]*?)\[\/img\]/g,(_m,src,alt)=>`<img src="${escapeHtml(SITE_URL+src)}" alt="${escapeHtml(alt)}">`)
    .replace(/\[btn link="([^"]+)"\]([\s\S]*?)\[\/btn\]/g,(_m,url,t)=>`<a href="${escapeHtml(url)}">${t}</a>`);
}
function rss(posts) {
  const items = posts.map(p => {
    const url = SITE_URL+p.url;
    const item = [
      '  <item>',
      `    <title>${escapeXml(p.title)}</title>`,
      `    <link>${escapeXml(url)}</link>`,
      `    <guid isPermaLink="true">${escapeXml(url)}</guid>`,
      `    <description>${escapeXml(p.summary)}</description>`,
    ];
    if (p.date) item.push(`    <pubDate>${new Date(p.date+'T12:00:00Z').toUTCString()}</pubDate>`);
    for (const tag of p.tags) item.push(`    <category>${escapeXml(tag)}</category>`);
    const html = `<h1>${escapeHtml(p.title)}</h1>\n${rssArticle(p.body)}`.replace(/]]>/g,']]]]><![CDATA[>');
    item.push(`    <content:encoded><![CDATA[${html}]]></content:encoded>`, '  </item>');
    return item.join('\n');
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">\n<channel>\n  <title>Writing — morisinc.net</title>\n  <link>${SITE_URL}/publications</link>\n  <description>Notes, essays, experiments, and reports by Adrian Vlasov.</description>\n  <language>en</language>\n  <atom:link href="${RSS_URL}" rel="self" type="application/rss+xml"/>\n${items.join('\n')}\n</channel>\n</rss>\n`;
}

function write(file, data) {
  fs.mkdirSync(path.dirname(file),{recursive:true});
  // Avoid spurious file changes when an article hasn't changed.
  if (!fs.existsSync(file) || fs.readFileSync(file,'utf8')!==data) fs.writeFileSync(file,data,'utf8');
}

function main() {
  const posts = parsePosts();
  // Read before writing anything; invalid input should not leave half-updated files.
  const projectJson = JSON.parse(fs.readFileSync(jsonFile,'utf8'));
  const hidden = projectJson.find(c=>c.category==='HIDDEN');
  if (!hidden) throw new Error('projects.json has no HIDDEN category');
  hidden.items = hidden.items.filter(p=>!p.name.startsWith(GENERATED_PREFIX));
  for (const p of posts) hidden.items.push({name:GENERATED_PREFIX+p.slug,displayName:p.title,url:`writing-posts/${p.slug}.html`,image:'',directURL:false,desc:p.summary});
  const files = new Map();
  files.set(jsonFile,JSON.stringify(projectJson,null,2)+'\n');
  files.set(path.join(assets,'writing.json'),JSON.stringify(posts.map(p=>({id:p.slug,title:p.title,date:p.date||null,period:p.period||null,url:p.url,tags:p.tags,summary:p.summary})),null,2)+'\n');
  files.set(path.join(assets,'rss.xml'),rss(posts));
  files.set(path.join(assets,'site-content/publications.html'),writingIndex(posts));
  for (const lang of ['fr','de','ru','jp']) files.set(path.join(assets,`site-content/lang-${lang}/publications.html`),writingIndex(posts,lang));
  for (const p of posts) files.set(path.join(pagesDir,`${p.slug}.html`),`<div>\n<h1 data-toc="${escapeHtml(p.toc)}">${p.fullTitleHtml}</h1>\n${p.body}\n<p>[direct_a href="/publications"]More writing[/direct_a]</p>\n</div>\n`);
  // Files are generated together, then stale article pages can be deleted.
  for (const [file,content] of files) write(file,content);
  if (fs.existsSync(pagesDir)) {
    for (const file of fs.readdirSync(pagesDir)) {
      if (file.endsWith('.html') && !posts.some(p=>file===`${p.slug}.html`)) fs.unlinkSync(path.join(pagesDir,file));
    }
  }
  if (process.argv.includes('--copy-to-dist')) {
    const target = path.join(root, 'dist/assets/rss.xml');
    if (!fs.existsSync(path.join(root,'dist'))) throw new Error('dist/ does not exist; run webpack first');
    write(target, rss(posts));
  }
  console.log(`Writing: ${posts.length} entries, index, article pages and RSS generated.`);
}
main();
