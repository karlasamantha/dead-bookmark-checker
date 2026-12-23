import { classify } from './detect.js';

const $ = id => document.getElementById(id);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const norm = u => u.replace(/\/+$/, '');
const AT_ONCE = 3;
const isLink = b => /^https?:/.test(b.url || '');
let stopped = false;

function readPage() {
  const nav = performance.getEntriesByType('navigation')[0];
  return {
    status: nav?.responseStatus || 0, title: document.title, finalUrl: location.href,
    heads: [...document.querySelectorAll('h1,h2')].map(e => e.innerText).join('\n'),
    body: (document.body?.innerText || '').slice(0, 20000)
  };
}

async function inspect(tabId, url) {
  for (let i = 0; i < 30; i++) {
    await sleep(1000);
    if ((await chrome.tabs.get(tabId)).status === 'complete') break;
  }
  let verdict, status;
  for (let i = 0; i < 3; i++) { // shops often draw the error after loading
    await sleep(2000);
    const [r] = await chrome.scripting.executeScript({ target: { tabId }, func: readPage });
    status = r.result.status;
    verdict = classify({ ...r.result, url });
    if (verdict[0] === 'dead') break;
  }
  return { verdict, status };
}

async function check(b) {
  let tab;
  try {
    tab = await chrome.tabs.create({ url: b.url, active: false });
    let result = await inspect(tab.id, b.url);
    if (result.verdict[0] === 'dead' && result.status >= 500) { // may be a brief outage, so try once more
      await sleep(3000);
      await chrome.tabs.update(tab.id, { url: b.url });
      result = await inspect(tab.id, b.url);
    }
    return result.verdict;
  } catch (e) {
    return ['unclear', 'could not load: ' + e.message];
  } finally {
    if (tab) await chrome.tabs.remove(tab.id).catch(() => {});
  }
}

function show(b, [kind, why]) {
  const li = document.createElement('li');
  if (kind === 'dead') {
    const c = Object.assign(document.createElement('input'), { type: 'checkbox', checked: true });
    c.dataset.id = b.id; li.append(c, ' ');
  }
  const a = Object.assign(document.createElement('a'), { href: b.url, target: '_blank', textContent: b.title || b.url });
  const s = document.createElement('small'); s.textContent = ' ' + [why, b.path].filter(Boolean).join(' · ');
  li.append(a, s); $(kind).append(li);
  $({ dead: 'nd', unclear: 'nu', ok: 'nk' }[kind]).textContent = $(kind).children.length;
}

$('go').onclick = async () => {
  for (const k of ['dead', 'unclear', 'ok']) $(k).replaceChildren();
  for (const k of ['nd', 'nu', 'nk']) $(k).textContent = 0;
  const start = norm($('start').value.trim());
  const list = [];
  for (const c of document.querySelectorAll('#folders input:checked')) {
    let links = (await chrome.bookmarks.getChildren(c.value).catch(() => [])).filter(isLink);
    const i = start ? links.findIndex(b => norm(b.url) === start) : -1;
    if (i > 0) links = links.slice(i);
    list.push(...links.map(b => ({ ...b, path: c.dataset.path })));
  }
  if (!list.length) { $('status').textContent = 'Tick at least one folder with bookmarks.'; return; }
  stopped = false; $('go').disabled = true; $('remove').disabled = true; $('stop').disabled = false;
  let done = 0, next = 0;
  const progress = () => { $('status').textContent = `Checked ${done} of ${list.length}…`; };
  progress();
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    while (!stopped && next < list.length) {
      const b = list[next++];
      show(b, await check(b)); done++; progress();
    }
  }));
  $('status').textContent = `${stopped ? 'Stopped' : 'Finished'}: checked ${done} of ${list.length}. Nothing is removed until you click Remove.`;
  $('go').disabled = false; $('stop').disabled = true; $('remove').disabled = !$('dead').children.length;
};
$('stop').onclick = () => { stopped = true; };

$('remove').onclick = async () => {
  $('remove').disabled = true;
  const removed = [];
  for (const c of document.querySelectorAll('#dead input:checked')) {
    try {
      const [b] = await chrome.bookmarks.get(c.dataset.id);
      removed.push({ parentId: b.parentId, index: b.index, title: b.title, url: b.url });
      await chrome.storage.local.set({ removed });
      await chrome.bookmarks.remove(b.id);
      c.closest('li').remove();
    } catch (e) { console.error(e); }
  }
  $('nd').textContent = $('dead').children.length;
  $('remove').disabled = !$('dead').children.length;
  $('undo').disabled = !removed.length;
  $('status').textContent = `Removed ${removed.length} bookmark(s).`;
};
$('undo').onclick = async () => {
  $('undo').disabled = true;
  const { removed = [] } = await chrome.storage.local.get('removed');
  for (const b of removed.reverse()) await chrome.bookmarks.create(b);
  await chrome.storage.local.remove('removed');
  $('status').textContent = `Restored ${removed.length} bookmark(s).`;
};
chrome.storage.local.get('removed').then(r => { $('undo').disabled = !r.removed?.length; });

async function listFolders() {
  const walk = (n, path) => {
    const count = (n.children || []).filter(isLink).length;
    if (count) {
      const label = document.createElement('label');
      const c = Object.assign(document.createElement('input'), { type: 'checkbox', value: n.id, checked: true });
      c.dataset.path = path;
      label.append(c, ` ${path} (${count})`); $('folders').append(label);
    }
    for (const k of n.children || []) if (!k.url) walk(k, path ? path + ' / ' + k.title : k.title);
  };
  walk((await chrome.bookmarks.getTree())[0], '');
}
const tick = v => document.querySelectorAll('#folders input').forEach(c => { c.checked = v; });
$('all').onclick = () => tick(true);
$('none').onclick = () => tick(false);
listFolders();
