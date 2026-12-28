// Whether an update is good news, a snag, a checkpoint such as something shipped, or only the next thing, from the
// words Claude used. Pure, and free: a mark on each update isn't worth a model call. A wrong mark is worse than
// none, so anything unclear gets none.

// What takes the sting or the shine out of the word after it: "no errors", "nothing broke", "not finished"
const UNSAID = /\b(?:no|zero|not|never|nothing|without|isn't|wasn't|aren't|hasn't|haven't|don't|doesn't|once|when|until|if|before|after)\b(?:\s+[\w'-]+){1,3}/gi
const SNAG = /\bsnag\b|\bfail(?:s|ed|ing|ure|ures)?\b|\bwrong\b|\bstuck\b|\bbroken?\b|\bbreaks\b|\bcrash\w*|\bbugs?\b|\bblock(?:ed|er)\b|\btripped\b|\bmissed\b|\bholes?\b|\boff script\b|\bran out\b|\bstalled\b|\bhung\b|\btimed out\b|\berrors?\b|\bregress\w*|\bconflicts?\b|\bcomplain\w*|\bdumb\b|\bhalf-deleted\b/i
const GOOD = /\bpass(?:es|ed|ing)?\b(?! (?:the|as|it|a)\b)|\bgreen\b|\bworks\b|\blanded\b|\bfixed\b|\bdone\b|\bfinished\b|\bbuilt\b|\bready\b|\blive\b|\bclean\b|\bconfirmed\b|\bpushed\b|\bmerged\b|\breleased\b|\bshipped\b|\bsettled?s?\b|\bclosed\b|\btranslated\b|\breads? right\b|\blooks? right\b|\bis in\b|\bare in\b|(?:'s|\bis|\bare) up\b/i
// Said outright, whatever else is in there
const DOUBT = /\bdon't trust\b|\bnot calling\b|\bnot properly\b|\bdoesn't add up\b/i
// What makes a snag old news
const MENDED = /\bfixed\b|\bclosed\b|\bsolved\b|\bpasses with\b|\bpass(?:ed|es) (?:every|all)\b|\bconfirmed\b|\bgreen\b/i
const SHIPPED = /^(?:shipped|pushed|merged|released|deployed)\b|\b(?:is|are|it's|now) live\b|\b(?:is|are|been) (?:shipped|merged|released|deployed)\b/i
// Still on its way, however good it sounds
const GOING = /\b(?:waiting|still|running|checking|testing|reading|writing|looking|starting|confirming|rerunning|adding|now the)\b/i

export function moodOf(headline) {
  const said = String(headline ?? '')
  if (/^snag\s*:/i.test(said) || DOUBT.test(said)) return 'snag'
  // It says itself that there's more to do, whatever it names as left
  if (/^not (?:finished|done)\b/i.test(said)) return ''
  // It opens on what it's doing, so nothing has come of it yet
  if (/^(?!fixing\b)\w+ing\b/i.test(said)) return ''
  const plain = said.replace(UNSAID, ' ')
  // Out the door, where it stops being only this session's business
  if (SHIPPED.test(plain) && !SNAG.test(plain) && !GOING.test(plain)) return 'checkpoint'
  if (SNAG.test(plain)) return MENDED.test(plain) ? 'good' : 'snag'
  return GOOD.test(plain) && !GOING.test(plain) ? 'good' : ''
}
