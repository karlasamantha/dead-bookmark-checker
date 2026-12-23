// Words that may come before the message, such as "Sorry, " or "Error 404: ".
const lead = String.raw`(?:^|\s[|·•–—-]\s+)(?:(?:we're sorry|we are sorry|sorry|oops|whoops|ops|desculpe|error|erro|404)\b[\s,:|·•–—-]*(?:(?:but|mas)\s+)?)*`;
// The message must end there, or go on in a way real error pages do. "Page not found for my URL" does not count.
const end = String.raw`(?=\s*$|\s+[|·•–—-]\s(?!.*\b(?:how|what|why|fix|means?|como|por que)\b)|,?\s+(?:or (?:has|have|may|might|was|is|it|no)|ou (?:foi|nao|mudou))\b|\s+(?:any ?more|here|mais|(?:on|in|at) (?:this|our))\b)`;
const wanted = String.raw`(?:\s+(?:that\s+|which\s+)?you(?:'re|'ve| are| were| have)?\s+(?:look|search|try|tried|request|want|need)\w*(?:\s+for|\s+to\s+\w+)?)?`;
const wantedPt = String.raw`(?:\s+(?:solicitad|procurad)[ao]|\s+que\s+(?:voce\s+)?(?:esta\s+|estava\s+)?(?:procur|busc|solicit|acess|desej|tent)\w*(?:\s+acessar)?)?`;
const MISSING = [
  String.raw`(?:(?:the|this|that)\s+)?(?:requested\s+)?(?:page|product|item)${wanted}\s+(?:(?:was |is )?not found|(?:can'?t|cannot|can not|could ?n't|could not) be found|(?:doesn't|does not|no longer) exists?)`,
  String.raw`we (?:can'?t|cannot|could ?n't|could not) (?:seem to )?find (?:the|that|this) (?:page|product|item)${wanted}`,
  String.raw`(?:(?:a|o|esta|essa|este|esse)\s+)?(?:pagina|produto|item)${wantedPt}\s+nao\s+(?:(?:foi|esta|pode ser)\s+)?(?:encontrad[ao]|localizad[ao]|existe)`,
  String.raw`(?<=\b404\W+)not found`
].map(message => new RegExp(lead + message + end, 'i'));
const BARE_404 = /^(?:(?:error|erro)\s*)?404$/i;
const BOT_CHECK = /just a moment|access denied|acesso negado|captcha|are you a (human|robot)/i;
const SHORT = 1000; // on longer pages, body text is too likely to only mention an error

// One sentence per item, without accents (\b and \w only know ASCII). A "?" stays, so questions never match.
const sentences = text => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/[’‘]/g, "'")
  .split(/\n|[.!]+(?=\s|$)|(?<=\?)\s+/).map(s => s.trim());

function saysMissing(top, body) {
  if (top.split('\n').some(line => BARE_404.test(line.trim()))) return true;
  const text = body.trim().length <= SHORT ? top + '\n' + body : top;
  return sentences(text).some(s => MISSING.some(r => r.test(s)));
}

function wentHome(url, finalUrl) {
  const from = new URL(url), to = new URL(finalUrl);
  return to.pathname === '/' && (from.pathname !== '/' || (from.search !== '' && to.search === ''));
}

// Decide from what the loaded page shows. Anything uncertain is kept.
export function classify({ status, title, heads, body, url, finalUrl }) {
  if (status === 404 || status === 410) return ['dead', 'HTTP ' + status];
  // The page exists, but wants a sign-in or refused this visit.
  if ([401, 403, 407, 429].includes(status)) return ['unclear', 'HTTP ' + status];
  const top = title + '\n' + heads;
  if (BOT_CHECK.test(top)) return ['unclear', 'site blocked the check'];
  if (saysMissing(top, body)) return ['dead', 'page says not found'];
  if (status >= 400) return ['dead', 'HTTP ' + status];
  if (!body.trim()) return ['unclear', 'blank page'];
  if (wentHome(url, finalUrl)) return ['unclear', 'redirected to the home page'];
  return ['ok', ''];
}
