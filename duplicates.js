const TRACKING = /^(utm_\w+|gclid|gbraid|wbraid|dclid|fbclid|msclkid|yclid|igshid|mc_cid|mc_eid)$/i;

// Two bookmarks are duplicates when their keys match. Only http/https, a trailing "/" and tracking tags are ignored.
export function urlKey(url) {
  const u = new URL(url);
  const query = u.search.slice(1).split('&').filter(p => p && !TRACKING.test(p.split('=')[0])).join('&');
  const login = u.username || u.password ? `${u.username}:${u.password}@` : '';
  return login + u.host + u.pathname.replace(/\/+$/, '') + (query && '?' + query) + u.hash;
}

// Returns sets of two or more copies, oldest first.
export function findDuplicates(bookmarks) {
  const sets = new Map();
  for (const b of bookmarks) {
    const key = urlKey(b.url);
    sets.set(key, [...(sets.get(key) || []), b]);
  }
  const age = b => b.dateAdded ?? Number.MAX_VALUE;
  return [...sets.values()].filter(s => s.length > 1).map(s => s.sort((a, b) => age(a) - age(b)));
}

// Ids to tick when `keepId` stays: extra copies within a folder. The first copy in every other folder is left alone.
export function extraCopies(copies, keepId) {
  const kept = new Set([copies.find(b => b.id === keepId).parentId]);
  const extra = [];
  for (const b of copies) {
    if (b.id === keepId) continue;
    if (kept.has(b.parentId)) extra.push(b.id);
    else kept.add(b.parentId);
  }
  return extra;
}
