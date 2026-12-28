// Release notes: Markdown from other people, so the HTML made from it is cleaned before it is shown.
import DOMPurify from 'dompurify';
import { marked } from 'marked';

const MARKDOWN = { gfm: true, breaks: true, async: false } as const;
const FORBID = ['img', 'picture', 'video', 'audio', 'source', 'svg', 'math', 'style', 'form', 'input', 'button', 'textarea', 'select', 'iframe', 'object', 'embed', 'link', 'meta', 'base'];
const ONLY_WEB = /^https?:/i;

let ready = false;
function setUp(): void {
  if (ready) return;
  ready = true;
  // links open in a new tab; those that only work on GitHub's own page become plain text
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName !== 'A') return;
    if (!ONLY_WEB.test(node.getAttribute('href') ?? '')) node.removeAttribute('href');
    else {
      node.setAttribute('target', '_blank');
      node.setAttribute('rel', 'noopener noreferrer');
    }
  });
}

type RepoPath = { owner: string; name: string };
const GITHUB_URL = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/(?:(?:pull|issues|discussions)\/(\d+)|compare\/([^\s?#]+))$/;
const NUMBER = /(^|[\s([{,;:])((?:[\w.-]+\/[\w.-]+)?)#(\d{1,7})\b/g;

// Short links as on GitHub: a bare address becomes "#12" or "v1...v2", and "#12" in the text becomes a link.
function shortLinks(root: ParentNode, repo: RepoPath): void {
  const here = `${repo.owner}/${repo.name}`;
  for (const a of root.querySelectorAll('a[href]')) {
    const m = GITHUB_URL.exec(a.getAttribute('href')!);
    if (!m || a.textContent !== m[0]) continue;
    const path = `${m[1]}/${m[2]}`;
    const where = path.toLowerCase() === here.toLowerCase() ? '' : path;
    a.textContent = m[3] ? `${where}#${m[3]}` : `${where && `${where}@`}${m[4]}`;
  }
  const walker = document.createTreeWalker(root as Node, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  while (walker.nextNode()) texts.push(walker.currentNode as Text);
  for (const text of texts) {
    if (text.parentElement?.closest('a, code, pre')) continue;
    const parts: (string | Node)[] = [];
    let end = 0;
    for (const m of text.data.matchAll(NUMBER)) {
      const at = m.index + m[1]!.length;
      const a = document.createElement('a');
      a.href = `https://github.com/${m[2] || here}/issues/${m[3]}`; // GitHub leads on to the pull request
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = `${m[2]}#${m[3]}`;
      parts.push(text.data.slice(end, at), a);
      end = m.index + m[0].length;
    }
    if (parts.length) text.replaceWith(...parts, text.data.slice(end));
  }
}

// `short` is the start on a tile: without links, as nothing in the faded text should take the focus.
export function notesHtml(markdown: string, repo: RepoPath, short = false): string {
  setUp();
  const box = document.createElement('div');
  box.append(
    DOMPurify.sanitize(marked.parse(markdown, MARKDOWN), {
      USE_PROFILES: { html: true },
      FORBID_TAGS: FORBID,
      FORBID_ATTR: ['style', 'class', 'id', 'name', 'tabindex', 'autofocus'],
      ALLOW_DATA_ATTR: false,
      KEEP_CONTENT: true,
      RETURN_DOM_FRAGMENT: true,
    }) ?? '',
  );
  shortLinks(box, repo);
  if (short) for (const a of box.querySelectorAll('a')) a.replaceWith(...a.childNodes);
  return box.innerHTML.trim();
}
