import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { resolve, relative, dirname } from 'node:path';
import { JSDOM } from 'jsdom';

const root = resolve('dist');
const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? walk(resolve(dir, entry.name)) : [resolve(dir, entry.name)]);
const files = walk(root);
const html = files.filter(file => file.endsWith('.html'));
assert.equal(html.length, 17, 'Expected homepage, four sections, eleven projects and 404');
const route = file => '/' + relative(root, file).replace(/index\.html$/, '');
const site = 'https://munzbjos.github.io';
const production = process.env.PUBLIC_INDEXABLE === 'true';
const spotify = [
  'https://open.spotify.com/embed/artist/1IwLCTxeQ2AAlT0Uu3l3SK?utm_source=generator&theme=0&si=ebf30ef4ec15466b',
  'https://open.spotify.com/embed/artist/0kw8rWYvTsKrtCRF0vYlMx?utm_source=generator&theme=0&si=21dc2c58cb9a40e9',
];
let references = 0;
function localTarget(value, current) {
  if (!value || /^(mailto:|tel:|data:|javascript:)/i.test(value)) return null;
  const url = new URL(value, site + route(current));
  if (url.origin !== site) return null;
  let path = resolve(root, '.' + decodeURIComponent(url.pathname));
  assert.ok(path === root || path.startsWith(root + '/'), `Path escapes build: ${value}`);
  if (existsSync(path) && statSync(path).isDirectory()) path = resolve(path, 'index.html');
  assert.ok(existsSync(path), `Missing local target ${value} in ${route(current)}`);
  references++;
  if (url.hash && path.endsWith('.html')) {
    const target = new JSDOM(readFileSync(path, 'utf8')).window.document;
    const id = decodeURIComponent(url.hash.slice(1));
    assert.ok(target.getElementById(id), `Missing #${id} in ${path}`);
  }
  return path;
}
const titles = new Set();
for (const file of html) {
  const document = new JSDOM(readFileSync(file, 'utf8')).window.document;
  const one = selector => document.querySelector(selector);
  const all = selector => document.querySelectorAll(selector);
  assert.equal(one('html').getAttribute('lang'), 'en', route(file));
  assert.equal(all('main').length, 1, route(file));
  assert.equal(all('h1').length, 1, route(file));
  const title = one('title').textContent;
  assert.ok(title.length > 10 && !titles.has(title), `Missing/duplicate title: ${route(file)}`);
  titles.add(title);
  for (const selector of ['meta[name="description"]', 'meta[property="og:title"]', 'meta[property="og:description"]', 'meta[property="og:image"]', 'meta[name="twitter:card"]']) assert.ok(one(selector).getAttribute('content'), `${selector}: ${route(file)}`);
  assert.equal(one('link[rel="canonical"]').getAttribute('href'), site + route(file));
  assert.equal(one('meta[property="og:url"]').getAttribute('content'), site + route(file));
  assert.equal(one('meta[name="robots"]').getAttribute('content'), production ? (route(file) === '/404.html' ? 'noindex,follow' : 'index,follow') : 'noindex,nofollow');
  assert.ok(!/https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0)|noindex,nofollow|https?:\/\/[^\s"'<>]*preview/i.test(production ? readFileSync(file, 'utf8') : ''), `Preview-only data in production: ${route(file)}`);
  assert.equal(all('iframe').length, route(file) === '/music/' ? 2 : 0, 'Only Music may include initial third-party iframes');
  if (route(file) === '/music/') {
    all('iframe').forEach((frame, index) => {
      assert.equal(frame.getAttribute('src'), spotify[index]);
      assert.ok(frame.getAttribute('title')?.includes(index === 0 ? 'The Jay' : 'Asibásně'), 'Spotify iframe needs a descriptive artist title');
      assert.equal(frame.getAttribute('data-testid'), 'embed-iframe');
      assert.ok(frame.hasAttribute('allowfullscreen'));
      assert.match(frame.getAttribute('style') ?? '', /border-radius:\s*12px/);
      for (const [attribute, value] of Object.entries({width:'100%',height:'352',loading:'lazy',frameborder:'0',allow:'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture'})) assert.equal(frame.getAttribute(attribute), value);
    });
    assert.equal(Array.from(all('main p'), p => p.textContent).join('').replace(/\s+/g, ' ').trim(), "I'm a lifelong musician, playing in The Jay and Asibásně, composing music for theatre productions, and a member of Činoherní klub since 2022 as a sound engineer.");
  }
  assert.equal(one('footer').textContent.replace(/\s+/g, ' ').trim(), '© 2026 Josef Münzberger');
  assert.equal(all('footer a').length, 0);
  if (route(file).startsWith('/projects/')) assert.equal(all('.project-hero figcaption').length, 0, 'Hero captions removed globally');
  const ids = Array.from(all('[id]'), element => element.id);
  assert.equal(ids.length, new Set(ids).size, `Duplicate IDs on ${route(file)}`);
  for (const element of all('[href], [src]')) {
    for (const attribute of ['href', 'src']) if (element.getAttribute(attribute)) localTarget(element.getAttribute(attribute), file);
  }
  localTarget(one('meta[property="og:image"]').getAttribute('content'), file);
  for (const image of all('img')) {
    assert.ok(image.getAttribute('alt')?.trim(), `Missing meaningful alt: ${route(file)}`);
    assert.ok(Number(image.getAttribute('width')) > 0 && Number(image.getAttribute('height')) > 0, `Missing dimensions: ${route(file)}`);
    if (image.getAttribute('srcset')) for (const candidate of image.getAttribute('srcset').split(',')) localTarget(candidate.trim().split(/\s+/)[0], file);
  }
  for (const element of all('script[type="application/ld+json"]')) assert.equal(JSON.parse(element.textContent)['@type'], 'Person');
}
for (const file of files.filter(file => file.endsWith('.css'))) {
  const css = readFileSync(file, 'utf8');
  for (const match of css.matchAll(/url\(["']?([^\s"')]+)["']?\)/g)) {
    if (/^(data:|https?:)/.test(match[1])) continue;
    const target = match[1].startsWith('/') ? resolve(root, '.' + match[1]) : resolve(dirname(file), match[1]);
    assert.ok(existsSync(target), `Missing CSS asset ${match[1]}`);
    references++;
  }
}
assert.ok(existsSync(resolve(root, 'robots.txt')));
assert.ok(existsSync(resolve(root, 'sitemap.xml')));
const robots = readFileSync(resolve(root, 'robots.txt'), 'utf8');
assert.equal(robots, `User-agent: *\n${production ? 'Allow: /' : 'Disallow: /'}\nSitemap: ${site}/sitemap.xml\n`);
const sitemap = new JSDOM(readFileSync(resolve(root, 'sitemap.xml'), 'utf8'), { contentType: 'application/xml' }).window.document;
const locations = Array.from(sitemap.querySelectorAll('loc'), el => el.textContent).sort();
assert.deepEqual(locations, html.filter(file => route(file) !== '/404.html').map(file => site + route(file)).sort());
for (const legacy of ['js', 'portfolio', 'src', 'docs', 'node_modules', '_config.yml', 'package.json', 'pavilon.dae', 'JoyDominica.png', 'joy.png']) assert.ok(!existsSync(resolve(root, legacy)), `Legacy/source path leaked: ${legacy}`);
if (production) for (const file of files.filter(file => /\.(html|js|css|xml|txt)$/.test(file))) {
  assert.ok(!/https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0)|noindex,nofollow/i.test(readFileSync(file, 'utf8')), `Preview-only URL/directive in ${relative(root,file)}`);
}
assert.ok(!files.some(file => /(?:MASTER_PROMPT|portfolio_catalog|\.dae$|\.skp$|\.env)/.test(relative(root, file))), 'Private/build-source artifacts leaked');
console.log(`PASS: ${html.length} HTML pages; ${references} local references; ${production ? 'production indexable (404 excluded)' : 'preview noindex'}, canonical URLs, robots, sitemap, no legacy/source leakage, metadata, alt text, and artist embeds.`);
