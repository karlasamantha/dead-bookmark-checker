// Decide from what the loaded page shows. Anything uncertain is kept.
export function classify({ status, title, heads, body, url, finalUrl }) {
  if (status === 404 || status === 410) return ['dead', 'HTTP ' + status];
  const missing = [
    /(p[aá]gina|produto|item)[^.!?\n]{0,60}n[aã]o (foi |est[aá] |p[oô]de ser )?(encontrad|existe|localizad)/i,
    /(page|product|item)[^.!?\n]{0,60}(not found|(can.?t|cannot|could ?n.t|could not) be found|(doesn.t|does not|no longer) exists?)/i,
    /(can.t|cannot|couldn.t|could not) find (the|that|this) (page|product|item)/i
  ];
  const top = title + '\n' + heads;
  if (/^\s*(erro\s*|error\s*)?404\b/im.test(top) || missing.some(r => r.test(top + '\n' + body)))
    return ['dead', 'page says not found'];
  if (/just a moment|access denied|acesso negado|captcha|are you a (human|robot)/i.test(top))
    return ['unclear', 'site blocked the check'];
  // The page exists, but wants a sign-in or refused this visit.
  if ([401, 403, 407, 429].includes(status)) return ['unclear', 'HTTP ' + status];
  if (status >= 400) return ['dead', 'HTTP ' + status];
  if (!body.trim()) return ['unclear', 'blank page'];
  if (new URL(url).pathname.length > 1 && new URL(finalUrl).pathname === '/')
    return ['unclear', 'redirected to the home page'];
  return ['ok', ''];
}
