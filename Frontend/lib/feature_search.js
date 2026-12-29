// Local feature discovery only. No network requests or document-content search.
const SEARCH_ALIASES = {
  convert: "file format conversion converter word excel powerpoint image convertir conversion format",
  summarize: "summary summaries summarise résumé résumer synthèse",
  grammar: "grammar correction proofreading spell check orthographe correction grammaire",
  translate: "translation traduction traduire language langue",
  explain: "explanation explication simplify simplifier",
  questions: "quiz question answer answers generate réponses questionnaire",
  transcribe: "stt speech to text speechtotext voix en texte transcription audio video subtitles sous titres",
  textToSpeech: "tts text to speech audio voice synthèse vocale",
  advertise: "ad ads advertise advertising advertisement adverts marketing promote promotion campaign pub faire de la publicité publicitaire annonce campagne promouvoir",
  voiceAgent: "voice agent voice assistant agent vocal assistant vocal",
  sensitiveDataProtection: "privacy confidentiality anonymization confidentialité",
  compliance: "regulations regulatory legal conformity conformité réglementation",
  eSignature: "electronic digital signature sign pdf signer signature électronique",
  vault: "secure storage files coffre fort stockage",
  pdfTools: "pdf tools outils pdf",
  extraction: "extract data OCR tables structured extraction données tableaux",
  combinePdf: "merge pdf join fusion fusionner assembler pdf",
  compressPdf: "reduce pdf file size compression réduire taille pdf",
  editPdf: "modify pdf annotate modifier annoter pdf",
  splitPdf: "separate pdf pages divide séparer diviser pages pdf",
  lockPdf: "password protect encrypt pdf mot de passe chiffrer verrouiller pdf",
  redact: "redaction redact remove sensitive data caviarder caviardage",
  mask: "data masking mask hide sensitive data masquage masquer",
  qrCodes: "qr qrcode qrcodes quick response barcode code qr",
  xchange: "exchange currency currencies convert conversion forex fx crypto cryptocurrency cryptocurrencies fiat rate rates taux change devises cryptomonnaies",
  maps: "map directions navigation route travel location google maps carte itinéraire trajet",
  weather: "forecast temperature rain climate météo prévisions température pluie",
  projectsTeam: "team teams business collaboration workspace équipe communication",
  billing: "billing upgrade subscription plan payment facturation abonnement paiement",
};

// Keep category cards discoverable, behind the individual tools they contain.
const RELATED_TERMS = {
  pdfTools: "merge combine lock encrypt compress edit split fusion compression verrouiller diviser",
  sensitiveDataProtection: "redact redaction masking caviardage masquage",
};

function normalize(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

// Allow one insertion, deletion, substitution or adjacent swap in longer words.
// Keep abbreviations like QR, PDF and TTS precise.
function isNearMatch(token, word) {
  if (Math.min(token.length, word.length) < 4) return false;
  if (Math.abs(token.length - word.length) > 1) return false;

  let i = 0;
  while (i < token.length && token[i] === word[i]) i++;
  if (token.length > word.length) return token.slice(i + 1) === word.slice(i);
  if (word.length > token.length) return token.slice(i) === word.slice(i + 1);

  return token.slice(i + 1) === word.slice(i + 1) || (
    token[i] === word[i + 1] &&
    token[i + 1] === word[i] &&
    token.slice(i + 2) === word.slice(i + 2)
  );
}

function matchScore(action, query, compactQuery, tokens) {
  const name = normalize(action.name);
  const compactName = name.replaceAll(" ", "");
  const keyWords = normalize(String(action.key || "").replace(/([a-z])([A-Z])/g, "$1 $2"));
  const key = keyWords.replaceAll(" ", "");
  if (compactName === compactQuery || key === compactQuery) return 0;
  if (compactName.startsWith(compactQuery) || key.startsWith(compactQuery)) return 1;

  const aliases = normalize(SEARCH_ALIASES[action.key]);
  if (` ${aliases} `.includes(` ${query} `)) return 2;

  // A specific tool's name should outrank a group that lists it as a keyword.
  const titleWords = `${name} ${keyWords}`.split(" ");
  const keywords = `${aliases} ${normalize(action.route)}`.split(" ");
  const description = normalize([action.description, RELATED_TERMS[action.key]].join(" "));
  let score = 0;
  for (const token of tokens) {
    if (name.includes(token) || key.includes(token)) continue;
    if (keywords.includes(token)) score += 1;
    else if (keywords.some((word) => word.includes(token))) score += 2;
    else if (description.includes(token)) score += 3;
    else if (titleWords.some((word) => isNearMatch(token, word))) score += 4;
    else if (keywords.some((word) => isNearMatch(token, word))) score += 5;
    else return Infinity;
  }
  return 3 + score;
}

export function searchFeatures(actions, query) {
  const normalizedQuery = normalize(query);
  if (!normalizedQuery) return [];
  const compactQuery = normalizedQuery.replaceAll(" ", "");
  const tokens = [...new Set(normalizedQuery.split(" "))];

  return actions
    .map((action, index) => ({
      action,
      index,
      score: matchScore(action, normalizedQuery, compactQuery, tokens),
    }))
    .filter(({ score }) => Number.isFinite(score))
    .sort((a, b) => a.score - b.score || a.index - b.index)
    .map(({ action }) => action);
}
