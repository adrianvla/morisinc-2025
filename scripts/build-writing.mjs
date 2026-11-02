/**
 * Writing builder. HTML fragments and frontmatter Markdown are author sources.
 * Outputs are deterministic, with a bundled build-time Markdown parser.
 * Requires Node.js 18+, no runtime/browser dependencies.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {createRequire} from 'node:module';
const {marked}=createRequire(import.meta.url)('./vendor/marked.cjs');
marked.setOptions({gfm:true,breaks:false,headerIds:false,mangle:false});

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
// The site's bracket shortcodes are NOT Markdown. Protect them before
// parsing so block media never become <p>[img ...]</p>, and inline links
// reach the existing parseContent() renderer with their quotes intact.
export function compileWritingMarkdown(source) {
  const saved=[];
  const hold=(value,block)=>{
    const index=saved.push(value)-1;
    return block?`<div data-writing-shortcode="${index}"></div>`:`WRITINGSHORTCODE${index}END`;
  };
  const lines=source.replace(/\r\n?/g,'\n').split('\n');
  const blockTags=new Set(['img','video','reader','carousel','brd','gallery','youtube']);
  const prepared=[];
  for(let i=0;i<lines.length;i++) {
    const match=lines[i].trim().match(/^\[([a-z_]+)(?:\s[^\]]*)?\]/i);
    if (!match||!blockTags.has(match[1].toLowerCase())) {prepared.push(lines[i]);continue;}
    const tag=match[1], opener=i;
    while(i+1<lines.length&&!lines[i].includes(`[/${tag}]`))i++;
    const block=lines.slice(opener,i+1).join('\n').trim();
    prepared.push('',hold(block,true),'');
  }
  const raw=prepared.join('\n').replace(/\[(direct_a|a|btn)\b[^\]]*\][\s\S]*?\[\/\1\]/gi,m=>hold(m,false));
  let html=marked.parse(raw);
  html=html.replace(/<div data-writing-shortcode="(\d+)"><\/div>/g,(_m,n)=>saved[Number(n)]);
  html=html.replace(/WRITINGSHORTCODE(\d+)END/g,(_m,n)=>saved[Number(n)]);
  return html.trim();
}
function frontmatter(source,filename) {
  const match=source.match(/^---\s*\n([\s\S]*?)\n---\s*\n/);
  if(!match)throw new Error(`Markdown frontmatter missing in ${filename}`);
  const props={};
  for(const line of match[1].split('\n')) {
    if(!line.trim()||line.trim().startsWith('#'))continue;
    const pair=line.match(/^([\w-]+):\s*(.*)$/);
    if(!pair)throw new Error(`Invalid frontmatter in ${filename}: ${line}`);
    if(Object.hasOwn(props,pair[1]))throw new Error(`Duplicate frontmatter key: ${pair[1]}`);
    let value=pair[2].trim();
    if((value.startsWith('"')&&value.endsWith('"'))||(value.startsWith("'")&&value.endsWith("'")))value=value.slice(1,-1);
    props[pair[1]]=value;
  }
  return {props,body:source.slice(match[0].length)};
}
function parsePosts() {
  const sources=[
    {dir:postsDir,defaultKind:'notes'},
    {dir:path.join(assets,'writing/blog'),defaultKind:'blog'}
  ];
  const posts=[],slugs=new Set();
  function append({slug,date,period,tags,title,toc,summary,body,fullTitleHtml,kind},file) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug||''))throw new Error(`Invalid data-slug in ${file}: ${slug}`);
    if (!title)throw new Error(`Empty title in ${file}`);
    if (Array.from(toc).length>20)throw new Error(`Shorten data-toc in ${file} (max 20 characters): ${toc}`);
    if (slugs.has(slug))throw new Error(`Duplicate writing slug: ${slug}`);
    if (!['blog','report','publication','notes'].includes(kind))throw new Error(`Unknown writing kind in ${file}: ${kind}`);
    dates(date,period,file,title);slugs.add(slug);
    const link=`/project?${GENERATED_PREFIX}${slug}`;
    posts.push({slug,date,period,tags,title,toc,summary:excerpt(summary||body||title),body,url:link,fullTitleHtml,kind});
  }
  for(const {dir,defaultKind} of sources) {
    if(!fs.existsSync(dir))continue;
    for(const file of fs.readdirSync(dir).filter(n=>/\.(html|md)$/.test(n)&&!n.startsWith('_')).sort()) {
      const src=fs.readFileSync(path.join(dir,file),'utf8').trim();
      if(file.endsWith('.md')) {
        const {props,body}=frontmatter(src,file);
        const title=props.title?.trim();
        const html=compileWritingMarkdown(body);
        append({slug:props.slug||file.replace(/\.md$/,''),date:props.date||'',period:props.period||'',
          title,toc:props.toc||title,kind:props.kind||defaultKind,
          tags:(props.tags||'').split(',').map(s=>s.trim()).filter(Boolean),
          summary:props.summary||html.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i)?.[1]||title,
          body:html,fullTitleHtml:escapeHtml(title)},file);
      } else {
        const pattern=/<h1\b([^>]*)>([\s\S]*?)<\/h1>/gi;
        const matches=[...src.matchAll(pattern)];
        if(!matches.length)throw new Error(`No <h1> entry in ${file}`);
        if(src.slice(0,matches[0].index).replace(/<!--[\s\S]*?-->/g,'').trim())throw new Error(`Begin ${file} with <h1>`);
        matches.forEach((m,i)=>{
          const attrs=m[1],title=plainText(m[2]),body=src.slice(m.index+m[0].length,matches[i+1]?.index??src.length).trim();
          const tags=attribute(attrs,'data-tags').split(',').map(s=>s.trim()).filter(Boolean);
          append({slug:attribute(attrs,'data-slug'),date:attribute(attrs,'data-date'),period:attribute(attrs,'data-period'),
            tags,title,toc:attribute(attrs,'data-toc')||title,kind:attribute(attrs,'data-kind')||(tags.includes('report')?'report':defaultKind),
            summary:attribute(attrs,'data-summary')||body.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i)?.[1]||title,
            body,fullTitleHtml:m[2]},file);
        });
      }
    }
  }
  posts.sort((a,b)=>(b.date||'').localeCompare(a.date||'')||a.slug.localeCompare(b.slug));
  return posts;
}

function writingIndex(posts, lang='en') {
  // The site already supplies the hero, typefaces, article typography and
  // link styling. Keep this a single chronological list with just one
  // project-type accent; don't introduce a second page layout.
  const words = {
    en:{publication:'Publication',blog:'Blog',empty:'No writing yet.'},
    fr:{publication:'Publication',blog:'Blog',empty:'Aucun article pour le moment.'},
    de:{publication:'Publikation',blog:'Blog',empty:'Noch keine Beiträge.'},
    ru:{publication:'Публикация',blog:'Блог',empty:'Публикаций пока нет.'},
    jp:{publication:'出版物',blog:'ブログ',empty:'まだ記事はありません。'}
  }[lang];
  const entries = posts.map(p => {
    const type = p.kind === 'report' || p.kind === 'publication' ? 'publication' : 'blog';
    const date = p.date
      ? `<time datetime="${p.date}">${p.date}</time>`
      : escapeHtml(p.period);
    const tags = p.tags.length
      ? `<span class="writing-entry-tags">${escapeHtml(p.tags.join(', '))}</span>`
      : '';
    return `<li class="writing-entry" data-writing-type="${type}">
      <div class="writing-entry-meta">
        <span class="writing-entry-kind">${words[type]}</span>
        <small>${date}</small>${tags}
      </div>
      <h2 class="writing-entry-title" id="${p.slug}" data-toc="${escapeHtml(p.toc)}">${escapeHtml(p.title)}</h2>
      <p class="writing-entry-summary">${escapeHtml(p.summary)}</p>
      <a class="writing-entry-hitbox" href="${escapeHtml(p.url)}" data-pointer aria-labelledby="${p.slug}"></a>
    </li>`;
  }).join('\n');
  return `<div class="writing-index">
    <p class="writing-rss">[a href="/assets/rss.xml"]RSS[/a]</p>
    <ol class="writing-list">${entries || `<li class="writing-empty">${words.empty}</li>`}</ol>
  </div>\n`;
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
  files.set(path.join(assets,'writing.json'),JSON.stringify(posts.map(p=>({id:p.slug,title:p.title,date:p.date||null,period:p.period||null,url:p.url,tags:p.tags,summary:p.summary,kind:p.kind})),null,2)+'\n');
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
