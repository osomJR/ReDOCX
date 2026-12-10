// Local feature discovery only. No network requests or document-content search.
const SEARCH_ALIASES = {
  convert: "file format conversion converter word excel powerpoint image convertir conversion format",
  summarize: "summary summaries summarise résumé synthèse",
  grammar: "grammar correction proofreading spell check orthographe correction grammaire",
  translate: "translation traduction language langue",
  explain: "explanation explication simplify simplifier",
  questions: "quiz question answer answers generate réponses questionnaire",
  transcribe: "transcription speech to text audio video subtitles sous titres",
  textToSpeech: "tts text to speech audio voice synthèse vocale",
  voiceAgent: "voice assistant agent vocal assistant vocal",
  sensitiveDataProtection: "privacy confidentiality redact redaction masking anonymization confidentialité caviardage masquage",
  compliance: "regulations regulatory legal conformity conformité réglementation",
  eSignature: "electronic digital signature sign pdf signer signature électronique",
  vault: "secure storage files coffre fort stockage",
  pdfTools: "pdf merge combine lock encrypt compress edit split fusion compression verrouiller diviser",
  extraction: "extract data OCR tables structured extraction données tableaux",
  combinePdf: "merge pdf join fusionner assembler pdf",
  compressPdf: "reduce pdf file size compression réduire taille pdf",
  editPdf: "modify pdf annotate modifier annoter pdf",
  splitPdf: "separate pdf pages divide séparer pages pdf",
  lockPdf: "password protect encrypt pdf mot de passe chiffrer pdf",
  redact: "redaction redact remove sensitive data caviarder caviardage",
  mask: "mask masking hide sensitive data masquage masquer",
  qrCodes: "qr qrcode qrcodes quick response barcode code qr",
  xchange: "exchange currency currencies convert conversion forex fx crypto cryptocurrency cryptocurrencies fiat rate rates taux change devises cryptomonnaies",
  maps: "map directions navigation route travel location google maps carte itinéraire trajet",
  weather: "forecast temperature rain climate météo prévisions température pluie",
  makeCall: "call calls phone dial telephone voice appel téléphone",
  sendSms: "sms text message texting messages texto messagerie",
  projectsTeam: "team teams business collaboration workspace équipe communication",
  billing: "billing upgrade subscription plan payment facturation abonnement paiement",
};

function normalize(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function searchFeatures(actions, query) {
  const normalizedQuery = normalize(query);
  if (!normalizedQuery) return [];
  const tokens = [...new Set(normalizedQuery.split(" "))];

  return actions
    .map((action, index) => {
      const name = normalize(action.name);
      const metadata = normalize([action.description, action.route, SEARCH_ALIASES[action.key]].filter(Boolean).join(" "));
      const text = `${name} ${metadata}`;
      if (!tokens.every((token) => text.includes(token))) return null;
      const score = name === normalizedQuery ? 0
        : name.startsWith(normalizedQuery) ? 1
        : name.includes(normalizedQuery) ? 2
        : tokens.every((token) => name.includes(token)) ? 3
        : 4;
      return { action, index, score };
    })
    .filter(Boolean)
    .sort((a, b) => a.score - b.score || a.index - b.index)
    .map(({ action }) => action);
}
