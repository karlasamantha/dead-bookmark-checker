import { classify } from './detect.js';
import { findDuplicates, extraCopies } from './duplicates.js';

const $ = id => document.getElementById(id);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const norm = u => u.replace(/\/+$/, '');
const AT_ONCE = 3;
const isLink = b => /^https?:/.test(b.url || '');
const SCRIPT_TIMEOUT = 10000;
const openTabs = new Set();
let stopped = false;

// Checks, removals and Undo never overlap: all their buttons are disabled while one runs.
let busy = false, checking = false, undoable = false;
function updateButtons() {
  $('go').disabled = busy;
  $('find').disabled = busy;
  $('stop').disabled = !checking;
  $('removeCopies').disabled = busy || !$('sets').children.length;
  $('remove').disabled = busy || !$('dead').children.length;
  $('undo').disabled = busy || !undoable;
}
async function exclusive(action) {
  if (busy) return;
  busy = true; updateButtons();
  try {
    await action();
  } catch (e) {
    console.error(e); $('status').textContent = 'Something went wrong: ' + e.message;
  } finally {
    undoable = (await loadRemoved().catch(() => [])).length > 0;
    busy = false; checking = false; updateButtons();
  }
}
const loadRemoved = async () => (await chrome.storage.local.get('removed')).removed || [];
const saveRemoved = removed =>
  removed.length ? chrome.storage.local.set({ removed }) : chrome.storage.local.remove('removed');

function readPage() {
  const nav = performance.getEntriesByType('navigation')[0];
  return {
    status: nav?.responseStatus || 0, title: document.title, finalUrl: location.href,
    heads: [...document.querySelectorAll('h1,h2')].map(e => e.innerText).join('\n'),
    body: (document.body?.innerText || '').slice(0, 20000)
  };
}

// Chrome waits for the page before running a script, which never ends if the page never finishes loading.
const runInPage = tabId => Promise.race([
  chrome.scripting.executeScript({ target: { tabId }, func: readPage }),
  sleep(SCRIPT_TIMEOUT).then(() => { throw new Error('the page did not finish loading'); })
]);

// oldDocument is the document a retry should replace. Reading it again says nothing about the retry.
async function inspect(tabId, url, oldDocument) {
  for (let i = 0; i < 30; i++) {
    await sleep(1000);
    if ((await chrome.tabs.get(tabId)).status === 'complete') break;
  }
  let verdict, status, documentId;
  for (let i = 0; i < 3; i++) { // shops often draw the error after loading
    await sleep(2000);
    const [r] = await runInPage(tabId);
    ({ documentId } = r);
    if (oldDocument && (!documentId || documentId === oldDocument)) {
      verdict = ['unclear', 'the second try did not load'];
      continue;
    }
    status = r.result.status;
    verdict = classify({ ...r.result, url });
    if (verdict[0] === 'dead') break;
  }
  return { verdict, status, documentId };
}

async function check(b) {
  let tab;
  try {
    tab = await chrome.tabs.create({ url: b.url, active: false });
    openTabs.add(tab.id);
    let result = await inspect(tab.id, b.url);
    if (result.verdict[0] === 'dead' && result.status >= 500) { // may be a brief outage, so try once more
      if (!result.documentId) return ['unclear', 'could not try again'];
      await sleep(3000);
      await chrome.tabs.update(tab.id, { url: b.url });
      result = await inspect(tab.id, b.url, result.documentId);
    }
    return result.verdict;
  } catch (e) {
    return ['unclear', 'could not load: ' + e.message];
  } finally {
    if (tab) {
      await chrome.tabs.remove(tab.id).catch(() => {});
      openTabs.delete(tab.id);
    }
  }
}
// Best effort: closing the checker should not leave its tabs behind.
addEventListener('pagehide', () => {
  stopped = true;
  for (const id of openTabs) chrome.tabs.remove(id).catch(() => {});
});

function show(b, [kind, why]) {
  const li = document.createElement('li');
  if (kind === 'dead') {
    const c = Object.assign(document.createElement('input'), { type: 'checkbox', checked: true });
    c.dataset.id = b.id; c.dataset.url = b.url; li.append(c, ' ');
  }
  const a = Object.assign(document.createElement('a'), { href: b.url, target: '_blank', textContent: b.title || b.url });
  const s = document.createElement('small'); s.textContent = ' ' + [why, b.path].filter(Boolean).join(' · ');
  li.append(a, s); $(kind).append(li);
  $({ dead: 'nd', unclear: 'nu', ok: 'nk' }[kind]).textContent = $(kind).children.length;
}

async function tickedLinks(start = '') {
  const list = [];
  for (const c of document.querySelectorAll('#folders input:checked')) {
    let links = (await chrome.bookmarks.getChildren(c.value).catch(() => [])).filter(isLink);
    const i = start ? links.findIndex(b => norm(b.url) === start) : -1;
    if (i > 0) links = links.slice(i);
    list.push(...links.map(b => ({ ...b, path: c.dataset.path })));
  }
  return list;
}

$('go').onclick = () => exclusive(async () => {
  const list = await tickedLinks(norm($('start').value.trim()));
  if (!list.length) { $('status').textContent = 'Tick at least one folder with bookmarks.'; return; }
  for (const k of ['dead', 'unclear', 'ok']) $(k).replaceChildren();
  for (const k of ['nd', 'nu', 'nk']) $(k).textContent = 0;
  stopped = false; checking = true; updateButtons();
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
});
$('stop').onclick = () => { stopped = true; };

const showCopies = copies => {
  const set = document.createElement('fieldset');
  const group = 'keep' + copies[0].id;
  for (const b of copies) {
    const row = document.createElement('p');
    row.className = 'copy';
    const input = (type, text) => {
      const i = Object.assign(document.createElement('input'), { type });
      i.dataset.id = b.id; i.dataset.url = b.url;
      const label = document.createElement('label'); label.append(i, ' ' + text); row.append(label);
      return i;
    };
    const keep = input('radio', 'Keep');
    keep.name = group; keep.checked = b === copies[0];
    keep.onchange = () => tickExtras(set, copies);
    input('checkbox', 'Remove');
    const a = Object.assign(document.createElement('a'), { href: b.url, target: '_blank', textContent: b.title || b.url });
    const added = b.dateAdded ? 'added ' + new Date(b.dateAdded).toLocaleDateString() : 'date unknown';
    const s = document.createElement('small'); s.textContent = ` ${b.url} · ${b.path} · ${added}`;
    row.append(a, s); set.append(row);
  }
  tickExtras(set, copies);
  $('sets').append(set);
};
// The copy to keep cannot be ticked, so one always stays.
function tickExtras(set, copies) {
  const keepId = set.querySelector('input[type=radio]:checked').dataset.id;
  const extra = extraCopies(copies, keepId);
  for (const c of set.querySelectorAll('input[type=checkbox]')) {
    c.disabled = c.dataset.id === keepId;
    c.checked = extra.includes(c.dataset.id);
  }
}
const countSets = () => { $('ns').textContent = $('sets').children.length; };

$('find').onclick = () => exclusive(async () => {
  const list = await tickedLinks();
  if (!list.length) { $('status').textContent = 'Tick at least one folder with bookmarks.'; return; }
  const sets = findDuplicates(list);
  $('sets').replaceChildren();
  sets.forEach(showCopies); countSets();
  $('status').textContent = `Found ${sets.length} set(s) of duplicates in ${list.length} bookmarks. Nothing is removed until you click Remove.`;
});

// Only remove a copy while the one to keep is still there, unchanged.
async function keptCopyExists(c) {
  const keep = c.closest('fieldset').querySelector('input[type=radio]:checked');
  if (!keep || keep.dataset.id === c.dataset.id) return false;
  const [b] = await chrome.bookmarks.get(keep.dataset.id).catch(() => []);
  return !!b && b.url === keep.dataset.url;
}

$('removeCopies').onclick = () => exclusive(async () => {
  await removeTicked('#sets input[type=checkbox]:checked', keptCopyExists);
  for (const set of [...$('sets').children]) if (set.children.length < 2) set.remove();
  countSets();
});
$('remove').onclick = () => exclusive(async () => {
  await removeTicked('#dead input:checked');
  $('nd').textContent = $('dead').children.length;
});

async function removeTicked(selector, allowed = async () => true) {
  const ticked = document.querySelectorAll(selector);
  if (!ticked.length) { $('status').textContent = 'Tick at least one bookmark to remove.'; return; }
  const previous = await loadRemoved();
  const removed = [];
  // The earlier removal stays undoable until something is removed now.
  const save = () => saveRemoved(removed.length ? removed : previous);
  let changed = 0, failed = 0, alone = 0;
  for (const c of ticked) {
    const [b] = await chrome.bookmarks.get(c.dataset.id).catch(() => []);
    if (!b) { failed++; continue; }
    if (b.url !== c.dataset.url) { changed++; continue; }
    if (!await allowed(c)) { alone++; continue; }
    removed.push({ parentId: b.parentId, index: b.index, title: b.title, url: b.url });
    try {
      await save(); // before removing, so a crash cannot lose the bookmark
      await chrome.bookmarks.remove(b.id);
      c.closest('li, .copy').remove();
    } catch (e) {
      console.error(e); failed++;
      removed.pop(); await save();
    }
  }
  $('status').textContent = `Removed ${removed.length} bookmark(s).`
    + (changed ? ` Skipped ${changed} whose URL changed after the check.` : '')
    + (alone ? ` Skipped ${alone} because the copy to keep was changed or removed.` : '')
    + (failed ? ` Could not remove ${failed}.` : '');
}

// Returns false when the original folder is gone and the bookmark went to the default folder.
async function restore({ parentId, index, title, url }) {
  const siblings = await chrome.bookmarks.getChildren(parentId).catch(() => null);
  await chrome.bookmarks.create(siblings
    ? { parentId, index: Math.min(index, siblings.length), title, url }
    : { title, url });
  return !!siblings;
}
$('undo').onclick = () => exclusive(async () => {
  const left = await loadRemoved();
  let restored = 0, moved = 0;
  for (let i = left.length - 1; i >= 0; i--) { // last removed first, so each index is right again
    try {
      if (!await restore(left[i])) moved++;
    } catch (e) { console.error(e); continue; }
    restored++;
    left.splice(i, 1);
    await saveRemoved(left); // so a retry cannot restore it twice
  }
  $('status').textContent = `Restored ${restored} bookmark(s).`
    + (moved ? ` ${moved} went to the default folder because the original folder is gone.` : '')
    + (left.length ? ` Could not restore ${left.length}. Click Undo to try again.` : '');
});
exclusive(async () => {}); // enables Undo if an earlier removal is stored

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
