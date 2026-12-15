export const commonTranslations = {
  en: {
    back: "Back",
    language: "Language",
    english: "English",
    french: "Français",
    chooseFile: "Choose file",
    fileAccepted: "File accepted",
    formatPolicy: "Format policy",
    previewArea: "Preview area",
    outputFormat: "Output format",
    generating: "Generating...",
    converting: "Converting...",
    translating: "Translating...",
    explaining: "Explaining...",
    summarize: "Summarize",
    explain: "Explain",
    translate: "Translate",
    convert: "Convert",
    download: "Download output",
    transcribe: "Transcribe",
    transcribing: "Transcribing...",
  },
  fr: {
    back: "Retour",
    language: "Langue",
    english: "English",
    french: "Français",
    chooseFile: "Choisir un fichier",
    fileAccepted: "Fichier accepté",
    formatPolicy: "Règles de format",
    previewArea: "Zone d’aperçu",
    outputFormat: "Format de sortie",
    generating: "Génération...",
    converting: "Conversion...",
    translating: "Traduction...",
    explaining: "Explication...",
    summarize: "Résumer",
    explain: "Expliquer",
    translate: "Traduire",
    convert: "Convertir",
    download: "Télécharger le fichier",
    transcribe: "Transcrire",
    transcribing: "Transcription...",
  },
};

export const verifyEmailRequiredPageTranslations = {
  en: {
    badge: "Email verification required",
    title: "Verify your email",
    description:
      "We sent you a verification link. Open the email and complete verification to activate your account.",
    nextStep:
      "After verification, return to ReDOCX and continue from where you left off.",
  },
  fr: {
    badge: "Vérification de l’e-mail requise",
    title: "Vérifiez votre adresse e-mail",
    description:
      "Nous vous avons envoyé un lien de vérification. Ouvrez l’e-mail et terminez la vérification pour activer votre compte.",
    nextStep:
      "Après la vérification, revenez sur ReDOCX et reprenez là où vous vous étiez arrêté.",
  },
};

export const actionCardTranslations = {
  en: {
    open: "Open",
    accountRequired: "Requires sign in",
    soon: "Soon",
  },
  fr: {
    open: "Ouvrir",
    accountRequired: "Connexion requise",
    soon: "Bientôt",
  },
};

export const homePageTranslations = {
  en: {
    back: "back",
    signIn: "Sign In",
    signUp: "Sign Up",
    loading: "Loading...",
    signedInAs: "Signed in as",
    logout: "Logout",
    logoutConfirm: {
      title: "Are you sure you want to Logout?",
      yes: "Yes",
      returnDashboard: "Return back to Dashboard",
    },
    changePassword: {
      label: "Change password",
      sending: "Sending...",
      success: "Password reset email sent. You are being signed out.",
      error: "Could not start password change. Please try again.",
    },
    deleteAccount: {
      label: "Delete my account",
      title: "Delete your account?",
      description:
        "If you are on a paid plan, ReDOCX will first check whether you must leave a team, transfer ownership, or wait until the subscription period ends before final deletion.",
      confirm: "Delete my account",
      cancel: "Cancel",
      deleting: "Deleting...",
      error: "Could not delete your account. Please try again.",
    },
    languageLabel: "Language",
    english: "English",
    french: "Français",
    settings: "Settings",
    appearance: "Appearance",
    teamSettings: "Team settings",
    help: {
      label: "Help",
      privacyPolicy: "Privacy Policy",
      termsOfUse: "Terms of Use",
    },
    light: "Light",
    dark: "Dark",
    systemDefault: "System Default",
    appName: "ReDOCX",
    dashboardGreeting: "Hello, how can I help you?",
    featureSearch: {
      label: "Search ReDOCX features",
      placeholder: "Search features, tools, and services...",
      clear: "Clear search",
      results: "Search results",
      noResults: "No features match your search. Try a different keyword.",
    },
    aiFeaturesTitle: "Explore",
    aiFeaturesCompactTitle: "AI",
    manageTitle: "Manage",
    manageCompactTitle: "Manage",
    soon: "Soon",
    requiresSignIn: "Requires sign in",
    upgradeToUse: "Upgrade to use",
    teamAccessModal: {
      signInAndUpgrade: "Sign in and upgrade to continue",
      upgradeToTeamPlan: "Upgrade to Business or Enterprise to continue",
      close: "Close",
    },
    teamInvitationToast: {
      title: "Team invitation",
      body: "You have been invited to join {organization} on the {plan} plan.",
      fallbackOrganization: "this team",
      accept: "Accept",
      accepting: "Accepting...",
      accepted: "Invitation accepted. Your account is now on the team plan.",
      deny: "Deny",
      denying: "Denying...",
      denied: "Invitation denied.",
    },
    manageActions: [
      {
        key: "dashboard",
        name: "Dashboard",
        route: "/",
      },
      {
        key: "apiKeys",
        name: "API Keys",
      },
      {
        key: "projectsTeam",
        name: "Teams",
        route: "/team",
      },
      {
        key: "billing",
        name: "Billing & Upgrade",
        route: "/billing",
      },
    ],
    enabledActions: [
      {
        key: "convert",
        name: "File Conversion",
        route: "/convert",
        description: "Convert files and documents across several formats",
      },
      {
        key: "summarize",
        name: "Summarize",
        route: "/summarize",
        description: "Turn long content into sharp, useful highlights.",
      },
      {
        key: "grammar",
        name: "Grammar Correct",
        route: "/grammar",
        description: "Polish your writing with clean, confident corrections.",
      },
      {
        key: "translate",
        name: "Translate",
        route: "/translate",
        description: "Translate text naturally across multiple languages.",
      },
      {
        key: "explain",
        name: "Explain",
        route: "/explain",
        description: "Break down difficult ideas into simple explanations.",
      },
    ],
    lockedActions: [
      {
        key: "transcribe",
        name: "Speech to Text",
        route: "/transcribe",
        description: "Convert speech to accurate text",
      },
      {
        key: "questions",
        name: "Generate Questions",
        route: "/questions",
        description: "Create smart questions from notes, text, or topics.",
      },
      {
        key: "sensitiveDataProtection",
        name: "Sensitive Data Protection",
        route: "/sensitive-data-protection",
        description:
          "Protect sensitive data and information.",
      },
      {
        key: "compliance",
        name: "Compliance",
        route: "/compliance",
        description: "Check documents against compliance rules",
      },
      {
        key: "eSignature",
        name: "E-Signature",
        route: "/esignature",
        description:
          "Sign PDFs with typed, drawn, or uploaded signatures using your authenticated ReDOCX quota.",
      },
      {
        key: "vault",
        name: "Vault",
        route: "/vault",
        description:
          "Store files and documents in Vault.",
      },
      {
        key: "pdfTools",
        name: "PDF Tools",
        route: "/pdf-tools",
        requiresAuth: false,
        description:
          "Combine, Lock, Compress, Edit, and Split PDFs.",
      },
      {
        key: "textToSpeech",
        name: "Text to Speech",
        route: "/text-to-speech",
        description:
          "Convert text to accurate speech.",
      },
      {
        key: "voiceAgent",
        name: "Voice Agent",
        comingSoon: true,
        description: "Soon",
      },
      {
        key: "extraction",
        name: "Structured Extraction",
        route: "/extraction",
        description: "Extract key data from documents",
      },
      {
        key: "qrCodes",
        name: "QR Codes",
        comingSoon: true,
        requiresAuth: false,
        description: "Generate QR codes for websites, pages, and businesses.",
      },
      {
        key: "xchange",
        name: "Xchange",
        comingSoon: true,
        requiresAuth: false,
        description: "Check currency exchange rates and cryptocurrency-to-fiat conversions.",
      },
      {
        key: "maps",
        name: "Maps",
        comingSoon: true,
        requiresAuth: false,
        description: "Find places and get directions to your destination.",
      },
      {
        key: "weather",
        name: "Weather",
        comingSoon: true,
        requiresAuth: false,
        description: "Check weather conditions and forecasts across different locations.",
      },
      {
        key: "makeCall",
        name: "Make Call",
        comingSoon: true,
        requiresAuth: false,
        description: "Make phone calls to other users or phone numbers.",
      },
      {
        key: "sendSms",
        name: "Send SMS",
        comingSoon: true,
        requiresAuth: false,
        description: "Send text messages to mobile phone numbers.",
      },
    ],
  },
  fr: {
    back: "retour",
    signIn: "Se connecter",
    signUp: "S’inscrire",
    loading: "Chargement...",
    signedInAs: "Connecté en tant que",
    logout: "Se déconnecter",
    logoutConfirm: {
      title: "Êtes-vous sûr de vouloir vous déconnecter ?",
      yes: "Oui",
      returnDashboard: "Retour au tableau de bord",
    },
    changePassword: {
      label: "Changer le mot de passe",
      sending: "Envoi...",
      success: "E-mail de réinitialisation envoyé. Vous allez être déconnecté.",
      error:
        "Impossible de lancer le changement de mot de passe. Veuillez réessayer.",
    },
    deleteAccount: {
      label: "Supprimer mon compte",
      title: "Supprimer votre compte ?",
      description:
        "Si vous avez un forfait payant, ReDOCX vérifiera d’abord si vous devez quitter une équipe, transférer la propriété ou attendre la fin de la période d’abonnement avant la suppression définitive.",
      confirm: "Supprimer mon compte",
      cancel: "Annuler",
      deleting: "Suppression...",
      error: "Impossible de supprimer votre compte. Veuillez réessayer.",
    },
    languageLabel: "Langue",
    english: "English",
    french: "Français",
    settings: "Paramètres",
    appearance: "Apparence",
    teamSettings: "Paramètres de l’équipe",
    help: {
      label: "Aide",
      privacyPolicy: "Politique de confidentialité",
      termsOfUse: "Conditions d’utilisation",
    },
    light: "Clair",
    dark: "Sombre",
    systemDefault: "Par défaut du système",
    appName: "ReDOCX",
    dashboardGreeting: "Bonjour, comment puis-je vous aider ?",
    featureSearch: {
      label: "Rechercher des fonctionnalités ReDOCX",
      placeholder: "Rechercher des fonctionnalités, outils et services…",
      clear: "Effacer la recherche",
      results: "Résultats de recherche",
      noResults: "Aucune fonctionnalité ne correspond à votre recherche. Essayez un autre mot-clé.",
    },
    aiFeaturesTitle: "Explorer",
    aiFeaturesCompactTitle: "IA",
    manageTitle: "Gérer",
    manageCompactTitle: "Gérer",
    soon: "Bientôt",
    requiresSignIn: "Connexion requise",
    upgradeToUse: "Passez à une offre supérieure pour utiliser",
    teamAccessModal: {
      signInAndUpgrade:
        "Connectez-vous et passez à une offre supérieure pour continuer",
      upgradeToTeamPlan: "Passez à Business ou Enterprise pour continuer",
      close: "Fermer",
    },
    teamInvitationToast: {
      title: "Invitation d’équipe",
      body: "Vous avez été invité à rejoindre {organization} avec le forfait {plan}.",
      fallbackOrganization: "cette équipe",
      accept: "Accepter",
      accepting: "Acceptation...",
      accepted:
        "Invitation acceptée. Votre compte est maintenant sur le forfait d’équipe.",
      deny: "Refuser",
      denying: "Refus...",
      denied: "Invitation refusée.",
    },
    manageActions: [
      {
        key: "dashboard",
        name: "Tableau de bord",
        route: "/",
      },
      {
        key: "apiKeys",
        name: "Clés API",
      },
      {
        key: "projectsTeam",
        name: "Équipes",
        route: "/team",
      },
      {
        key: "billing",
        name: "Facturation & mise à niveau",
        route: "/billing",
      },
    ],
    enabledActions: [
      {
        key: "convert",
        name: "Conversion de fichier",
        route: "/convert",
        description:
          "Convertissez vos fichiers et documents dans les formats dont vouz avez besoin",
      },
      {
        key: "summarize",
        name: "Résumer",
        route: "/summarize",
        description:
          "Transformez un long contenu en points clés utiles et précis.",
      },
      {
        key: "grammar",
        name: "Corriger la grammaire",
        route: "/grammar",
        description:
          "Améliorez votre écriture avec des corrections claires et sûres.",
      },
      {
        key: "translate",
        name: "Traduire",
        route: "/translate",
        description: "Traduisez naturellement du texte dans plusieurs langues.",
      },
      {
        key: "explain",
        name: "Expliquer",
        route: "/explain",
        description: "Décomposez les idées difficiles en explications simples.",
      },
    ],
    lockedActions: [
      {
        key: "transcribe",
        name: "Voix en texte",
        route: "/transcribe",
        description: "Convertir la parole en texte avec précision",
      },
      {
        key: "questions",
        name: "Générer des questions",
        route: "/questions",
        description:
          "Créez des questions intelligentes à partir de notes, de texte ou de sujets.",
      },
      {
        key: "sensitiveDataProtection",
        name: "Protection des données sensibles",
        route: "/sensitive-data-protection",
        description:
          "Protégez les données et informations sensibles.",
      },
      {
        key: "compliance",
        name: "Conformité",
        route: "/compliance",
        description: "Vérifiez les documents selon les règles de conformité",
      },
      {
        key: "eSignature",
        name: "Signature électronique",
        route: "/esignature",
        description:
          "Signez des PDF avec des signatures typées, dessinées ou téléversées avec votre quota ReDOCX authentifié.",
      },
      {
        key: "vault",
        name: "Coffre-fort",
        route: "/vault",
        description:
          "Stockez des fichiers et des documents dans le Coffre-fort.",
      },
      {
        key: "pdfTools",
        name: "Outils PDF",
        route: "/pdf-tools",
        requiresAuth: false,
        description:
          "Combinez, verrouillez, compressez, modifiez et divisez des PDF.",
      },
      {
        key: "textToSpeech",
        name: "Synthèse vocale",
        route: "/text-to-speech",
        description:
          "Convertissez du texte en parole avec précision.",
      },
      {
        key: "voiceAgent",
        name: "Agent vocal",
        comingSoon: true,
        description: "Bientôt",
      },
      {
        key: "extraction",
        name: "Extraction structurée",
        route: "/extraction",
        description: "Extrayez les données clés des documents",
      },
      {
        key: "qrCodes",
        name: "Codes QR",
        comingSoon: true,
        requiresAuth: false,
        description: "Générez des codes QR pour les sites web, les pages et les entreprises.",
      },
      {
        key: "xchange",
        name: "Xchange",
        comingSoon: true,
        requiresAuth: false,
        description: "Consultez les taux de change et convertissez les cryptomonnaies en devises traditionnelles.",
      },
      {
        key: "maps",
        name: "Cartes",
        comingSoon: true,
        requiresAuth: false,
        description: "Trouvez des lieux et obtenez des itinéraires vers votre destination.",
      },
      {
        key: "weather",
        name: "Météo",
        comingSoon: true,
        requiresAuth: false,
        description: "Consultez les conditions et prévisions météo dans différents lieux.",
      },
      {
        key: "makeCall",
        name: "Passer un appel",
        comingSoon: true,
        requiresAuth: false,
        description: "Appelez d’autres utilisateurs ou des numéros de téléphone.",
      },
      {
        key: "sendSms",
        name: "Envoyer un SMS",
        comingSoon: true,
        requiresAuth: false,
        description: "Envoyez des SMS à des numéros de téléphone mobile.",
      },
    ],
  },
};
export const sensitiveDataProtectionPageTranslations = {
  en: {
    back: "Back",
    badge: "Privacy & protection",
    title: "Sensitive Data Protection",
    loading: "Checking account...",
    signInTitle: "Sign in required",
    signInDescription:
      "Sensitive data protection tools use your authenticated ReDOCX quota.",
    signIn: "Sign in",
    actions: [
      {
        key: "redact",
        name: "Redaction",
        route: "/sensitive-data-protection/redact",
      },
      {
        key: "mask",
        name: "Data Masking",
        route: "/sensitive-data-protection/data-mask",
      },
    ],
  },
  fr: {
    back: "Retour",
    badge: "Confidentialité & protection",
    title: "Protection des données sensibles",
    loading: "Vérification du compte...",
    signInTitle: "Connexion requise",
    signInDescription:
      "Les outils de protection des données sensibles utilisent votre quota ReDOCX authentifié.",
    signIn: "Se connecter",
    actions: [
      {
        key: "redact",
        name: "Caviardage",
        route: "/sensitive-data-protection/redact",
      },
      {
        key: "mask",
        name: "Masquage des données",
        route: "/sensitive-data-protection/data-mask",
      },
    ],
  },
};

export const convertPageTranslations = {
  en: {
    badge: "Convert documents, files and images",
    title: "Convert files across several formats",
    description: "Upload PDF, Word, Excel, PowerPoint, HTML, JPG, JPEG, or PNG",
    uploadTitle: "Upload file or document",
    conversionOutput: "Conversion result",
    previewText: "Download appears here after file conversion",

    unsupportedFileType:
      "Unsupported file type: {ext}. Allowed: .pdf, .docx, .xlsx, .pptx, .html, .htm, .jpg, .jpeg, and .png",
    fileTooLarge: "File is too large, maximum allowed size is {maxSize} MB",
    chooseFileToConvert: "Please choose a file to convert",
    invalidConversion: "This conversion combination is not allowed",
    conversionPotentialIssue: "Something went wrong while converting the file",
    missingDownloadUrl:
      "Conversion finished, but the backend did not return a download URL",

    conversionCompleted: "Conversion completed",
    inputFile: "Input file(s)",
    inputExtension: "Input extension",
    outputExtension: "Output extension",
    downloadReady: "Download ready",
    convertedFile: "Converted file",
    outputReadyText: "Your converted file is ready for download",
    detectedType: "Detected type:",
    from: "From",
    convertTo: "Convert to",
    allowedOutputsFor: "Allowed outputs for",
    none: "none",
    conversionLabel: "Conversion:",

    pdfDocument: "PDF document",
    wordDocument: "Word document",
    jpgImage: "JPG image",
    pngImage: "PNG image",
    excelWorkbook: "Excel workbook",
    htmlDocument: "HTML document",
    powerPointPresentation: "PowerPoint presentation",
    unknownFile: "Unknown file",
  },
  fr: {
    badge: "Convertir des documents, fichiers et images",
    title: "Convertir des fichiers dans plusieurs formats",
    description:
      "Téléversez un PDF, un document Word, Excel, PowerPoint, HTML, JPG, JPEG ou PNG",
    uploadTitle: "Téléverser un fichier ou un document",
    conversionOutput: "Résultat de la conversion",
    previewText:
      "Le téléchargement apparaîtra ici après la conversion du fichier",

    unsupportedFileType:
      "Type de fichier non pris en charge: {ext}. Formats autorisés : .pdf, .docx, .xlsx, .pptx, .html, .htm, .jpg, .jpeg et .png",
    fileTooLarge:
      "Le fichier est trop volumineux, la taille maximale autorisée est de {maxSize} Mo",
    chooseFileToConvert: "Veuillez choisir un fichier à convertir",
    invalidConversion: "Cette combinaison de conversion n’est pas autorisée",
    conversionPotentialIssue:
      "Une erreur s’est produite lors de la conversion du fichier",
    missingDownloadUrl:
      "La conversion est terminée, mais le backend n’a pas renvoyé d’URL de téléchargement",

    conversionCompleted: "Conversion terminée",
    inputFile: "Fichier(s) d’entrée",
    inputExtension: "Extension d’entrée",
    outputExtension: "Extension de sortie",
    downloadReady: "Téléchargement prêt",
    convertedFile: "Fichier converti",
    outputReadyText: "Votre fichier converti est prêt à être téléchargé",
    detectedType: "Type détecté:",
    from: "De",
    convertTo: "Convertir vers",
    allowedOutputsFor: "Sorties autorisées pour",
    none: "aucune",
    conversionLabel: "Conversion:",

    pdfDocument: "Document PDF",
    wordDocument: "Document Word",
    jpgImage: "Image JPG",
    pngImage: "Image PNG",
    excelWorkbook: "Classeur Excel",
    htmlDocument: "Document HTML",
    powerPointPresentation: "Présentation PowerPoint",
    unknownFile: "Fichier inconnu",
  },
};
export const explainPageTranslations = {
  en: {
    badge: "Explain content clearly",
    title: "Break down complex content into simple explanations",
    description: "Upload a PDF, Word document, or paste a text.",

    fileMode: "Upload file",
    textMode: "Type or paste text",

    uploadTitle: "Upload content to explain",
    allowedFileInputs: "Allowed: .pdf and .docx.",
    outputExtensionWillBe: "Output extension will be",

    pasteTextLabel: "Paste text to explain",
    pasteTextPlaceholder: "Paste or type your text here...",

    unsupportedFileType:
      "Unsupported file type: {ext}. Only .pdf and .docx uploads are allowed. PNG and other image formats are rejected.",
    fileTooLarge: "File is too large. Maximum allowed size is {maxSize} MB.",
    explanationPotentialIssue:
      "Something went wrong while generating the explanation.",

    generatingExplanation: "Generating explanation...",
    outputFormatLabel: "Output format:",

    policyTitle: "Format policy",
    policySubtitle: "Strict input and output matching",
    allowedUploadsLabel: "Allowed uploads:",
    inlineInputLabel: "Inline input:",
    rejectedAutomaticallyLabel: "Rejected automatically:",
    outputRuleLabel: "Output rule:",
    inlineInputValue: "treated as .txt",
    rejectedAutomaticallyValue: ".png and all unsupported file types",
    outputRuleValue: "output extension must always equal input extension",

    explanationOutputTitle: "Explanation output",
    previewEmpty: "Your generated explanation will appear here.",
    outputExtensionLabel: "Output extension:",

    inlineExplanationIntro: "Explanation generated from inline text.",
    fileExplanationIntro: "Explanation generated from {filename}.",
    rewrittenPreviewText:
      "This content has been rewritten into a simpler explanation while keeping the same output format rule.",
    previewLabel: "Preview:",
    inputExtensionLabel: "Input extension:",
    outputExtensionResultLabel: "Output extension:",
    preservedExtensionMessage:
      "The explanation output preserves the same extension as the original uploaded file.",
  },
  fr: {
    badge: "Expliquer clairement le contenu",
    title: "Décomposez les contenus complexes en explications simples",
    description: "Importez un PDF ou un document Word, ou collez du texte.",

    fileMode: "Téléverser un fichier",
    textMode: "Saisir ou coller du texte",

    uploadTitle: "Téléverser un contenu à expliquer",
    allowedFileInputs: "Autorisés : .pdf et .docx.",
    outputExtensionWillBe: "L’extension de sortie sera",

    pasteTextLabel: "Coller le texte à expliquer",
    pasteTextPlaceholder: "Collez ou saisissez votre texte ici...",

    unsupportedFileType:
      "Type de fichier non pris en charge : {ext}. Seuls les fichiers .pdf et .docx sont autorisés. Les formats PNG et autres images sont rejetés.",
    fileTooLarge:
      "Le fichier est trop volumineux. La taille maximale autorisée est de {maxSize} Mo.",
    explanationPotentialIssue:
      "Une erreur s’est produite lors de la génération de l’explication.",

    generatingExplanation: "Génération de l’explication...",
    outputFormatLabel: "Format de sortie :",

    policyTitle: "Règles de format",
    policySubtitle: "Correspondance stricte entre entrée et sortie",
    allowedUploadsLabel: "Téléversements autorisés :",
    inlineInputLabel: "Entrée inline :",
    rejectedAutomaticallyLabel: "Rejetés automatiquement :",
    outputRuleLabel: "Règle de sortie :",
    inlineInputValue: "traité comme .txt",
    rejectedAutomaticallyValue:
      ".png et tous les types de fichiers non pris en charge",
    outputRuleValue:
      "l’extension de sortie doit toujours être identique à l’extension d’entrée",

    explanationOutputTitle: "Résultat de l’explication",
    previewEmpty: "Votre explication générée apparaîtra ici.",
    outputExtensionLabel: "Extension de sortie :",

    inlineExplanationIntro: "Explication générée à partir du texte inline.",
    fileExplanationIntro: "Explication générée à partir de {filename}.",
    rewrittenPreviewText:
      "Ce contenu a été reformulé en une explication plus simple tout en conservant la même règle de format de sortie.",
    previewLabel: "Aperçu :",
    inputExtensionLabel: "Extension d’entrée :",
    outputExtensionResultLabel: "Extension de sortie :",
    preservedExtensionMessage:
      "Le résultat de l’explication conserve la même extension que le fichier téléversé d’origine.",
  },
};
export const summarizePageTranslations = {
  en: {
    badge: "Summarize content",
    title: "Summarize documents or text",
    description: "Upload a PDF, Word document, or paste a text.",

    fileMode: "Upload file",
    textMode: "Type or paste text",

    uploadTitle: "Upload document",
    allowedFileInputs: "Allowed: .pdf and .docx.",
    outputExtensionWillBe: "Output extension will be",

    pasteTextLabel: "Paste text to summarize",
    pasteTextPlaceholder: "Paste or type your text here...",

    unsupportedFileType:
      "Unsupported file type: {ext}. Only .pdf and .docx uploads are allowed. PNG and other image formats are rejected.",
    fileTooLarge: "File is too large. Maximum allowed size is {maxSize} MB.",
    summaryPotentialIssue: "Something went wrong while generating the summary.",

    generatingSummary: "Generating summary...",

    policySubtitle: "Strict input and output matching",
    allowedUploadsLabel: "Allowed uploads:",
    inlineInputLabel: "Inline input:",
    rejectedAutomaticallyLabel: "Rejected automatically:",
    outputRuleLabel: "Output rule:",
    inlineInputValue: "treated as .txt",
    rejectedAutomaticallyValue: ".png and all unsupported file types",
    outputRuleValue: "output extension must always equal input extension",

    summaryOutputTitle: "Summary output",
    previewEmpty: "Your generated summary will appear here.",
    outputExtensionLabel: "Output extension:",

    inlineSummaryIntro: "Summary generated from inline text.",
    fileSummaryIntro: "Summary generated from {filename}.",
    translatedPreviewLabel: "Preview:",
    inputExtensionLabel: "Input extension:",
    outputExtensionResultLabel: "Output extension:",
    preservedExtensionMessage:
      "The output format remains the same as the uploaded file format.",
  },
  fr: {
    badge: "Résumer le contenu",
    title: "Résumez des documents ou du texte",
    description: "Importez un PDF ou un document Word, ou collez du texte.",

    fileMode: "Téléverser un fichier",
    textMode: "Saisir ou coller du texte",

    uploadTitle: "Téléverser un document",
    allowedFileInputs: "Autorisés : .pdf et .docx.",
    outputExtensionWillBe: "L’extension de sortie sera",

    pasteTextLabel: "Coller le texte à résumer",
    pasteTextPlaceholder: "Collez ou saisissez votre texte ici...",

    unsupportedFileType:
      "Type de fichier non pris en charge : {ext}. Seuls les fichiers .pdf et .docx sont autorisés. Les formats PNG et autres images sont rejetés.",
    fileTooLarge:
      "Le fichier est trop volumineux. La taille maximale autorisée est de {maxSize} Mo.",
    summaryPotentialIssue:
      "Une erreur s’est produite lors de la génération du résumé.",

    generatingSummary: "Génération du résumé...",

    policySubtitle: "Correspondance stricte entre entrée et sortie",
    allowedUploadsLabel: "Téléversements autorisés :",
    inlineInputLabel: "Entrée inline :",
    rejectedAutomaticallyLabel: "Rejetés automatiquement :",
    outputRuleLabel: "Règle de sortie :",
    inlineInputValue: "traité comme .txt",
    rejectedAutomaticallyValue:
      ".png et tous les types de fichiers non pris en charge",
    outputRuleValue:
      "l’extension de sortie doit toujours être identique à l’extension d’entrée",

    summaryOutputTitle: "Résultat du résumé",
    previewEmpty: "Votre résumé généré apparaîtra ici.",
    outputExtensionLabel: "Extension de sortie :",

    inlineSummaryIntro: "Résumé généré à partir du texte inline.",
    fileSummaryIntro: "Résumé généré à partir de {filename}.",
    translatedPreviewLabel: "Aperçu :",
    inputExtensionLabel: "Extension d’entrée :",
    outputExtensionResultLabel: "Extension de sortie :",
    preservedExtensionMessage:
      "Le format de sortie reste identique à celui du fichier téléversé.",
  },
};

export const translatePageTranslations = {
  en: {
    badge: "Translate content naturally",
    title: "Translate documents or text to another language",
    description: "Upload a PDF, Word document, or paste a text.",

    fileMode: "Upload file",
    textMode: "Type or paste text",

    targetLanguageLabel: "Translate to",
    targetLanguagePlaceholder: "Select a language",
    targetLanguageHelp:
      "Choose from the languages ReDOCX explicitly supports. Each option uses a canonical language tag and a translation quality-review pass.",

    uploadTitle: "Upload content to translate",
    allowedFileInputs: "Allowed: .pdf and .docx.",
    outputExtensionWillBe: "Output extension will be",

    pasteTextLabel: "Paste text to translate",
    pasteTextPlaceholder: "Paste or type your text here...",

    unsupportedFileType:
      "Unsupported file type: {ext}. Only .pdf and .docx uploads are allowed. PNG and other image formats are rejected.",
    fileTooLarge: "File is too large. Maximum allowed size is {maxSize} MB.",
    targetLanguageRequired: "Please enter a target language.",
    translationPotentialIssue:
      "Something went wrong while generating the translation.",

    generatingTranslation: "Generating translation...",

    policySubtitle: "Strict input and output matching",
    allowedUploadsLabel: "Allowed uploads:",
    inlineInputLabel: "Inline input:",
    rejectedAutomaticallyLabel: "Rejected automatically:",
    outputRuleLabel: "Output rule:",
    inlineInputValue: "treated as .txt",
    rejectedAutomaticallyValue: ".png and all unsupported file types",
    outputRuleValue: "output extension must always equal input extension",

    translationOutputTitle: "Translation output",
    previewEmpty: "Your generated translation will appear here.",
    outputExtensionLabel: "Output extension:",

    inlineTranslationIntro: "Translation generated from inline text.",
    fileTranslationIntro: "Translation generated from {filename}.",
    targetLanguageResultLabel: "Target language:",
    translatedPreviewLabel: "Translated preview:",
    inputExtensionLabel: "Input extension:",
    outputExtensionResultLabel: "Output extension:",
    preservedExtensionMessage:
      "The translated output keeps the same extension as the uploaded input.",

    languageOptions: [
      { code: "en", label: "English" },
      { code: "fr", label: "French" },
      { code: "es", label: "Spanish" },
      { code: "de", label: "German" },
      { code: "pt-PT", label: "European Portuguese" },
      { code: "pt-BR", label: "Brazilian Portuguese" },
      { code: "ar", label: "Arabic" },
      { code: "zh-Hans", label: "Simplified Chinese" },
      { code: "zh-Hant", label: "Traditional Chinese" },
      { code: "ja", label: "Japanese" },
      { code: "ko", label: "Korean" },
      { code: "hi", label: "Hindi" },
      { code: "yo", label: "Yoruba" },
      { code: "ha", label: "Hausa" },
      { code: "ig", label: "Igbo" },
      { code: "sw", label: "Swahili" },
      { code: "tr", label: "Turkish" },
      { code: "ru", label: "Russian" },
      { code: "it", label: "Italian" },
      { code: "nl", label: "Dutch" },
    ],
  },
  fr: {
    badge: "Traduire le contenu naturellement",
    title: "Traduisez des documents ou du texte dans une autre langue",
    description: "Importez un PDF ou un document Word, ou collez du texte.",

    fileMode: "Téléverser un fichier",
    textMode: "Saisir ou coller du texte",

    targetLanguageLabel: "Traduire vers",
    targetLanguagePlaceholder: "Sélectionnez une langue",
    targetLanguageHelp:
      "Choisissez parmi les langues explicitement prises en charge par ReDOCX. Chaque option utilise une balise de langue canonique et une passe de contrôle qualité.",

    uploadTitle: "Téléverser un contenu à traduire",
    allowedFileInputs: "Autorisés : .pdf et .docx.",
    outputExtensionWillBe: "L’extension de sortie sera",

    pasteTextLabel: "Coller le texte à traduire",
    pasteTextPlaceholder: "Collez ou saisissez votre texte ici...",

    unsupportedFileType:
      "Type de fichier non pris en charge : {ext}. Seuls les fichiers .pdf et .docx sont autorisés. Les formats PNG et autres images sont rejetés.",
    fileTooLarge:
      "Le fichier est trop volumineux. La taille maximale autorisée est de {maxSize} Mo.",
    targetLanguageRequired: "Veuillez saisir une langue cible.",
    translationPotentialIssue:
      "Une erreur s’est produite lors de la génération de la traduction.",

    generatingTranslation: "Génération de la traduction...",

    policySubtitle: "Correspondance stricte entre entrée et sortie",
    allowedUploadsLabel: "Téléversements autorisés :",
    inlineInputLabel: "Entrée inline :",
    rejectedAutomaticallyLabel: "Rejetés automatiquement :",
    outputRuleLabel: "Règle de sortie :",
    inlineInputValue: "traité comme .txt",
    rejectedAutomaticallyValue:
      ".png et tous les types de fichiers non pris en charge",
    outputRuleValue:
      "l’extension de sortie doit toujours être identique à l’extension d’entrée",

    translationOutputTitle: "Résultat de la traduction",
    previewEmpty: "Votre traduction générée apparaîtra ici.",
    outputExtensionLabel: "Extension de sortie :",

    inlineTranslationIntro: "Traduction générée à partir du texte inline.",
    fileTranslationIntro: "Traduction générée à partir de {filename}.",
    targetLanguageResultLabel: "Langue cible :",
    translatedPreviewLabel: "Aperçu traduit :",
    inputExtensionLabel: "Extension d’entrée :",
    outputExtensionResultLabel: "Extension de sortie :",
    preservedExtensionMessage:
      "Le résultat traduit conserve la même extension que l’entrée téléversée.",

    languageOptions: [
      { code: "en", label: "Anglais" },
      { code: "fr", label: "Français" },
      { code: "es", label: "Espagnol" },
      { code: "de", label: "Allemand" },
      { code: "pt-PT", label: "Portugais européen" },
      { code: "pt-BR", label: "Portugais brésilien" },
      { code: "ar", label: "Arabe" },
      { code: "zh-Hans", label: "Chinois simplifié" },
      { code: "zh-Hant", label: "Chinois traditionnel" },
      { code: "ja", label: "Japonais" },
      { code: "ko", label: "Coréen" },
      { code: "hi", label: "Hindi" },
      { code: "yo", label: "Yoruba" },
      { code: "ha", label: "Haoussa" },
      { code: "ig", label: "Igbo" },
      { code: "sw", label: "Swahili" },
      { code: "tr", label: "Turc" },
      { code: "ru", label: "Russe" },
      { code: "it", label: "Italien" },
      { code: "nl", label: "Néerlandais" },
    ],
  },
};
export const transcribePageTranslations = {
  en: {
    badge: "Speech to Text",
    title: "Transcribe audio, video, or live speech",
    description:
      "Upload audio or video or record directly from your device microphone and transcribe.",
    uploadTitle: "Upload audio or video",
    uploadHint: "Click to upload or drag files here",
    dismissError: "Dismiss notification",
    microphoneTitle: "Speak directly",
    startRecording: "Start recording",
    stopRecording: "Stop recording",
    recordingNow: "Recording",
    preparingMicrophone: "Preparing recording",
    microphoneRecordingReady: "Recording captured and ready to transcribe.",
    microphonePermissionDenied:
      "Microphone access was denied. Allow microphone permission for this site and try again.",
    microphoneNotFound: "No microphone was detected on this device.",
    microphoneUnavailable:
      "The microphone is currently unavailable or is being used by another application.",
    microphoneUnsupported:
      "This browser does not support secure microphone recording for transcription.",
    microphoneSecureContextRequired:
      "Microphone recording requires a secure HTTPS connection (or localhost during development).",
    microphoneFormatUnsupported:
      "This browser cannot record in a media format supported by the Transcribe service.",
    microphoneRecordingFailed:
      "The microphone recording could not be completed. Please try again.",
    stopRecordingBeforeUpload:
      "Stop the current microphone recording before selecting upload files.",
    sourceLabel: "Source:",
    microphoneSourceLabel: "Microphone recording",
    unsupportedFileType: "Unsupported file type: {ext}",
    fileTooLarge:
      "File is too large, maximum size for this media type is {maxSize} MB",
    mediaTooLong:
      "Media is too long, maximum duration for this media type is {maxDuration}",
    couldNotReadDuration:
      "Could not read media duration, Please try another file",
    chooseFileToTranscribe:
      "Please choose an audio/video file or record speech with your microphone",
    transcriptionPotentialIssue: "Transcription request failed",
    validatingMedia: "Checking media",
    transcriptOutput: "Transcript output",
    previewText: "Your transcript will appear here.",

    transcriptOptionsTitle: "Transcription options",
    transcriptOptionsSubtitle: "Choose how the transcript should be processed",
    preserveFillerWordsLabel: "Preserve filler words",
    preserveFillerWordsHelp: "Keep words like “um”, “uh”, and similar fillers",
    removeBackgroundNoiseLabel: "Remove background noise",
    removeBackgroundNoiseHelp:
      "Apply optional minimal background-noise cleanup",
    diarizeSpeakersLabel: "Separate speakers",
    diarizeSpeakersHelp:
      "Separate speakers only when they are acoustically detectable",

    transcriptReady: "Transcript ready",
    transcriptReadyText:
      "The spoken content has been converted into written text",
    transcriptMetaLabel: "Transcript output",
    transcriptMetaValue:
      "Inline text, synchronized subtitles, and .pdf download",
    synchronizedPlaybackTitle: "Synchronized media playback",
    subtitlesLabel: "Timed subtitles",
    downloadPdfTranscript: "Download PDF transcript",
    detectedTypeLabel: "Detected media type",
    durationLabel: "Duration",
    audioType: "Audio",
    videoType: "Video",
    unknownType: "Unknown",
    batchFileLabel: "File {index}",
    batchPlanNames: {
      personal: "Personal",
      business: "Business",
      enterprise: "Enterprise",
    },
    batchProcessingModes: {
      concurrent: "concurrent",
      sequential: "sequential",
    },
    batchResultLabels: {
      succeeded: "succeeded",
      failed: "failed",
      plan: "plan",
      workers: "workers",
      processedSuccessfully: "Processed successfully.",
      fileFailed: "This file failed.",
      downloadReady: "Download ready",
      downloadOutput: "Download output",
      resultReady: "Result ready",
      convertedOutput: "Processed output",
      noOutput:
        "Processing succeeded, but the response contained neither a downloadable artifact nor displayable result content.",
      downloadableOutputs: "downloadable output",
      inlineResults: "inline result",
    },
  },
  fr: {
    badge: "Voix en texte",
    title: "Transcrire l’audio, la vidéo ou la parole en direct",
    description:
      "Téléversez un fichier audio ou vidéo ou enregistrez directement depuis le microphone de votre appareil et transcrivez.",
    uploadTitle: "Téléverser un fichier audio ou vidéo",
    uploadHint: "Cliquez pour téléverser ou glissez vos fichiers ici",
    dismissError: "Fermer la notification",
    microphoneTitle: "Parler directement",
    startRecording: "Démarrer l’enregistrement",
    stopRecording: "Arrêter l’enregistrement",
    recordingNow: "Enregistrement",
    preparingMicrophone: "Préparation de l’enregistrement",
    microphoneRecordingReady: "Enregistrement capturé et prêt à transcrire.",
    microphonePermissionDenied:
      "L’accès au microphone a été refusé. Autorisez le microphone pour ce site puis réessayez.",
    microphoneNotFound: "Aucun microphone n’a été détecté sur cet appareil.",
    microphoneUnavailable:
      "Le microphone est actuellement indisponible ou utilisé par une autre application.",
    microphoneUnsupported:
      "Ce navigateur ne prend pas en charge l’enregistrement sécurisé du microphone pour la transcription.",
    microphoneSecureContextRequired:
      "L’enregistrement du microphone nécessite une connexion HTTPS sécurisée (ou localhost en développement).",
    microphoneFormatUnsupported:
      "Ce navigateur ne peut pas enregistrer dans un format multimédia pris en charge par le service de transcription.",
    microphoneRecordingFailed:
      "L’enregistrement du microphone n’a pas pu être terminé. Veuillez réessayer.",
    stopRecordingBeforeUpload:
      "Arrêtez l’enregistrement microphone en cours avant de sélectionner des fichiers à téléverser.",
    sourceLabel: "Source :",
    microphoneSourceLabel: "Enregistrement microphone",
    unsupportedFileType: "Type de fichier non pris en charge: {ext}",
    fileTooLarge:
      "Le fichier est trop volumineux, la taille maximale pour ce type de média est de {maxSize} Mo",
    mediaTooLong:
      "Le média est trop long, la durée maximale pour ce type de média est de {maxDuration}",
    couldNotReadDuration:
      "Impossible de lire la durée du média, veuillez essayer un autre fichier",
    chooseFileToTranscribe:
      "Veuillez choisir un fichier audio/vidéo ou enregistrer votre voix avec le microphone",
    transcriptionPotentialIssue: "La requête de transcription a échoué",
    validatingMedia: "Vérification du média",
    transcriptOutput: "Résultat de la transcription",
    previewText: "Votre transcription apparaîtra ici.",

    transcriptOptionsTitle: "Options de transcription",
    transcriptOptionsSubtitle:
      "Choisissez comment la transcription doit être traitée",
    preserveFillerWordsLabel: "Préserver les mots de remplissage",
    preserveFillerWordsHelp:
      "Conserver les mots comme « euh », « hum » et équivalents",
    removeBackgroundNoiseLabel: "Réduire le bruit de fond",
    removeBackgroundNoiseHelp:
      "Appliquer un nettoyage minimal et optionnel du bruit de fond",
    diarizeSpeakersLabel: "Séparer les intervenants",
    diarizeSpeakersHelp:
      "Séparer les intervenants uniquement lorsqu’ils sont détectables acoustiquement",

    transcriptReady: "Transcription prête",
    transcriptReadyText: "Le contenu parlé a été converti en texte écrit",
    transcriptMetaLabel: "Sortie de transcription",
    transcriptMetaValue:
      "Texte inline, sous-titres synchronisés et téléchargement PDF",
    synchronizedPlaybackTitle: "Lecture multimédia synchronisée",
    subtitlesLabel: "Sous-titres minutés",
    downloadPdfTranscript: "Télécharger la transcription PDF",
    detectedTypeLabel: "Type de média détecté",
    durationLabel: "Durée",
    audioType: "Audio",
    videoType: "Vidéo",
    unknownType: "Inconnu",
    batchFileLabel: "Fichier {index}",
    batchPlanNames: {
      personal: "Personnel",
      business: "Entreprise",
      enterprise: "Grande entreprise",
    },
    batchProcessingModes: {
      concurrent: "en parallèle",
      sequential: "séquentiel",
    },
    batchResultLabels: {
      succeeded: "succès",
      failed: "en échec",
      plan: "offre",
      workers: "processus",
      processedSuccessfully: "Traitement terminé avec succès.",
      fileFailed: "Le traitement de ce fichier a échoué.",
      downloadReady: "Téléchargement prêt",
      downloadOutput: "Télécharger le résultat",
      resultReady: "Résultat prêt",
      convertedOutput: "Résultat du traitement",
      noOutput:
        "Le traitement a réussi, mais aucun fichier téléchargeable ni contenu affichable n’a été retourné.",
      downloadableOutputs: "téléchargement",
      inlineResults: "résultat",
    },
  },
};
export const redactPageTranslations = {
  en: {
    badge: "Privacy-first black-box redaction",
    title: "Redact sensitive data and information",
    description:
      "Upload files or documents to redact sensitive data and information",
    uploadTitle: "Upload file or document",
    allowedFileInputs: "Allowed: .pdf, .docx, .jpg, .jpeg, .png.",
    outputExtensionWillBe: "Output extension will be",
    unsupportedFileType:
      "Unsupported file type: {ext}. Only .pdf, .docx, .jpg, .jpeg, and .png are allowed.",
    fileTooLarge: "File is too large. Maximum allowed size is {maxSize} MB.",
    chooseFileToRedact: "Please choose a file to redact.",
    redactionPotentialIssue: "Something went wrong while processing redaction.",
    redactAction: "Redact document",
    generating: "Redacting...",
    reviewing: "Processing review...",
    finalizing: "Finalizing...",
    processAndReview: "Process and review",
    finalizeAction: "Generate final file",
    resultTitle: "Redaction output",
    previewEmpty:
      "Your provisional or final redacted file will appear here together with grouped review items.",
    policySubtitle: "Strict privacy processing rules",
    allowedUploadsLabel: "Allowed uploads:",
    outputRuleLabel: "Output rule:",
    outputRuleValue: "output extension must always equal input extension",
    docTypeLabel: "Document type",
    detectingDocumentType: "Detecting document type...",
    documentTypeAutoDetected:
      "Auto-detected ({confidence}% confidence). You can override it if needed.",
    documentTypeDetectionFallback:
      "A reliable type could not be determined. General document was selected; you can override it.",
    sensitiveTargetsLabel: "Sensitive data to redact",
    exclusionsLabel: "Type characters to redact",
    exactCustomTextHint:
      "Case-sensitive, use commas to separate entries.",
    customTextNotFoundTitle: "Custom text could not be found",
    customTextNotFoundDescription:
      "The entries below could not be found as exact matches in this document. Any other selected matches were redacted.",
    customTextNotFoundItem: "could not be found in this document.",
    selectedTargetsLabel: "Selected targets:",
    fileAcceptedLabel: "File accepted",
    downloadReady: "Download ready",
    outputReadyText: "Your final redacted file is ready to download.",
    missingDownloadUrl:
      "Processing finished, but the backend did not return a download URL.",
    processedFile: "Processed file",
    inputFile: "Input file(s)",
    inputExtension: "Input extension",
    outputExtension: "Output extension",
    documentTypeResult: "Document type",
    exclusionsCount: "Items left visible count",
    rulesApplied: "Redaction was generated from the reviewed selection set.",
    fileTypeLabel: "Detected type:",
    selectAll: "Select all",
    clearAll: "Clear all",

    provisionalReady: "Provisional redacted file ready",
    finalReady: "Final redacted file ready",
    reviewTitle: "Review grouped redaction items",
    reviewHint:
      "Checked items stay redacted everywhere they appear. Unchecked items stay visible everywhere they appear.",
    reviewItemsLabel: "Grouped review items",
    processedPreviewTitle: "Processed document preview",
    docxPreviewNotice:
      "DOCX preview is shown using a generated PDF preview for review. Final download remains DOCX.",
    approveAll: "Approve all",
    clearApproved: "Clear all",
    approvedCountLabel: "Approved items",
    deselectedCountLabel: "Deselected items",
    occurrencesLabel: "Occurrences",
    noCandidates:
      "No grouped sensitive items were detected for the current settings.",
  },
  fr: {
    badge: "Caviardage en boîte noire axé sur la confidentialité",
    title: "Caviarder les données et informations sensibles",
    description:
      "Téléversez vos fichiers ou documents pour caviarder les informations sensibles",
    uploadTitle: "Téléverser un fichier ou un document",
    allowedFileInputs: "Autorisés : .pdf, .docx, .jpg, .jpeg, .png.",
    outputExtensionWillBe: "L’extension de sortie sera",
    unsupportedFileType:
      "Type de fichier non pris en charge : {ext}. Seuls .pdf, .docx, .jpg, .jpeg et .png sont autorisés.",
    fileTooLarge:
      "Le fichier est trop volumineux. La taille maximale autorisée est de {maxSize} MB.",
    chooseFileToRedact: "Veuillez choisir un fichier à caviarder.",
    redactionPotentialIssue:
      "Une erreur s’est produite pendant le traitement du caviardage.",
    redactAction: "Caviarder le document",
    generating: "Caviardage...",
    reviewing: "Préparation de la révision...",
    finalizing: "Finalisation...",
    processAndReview: "Traiter et réviser",
    finalizeAction: "Générer le fichier final",
    resultTitle: "Sortie du caviardage",
    previewEmpty:
      "Votre fichier caviardé provisoire ou final apparaîtra ici avec les éléments groupés à réviser.",
    policySubtitle: "Règles strictes de traitement confidentiel",
    allowedUploadsLabel: "Téléversements autorisés :",
    outputRuleLabel: "Règle de sortie :",
    outputRuleValue:
      "l’extension de sortie doit toujours être identique à l’extension d’entrée",
    docTypeLabel: "Type de document",
    detectingDocumentType: "Détection automatique du type de document...",
    documentTypeAutoDetected:
      "Détecté automatiquement ({confidence}% de confiance). Vous pouvez le modifier si nécessaire.",
    documentTypeDetectionFallback:
      "Aucun type suffisamment fiable n’a pu être déterminé. Document général a été sélectionné ; vous pouvez le modifier.",
    sensitiveTargetsLabel: "Données sensibles à caviarder",
    exclusionsLabel: "Saisir les caractères à caviarder",
    exactCustomTextHint:
      "Respectez la casse et séparez les entrées par des virgules.",
    customTextNotFoundTitle: "Texte personnalisé introuvable",
    customTextNotFoundDescription:
      "Les entrées ci-dessous n’ont pas été trouvées comme correspondances exactes dans ce document. Les autres correspondances sélectionnées ont été caviardées.",
    customTextNotFoundItem: "est introuvable dans ce document.",
    selectedTargetsLabel: "Cibles sélectionnées :",
    fileAcceptedLabel: "Fichier accepté",
    downloadReady: "Téléchargement prêt",
    outputReadyText: "Votre fichier caviardé final est prêt à être téléchargé.",
    missingDownloadUrl:
      "Le traitement est terminé, mais le backend n’a pas renvoyé d’URL de téléchargement.",
    processedFile: "Fichier traité",
    inputFile: "Fichier(s) d’entrée",
    inputExtension: "Extension d’entrée",
    outputExtension: "Extension de sortie",
    documentTypeResult: "Type de document",
    exclusionsCount: "Nombre d’éléments laissés visibles",
    rulesApplied:
      "Le caviardage a été généré à partir de l’ensemble sélectionné après révision.",
    fileTypeLabel: "Type détecté :",
    selectAll: "Tout sélectionner",
    clearAll: "Tout effacer",

    provisionalReady: "Fichier caviardé provisoire prêt",
    finalReady: "Fichier caviardé final prêt",
    reviewTitle: "Réviser les éléments groupés à caviarder",
    reviewHint:
      "Les éléments cochés restent caviardés partout où ils apparaissent. Les éléments décochés restent visibles partout où ils apparaissent.",
    reviewItemsLabel: "Éléments groupés à réviser",
    processedPreviewTitle: "Aperçu du document traité",
    docxPreviewNotice:
      "L’aperçu DOCX est affiché à l’aide d’un aperçu PDF généré pour la révision. Le téléchargement final reste en DOCX.",
    approveAll: "Tout approuver",
    clearApproved: "Tout effacer",
    approvedCountLabel: "Éléments approuvés",
    deselectedCountLabel: "Éléments désélectionnés",
    occurrencesLabel: "Occurrences",
    noCandidates:
      "Aucun élément sensible groupé n’a été détecté pour les paramètres actuels.",
  },
};

export const dataMaskPageTranslations = {
  en: {
    badge: "Privacy-first asterisk data masking",
    title: "Mask sensitive data and information",
    description:
      "Upload files or documents to mask sensitive data and information",
    uploadTitle: "Upload file or document",
    allowedFileInputs: "Allowed: .pdf, .docx, .jpg, .jpeg, .png.",
    outputExtensionWillBe: "Output extension will be",
    unsupportedFileType:
      "Unsupported file type: {ext}. Only .pdf, .docx, .jpg, .jpeg, and .png are allowed.",
    fileTooLarge: "File is too large. Maximum allowed size is {maxSize} MB.",
    chooseFileToMask: "Please choose a file to mask.",
    maskingPotentialIssue:
      "Something went wrong while processing data masking.",
    maskAction: "Mask document",
    generating: "Masking...",
    reviewing: "Processing review...",
    finalizing: "Finalizing...",
    processAndReview: "Process and review",
    finalizeAction: "Generate final file",
    resultTitle: "Data masking output",
    previewEmpty:
      "Your provisional or final masked file will appear here together with grouped review items.",
    policySubtitle: "Strict privacy processing rules",
    allowedUploadsLabel: "Allowed uploads:",
    outputRuleLabel: "Output rule:",
    outputRuleValue: "output extension must always equal input extension",
    docTypeLabel: "Document type",
    detectingDocumentType: "Detecting document type...",
    documentTypeAutoDetected:
      "Auto-detected ({confidence}% confidence). You can override it if needed.",
    documentTypeDetectionFallback:
      "A reliable type could not be determined. General document was selected; you can override it.",
    sensitiveTargetsLabel: "Sensitive data to mask",
    coverageNote:
      "National / government ID includes country-specific identifiers such as US SSNs, Canadian SINs, UK NINs, and equivalent supported IDs. Signature includes typed and visual signatures.",
    exclusionsLabel: "Type characters to mask",
    exactCustomTextHint: "Case-sensitive, use commas to separate entries.",
    customTextNotFoundTitle: "Custom text could not be found",
    customTextNotFoundDescription:
      "The entries below could not be found as exact matches in this document. Any other selected matches were masked.",
    customTextNotFoundItem: "could not be found in this document.",
    exclusionsPlaceholder:
      "Optional: enter words, characters, or numbers to mask, one per line or comma-separated.",
    selectedTargetsLabel: "Selected targets:",
    fileAcceptedLabel: "File accepted",
    downloadReady: "Download ready",
    outputReadyText: "Your final masked file is ready to download.",
    missingDownloadUrl:
      "Processing finished, but the backend did not return a download URL.",
    processedFile: "Processed file",
    inputFile: "Input file(s)",
    inputExtension: "Input extension",
    outputExtension: "Output extension",
    documentTypeResult: "Document type",
    exclusionsCount: "Items left visible count",
    customMaskCount: "Custom mask items",
    rulesApplied: "Masking was generated from the reviewed selection set.",
    fileTypeLabel: "Detected type:",
    selectAll: "Select all",
    clearAll: "Clear all",

    provisionalReady: "Provisional masked file ready",
    finalReady: "Final masked file ready",
    reviewTitle: "Review grouped masking items",
    reviewHint:
      "Checked items stay masked everywhere they appear. Unchecked items stay visible everywhere they appear.",
    reviewItemsLabel: "Grouped review items",
    processedPreviewTitle: "Processed document preview",
    docxPreviewNotice:
      "DOCX preview is shown using a generated PDF preview for review. Final download remains DOCX.",
    approveAll: "Approve all",
    clearApproved: "Clear all",
    approvedCountLabel: "Approved items",
    deselectedCountLabel: "Deselected items",
    occurrencesLabel: "Occurrences",
    noCandidates:
      "No grouped sensitive items were detected for the current settings.",
  },
  fr: {
    badge: "Masquage par astérisques axé sur la confidentialité",
    title: "Masquer les données et informations sensibles",
    description:
      "Importez des fichiers ou des documents pour masquer les données et les informations sensibles.",
    uploadTitle: "Téléverser un fichier ou un document",
    allowedFileInputs: "Autorisés : .pdf, .docx, .jpg, .jpeg, .png.",
    outputExtensionWillBe: "L’extension de sortie sera",
    unsupportedFileType:
      "Type de fichier non pris en charge : {ext}. Seuls .pdf, .docx, .jpg, .jpeg et .png sont autorisés.",
    fileTooLarge:
      "Le fichier est trop volumineux. La taille maximale autorisée est de {maxSize} MB.",
    chooseFileToMask: "Veuillez choisir un fichier à masquer.",
    maskingPotentialIssue:
      "Une erreur s’est produite pendant le traitement du masquage.",
    maskAction: "Masquer le document",
    generating: "Masquage...",
    reviewing: "Préparation de la révision...",
    finalizing: "Finalisation...",
    processAndReview: "Traiter et réviser",
    finalizeAction: "Générer le fichier final",
    resultTitle: "Sortie du masquage",
    previewEmpty:
      "Votre fichier masqué provisoire ou final apparaîtra ici avec les éléments groupés à réviser.",
    policySubtitle: "Règles strictes de traitement confidentiel",
    allowedUploadsLabel: "Téléversements autorisés :",
    outputRuleLabel: "Règle de sortie :",
    outputRuleValue:
      "l’extension de sortie doit toujours être identique à l’extension d’entrée",
    docTypeLabel: "Type de document",
    detectingDocumentType: "Détection automatique du type de document...",
    documentTypeAutoDetected:
      "Détecté automatiquement ({confidence}% de confiance). Vous pouvez le modifier si nécessaire.",
    documentTypeDetectionFallback:
      "Aucun type suffisamment fiable n’a pu être déterminé. Document général a été sélectionné ; vous pouvez le modifier.",
    sensitiveTargetsLabel: "Données sensibles à masquer",
    coverageNote:
      "L’identifiant national / officiel comprend les identifiants propres à chaque pays, tels que le SSN américain, le NAS canadien, le NIN britannique et leurs équivalents pris en charge. La signature comprend les signatures saisies et visuelles.",
    exclusionsLabel: "Saisir les caractères à masquer",
    exactCustomTextHint:
      "Respectez la casse et séparez les entrées par des virgules.",
    customTextNotFoundTitle: "Texte personnalisé introuvable",
    customTextNotFoundDescription:
      "Les entrées ci-dessous n’ont pas été trouvées comme correspondances exactes dans ce document. Les autres correspondances sélectionnées ont été masquées.",
    customTextNotFoundItem: "est introuvable dans ce document.",
    exclusionsPlaceholder:
      "Optionnel : saisissez les mots, caractères ou nombres à masquer, une par ligne ou séparés par des virgules.",
    selectedTargetsLabel: "Cibles sélectionnées :",
    fileAcceptedLabel: "Fichier accepté",
    downloadReady: "Téléchargement prêt",
    outputReadyText: "Votre fichier masqué final est prêt à être téléchargé.",
    missingDownloadUrl:
      "Le traitement est terminé, mais le backend n’a pas renvoyé d’URL de téléchargement.",
    processedFile: "Fichier traité",
    inputFile: "Fichier(s) d’entrée",
    inputExtension: "Extension d’entrée",
    outputExtension: "Extension de sortie",
    documentTypeResult: "Type de document",
    exclusionsCount: "Nombre d’éléments laissés visibles",
    customMaskCount: "Éléments personnalisés à masquer",
    rulesApplied:
      "Le masquage a été généré à partir de l’ensemble sélectionné après révision.",
    fileTypeLabel: "Type détecté :",
    selectAll: "Tout sélectionner",
    clearAll: "Tout effacer",

    provisionalReady: "Fichier masqué provisoire prêt",
    finalReady: "Fichier masqué final prêt",
    reviewTitle: "Réviser les éléments groupés à masquer",
    reviewHint:
      "Les éléments cochés restent masqués partout où ils apparaissent. Les éléments décochés restent visibles partout où ils apparaissent.",
    reviewItemsLabel: "Éléments groupés à réviser",
    processedPreviewTitle: "Aperçu du document traité",
    docxPreviewNotice:
      "L’aperçu DOCX est affiché à l’aide d’un aperçu PDF généré pour la révision. Le téléchargement final reste en DOCX.",
    approveAll: "Tout approuver",
    clearApproved: "Tout effacer",
    approvedCountLabel: "Éléments approuvés",
    deselectedCountLabel: "Éléments désélectionnés",
    occurrencesLabel: "Occurrences",
    noCandidates:
      "Aucun élément sensible groupé n’a été détecté pour les paramètres actuels.",
  },
};
export const structuredExtractionPageTranslations = {
  en: {
    badge: "Structured document extraction",
    title: "Extract structured data from documents",
    description:
      "Upload files or document and export extracted fields, tables, and records",
    uploadTitle: "Upload document to extract",
    allowedFileInputs:
      "Allowed inputs: .pdf, .docx, .jpg, .jpeg, .png. Upload 1 to {maxFiles} documents.",
    extractionOutput: "Extraction result",
    previewText: "Your extracted data will appear here",
    extractAction: "Extract data",
    extracting: "Extracting",
    extractionLabel: "Extraction:",
    extractionCompleted: "Structured extraction completed",

    unsupportedFileType:
      "Unsupported file type: {ext}. Only .pdf, .docx, .jpg, .jpeg, and .png are allowed",
    fileTooLarge: "File is too large, maximum allowed size is {maxSize} MB",
    chooseFileToExtract: "Please choose a file to extract from",
    documentClassRequired:
      "Choose Auto-detect or select at least one document type",
    extractionPotentialIssue:
      "Something went wrong while extracting structured data",
    missingDownloadUrl:
      "Extraction finished, but the backend did not return a download URL",

    detectedType: "Detected type:",
    outputFormatLabel: "Download format",
    outputFormatHelp: "Choose the file format you want to download",
    outputFormatExamples:
      "Examples: JSON for apps, CSV for spreadsheets, Excel for review workbooks",
    resultShapeLabel: "Output layout",
    resultShapeHelp: "Choose how the extracted data should be organized",
    resultShapeExamples:
      "Not sure? Keep Advanced options closed and use the Excel-ready default.",
    documentClassesLabel: "Document types",
    documentClassesHelp:
      "Select the document type that best matches your file, select more than one only if the file combines document types",
    documentClassesEmptyHelp: "At least one document type is required",
    documentClassesExamples:
      "Examples: Invoice, Bank statement, Contract, KYC document",
    searchDocumentClassesPlaceholder: "Search document types",
    selectedFieldsLabel: "Fields to extract",
    selectedFieldsHelp:
      "Optional, leave empty to extract all detected fields and add fields only when you know exactly what you need",
    selectedFieldsExamples: "Examples: invoice_number, invoice_date, total",
    selectedFieldsPlaceholder:
      "Optional, enter fields to extract and leave empty to extract detected fields",
    suggestedFieldsLabel: "Suggested fields",
    suggestedFieldsHelp:
      "Click common fields for the selected document type, suggestions are intentionally short to keep the page simple",
    suggestedFieldsExamples: "You can still type any custom field above",
    clearFields: "Clear fields",

    inputFile: "Input file(s)",
    inputExtension: "Input extension",
    documentClassesResult: "Document types",
    resultShapeResult: "Output layout",
    outputFormatResult: "Download format",
    selectedFieldsResult: "Fields to extract",
    extractedFile: "Extracted file",
    allDetectedFields: "All detected fields",
    outputReadyText: "Your structured extraction file is ready to download",
    humanReviewRequired:
      "Human review is required before relying on or exporting the extracted data",
    downloadReady: "Download ready",

    outputFormatsTitle: "Outputs",
    reviewTitle: "Review",
    reviewValue: "Required",
    knowledgeTitle: "Knowledge",
    knowledgeValue: "Source-only",

    pdfDocument: "PDF document",
    wordDocument: "Word document",
    jpgImage: "JPG image",
    jpegImage: "JPEG image",
    pngImage: "PNG image",
    unknownFile: "Unknown file",

    structuredExtractionUx: {
      documentTypeLabel: "Document type",
      autoDetectDocumentType: "Auto-detect document type",
      autoDetectDocumentTypeHelp:
        "Recommended. ReDOCX will inspect the file and use the best matching extraction strategy.",
      advancedOptions: "Advanced options",
      advancedOptionsHelp:
        "Use these only when you need a specific output format, result shape, document class, or exact fields.",
      simpleFlowHelp:
        "Upload a document, let ReDOCX detect the type, then download an Excel-ready extraction.",
      outputFormatLabels: {
        json: "Developer JSON",
        csv: "CSV spreadsheet",
        xlsx: "Excel workbook",
      },
      resultShapeLabels: {
        machine_readable: "Full technical JSON",
        key_value_fields: "Simple fields",
        tables: "Tables only",
        row_based_records: "Spreadsheet rows",
      },
      previewGeneratedTitle: "Generated preview",
      previewGeneratedBody:
        "Review the extracted data before downloading the file.",
      previewCoverage:
        "Showing {rowCount} extracted row(s) across {columnCount} column(s).",
      viewStructuredJson: "View structured JSON",
      previewShortened:
        "Preview shortened. Download the full file to see all rows.",
      selectedFieldStatusTitle: "Selected field status",
      selectedFieldStatusHelp:
        "Requested fields are marked as found, not found, or low confidence with evidence when available.",
      fieldStatusFound: "Found",
      fieldStatusNotFound: "Not found",
      fieldStatusLowConfidence: "Low confidence",
      fieldStatusEvidence: "Evidence",
      fieldStatusNoEvidence: "No evidence excerpt available",
      fieldStatusValue: "Value",
      extractionQuality: "Extraction coverage",
      reviewNotes: "Review notes",
      qualityHelp:
        "Coverage shows how many requested fields were found. Always compare important values with the source.",
      notApplicable: "Not applicable",
    },

    outputFormatLabels: {
      json: ".json",
      csv: ".csv",
      xlsx: ".xlsx",
    },

    resultShapeLabels: {
      machine_readable: "Full technical JSON",
      key_value_fields: "Simple fields",
      tables: "Tables only",
      row_based_records: "Spreadsheet rows",
    },

    resultShapeDescriptions: {
      machine_readable:
        "Default includes fields, tables, records, warnings, and evidence in a complete structured file",
      key_value_fields:
        "Best for forms, invoices, receipts, IDs, HR records, and other documents with named fields",
      tables:
        "Best when the document contains visible tables and you mainly want table rows",
      row_based_records:
        "Best for repeated items such as transactions, line items, clauses, tickets, or database-ready rows",
    },

    documentClassLabels: {
      form: "Form",
      memo: "Memo",
      invoice: "Invoice",
      receipt: "Receipt",
      bank_statement: "Bank statement",
      kyc_document: "KYC document",
      id_document: "ID document",
      contract: "Contract",
      legal_record: "Legal record",
      medical_record: "Medical record",
      procurement_document: "Procurement document",
      technical_report: "Technical report",
      incident_report: "Incident report",
      insurance_document: "Insurance document",
      hr_record: "HR record",
      onboarding_document: "Onboarding document",
      ticket: "Ticket",
    },
  },

  fr: {
    badge: "Extraction structurée de documents",
    title: "Extraire des données structurées de documents",
    description:
      "Téléversez des fichiers ou documents et exportez les champs, tableaux et enregistrements extraits",
    uploadTitle: "Téléverser un document à extraire",
    allowedFileInputs:
      "Entrées autorisées : .pdf, .docx, .jpg, .jpeg, .png. Téléversez 1 à {maxFiles} documents.",
    extractionOutput: "Résultat de l’extraction",
    previewText: "Vos données extraites apparaîtront ici",
    extractAction: "Extraire les données",
    extracting: "Extraction",
    extractionLabel: "Extraction:",
    extractionCompleted: "Extraction structurée terminée",

    unsupportedFileType:
      "Type de fichier non pris en charge: {ext}. Seuls les formats .pdf, .docx, .jpg, .jpeg et .png sont autorisés",
    fileTooLarge:
      "Le fichier est trop volumineux, la taille maximale autorisée est de {maxSize} Mo",
    chooseFileToExtract: "Veuillez choisir un fichier à extraire",
    documentClassRequired:
      "Choisissez la détection automatique ou sélectionnez au moins un type de document",
    extractionPotentialIssue:
      "Une erreur s’est produite lors de l’extraction des données structurées",
    missingDownloadUrl:
      "L’extraction est terminée, mais le backend n’a pas renvoyé d’URL de téléchargement",

    detectedType: "Type détecté:",
    outputFormatLabel: "Format du téléchargement",
    outputFormatHelp: "Choisissez le format du fichier à télécharger",
    outputFormatExamples:
      "Exemples : JSON pour les applications, CSV pour les feuilles de calcul, Excel pour les classeurs de révision",
    resultShapeLabel: "Organisation de la sortie",
    resultShapeHelp:
      "Choisissez comment les données extraites doivent être organisées",
    resultShapeExamples:
      "Vous hésitez ? Gardez les options avancées fermées et utilisez le réglage prêt pour Excel.",
    documentClassesLabel: "Types de document",
    documentClassesHelp:
      "Sélectionnez le type qui correspond le mieux au fichier, sélectionnez plusieurs types seulement si le fichier combine réellement plusieurs documents",
    documentClassesEmptyHelp: "Au moins un type de document est requis",
    documentClassesExamples:
      "Exemples: Facture, Relevé bancaire, Contrat, Document KYC",
    searchDocumentClassesPlaceholder: "Rechercher des types de document",
    selectedFieldsLabel: "Champs à extraire",
    selectedFieldsHelp:
      "Facultatif, laisser vide pour extraire tous les champs détectés et n'ajouter des champs que lorsque vous savez exactement ce dont vous avez besoin",
    selectedFieldsExamples: "Exemples: invoice_number, invoice_date, total",
    selectedFieldsPlaceholder:
      "Facultatif, saisissez les champs à extraire ou laissez vide pour extraire les champs détectés",
    suggestedFieldsLabel: "Champs suggérés",
    suggestedFieldsHelp:
      "Cliquez sur les champs courants pour le type de document sélectionné, les suggestions sont volontairement courtes pour garder la page simple",
    suggestedFieldsExamples:
      "Vous pouvez toujours saisir un champ personnalisé ci-dessus",
    clearFields: "Effacer les champs",

    inputFile: "Fichier(s) d’entrée",
    inputExtension: "Extension d’entrée",
    documentClassesResult: "Types de document",
    resultShapeResult: "Organisation de la sortie",
    outputFormatResult: "Format du téléchargement",
    selectedFieldsResult: "Champs à extraire",
    extractedFile: "Fichier extrait",
    allDetectedFields: "Tous les champs détectés",
    outputReadyText:
      "Votre fichier d’extraction structurée est prêt à être téléchargé",
    humanReviewRequired:
      "Une révision humaine est requise avant de se fier aux données extraites ou de les exporter",
    downloadReady: "Téléchargement prêt",

    outputFormatsTitle: "Sorties",
    reviewTitle: "Révision",
    reviewValue: "Requise",
    knowledgeTitle: "Connaissance",
    knowledgeValue: "Source uniquement",

    pdfDocument: "Document PDF",
    wordDocument: "Document Word",
    jpgImage: "Image JPG",
    jpegImage: "Image JPEG",
    pngImage: "Image PNG",
    unknownFile: "Fichier inconnu",

    structuredExtractionUx: {
      documentTypeLabel: "Type de document",
      autoDetectDocumentType: "Détecter automatiquement le type de document",
      autoDetectDocumentTypeHelp:
        "Recommandé. ReDOCX inspecte le fichier et applique la meilleure stratégie d’extraction.",
      advancedOptions: "Options avancées",
      advancedOptionsHelp:
        "Utilisez ces options uniquement si vous avez besoin d’un format de sortie, d’une structure, d’une classe de document ou de champs précis.",
      simpleFlowHelp:
        "Importez un document, laissez ReDOCX détecter le type, puis téléchargez une extraction prête pour Excel.",
      outputFormatLabels: {
        json: "JSON développeur",
        csv: "Tableur CSV",
        xlsx: "Classeur Excel",
      },
      resultShapeLabels: {
        machine_readable: "JSON technique complet",
        key_value_fields: "Champs simples",
        tables: "Tableaux uniquement",
        row_based_records: "Lignes de tableur",
      },
      previewGeneratedTitle: "Aperçu généré",
      previewGeneratedBody:
        "Vérifiez les données extraites avant de télécharger le fichier.",
      previewCoverage:
        "Affichage de {rowCount} ligne(s) extraite(s) sur {columnCount} colonne(s).",
      viewStructuredJson: "Voir le JSON structuré",
      previewShortened:
        "Aperçu raccourci. Téléchargez le fichier complet pour voir toutes les lignes.",
      selectedFieldStatusTitle: "Statut des champs sélectionnés",
      selectedFieldStatusHelp:
        "Les champs demandés sont indiqués comme trouvés, non trouvés ou à faible confiance, avec la preuve disponible.",
      fieldStatusFound: "Trouvé",
      fieldStatusNotFound: "Non trouvé",
      fieldStatusLowConfidence: "Faible confiance",
      fieldStatusEvidence: "Preuve",
      fieldStatusNoEvidence: "Aucun extrait de preuve disponible",
      fieldStatusValue: "Valeur",
      extractionQuality: "Couverture de l’extraction",
      reviewNotes: "Notes de vérification",
      qualityHelp:
        "La couverture indique combien de champs demandés ont été trouvés. Comparez toujours les valeurs importantes avec la source.",
      notApplicable: "Non applicable",
    },

    outputFormatLabels: {
      json: ".json",
      csv: ".csv",
      xlsx: ".xlsx",
    },

    resultShapeLabels: {
      machine_readable: "JSON technique complet",
      key_value_fields: "Champs simples",
      tables: "Tableaux uniquement",
      row_based_records: "Lignes de tableur",
    },

    resultShapeDescriptions: {
      machine_readable:
        "Par défaut, les fichiers structurés complets comprennent les champs, les tableaux, les enregistrements, les avertissements et les preuves",
      key_value_fields:
        "Idéal pour les formulaires, factures, reçus, pièces d’identité, dossiers RH et documents avec champs nommés",
      tables:
        "Idéal lorsque le document contient des tableaux visibles et que vous voulez surtout les lignes du tableau",
      row_based_records:
        "Idéal pour les éléments répétés comme transactions, lignes de facture, clauses, tickets ou lignes prêtes pour une base de données",
    },

    documentClassLabels: {
      form: "Formulaire",
      memo: "Note",
      invoice: "Facture",
      receipt: "Reçu",
      bank_statement: "Relevé bancaire",
      kyc_document: "Document KYC",
      id_document: "Pièce d’identité",
      contract: "Contrat",
      legal_record: "Dossier juridique",
      medical_record: "Dossier médical",
      procurement_document: "Document d’approvisionnement",
      technical_report: "Rapport technique",
      incident_report: "Rapport d’incident",
      insurance_document: "Document d’assurance",
      hr_record: "Dossier RH",
      onboarding_document: "Document d’intégration",
      ticket: "Ticket",
    },
  },
};
export const compliancePageTranslations = {
  en: {
    badge: "Document compliance check",
    title: "Check what your document needs for compliance",
    description:
      "Choose a country and business sector. ReDOCX will explain what it found, what is missing, and what to do next.",
    uploadTitle: "Upload document(s) to check",
    allowedFileInputs:
      "Allowed inputs: .pdf, .docx, .jpg, .jpeg, .png. Upload 1 to {maxFiles} documents.",
    complianceOutput: "What ReDOCX found",
    previewText:
      "Your result will appear here in plain language, with clear next steps.",
    checkAction: "Check compliance",
    checking: "Checking",
    complianceLabel: "Rules selected for:",
    complianceCompleted: "Compliance check completed",

    unsupportedFileType:
      "Unsupported file type: {ext}. Only .pdf, .docx, .jpg, .jpeg, and .png are allowed",
    fileTooLarge: "File is too large, maximum allowed size is {maxSize} MB",
    chooseFileToCheck: "Please choose at least one file to check",
    compliancePotentialIssue: "Something went wrong while checking compliance",
    corePackRequired:
      "The core control library for {country} must be included with every sector-specific compliance check",
    missingDownloadUrl:
      "Compliance check finished but the backend did not return a download URL",

    detectedType: "Detected type:",
    jurisdictionLabel: "Country/Jurisdiction",
    jurisdictionHelp:
      "Choose the country whose compliance rules should be used",
    jurisdictionExamples:
      "Examples: Nigeria, South Africa, United States, United Kingdom",
    reportVariantLabel: "Report format",
    reportVariantHelp: "Choose how the compliance result should be delivered",
    reportVariantExamples: "Not sure? Use PDF report for review",
    sectorPacksLabel: "Business sector",
    corePackHelp:
      "ReDOCX automatically includes the basic rules for {country}. Add the business sector that applies to this document.",
    sectorPacksEmptyHelp:
      "Choose the sector that best matches the document or business context",
    sectorPacksExamples:
      "Examples: Banking and fintech, Health, Insurance, Telecom",
    searchSectorPacksPlaceholder: "Search sectors",
    clearSectorPacks: "Clear sectors",
    requiredLabel: "required",

    inputFile: "Input file(s)",
    inputExtension: "Input extension",
    jurisdictionResult: "Country/jurisdiction",
    sectorPacksResult: "Rules used",
    reportVariantResult: "Report format",
    outputFormatResult: "Output format",
    reportFile: "Report file",
    outputReadyText: "Your compliance report is ready to download",
    humanReviewRequired:
      "A qualified person should confirm the final document before you rely on it.",
    downloadReady: "Download ready",
    chooseFiles: "Choose files",
    clearFiles: "Clear files",
    filesLabel: "files",
    filesAccepted: "{count} file(s) accepted",
    tooManyFiles:
      "Upload a maximum of {maxFiles} files for one compliance check.",
    inputFiles: "Input files",
    previewAction: "Preview compliance",
    previewing: "Previewing...",
    generateFileAction: "Check documents and create report",
    previewCompleted: "Compliance preview completed.",
    annotatedSourcePdf: "Annotated source PDF",
    evidenceOverlayReport: "Evidence overlay report",
    annotatedSourcePdfPackage: "Annotated source PDF package",
    evidenceOverlayReportPackage: "Evidence overlay report package",
    annotatedAndEvidencePackage:
      "Annotated source PDFs + evidence overlay report",
    annotatedSourceDynamicDescription:
      "Selected output: {output}. PDF files are annotated directly. DOCX and image files receive an evidence overlay report.",

    findingsSummary: "Check summary",
    evidenceFound: "Information found",
    riskDetected: "Needs attention",
    evidenceMissing: "Information missing",
    passed: "Information found",
    failed: "Needs attention",
    warning: "Check this",
    missing: "Information missing",
    reviewRequiredCount: "Person must review",
    reviewRequiredShort: "Review",
    overallResult: "Overall result",
    documentQualityNotes: "Document quality notes",
    ruleOptionsUnavailable:
      "No country currently has a usable set of core rules. Ask your ReDOCX administrator to check the rule catalog.",
    ruleAvailabilityReasons: {
      RULES_DIRECTORY_MISSING: "ReDOCX could not find its rules directory. Ask your administrator to check the deployment path.",
      RULES_DIRECTORY_UNREADABLE: "ReDOCX could not read its rules directory. Ask your administrator to check access to the rule packs.",
      NO_SUPPORTED_JURISDICTIONS: "The rules directory contains no supported countries. Ask your administrator to check the installed rule packs.",
      REQUIRED_CORE_PACK_MISSING: "The installed countries have no core rule pack. Ask your administrator to install the country’s core rules.",
      NO_VERSIONED_RULES: "No published version of the required core rule pack was found. Ask your administrator to check the deployed files.",
      RULE_PACK_INVALID: "The deployed core rules failed validation. Ask your administrator to check the latest rule-pack version.",
      RULE_PACK_APPROVAL_REQUIRED: "The core rules require current review approval. Ask your administrator to check the rule-pack approval record.",
      BOUNDED_MATCHER_UNAVAILABLE: "The Compliance matching engine is unavailable. Ask your administrator to check the backend dependencies.",
    },
    retryOptions: "Try again",
    connectionUnavailable: "We could not connect to the Compliance service. Please try again.",
    serviceSetupUnavailable: "Compliance setup is incomplete. Please contact your ReDOCX administrator.",
    routeUnavailable: "The Compliance service is not available at this address. Please contact your ReDOCX administrator.",
    invalidServiceResponse: "The Compliance service returned an incomplete response. Please try again or contact your administrator.",
    duplicateFilesRejected: "{count} duplicate file(s) were removed. The remaining files are ready.",
    whatToDoNext: "What to do next",
    checkResults: "Checks and fixes",
    whatToDo: "How to fix this",
    supportingEvidence: "Where this result came from",
    noSupportingEvidence:
      "ReDOCX did not find supporting text in the uploaded document.",
    documentLabel: "Document",
    pageLabel: "page",
    moreEvidenceLocations: "{count} more location(s) found.",
    ruleDetails: "Rule details (optional)",
    ruleReferenceLabel: "Rule reference",
    ruleVersionLabel: "Rule version",
    rulePackLabel: "Rule pack",
    overallStatusLabels: {
      ready_for_final_review: "Ready for final review",
      changes_recommended: "Changes recommended",
      manual_review_needed: "A person needs to review this",
    },
    ruleStatusLabels: {
      evidence_found: "Information found",
      risk_detected: "Possible problem",
      warning: "Check this",
      evidence_missing: "Information missing",
      requires_review: "Person must review",
    },

    outputTitle: "Output",
    reviewTitle: "Review",
    reviewValue: "Required",
    scopeTitle: "Scope",
    scopeValue: "Expandable by jurisdiction",

    pdfDocument: "PDF document",
    wordDocument: "Word document",
    jpgImage: "JPG image",
    jpegImage: "JPEG image",
    pngImage: "PNG image",
    unknownFile: "Unknown file",

    countryLabels: {
      nigeria: "Nigeria",
      unitedStates: "United States",
      unitedKingdom: "United Kingdom",
      southAfrica: "South Africa",
      canada: "Canada",
      france: "France",
      togo: "Togo",
      ghana: "Ghana",
    },

    outputFormatLabels: {
      pdf: ".pdf",
      json: ".json",
      zip: ".zip",
    },

    reportVariantLabels: {
      human_readable_report: "PDF report for review (recommended)",
      machine_readable_report: "JSON report for systems/API",
      annotated_source_output: "Annotated source PDF / Evidence overlay report",
    },

    reportVariantDescriptions: {
      human_readable_report:
        "Best for reading, sharing, and downloading a normal compliance report",
      machine_readable_report:
        "Best for developers, dashboards, databases, APIs, or automated workflows",
      annotated_source_output:
        "For PDF files, ReDOCX returns an Annotated source PDF. For DOCX/image files, ReDOCX returns an Evidence overlay report. For multiple files, ReDOCX returns a source-output package.",
    },

    sectorPackLabels: {
      nigeria_core_control_library: "Basic rules",
      core_control_library: "Basic rules",

      accounting: "Accounting",
      agriculture: "Agriculture",
      aviation: "Aviation",
      banking_and_fintech: "Banking and fintech",
      payment_platforms_and_services: "Payment platforms and services",
      energy_and_power: "Energy and power",
      health: "Health",
      insurance: "Insurance",
      legal_and_law: "Legal and law",
      law_and_legal: "Law and legal",
      manufacturing: "Manufacturing",
      maritime: "Maritime",
      maritime_and_shipping: "Maritime and shipping",
      media: "Media",
      mining: "Mining",
      ngo: "NGO",
      oil_and_gas: "Oil and gas",
      pharmaceuticals: "Pharmaceuticals",
      sports: "Sports",
      tech: "Technology",
      telecom: "Telecom",
    },

    regulatoryDomainLabels: {
      privacy: "Privacy/Personal data",
      cybersecurity: "Cybersecurity",
      aml: "AML/Financial crime",
      consumer_protection: "Consumer protection",
      public_sector_access_to_information:
        "Public-sector access to information",
      licensing: "Licensing/Permits",
      registration: "Registration",
      sector_regulator_requirements: "Sector regulator rules",
    },
  },

  fr: {
    badge: "Vérification de conformité des documents",
    title: "Vérifier ce qu’il faut au document pour être conforme",
    description:
      "Choisissez un pays et un secteur. ReDOCX explique ce qui est présent, ce qui manque et les prochaines étapes.",
    uploadTitle: "Téléverser un ou plusieurs documents à vérifier",
    allowedFileInputs:
      "Entrées autorisées : .pdf, .docx, .jpg, .jpeg, .png. Téléversez 1 à {maxFiles} documents.",
    complianceOutput: "Ce que ReDOCX a trouvé",
    previewText:
      "Le résultat apparaîtra ici en langage simple, avec des étapes claires.",
    checkAction: "Vérifier la conformité",
    checking: "Vérification",
    complianceLabel: "Règles sélectionnées pour:",
    complianceCompleted: "Vérification de conformité terminée",

    unsupportedFileType:
      "Type de fichier non pris en charge: {ext}. Seuls les formats .pdf, .docx, .jpg, .jpeg et .png sont autorisés",
    fileTooLarge:
      "Le fichier est trop volumineux, la taille maximale autorisée est de {maxSize} Mo",
    chooseFileToCheck: "Veuillez choisir au moins un fichier à vérifier",
    compliancePotentialIssue:
      "Une erreur s’est produite lors de la vérification de conformité",
    corePackRequired:
      "La bibliothèque de contrôles de base pour {country} doit être incluse avec chaque vérification sectorielle",
    missingDownloadUrl:
      "La vérification de conformité est terminée, mais le backend n’a pas renvoyé d’URL de téléchargement",

    detectedType: "Type détecté:",
    jurisdictionLabel: "Pays/Juridiction",
    jurisdictionHelp:
      "Choisissez le pays dont les règles de conformité doivent être utilisées",
    jurisdictionExamples:
      "Exemples: Nigeria, Afrique du Sud, États-Unis, Royaume-Uni",
    reportVariantLabel: "Format du rapport",
    reportVariantHelp:
      "Choisissez comment le résultat de conformité doit être livré",
    reportVariantExamples:
      "Vous hésitez? Utilisez le rapport PDF pour révision",
    sectorPacksLabel: "Secteur d’activité",
    corePackHelp:
      "ReDOCX inclut automatiquement les règles de base pour {country}. Ajoutez le secteur d’activité concerné par ce document.",
    sectorPacksEmptyHelp:
      "Choisissez le secteur qui correspond le mieux au document ou au contexte de l’entreprise",
    sectorPacksExamples:
      "Exemples : Banque et fintech, Santé, Assurance, Télécoms",
    searchSectorPacksPlaceholder: "Rechercher des secteurs",
    clearSectorPacks: "Effacer les secteurs",
    requiredLabel: "requis",

    inputFile: "Fichier(s) d’entrée",
    inputExtension: "Extension d’entrée",
    jurisdictionResult: "Pays/Juridiction",
    sectorPacksResult: "Règles utilisées",
    reportVariantResult: "Format du rapport",
    outputFormatResult: "Format de sortie",
    reportFile: "Fichier du rapport",
    outputReadyText: "Votre rapport de conformité est prêt à être téléchargé",
    humanReviewRequired:
      "Une personne qualifiée doit confirmer le document final avant son utilisation.",
    downloadReady: "Téléchargement prêt",
    chooseFiles: "Choisir des fichiers",
    clearFiles: "Effacer les fichiers",
    filesLabel: "fichiers",
    filesAccepted: "{count} fichier(s) accepté(s)",
    tooManyFiles:
      "Téléversez au maximum {maxFiles} fichiers pour une vérification de conformité.",
    inputFiles: "Fichiers d’entrée",
    previewAction: "Prévisualiser la conformité",
    previewing: "Prévisualisation...",
    generateFileAction: "Vérifier les documents et créer le rapport",
    previewCompleted: "Aperçu de conformité terminé.",
    annotatedSourcePdf: "PDF source annoté",
    evidenceOverlayReport: "Rapport de preuves",
    annotatedSourcePdfPackage: "Package de PDF sources annotés",
    evidenceOverlayReportPackage: "Package de rapports de preuves",
    annotatedAndEvidencePackage: "PDF sources annotés + rapport de preuves",
    annotatedSourceDynamicDescription:
      "Sortie sélectionnée : {output}. Les PDF sont annotés directement. Les fichiers DOCX et image reçoivent un rapport de preuves.",

    findingsSummary: "Résumé de la vérification",
    evidenceFound: "Information trouvée",
    riskDetected: "À corriger",
    evidenceMissing: "Information manquante",
    passed: "Information trouvée",
    failed: "À corriger",
    warning: "À vérifier",
    missing: "Information manquante",
    reviewRequiredCount: "Une personne doit vérifier",
    reviewRequiredShort: "Révision",
    overallResult: "Résultat global",
    documentQualityNotes: "Notes sur la qualité des documents",
    ruleOptionsUnavailable:
      "Aucun pays ne dispose actuellement de règles de base utilisables. Demandez à votre administrateur ReDOCX de vérifier le catalogue.",
    ruleAvailabilityReasons: {
      RULES_DIRECTORY_MISSING: "ReDOCX ne trouve pas le répertoire des règles. Demandez à votre administrateur de vérifier le chemin de déploiement.",
      RULES_DIRECTORY_UNREADABLE: "ReDOCX ne peut pas lire le répertoire des règles. Demandez à votre administrateur de vérifier les droits d’accès.",
      NO_SUPPORTED_JURISDICTIONS: "Le répertoire des règles ne contient aucun pays pris en charge. Demandez à votre administrateur de vérifier les règles installées.",
      REQUIRED_CORE_PACK_MISSING: "Les règles de base du pays sont absentes. Demandez à votre administrateur de les installer.",
      NO_VERSIONED_RULES: "Aucune version publiée des règles de base requises n’a été trouvée. Demandez à votre administrateur de vérifier les fichiers déployés.",
      RULE_PACK_INVALID: "La validation des règles de base a échoué. Demandez à votre administrateur de vérifier la dernière version déployée.",
      RULE_PACK_APPROVAL_REQUIRED: "Les règles de base nécessitent une approbation en cours de validité. Demandez à votre administrateur de vérifier leur statut.",
      BOUNDED_MATCHER_UNAVAILABLE: "Le moteur de recherche des preuves est indisponible. Demandez à votre administrateur de vérifier les dépendances du service.",
    },
    retryOptions: "Réessayer",
    connectionUnavailable: "La connexion au service de conformité a échoué. Veuillez réessayer.",
    serviceSetupUnavailable: "La configuration du service de conformité est incomplète. Contactez votre administrateur ReDOCX.",
    routeUnavailable: "Le service de conformité n’est pas disponible à cette adresse. Contactez votre administrateur ReDOCX.",
    invalidServiceResponse: "Le service de conformité a renvoyé une réponse incomplète. Réessayez ou contactez votre administrateur.",
    duplicateFilesRejected: "{count} fichier(s) en double ont été retirés. Les autres fichiers sont prêts.",
    whatToDoNext: "Prochaines étapes",
    checkResults: "Vérifications et corrections",
    whatToDo: "Comment corriger",
    supportingEvidence: "Origine de ce résultat",
    noSupportingEvidence:
      "ReDOCX n’a pas trouvé de texte justificatif dans le document téléversé.",
    documentLabel: "Document",
    pageLabel: "page",
    moreEvidenceLocations: "{count} autre(s) emplacement(s) trouvé(s).",
    ruleDetails: "Détails de la règle (facultatif)",
    ruleReferenceLabel: "Référence de la règle",
    ruleVersionLabel: "Version de la règle",
    rulePackLabel: "Pack de règles",
    overallStatusLabels: {
      ready_for_final_review: "Prêt pour la validation finale",
      changes_recommended: "Modifications recommandées",
      manual_review_needed: "Une personne doit vérifier ce point",
    },
    ruleStatusLabels: {
      evidence_found: "Information trouvée",
      risk_detected: "Problème possible",
      warning: "À vérifier",
      evidence_missing: "Information manquante",
      requires_review: "Une personne doit vérifier",
    },

    outputTitle: "Sortie",
    reviewTitle: "Révision",
    reviewValue: "Requise",
    scopeTitle: "Portée",
    scopeValue: "Extensible par juridiction",

    pdfDocument: "Document PDF",
    wordDocument: "Document Word",
    jpgImage: "Image JPG",
    jpegImage: "Image JPEG",
    pngImage: "Image PNG",
    unknownFile: "Fichier inconnu",

    countryLabels: {
      nigeria: "Nigeria",
      unitedStates: "États-Unis",
      unitedKingdom: "Royaume-Uni",
      southAfrica: "Afrique du Sud",
      canada: "Canada",
      france: "France",
      togo: "Togo",
      ghana: "Ghana",
    },

    outputFormatLabels: {
      pdf: ".pdf",
      json: ".json",
      zip: ".zip",
    },

    reportVariantLabels: {
      human_readable_report: "Rapport PDF pour révision (recommandé)",
      machine_readable_report: "Rapport JSON pour systèmes/API",
      annotated_source_output: "PDF source annoté / Rapport de preuves",
    },

    reportVariantDescriptions: {
      human_readable_report:
        "Idéal pour lire, partager et télécharger un rapport de conformité normal",
      machine_readable_report:
        "Idéal pour les développeurs, tableaux de bord, bases de données, API ou workflows automatisés",
      annotated_source_output:
        "Pour les fichiers PDF, ReDOCX renvoie un PDF source annoté. Pour les fichiers DOCX/image, ReDOCX renvoie un rapport de preuves. Pour plusieurs fichiers, ReDOCX renvoie un package de sorties source.",
    },

    sectorPackLabels: {
      nigeria_core_control_library: "Règles de base",
      core_control_library: "Règles de base",

      accounting: "Comptabilité",
      agriculture: "Agriculture",
      aviation: "Aviation",
      banking_and_fintech: "Banque et fintech",
      payment_platforms_and_services: "Plateformes et services de paiement",
      energy_and_power: "Énergie et électricité",
      health: "Santé",
      insurance: "Assurance",
      legal_and_law: "Juridique et droit",
      law_and_legal: "Droit et juridique",
      manufacturing: "Fabrication",
      maritime: "Maritime",
      maritime_and_shipping: "Maritime et transport maritime",
      media: "Médias",
      mining: "Mines",
      ngo: "ONG",
      oil_and_gas: "Pétrole et gaz",
      pharmaceuticals: "Produits pharmaceutiques",
      sports: "Sports",
      tech: "Technologie",
      telecom: "Télécoms",
    },

    regulatoryDomainLabels: {
      privacy: "Confidentialité/Données personnelles",
      cybersecurity: "Cybersécurité",
      aml: "LBC/Criminalité financière",
      consumer_protection: "Protection des consommateurs",
      public_sector_access_to_information:
        "Accès à l’information du secteur public",
      licensing: "Licences/Permis",
      registration: "Enregistrement",
      sector_regulator_requirements: "Règles des régulateurs sectoriels",
    },
  },
};

export const teamPageTranslations = {
  en: {
    title: "Team Settings",
    subtitle:
      "Manage your organization, subscription seats, members, roles, and invitations.",
    loading: "Loading team...",
    noTeam: "No team workspace found.",
    refresh: "Refresh",
    organization: "Organization",
    organizationName: "Organization name",
    edit: "Edit",
    save: "Save",
    saving: "Saving...",
    cancel: "Cancel",
    organizationRenamed: "Organization name updated.",
    organizationNameTooShort:
      "Organization name must contain at least 2 characters.",
    organizationNameTooLong: "Organization name cannot exceed 100 characters.",
    plan: "Plan",
    seats: "Seats",
    seatsUsed: "Seats used",
    seatLimitReached: "Seat limit reached",
    upgradeRequired: "Upgrade required",
    upgradeRequiredDescription:
      "Your team has used all available seats. Remove a member or upgrade the subscription before inviting another member.",
    role: "Your role",
    members: "Members",
    invitations: "Pending invitations",
    invitationsForYou: "Invitations for you",
    invitationsForYouDescription:
      "Accept an invitation to join a Business or Enterprise workspace.",
    acceptInvitation: "Accept invitation",
    accepting: "Accepting...",
    acceptedInvitation: "Invitation accepted.",
    denyInvitation: "Deny",
    denying: "Denying...",
    deniedInvitation: "Invitation denied.",
    cancelInvitation: "Cancel invitation",
    cancellingInvitation: "Cancelling...",
    invitationCancelled: "Invitation cancelled.",
    leavePlan: "Leave plan",
    leavingPlan: "Leaving...",
    leftPlan: "You left the plan.",
    invite: "Invite member",
    email: "Email address",
    member: "Member",
    admin: "Admin",
    send: "Send invite",
    remove: "Remove",
    none: "None",
    ownerNote: "Owners cannot be removed here. Assign another owner first.",
  },
  fr: {
    title: "Paramètres de l’équipe",
    subtitle:
      "Gérez votre organisation, les sièges d’abonnement, les membres, les rôles et les invitations.",
    loading: "Chargement de l’équipe...",
    noTeam: "Aucun espace d’équipe trouvé.",
    refresh: "Actualiser",
    organization: "Organisation",
    organizationName: "Nom de l’organisation",
    edit: "Modifier",
    save: "Enregistrer",
    saving: "Enregistrement...",
    cancel: "Annuler",
    organizationRenamed: "Le nom de l’organisation a été mis à jour.",
    organizationNameTooShort:
      "Le nom de l’organisation doit comporter au moins 2 caractères.",
    organizationNameTooLong:
      "Le nom de l’organisation ne peut pas dépasser 100 caractères.",
    plan: "Forfait",
    seats: "Sièges",
    seatsUsed: "Sièges utilisés",
    seatLimitReached: "Limite de sièges atteinte",
    upgradeRequired: "Mise à niveau requise",
    upgradeRequiredDescription:
      "Votre équipe a utilisé tous les sièges disponibles. Retirez un membre ou augmentez l’abonnement avant d’inviter un autre membre.",
    role: "Votre rôle",
    members: "Membres",
    invitations: "Invitations en attente",
    invitationsForYou: "Invitations pour vous",
    invitationsForYouDescription:
      "Acceptez une invitation pour rejoindre un espace Business ou Enterprise.",
    acceptInvitation: "Accepter l’invitation",
    accepting: "Acceptation...",
    acceptedInvitation: "Invitation acceptée.",
    denyInvitation: "Refuser",
    denying: "Refus...",
    deniedInvitation: "Invitation refusée.",
    cancelInvitation: "Annuler l’invitation",
    cancellingInvitation: "Annulation...",
    invitationCancelled: "Invitation annulée.",
    leavePlan: "Quitter le forfait",
    leavingPlan: "Départ...",
    leftPlan: "Vous avez quitté le forfait.",
    invite: "Inviter un membre",
    email: "Adresse e-mail",
    member: "Membre",
    admin: "Admin",
    send: "Envoyer l’invitation",
    remove: "Retirer",
    none: "Aucun",
    ownerNote:
      "Les propriétaires ne peuvent pas être retirés ici. Attribuez d’abord un autre propriétaire.",
  },
};

export const pdfToolsPageTranslations = {
  en: {
    back: "Back",
    badge: "PDF Tools",
    title: "Choose a PDF tool",
    signInTitle: "Sign in required",
    signInDescription:
      "After the one-time guest PDF Tools request is used, sign in to continue.",
    signIn: "Sign in",
    loading: "Checking account...",
    actions: [
      {
        key: "combinePdf",
        name: "Combine PDF",
        route: "/pdf-tools/combine",
      },
      {
        key: "compressPdf",
        name: "Compress PDF",
        route: "/pdf-tools/compress",
      },
      {
        key: "editPdf",
        name: "Edit PDF",
        route: "/pdf-tools/edit",
      },
      {
        key: "splitPdf",
        name: "Split PDF",
        route: "/pdf-tools/split",
      },
    ],
  },
  fr: {
    back: "Retour",
    badge: "Outils PDF",
    title: "Choisissez un outil PDF",
    signInTitle: "Connexion requise",
    signInDescription:
      "Après l’utilisation de la requête Outils PDF gratuite en mode visiteur, connectez-vous pour continuer.",
    signIn: "Se connecter",
    loading: "Vérification du compte...",
    actions: [
      {
        key: "combinePdf",
        name: "Combiner PDF",
        route: "/pdf-tools/combine",
      },
      {
        key: "compressPdf",
        name: "Compresser PDF",
        route: "/pdf-tools/compress",
      },
      {
        key: "editPdf",
        name: "Modifier PDF",
        route: "/pdf-tools/edit",
      },
      {
        key: "splitPdf",
        name: "Diviser PDF",
        route: "/pdf-tools/split",
      },
    ],
  },
};

/**
 * Keep upload rejection messages actionable without exposing numeric PDF upload
 * size or file-count caps. This does not change any validation or plan rules.
 */
export function hidePdfUploadLimitDetails(message, language = "en") {
  const value = String(message || "");
  if (!value) return value;

  const sizeCap = /\b\d+(?:[.,]\d+)?\s*(?:[KMGT]i?B|[KMGT]o)\b/i;
  const fileCountCap = /\b\d+\s*(?:PDFs?|files?|fichiers?|documents?)\b/i;
  const countRule = /\b(?:up to|at most|max(?:imum)?|limit(?:ed to)?|jusqu[’']à|au plus|limite)\s*\d+\b/i;
  const singleFileRule = /\b(?:only one|only a single|un seul|une seule)\s*(?:PDF|files?|fichiers?)\b/i;
  const fileContext = /\b(?:files?|fichiers?|documents?|upload(?:s|ed|ing)?|télévers\w*|batch(?:es)?|lots?)\b/i;
  const capContext = /\b(?:max(?:imum)?|limit(?:ed)?|at most|up to|too many|more than|exceed(?:s|ed)?|only|au plus|limite|trop de|plus de|dépasse\w*|jusqu[’']à)\b/i;
  const isFrench = language === "fr";

  if (sizeCap.test(value)) {
    return isFrench
      ? "Le PDF sélectionné est trop volumineux pour être téléversé."
      : "The selected PDF is too large to upload.";
  }
  if (
    (fileCountCap.test(value) && capContext.test(value)) ||
    (countRule.test(value) && fileContext.test(value)) ||
    singleFileRule.test(value)
  ) {
    return isFrench
      ? "Trop de fichiers PDF ont été sélectionnés pour cet envoi."
      : "Too many PDF files were selected for this upload.";
  }
  return value;
}

export const combinePdfPageTranslations = {
  en: {
    back: "Back",
    badge: "PDF tools",
    title: "Combine PDF files",
    uploadTitle: "PDF files",
    uploadHelp: "Allowed: .pdf only.",
    chooseFiles: "Choose PDFs",
    outputFilename: "Output filename",
    preserveBookmarks: "Preserve bookmarks",
    preserveMetadata: "Preserve metadata",
    combine: "Combine PDFs",
    combining: "Combining...",
    resultTitle: "Combined PDF ready",
    download: "Download combined PDF",
    signInTitle: "Sign in required",
    signInDescription: "PDF tools use your authenticated analyzer quota.",
    signIn: "Sign in",
    loading: "Checking account...",
    noFiles: "Choose at least two PDF files.",
    invalidFile: "Only PDF files are supported.",
    tooMany: "Too many PDF files were selected.",
    tooLarge: "One or more selected PDFs are too large to upload.",
    failed: "Could not combine PDFs.",
  },
  fr: {
    back: "Retour",
    badge: "Outils PDF",
    title: "Combiner des PDF",
    uploadTitle: "Fichiers PDF",
    uploadHelp: "Autorisé : .pdf uniquement.",
    chooseFiles: "Choisir des PDF",
    outputFilename: "Nom du fichier de sortie",
    preserveBookmarks: "Préserver les signets",
    preserveMetadata: "Préserver les métadonnées",
    combine: "Combiner",
    combining: "Combinaison...",
    resultTitle: "PDF combiné prêt",
    download: "Télécharger le PDF",
    signInTitle: "Connexion requise",
    signInDescription: "Les outils PDF utilisent votre quota authentifié.",
    signIn: "Se connecter",
    loading: "Vérification du compte...",
    noFiles: "Choisissez au moins deux PDF.",
    invalidFile: "Seuls les PDF sont pris en charge.",
    tooMany: "Trop de fichiers PDF ont été sélectionnés.",
    tooLarge: "Un ou plusieurs PDF sélectionnés sont trop volumineux pour être téléversés.",
    failed: "Impossible de combiner les PDF.",
  },
};

export const compressPdfPageTranslations = {
  en: {
    back: "Back",
    badge: "PDF tools",
    title: "Compress PDF files",
    uploadTitle: "Source PDF",
    uploadHelp: "Allowed: .pdf only.",
    chooseFile: "Choose PDF",
    compressionLevel: "Compression level",
    smallFile: "Small file",
    balanced: "Balanced",
    highQuality: "High quality",
    outputFilename: "Output filename",
    asyncProcessing: "Allow async processing",
    compress: "Compress PDF",
    compressing: "Compressing...",
    resultTitle: "Compressed PDF ready",
    batchResultsTitle: "Compressed files",
    batchCompleted: "All PDFs compressed",
    batchCompletedWithErrors: "Compression finished with some errors",
    completedSummary: "{succeeded} of {total} successful · {failed} failed",
    viewResults: "View compressed files",
    fileLabel: "File",
    fileFailed: "Compression failed for this file.",
    noResults: "No compressed files were returned.",
    download: "Download compressed PDF",
    signInTitle: "Sign in required",
    signInDescription: "PDF tools use your authenticated analyzer quota.",
    signIn: "Sign in",
    loading: "Checking account...",
    noFile: "Choose a PDF file.",
    invalidFile: "Only PDF files are supported.",
    tooLarge: "The selected PDF is too large to upload.",
    failed: "Could not compress PDF.",
  },
  fr: {
    back: "Retour",
    badge: "Outils PDF",
    title: "Compresser des PDF",
    uploadTitle: "PDF source",
    uploadHelp: "Autorisé : .pdf uniquement.",
    chooseFile: "Choisir un PDF",
    compressionLevel: "Niveau de compression",
    smallFile: "Petit fichier",
    balanced: "Équilibré",
    highQuality: "Haute qualité",
    outputFilename: "Nom du fichier de sortie",
    asyncProcessing: "Autoriser le traitement asynchrone",
    compress: "Compresser",
    compressing: "Compression...",
    resultTitle: "PDF compressé prêt",
    batchResultsTitle: "Fichiers compressés",
    batchCompleted: "Tous les PDF ont été compressés",
    batchCompletedWithErrors: "Compression terminée avec des erreurs",
    completedSummary: "{succeeded} sur {total} réussis · {failed} échec(s)",
    viewResults: "Voir les fichiers compressés",
    fileLabel: "Fichier",
    fileFailed: "La compression a échoué pour ce fichier.",
    noResults: "Aucun fichier compressé n’a été renvoyé.",
    download: "Télécharger",
    signInTitle: "Connexion requise",
    signInDescription: "Les outils PDF utilisent votre quota authentifié.",
    signIn: "Se connecter",
    loading: "Vérification du compte...",
    noFile: "Choisissez un PDF.",
    invalidFile: "Seuls les PDF sont pris en charge.",
    tooLarge: "Le PDF sélectionné est trop volumineux pour être téléversé.",
    failed: "Impossible de compresser le PDF.",
  },
};

export const editPdfPageTranslations = {
  en: {
    back: "Back",
    badge: "PDF tools",
    title: "Edit your PDF",
    description:
      "Add or remove text and images, draw, highlight, white out content, and place visual signatures.",
    uploadTitle: "Source PDF",
    uploadHelp: "Allowed: .pdf only. Maximum 100 MB.",
    chooseFile: "Choose PDF",
    fileReady: "PDF selected and ready",
    removeFile: "Remove PDF",
    outputSettings: "Output settings",
    operationBuilder: "Operation builder",
    operationBuilderHelp:
      "Choose one edit, select its page and area, then add it to the list. You can add and remove operations before applying them.",
    operationType: "Operation type",
    addText: "Add text",
    removeText: "Remove text",
    addImage: "Add image",
    removeImage: "Remove image",
    draw: "Draw",
    highlight: "Highlight",
    whiteout: "Whiteout",
    addSignature: "Add signature",
    removeSignature: "Remove signature",
    add_textHelp: "Place new text inside the selected area.",
    remove_textHelp:
      "Permanently remove text content inside the selected area.",
    add_imageHelp:
      "Choose a PNG or JPEG and place it inside the selected area.",
    remove_imageHelp:
      "Permanently remove image content inside the selected area.",
    drawHelp:
      "Draw naturally in the pad; the drawing is fitted into the selected area.",
    highlightHelp:
      "Add a real PDF highlight annotation over the selected area.",
    whiteoutHelp:
      "Permanently remove all content in the selected area and replace it with white.",
    add_signatureHelp: "Add a typed, hand-drawn, or uploaded visual signature.",
    remove_signatureHelp:
      "Remove signature fields, annotations, and flattened signature content in the selected area.",
    pageNumber: "Page number",
    positionPreset: "Quick position",
    top: "Top",
    center: "Center",
    bottom: "Bottom",
    custom: "Custom",
    positionAndSize: "Position and size",
    rectangleHelp:
      "Values are percentages of the PDF page. Left and top set the starting point; width and height set the size.",
    leftPercent: "Left (%)",
    topPercent: "Top (%)",
    widthPercent: "Width (%)",
    heightPercent: "Height (%)",
    rectangle: "Normalized rectangle",
    text: "Text",
    fontSize: "Font size",
    color: "Color",
    opacity: "Opacity",
    svgPath: "SVG path",
    strokeWidth: "Stroke width",
    drawPad: "Drawing pad",
    drawPadHelp: "Use a mouse, trackpad, stylus, or finger to draw.",
    clearDrawing: "Clear drawing",
    imageStorageKey: "Image storage key",
    imageMimeType: "Image MIME type",
    chooseImage: "Choose image",
    selectedImage: "Selected image",
    imageHelp: "PNG or JPEG only, maximum 10 MB.",
    signatureType: "Signature type",
    typed: "Typed",
    drawn: "Drawn",
    uploaded: "Uploaded image",
    typedName: "Typed signature name",
    signatureSvgStorageKey: "Signature SVG storage key",
    signatureImageStorageKey: "Signature image storage key",
    signaturePad: "Signature pad",
    signaturePadHelp:
      "Sign inside the white area using a mouse, trackpad, stylus, or finger.",
    clearSignature: "Clear signature",
    chooseSignatureImage: "Choose signature image",
    signatureConsent:
      "I confirm that I am authorized to place this signature on the document.",
    signatureNotice:
      "This places a visual signature. Use the dedicated e-signature workflow when signer identity, delivery, or an audit trail is required.",
    permanentRemovalWarning:
      "This action permanently removes content inside the selected area. Check the page and position carefully before applying edits.",
    assetKeyHelp:
      "Drawn/uploaded signatures use storage keys because the backend resolves assets by key/path.",
    addOperation: "Add operation",
    addOperationHelp:
      "This saves the operation to the list; it does not edit the PDF yet.",
    operations: "Operations",
    operationsHelp:
      "Review the edit order and remove anything you do not want before applying edits.",
    removeOperation: "Remove operation",
    noOperations: "No operations added yet.",
    outputFilename: "Output filename",
    generatePreview: "Generate preview PDF",
    generatePreviewHelp:
      "Creates a preview copy and displays it after the edits finish.",
    edit: "Apply edits",
    editing: "Applying edits...",
    signInTitle: "Sign in required",
    signInDescription: "PDF tools use your authenticated analyzer quota.",
    signIn: "Sign in",
    loading: "Checking account...",
    resultTitle: "Edited PDF ready",
    applied: "Operations applied",
    requested: "Operations requested",
    download: "Download edited PDF",
    preview: "Download preview",
    previewTitle: "Edited PDF preview",
    noFile: "Choose a PDF file.",
    invalidFile: "Only PDF files are supported.",
    tooLarge: "The PDF must be 100 MB or smaller.",
    badRectangle:
      "Position and size must be valid percentages that stay inside the page.",
    badPage: "Enter a valid page number starting from 1.",
    badFontSize: "Font size must be between 4 and 144.",
    badStrokeWidth: "Stroke width must be between 0.25 and 25.",
    needsText: "This operation requires text.",
    needsPath: "Draw operation requires an SVG path.",
    needsDrawing: "Draw something in the drawing pad first.",
    needsImageKey: "Image operation requires an image storage key.",
    needsImage: "Choose a PNG or JPEG image first.",
    needsSignature: "Complete the selected signature source.",
    needsConsent: "Confirm that you are authorized to place this signature.",
    failed: "Could not edit PDF.",
  },
  fr: {
    back: "Retour",
    badge: "Outils PDF",
    title: "Modifier votre PDF",
    description:
      "Ajoutez ou supprimez du texte et des images, dessinez, surlignez, masquez du contenu et placez des signatures visuelles.",
    uploadTitle: "PDF source",
    uploadHelp: "Autorisé : .pdf uniquement. Maximum 100 Mo.",
    chooseFile: "Choisir un PDF",
    fileReady: "PDF sélectionné et prêt",
    removeFile: "Supprimer le PDF",
    outputSettings: "Paramètres de sortie",
    operationBuilder: "Constructeur d’opération",
    operationBuilderHelp:
      "Choisissez une modification, sa page et sa zone, puis ajoutez-la à la liste. Vous pouvez ajouter ou supprimer des choix avant de les appliquer.",
    operationType: "Type d’opération",
    addText: "Ajouter du texte",
    removeText: "Supprimer du texte",
    addImage: "Ajouter une image",
    removeImage: "Supprimer une image",
    draw: "Dessiner",
    highlight: "Surligner",
    whiteout: "Masquer en blanc",
    addSignature: "Ajouter une signature",
    removeSignature: "Supprimer une signature",
    add_textHelp: "Placez un nouveau texte dans la zone sélectionnée.",
    remove_textHelp:
      "Supprimez définitivement le texte dans la zone sélectionnée.",
    add_imageHelp:
      "Choisissez une image PNG ou JPEG à placer dans la zone sélectionnée.",
    remove_imageHelp:
      "Supprimez définitivement l’image dans la zone sélectionnée.",
    drawHelp:
      "Dessinez dans la zone prévue ; le dessin sera ajusté à la zone sélectionnée.",
    highlightHelp: "Ajoutez une véritable annotation de surlignage PDF.",
    whiteoutHelp:
      "Supprimez définitivement tout le contenu de la zone et remplacez-le par du blanc.",
    add_signatureHelp:
      "Ajoutez une signature visuelle typée, dessinée ou importée.",
    remove_signatureHelp:
      "Supprimez les champs, annotations et contenus de signature dans la zone sélectionnée.",
    pageNumber: "Page",
    fieldValue: "Field value",
    positionPreset: "Position rapide",
    top: "Haut",
    center: "Centre",
    bottom: "Bas",
    custom: "Personnalisée",
    positionAndSize: "Position et dimensions",
    rectangleHelp:
      "Les valeurs sont des pourcentages de la page. Gauche et haut définissent le départ ; largeur et hauteur définissent la taille.",
    leftPercent: "Gauche (%)",
    topPercent: "Haut (%)",
    widthPercent: "Largeur (%)",
    heightPercent: "Hauteur (%)",
    rectangle: "Rectangle normalisé",
    text: "Texte",
    fontSize: "Taille police",
    color: "Couleur",
    opacity: "Opacité",
    svgPath: "Chemin SVG",
    strokeWidth: "Épaisseur",
    drawPad: "Zone de dessin",
    drawPadHelp:
      "Dessinez avec une souris, un pavé tactile, un stylet ou un doigt.",
    clearDrawing: "Effacer le dessin",
    imageStorageKey: "Clé de stockage image",
    imageMimeType: "MIME image",
    chooseImage: "Choisir une image",
    selectedImage: "Image sélectionnée",
    imageHelp: "PNG ou JPEG uniquement, maximum 10 Mo.",
    signatureType: "Type de signature",
    typed: "Typée",
    drawn: "Dessinée",
    uploaded: "Image téléversée",
    typedName: "Nom de signature typée",
    signatureSvgStorageKey: "Clé SVG de signature",
    signatureImageStorageKey: "Clé image de signature",
    signaturePad: "Zone de signature",
    signaturePadHelp:
      "Signez dans la zone blanche avec une souris, un pavé tactile, un stylet ou un doigt.",
    clearSignature: "Effacer la signature",
    chooseSignatureImage: "Choisir une image de signature",
    signatureConsent:
      "Je confirme être autorisé(e) à apposer cette signature sur le document.",
    signatureNotice:
      "Cette option place une signature visuelle. Utilisez le flux de signature électronique pour l’identité, l’envoi ou la piste d’audit.",
    permanentRemovalWarning:
      "Cette action supprime définitivement le contenu de la zone sélectionnée. Vérifiez soigneusement la page et la position.",
    assetKeyHelp:
      "Les signatures dessinées/téléversées utilisent des clés car le backend résout les assets par clé/chemin.",
    addOperation: "Ajouter l’opération",
    addOperationHelp:
      "L’opération est ajoutée à la liste ; le PDF n’est pas encore modifié.",
    operations: "Opérations",
    operationsHelp:
      "Vérifiez l’ordre et supprimez les opérations inutiles avant d’appliquer les modifications.",
    removeOperation: "Supprimer l’opération",
    noOperations: "Aucune opération ajoutée.",
    outputFilename: "Nom du fichier de sortie",
    generatePreview: "Générer un aperçu PDF",
    generatePreviewHelp:
      "Crée une copie d’aperçu et l’affiche après la modification.",
    edit: "Appliquer les modifications",
    editing: "Application...",
    signInTitle: "Connexion requise",
    signInDescription: "Les outils PDF utilisent votre quota authentifié.",
    signIn: "Se connecter",
    loading: "Vérification du compte...",
    resultTitle: "PDF modifié prêt",
    applied: "Opérations appliquées",
    requested: "Opérations demandées",
    download: "Télécharger le PDF modifié",
    preview: "Télécharger l’aperçu",
    previewTitle: "Aperçu du PDF modifié",
    noFile: "Choisissez un PDF.",
    invalidFile: "Seuls les PDF sont pris en charge.",
    tooLarge: "Le PDF doit faire 100 Mo ou moins.",
    badRectangle:
      "La position et les dimensions doivent être des pourcentages valides qui restent dans la page.",
    badPage: "Saisissez un numéro de page valide à partir de 1.",
    badFontSize: "La taille de police doit être comprise entre 4 et 144.",
    badStrokeWidth: "L’épaisseur doit être comprise entre 0,25 et 25.",
    needsText: "Cette opération nécessite du texte.",
    needsPath: "Le dessin nécessite un chemin SVG.",
    needsDrawing: "Dessinez d’abord dans la zone de dessin.",
    needsImageKey: "L’image nécessite une clé de stockage.",
    needsImage: "Choisissez d’abord une image PNG ou JPEG.",
    needsSignature: "Complétez la source de signature choisie.",
    needsConsent:
      "Confirmez que vous êtes autorisé(e) à apposer cette signature.",
    failed: "Impossible de modifier le PDF.",
  },
};

export const esignaturePageTranslations = {
  en: {
    back: "Back",
    badge: "ReDOCX Sign",
    title: "Sign documents or send them for signature",
    description:
      "Upload your PDF, choose who needs to sign, place the required fields, and ReDOCX handles the secure signing links and audit trail.",
    uploadTitle: "1. Choose your documents",
    uploadHelp: "Allowed: up to 20 PDF documents per envelope, 100 MB each.",
    chooseFile: "Choose PDFs",
    selectedDocuments: "{count} document(s) selected",
    maxEnvelopeDocuments: "An envelope supports at most 20 documents.",
    fieldDocumentMissing: "Every field must belong to a document in this envelope.",
    documentFieldCount: "{count} field(s)",
    workflow: "2. Who needs to sign?",
    selfSign: "Only me",
    sendSingle: "One other person",
    sendMultiple: "Several people",
    selfSignThenSend: "Me first, then others",
    routingMode: "How should multiple people sign?",
    sequential: "One after another",
    parallel: "In any order",
    routingHelpSequential: "Each person receives the document after the previous signer finishes.",
    routingHelpParallel: "All recipients receive their signing links at the same time.",
    signerDetails: "Your details",
    signerName: "Signer name",
    signerEmail: "Signer email",
    recipients: "Recipients",
    recipientName: "Recipient name",
    recipientEmail: "Recipient email",
    signingOrder: "Signing order",
    addRecipient: "Add recipient",
    fields: "Signing fields",
    addField: "Add a field",
    fieldValue: "Value",
    visualDesigner: "3. Place the signing fields",
    visualDesignerHelp:
      "Drag each field to the right place on the PDF. ReDOCX checks that fields do not cover document content before you continue.",
    designerEmpty: "Choose a PDF to open the visual field designer.",
    previewPage: "PDF preview page",
    previousPage: "Previous page",
    nextPage: "Next page",
    pageOf: "Page {page} of {count}",
    refreshPreview: "Check field placement",
    findSignatureLines: "Suggest signature locations",
    importNativeFields: "Import {count} PDF form field(s)",
    addSignaturePage: "Add dedicated signature page",
    addSignaturePageHelp:
      "Append signature space instead of changing or covering the original document layout.",
    collisionSummary: "{count} field placement(s) overlap existing content or another field.",
    selectedAreaCollision: "This selected area is not safe for signing.",
    selectedAreaClear: "The selected field is clear of detected document content.",
    textUnderSelection: "Text under selection",
    fieldOverlap: "This field overlaps another signing field.",
    signatureSuggestions: "Suggested signature locations",
    signatureSuggestion: "Signature location suggestion",
    senderConfirmationRequired: "Review this location before adding it.",
    addSuggestion: "Add field",
    resizeField: "Resize field",
    layoutFailed: "Could not analyze the PDF layout.",
    previewImageLoading: "Loading the document preview…",
    previewImageFailed: "The document preview could not be displayed. Select Check field placement to retry.",
    collisionBlocking:
      "One or more signing fields overlap existing PDF content or another field. Move them to clear space or add a signature page before sending.",
    fieldType: "What should be entered?",
    assignedTo: "Who fills this field?",
    pageNumber: "Page",
    rectangle: "Exact position",
    advancedPlacement: "Advanced placement settings",
    fieldLabel: "Field label",
    fieldTypeSignature: "Signature",
    fieldTypeInitials: "Initials",
    fieldTypeDate: "Date signed",
    fieldTypeName: "Full name",
    fieldTypeEmail: "Email address",
    fieldTypeText: "Text",
    fieldTypeCheckbox: "Checkbox",
    checkedByDefault: "Checked when I sign",
    x: "X",
    y: "Y",
    width: "Width",
    height: "Height",
    emailSubject: "Email subject",
    emailMessage: "Message to signers",
    expiresInDays: "Signing link expires after (days)",
    sendEmails: "ReDOCX will email each signer a secure signing link.",
    emailOptions: "Email options",
    emailOptionsHelp: "Optional: customize the invitation message and link expiry.",
    signatureSource: "Choose how your signature will look",
    typed: "Typed",
    drawn: "Drawn",
    uploaded: "Uploaded image",
    typedName: "Typed signature name",
    drawHere: "Draw signature here",
    clearDrawing: "Clear drawing",
    drawingCaptured: "Signature drawing captured securely.",
    uploadedPreview: "Uploaded image preview",
    submit: "Continue",
    signDocument: "Sign document",
    sendForSignature: "Send for signature",
    submitting: "Processing securely...",
    signInTitle: "Sign in required",
    signInDescription:
      "E-signature uses your authenticated analyzer quota and audit context.",
    signIn: "Sign in",
    loading: "Checking account...",
    resultTitle: "Done",
    envelopeId: "Reference",
    status: "Status",
    statusCompleted: "Signing completed",
    statusSent: "Sent for signature",
    statusPartial: "Waiting for remaining signers",
    statusDraft: "Draft saved",
    successSigned: "Your signed document is ready.",
    successSent: "Secure signing invitations have been sent.",
    downloadSigned: "Download signed PDF",
    downloadSignedEnvelope: "Download signed envelope",
    downloadCertificate: "Download certificate",
    openPreview: "Open preview",
    noFile: "Choose a PDF file.",
    invalidFile: "Only PDF files are supported.",
    tooLarge: "The PDF must be 100 MB or smaller.",
    badEmail: "Enter a valid email address.",
    badName: "Name is required.",
    badRecipient: "Recipient details are incomplete.",
    duplicateSignerEmail: "Each signer must use a different email address.",
    singleRecipientRequired: "Add one recipient for this workflow.",
    multipleRecipientsRequired: "Add at least two recipients for this workflow.",
    signerFieldRequired: "Add a signature or initials field for {signer}.",
    ownerTextRequired: "Enter a value for each required text field assigned to you.",
    ownerCheckboxRequired: "For each required checkbox assigned to you, turn on ‘Checked when I sign’.",
    badRectangle:
      "Rectangle values must be normalized and stay inside the page.",
    badSignature: "Complete the selected signature source.",
    failed: "Could not process the e-signature request.",
  },
  fr: {
    back: "Retour",
    badge: "ReDOCX Sign",
    title: "Signer des documents ou les envoyer pour signature",
    description:
      "Téléversez votre PDF, choisissez les signataires, placez les champs nécessaires et ReDOCX gère les liens sécurisés et la piste d’audit.",
    uploadTitle: "1. Choisissez vos documents",
    uploadHelp: "Autorisé : jusqu’à 20 documents PDF par enveloppe, 100 Mo chacun.",
    chooseFile: "Choisir des PDF",
    selectedDocuments: "{count} document(s) sélectionné(s)",
    maxEnvelopeDocuments: "Une enveloppe peut contenir au maximum 20 documents.",
    fieldDocumentMissing: "Chaque champ doit appartenir à un document de cette enveloppe.",
    documentFieldCount: "{count} champ(s)",
    workflow: "2. Qui doit signer ?",
    selfSign: "Moi uniquement",
    sendSingle: "Une autre personne",
    sendMultiple: "Plusieurs personnes",
    selfSignThenSend: "Moi d’abord, puis les autres",
    routingMode: "Comment plusieurs personnes doivent-elles signer ?",
    sequential: "L’une après l’autre",
    parallel: "Dans n’importe quel ordre",
    routingHelpSequential: "Chaque personne reçoit le document après la signature de la personne précédente.",
    routingHelpParallel: "Tous les destinataires reçoivent leur lien de signature en même temps.",
    signerDetails: "Vos informations",
    signerName: "Nom du signataire",
    signerEmail: "Email du signataire",
    recipients: "Destinataires",
    recipientName: "Nom du destinataire",
    recipientEmail: "Email du destinataire",
    signingOrder: "Ordre",
    addRecipient: "Ajouter un destinataire",
    fields: "Champs de signature",
    addField: "Ajouter un champ",
    visualDesigner: "3. Placez les champs de signature",
    visualDesignerHelp:
      "Déplacez chaque champ au bon endroit sur le PDF. ReDOCX vérifie qu’aucun champ ne recouvre le contenu du document.",
    designerEmpty: "Choisissez un PDF pour ouvrir le concepteur visuel.",
    previewPage: "Page d’aperçu PDF",
    previousPage: "Page précédente",
    nextPage: "Page suivante",
    pageOf: "Page {page} sur {count}",
    refreshPreview: "Vérifier le placement",
    findSignatureLines: "Suggérer des emplacements de signature",
    importNativeFields: "Importer {count} champ(s) PDF natif(s)",
    addSignaturePage: "Ajouter une page de signature dédiée",
    addSignaturePageHelp:
      "Ajoutez un espace de signature sans modifier ni recouvrir la mise en page du document original.",
    collisionSummary: "{count} placement(s) chevauchent du contenu existant ou un autre champ.",
    selectedAreaCollision: "La zone sélectionnée n’est pas sûre pour la signature.",
    selectedAreaClear: "Le champ sélectionné ne chevauche aucun contenu détecté.",
    textUnderSelection: "Texte sous la sélection",
    fieldOverlap: "Ce champ chevauche un autre champ de signature.",
    signatureSuggestions: "Emplacements de signature suggérés",
    signatureSuggestion: "Suggestion d’emplacement de signature",
    senderConfirmationRequired: "Vérifiez cet emplacement avant de l’ajouter.",
    addSuggestion: "Ajouter le champ",
    resizeField: "Redimensionner le champ",
    layoutFailed: "Impossible d’analyser la mise en page du PDF.",
    previewImageLoading: "Chargement de l’aperçu du document…",
    previewImageFailed: "Impossible d’afficher l’aperçu du document. Sélectionnez Vérifier le placement pour réessayer.",
    collisionBlocking:
      "Un ou plusieurs champs chevauchent du contenu PDF existant ou un autre champ. Déplacez-les vers une zone libre ou ajoutez une page de signature avant l’envoi.",
    fieldType: "Que faut-il saisir ?",
    assignedTo: "Qui remplit ce champ ?",
    pageNumber: "Page",
    fieldValue: "Valeur",
    rectangle: "Position exacte",
    advancedPlacement: "Paramètres de placement avancés",
    fieldLabel: "Libellé du champ",
    fieldTypeSignature: "Signature",
    fieldTypeInitials: "Initiales",
    fieldTypeDate: "Date de signature",
    fieldTypeName: "Nom complet",
    fieldTypeEmail: "Adresse e-mail",
    fieldTypeText: "Texte",
    fieldTypeCheckbox: "Case à cocher",
    checkedByDefault: "Cochée lorsque je signe",
    x: "X",
    y: "Y",
    width: "Largeur",
    height: "Hauteur",
    emailSubject: "Objet de l’e-mail",
    emailMessage: "Message aux signataires",
    expiresInDays: "Le lien de signature expire après (jours)",
    sendEmails: "ReDOCX enverra à chaque signataire un lien de signature sécurisé.",
    emailOptions: "Options de l’e-mail",
    emailOptionsHelp: "Facultatif : personnalisez le message d’invitation et la durée du lien.",
    signatureSource: "Choisissez l’apparence de votre signature",
    typed: "Typée",
    drawn: "Dessinée",
    uploaded: "Image téléversée",
    typedName: "Nom de signature typée",
    drawHere: "Dessinez ici",
    clearDrawing: "Effacer",
    drawingCaptured: "Le dessin de la signature a été capturé en toute sécurité.",
    uploadedPreview: "Aperçu de l’image",
    submit: "Continuer",
    signDocument: "Signer le document",
    sendForSignature: "Envoyer pour signature",
    submitting: "Traitement sécurisé...",
    signInTitle: "Connexion requise",
    signInDescription:
      "La signature utilise votre quota authentifié et le contexte d’audit.",
    signIn: "Se connecter",
    loading: "Vérification du compte...",
    resultTitle: "Terminé",
    envelopeId: "Référence",
    status: "Statut",
    statusCompleted: "Signature terminée",
    statusSent: "Envoyé pour signature",
    statusPartial: "En attente des autres signataires",
    statusDraft: "Brouillon enregistré",
    successSigned: "Votre document signé est prêt.",
    successSent: "Les invitations de signature sécurisées ont été envoyées.",
    downloadSigned: "Télécharger le PDF signé",
    downloadSignedEnvelope: "Télécharger l’enveloppe signée",
    downloadCertificate: "Télécharger le certificat",
    openPreview: "Ouvrir l’aperçu",
    noFile: "Choisissez un PDF.",
    invalidFile: "Seuls les PDF sont pris en charge.",
    tooLarge: "Le PDF doit faire 100 Mo ou moins.",
    badEmail: "Saisissez un email valide.",
    badName: "Le nom est requis.",
    badRecipient: "Les informations du destinataire sont incomplètes.",
    duplicateSignerEmail: "Chaque signataire doit utiliser une adresse email différente.",
    singleRecipientRequired: "Ajoutez un destinataire pour ce flux.",
    multipleRecipientsRequired: "Ajoutez au moins deux destinataires pour ce flux.",
    signerFieldRequired: "Ajoutez un champ de signature ou de paraphe pour {signer}.",
    ownerTextRequired: "Saisissez une valeur pour chaque champ texte obligatoire qui vous est attribué.",
    ownerCheckboxRequired: "Pour chaque case obligatoire qui vous est attribuée, activez « Cochée lorsque je signe ».",
    badRectangle: "Le rectangle doit être normalisé et rester dans la page.",
    badSignature: "Complétez la source de signature choisie.",
    failed: "Impossible de traiter la demande de signature.",
  },
};

export const splitPdfPageTranslations = {
  en: {
    back: "Back",
    badge: "PDF tools",
    title: "Split PDF files",
    description:
      "Split a PDF by every page, selected pages, or page ranges. Signature appearances already present in extracted pages are preserved as PDF content.",
    uploadTitle: "Source PDF",
    uploadHelp: "Allowed: .pdf only.",
    splitPolicy: "Overlapping ranges create separate PDFs; identical ranges are rejected. Links to excluded pages are removed.",
    chooseFile: "Choose PDF",
    mode: "Split mode",
    everyPage: "Every page",
    selectedPages: "Selected pages",
    pageRanges: "Page ranges",
    selectedPagesInput: "Selected pages, e.g. 1,3,5",
    pageRangesInput: "Page ranges, e.g. 1-3,5-7",
    outputBasename: "Output basename",
    split: "Split PDF",
    splitting: "Splitting...",
    resultTitle: "Split result ready",
    downloadFile: "Download file",
    signInTitle: "Sign in required",
    signInDescription: "PDF tools use your authenticated analyzer quota.",
    signIn: "Sign in",
    loading: "Checking account...",
    noFile: "Choose a PDF file.",
    invalidFile: "Only PDF files are supported.",
    tooLarge: "The selected PDF is too large to upload.",
    badSelected: "Enter up to 2,000 positive, unique page numbers separated by commas.",
    badRanges: "Enter up to 200 unique ranges (e.g. 1-3,5-7), totalling at most 2,000 copied pages.",
    failed: "Could not split PDF.",
  },
  fr: {
    back: "Retour",
    badge: "Outils PDF",
    title: "Diviser des PDF",
    description:
      "Divisez un PDF par page, pages choisies ou plages. Les signatures déjà présentes sont préservées comme contenu PDF.",
    uploadTitle: "PDF source",
    uploadHelp: "Autorisé : .pdf uniquement.",
    splitPolicy: "Les plages qui se chevauchent créent des PDF distincts ; les plages identiques sont refusées. Les liens vers les pages exclues sont supprimés.",
    chooseFile: "Choisir un PDF",
    mode: "Mode de division",
    everyPage: "Chaque page",
    selectedPages: "Pages sélectionnées",
    pageRanges: "Plages",
    selectedPagesInput: "Pages, ex. 1,3,5",
    pageRangesInput: "Plages, ex. 1-3,5-7",
    outputBasename: "Nom de base",
    split: "Diviser",
    splitting: "Division...",
    resultTitle: "Résultat prêt",
    downloadFile: "Télécharger",
    signInTitle: "Connexion requise",
    signInDescription: "Les outils PDF utilisent votre quota authentifié.",
    signIn: "Se connecter",
    loading: "Vérification du compte...",
    noFile: "Choisissez un PDF.",
    invalidFile: "Seuls les PDF sont pris en charge.",
    tooLarge: "Le PDF sélectionné est trop volumineux pour être téléversé.",
    badSelected: "Saisissez au plus 2 000 numéros de page positifs et uniques, séparés par des virgules.",
    badRanges: "Saisissez au plus 200 plages uniques (ex. 1-3,5-7), pour un total de 2 000 pages copiées maximum.",
    failed: "Impossible de diviser le PDF.",
  },
};

export const generateQuestionsPageTranslations = {
  en: {
    badge: "Generate questions",
    title: "Generate questions and corresponding answers",
    description: "Upload a PDF, Word document, or paste a text.",
    fileMode: "Upload file",
    textMode: "Type or paste text",
    uploadTitle: "Upload content to generate question",
    allowedFileInputs: "Allowed: .pdf and .docx.",
    outputExtensionWillBe: "Output extension will be",
    pasteTextLabel: "Paste notes or enter a topic",
    pasteTextPlaceholder:
      "Enter a topic such as astronomy, philosophy, or paste your notes...",
    unsupportedFileType:
      "Unsupported file type: {ext}. Only .pdf and .docx uploads are allowed. PNG, JPG, JPEG and other image formats are rejected.",
    fileTooLarge: "File is too large. Maximum allowed size is {maxSize} MB.",
    sourceRequired: "Please provide a supported document or inline text.",
    questionsPotentialIssue: "Something went wrong while generating questions.",
    answersPotentialIssue: "Something went wrong while generating answers.",
    generatingQuestions: "Generating questions...",
    generatingAnswers: "Generating answers...",
    generateQuestions: "Generate questions",
    generateAnswers: "Generate answers",
    skipAnswers: "No, keep questions only",
    resetFlow: "Start over",
    formatPolicy: "Format policy",
    policySubtitle: "Two-step generation with exam-quality checks",
    allowedUploadsLabel: "Allowed uploads:",
    inlineInputLabel: "Inline input:",
    rejectedAutomaticallyLabel: "Rejected automatically:",
    outputRuleLabel: "Output rule:",
    inlineInputValue: "treated as .txt",
    rejectedAutomaticallyValue: ".png, .jpg, .jpeg, and unsupported file types",
    outputRuleValue:
      "questions are checked for exam suitability and solvability; answers include workings after user confirmation.",
    questionsOutputTitle: "Generated questions",
    answersOutputTitle: "Generated answers",
    previewEmpty:
      "Your generated questions will appear here after which you can proceed to generate the corresponding answers.",
    outputExtensionLabel: "Output extension:",
    inputFile: "Input file(s)",
    inputText: "Inline text",
    detectedSource: "Source",
    questionCount: "Question count",
    answerCount: "Answer count",
    downloadQuestionsFile: "Download generated questions",
    downloadAnswersFile: "Download generated answers",
    answerPromptTitle: "Do you want me to generate answers to these questions?",
    answerPromptDescription:
      "Answer generation uses the original source content and the exact numbered questions, then checks calculations and shows the full method.",
    declinedTitle: "Questions kept without answers",
    declinedDescription:
      "No answer-generation request was sent. You can still generate answers from these questions while this page remains open.",
    cannotGenerateAnswersTitle: "Question text is unavailable",
    cannotGenerateAnswersDescription:
      "The numbered question text could not be verified. Regenerate the questions before requesting answers.",
    badQuestionList:
      "The generated questions were not returned as a sequential numbered list. Please regenerate questions before generating answers.",
    missingDownloadUrl:
      "Processing finished, but the backend did not return a download URL.",
    fileAccepted: "File accepted",
    wordsLimit: "Maximum source length: 1,000 extracted words.",
    yes: "Yes, generate answers",
    no: "No",
  },
  fr: {
    badge: "Générer des questions",
    title: "Générez des questions et les réponses correspondantes",
    description: "Importez un PDF ou un document Word, ou collez du texte.",
    fileMode: "Téléverser un fichier",
    textMode: "Saisir ou coller du texte",
    uploadTitle: "Téléverser du contenu pour générer une question",
    allowedFileInputs: "Autorisés : .pdf et .docx.",
    outputExtensionWillBe: "L’extension de sortie sera",
    pasteTextLabel: "Coller des notes ou saisir un sujet",
    pasteTextPlaceholder:
      "Saisissez un sujet comme l’astronomie ou la philosophie, ou collez vos notes...",
    unsupportedFileType:
      "Type de fichier non pris en charge : {ext}. Seuls les fichiers .pdf et .docx sont autorisés. PNG, JPG, JPEG et les autres formats image sont rejetés.",
    fileTooLarge:
      "Le fichier est trop volumineux. La taille maximale autorisée est de {maxSize} Mo.",
    sourceRequired:
      "Veuillez fournir un document pris en charge ou du texte inline.",
    questionsPotentialIssue:
      "Une erreur s’est produite lors de la génération des questions.",
    answersPotentialIssue:
      "Une erreur s’est produite lors de la génération des réponses.",
    generatingQuestions: "Génération des questions...",
    generatingAnswers: "Génération des réponses...",
    generateQuestions: "Générer les questions",
    generateAnswers: "Générer les réponses",
    skipAnswers: "Non, garder seulement les questions",
    resetFlow: "Recommencer",
    formatPolicy: "Règles de format",
    policySubtitle:
      "Génération en deux étapes avec contrôles de qualité d’examen",
    allowedUploadsLabel: "Téléversements autorisés :",
    inlineInputLabel: "Entrée inline :",
    rejectedAutomaticallyLabel: "Rejetés automatiquement :",
    outputRuleLabel: "Règle de sortie :",
    inlineInputValue: "traité comme .txt",
    rejectedAutomaticallyValue:
      ".png, .jpg, .jpeg et formats non pris en charge",
    outputRuleValue:
      "les questions sont vérifiées pour leur pertinence et leur résolution ; les réponses détaillent les calculs après confirmation.",
    questionsOutputTitle: "Questions générées",
    answersOutputTitle: "Réponses générées",
    previewEmpty:
      "Vos questions générées apparaîtront ici ; vous pourrez ensuite générer les réponses correspondantes.",
    outputExtensionLabel: "Extension de sortie :",
    inputFile: "Fichier(s) d’entrée",
    inputText: "Texte inline",
    detectedSource: "Source",
    questionCount: "Nombre de questions",
    answerCount: "Nombre de réponses",
    downloadQuestionsFile: "Télécharger les questions générées",
    downloadAnswersFile: "Télécharger les réponses générées",
    answerPromptTitle:
      "Voulez-vous que je génère les réponses à ces questions ?",
    answerPromptDescription:
      "La génération utilise le contenu source et les questions numérotées exactes, puis vérifie les calculs et présente toute la méthode.",
    declinedTitle: "Questions conservées sans réponses",
    declinedDescription:
      "Aucune requête de génération de réponses n’a été envoyée. Vous pouvez encore générer les réponses à partir de ces questions tant que cette page reste ouverte.",
    cannotGenerateAnswersTitle: "Le texte des questions est indisponible",
    cannotGenerateAnswersDescription:
      "Le texte numéroté des questions n’a pas pu être vérifié. Régénérez les questions avant de demander les réponses.",
    badQuestionList:
      "Les questions générées ne sont pas revenues sous forme de liste numérotée séquentielle. Veuillez régénérer les questions avant de générer les réponses.",
    missingDownloadUrl:
      "Le traitement est terminé, mais le backend n’a pas renvoyé d’URL de téléchargement.",
    fileAccepted: "Fichier accepté",
    wordsLimit: "Longueur maximale de la source : 1 000 mots extraits.",
    yes: "Oui, générer les réponses",
    no: "Non",
  },
};

export const billingPageTranslations = {
  en: {
    back: "Back",
    badge: "Billing & Upgrade",
    title: "Choose the right ReDOCX plan",
    description:
      "Review your current plan and see the plans available from your account. Upgrade buttons are shown only for valid upgrade paths from your current entitlement.",
    yourPlan: "Your plan",
    currentPlan: "Current plan",
    upgrade: "Upgrade",
    creatingUpgrade: "Preparing upgrade...",
    loading: "Loading billing options...",
    loadPotentialIssue: "Could not load billing options.",
    upgradePotentialIssue: "Could not start the upgrade.",
    checkoutNotConfigured:
      "This upgrade is allowed, but checkout is not configured yet.",
    organizationName: "Organization name",
    organizationNameHelp:
      "Enter the name of your organization, business or company. You can change it later in settings.",
    organizationNamePlaceholder: "For example, ReDOCX",
    planNames: {
      free: "Free",
      personal: "Personal",
      business: "Business",
      enterprise: "Enterprise",
    },
    planReasons: {
      current: "This is your current plan.",
      upgrade: "You can upgrade from {from} to {plan}.",
      downgrade: "You can choose {plan} after the current paid period ends.",
      comparison: "This plan is visible for comparison, but no upgrade action is available from your current plan.",
      suspended: "Billing access is suspended while a refund, dispute, or chargeback review is active.",
      ownerOnly: "Only the organization owner can change this subscription.",
      locked: "Your subscribed plan is locked until the current paid period ends. Cancellation only stops the next renewal; it does not change the current plan.",
      renew: "Renew this subscription in Billing to restore paid access.",
      unknown: "Check the current billing status before starting another payment.",
      unavailablePrice: "Pricing unavailable",
    },
    // Display-only plan benefits, shared by preview and live plans.
    upgradeReasons: {
      free: [
        "For basic and minimal usage",
        "Batch processing not supported",
        "Late access to new features and tools",
        "Ads supported",
      ],
      personal: [
        "Advanced plan for complex and technical workflows",
        "For one professional user",
        "Batch processing of up to 20 files",
        "Early access to new features and tools",
        "No Ads",
      ],
      business: [
        "Advanced plan for complex and technical workflows",
        "For growing teams",
        "Up to 19 number of seats",
        "Team messaging and calls",
        "Batch processing of up to 50 files per team member",
        "Early access to new features and tools",
        "No Ads",
      ],
      enterprise: [
        "Our most capable frontier plan",
        "For large teams",
        "Unlimited number of seats",
        "Team messaging and calls",
        "Batch processing of up to 100 files per team member",
        "Early access to new features and tools",
        "No Ads",
      ],
    },
    organizationNameRequired:
      "Enter an organization name before choosing a Business or Enterprise plan.",
    organizationNameTooShort:
      "Organization name must contain at least 2 characters.",
    organizationNameTooLong: "Organization name cannot exceed 100 characters.",
    signInTitle: "Sign in required",
    signInDescription:
      "Billing and upgrade options are available only for authenticated users.",
    signIn: "Sign in",
  },
  fr: {
    back: "Retour",
    badge: "Facturation & mise à niveau",
    title: "Choisissez le bon forfait ReDOCX",
    description:
      "Consultez votre forfait actuel et les forfaits disponibles pour votre compte. Les boutons de mise à niveau ne s’affichent que pour les parcours autorisés depuis votre forfait actuel.",
    yourPlan: "Votre forfait",
    currentPlan: "Forfait actuel",
    upgrade: "Mettre à niveau",
    creatingUpgrade: "Préparation...",
    loading: "Chargement des options de facturation...",
    loadPotentialIssue: "Impossible de charger les options de facturation.",
    upgradePotentialIssue: "Impossible de démarrer la mise à niveau.",
    checkoutNotConfigured:
      "Cette mise à niveau est autorisée, mais le paiement n’est pas encore configuré.",
    organizationName: "Nom de l’organisation",
    organizationNameHelp:
      "Saisissez le nom de votre organisation, de votre entreprise ou de votre société. Vous pourrez le modifier ultérieurement dans les paramètres.",
    organizationNamePlaceholder: "Par exemple, ReDOCX",
    planNames: {
      free: "Gratuit",
      personal: "Personnel",
      business: "Entreprise",
      enterprise: "Grande entreprise",
    },
    planReasons: {
      current: "Vous bénéficiez actuellement de ce forfait.",
      upgrade: "Vous pouvez passer du forfait {from} au forfait {plan}.",
      downgrade: "Vous pourrez choisir le forfait {plan} à la fin de la période payée en cours.",
      comparison: "Ce forfait est affiché à titre de comparaison ; aucune mise à niveau n’est disponible depuis votre forfait actuel.",
      suspended: "L’accès à la facturation est suspendu pendant l’examen d’un remboursement, d’un litige ou d’une rétrofacturation.",
      ownerOnly: "Seul le propriétaire de l’organisation peut modifier cet abonnement.",
      locked: "Votre forfait est verrouillé jusqu’à la fin de la période payée en cours. L’annulation arrête uniquement le prochain renouvellement ; elle ne modifie pas le forfait actuel.",
      renew: "Renouvelez cet abonnement dans la rubrique Facturation pour rétablir l’accès payant.",
      unknown: "Vérifiez l’état actuel de la facturation avant de lancer un autre paiement.",
      unavailablePrice: "Tarif indisponible",
    },
    // Display-only plan benefits, shared by preview and live plans.
    upgradeReasons: {
      free: [
        "Pour une utilisation basique et minimale",
        "Traitement par lots non pris en charge",
        "Accès tardif aux nouvelles fonctionnalités et aux nouveaux outils",
        "Avec publicités",
      ],
      personal: [
        "Forfait avancé pour les flux de travail complexes et techniques",
        "Pour un utilisateur professionnel",
        "Traitement par lots de 20 fichiers maximum",
        "Accès anticipé aux nouvelles fonctionnalités et aux nouveaux outils",
        "Sans publicité",
      ],
      business: [
        "Forfait avancé pour les flux de travail complexes et techniques",
        "Pour les équipes en croissance",
        "Jusqu’à 19 sièges",
        "Messagerie et appels d’équipe",
        "Traitement par lots de 50 fichiers maximum par membre de l’équipe",
        "Accès anticipé aux nouvelles fonctionnalités et aux nouveaux outils",
        "Sans publicité",
      ],
      enterprise: [
        "Notre forfait de pointe le plus performant",
        "Pour les grandes équipes",
        "Nombre illimité de sièges",
        "Messagerie et appels d’équipe",
        "Traitement par lots de 100 fichiers maximum par membre de l’équipe",
        "Accès anticipé aux nouvelles fonctionnalités et aux nouveaux outils",
        "Sans publicité",
      ],
    },
    organizationNameRequired:
      "Saisissez un nom d’organisation avant de choisir un forfait Entreprise ou Grande entreprise.",
    organizationNameTooShort:
      "Le nom de l’organisation doit comporter au moins 2 caractères.",
    organizationNameTooLong:
      "Le nom de l’organisation ne peut pas dépasser 100 caractères.",
    signInTitle: "Connexion requise",
    signInDescription:
      "Les options de facturation et de mise à niveau sont réservées aux utilisateurs authentifiés.",
    signIn: "Se connecter",
  },
};



export const processedOutputActionTranslations = {
  en: {
    print: "Print",
    share: "Share",
    shareToApps: "Share to other apps",
    shareToMembers: "Share with ReDOCX members",
    preparingShare: "Preparing file for secure sharing...",
    nativeShareUnsupported:
      "This browser cannot share this file directly to other apps. Download the file and share it from your device instead.",
    printPopupBlocked:
      "The print window was blocked by your browser. Allow pop-ups for ReDOCX and try again.",
    printPreparing: "Preparing a secure print preview...",
    printFailed: "Could not prepare this output for printing.",
    printUnsupported:
      "This output format cannot be printed directly. Download the file and open it in an application that supports printing.",
    printArchiveUnsupported:
      "ZIP packages cannot be printed directly. Download and extract the package, then print the required document.",
    memberShareTitle: "Share securely with organization members",
    organization: "Organization",
    recipients: "Recipients",
    noOrganizations:
      "No active Business or Enterprise organization is available for member sharing.",
    noMembers: "No other active members are available in this organization.",
    selectRecipients: "Choose at least one organization member.",
    sharing: "Sharing securely...",
    shareSelected: "Share with selected members",
    cancel: "Cancel",
    close: "Close",
    memberLimit: "Choose up to 50 members.",
    teamFileTooLarge:
      "This file exceeds the 20 MB secure team-attachment limit and cannot be shared to ReDOCX members.",
    teamFileTypeUnsupported:
      "This file type is not permitted by ReDOCX secure team attachments. Download it or share it through another app instead.",
    shareSuccess: "Shared securely with ReDOCX organization members.",
    sharePartial:
      "The file was shared with some members, but one or more deliveries failed.",
    signInRequired: "Sign in to share with ReDOCX organization members.",
    outputActions: "Output actions",
    fileShared: "File shared successfully.",
    organizationMember: "Organization member",
    outputTitle: "ReDOCX output",
    securePrintPreview: "ReDOCX secure print preview",
    sharedFrom: "Shared from ReDOCX: {filename}",
    shareOneOfMany: "The file was shared with 1 of {total} selected members. {error}",
    shareManyOfMany: "The file was shared with {delivered} of {total} selected members.",
  },
  fr: {
    print: "Imprimer",
    share: "Partager",
    shareToApps: "Partager vers d’autres applications",
    shareToMembers: "Partager avec des membres ReDOCX",
    preparingShare: "Préparation du fichier pour un partage sécurisé...",
    nativeShareUnsupported:
      "Ce navigateur ne peut pas partager directement ce fichier vers d’autres applications. Téléchargez le fichier puis partagez-le depuis votre appareil.",
    printPopupBlocked:
      "La fenêtre d’impression a été bloquée. Autorisez les fenêtres contextuelles pour ReDOCX puis réessayez.",
    printPreparing: "Préparation d’un aperçu d’impression sécurisé...",
    printFailed: "Impossible de préparer cette sortie pour l’impression.",
    printUnsupported:
      "Ce format de sortie ne peut pas être imprimé directement. Téléchargez le fichier et ouvrez-le dans une application compatible avec l’impression.",
    printArchiveUnsupported:
      "Les archives ZIP ne peuvent pas être imprimées directement. Téléchargez et extrayez l’archive, puis imprimez le document requis.",
    memberShareTitle: "Partager de manière sécurisée avec les membres de l’organisation",
    organization: "Organisation",
    recipients: "Destinataires",
    noOrganizations:
      "Aucune organisation Business ou Enterprise active n’est disponible pour le partage entre membres.",
    noMembers: "Aucun autre membre actif n’est disponible dans cette organisation.",
    selectRecipients: "Choisissez au moins un membre de l’organisation.",
    sharing: "Partage sécurisé en cours...",
    shareSelected: "Partager avec les membres sélectionnés",
    cancel: "Annuler",
    close: "Fermer",
    memberLimit: "Choisissez jusqu’à 50 membres.",
    teamFileTooLarge:
      "Ce fichier dépasse la limite de 20 Mo des pièces jointes d’équipe sécurisées et ne peut pas être partagé avec des membres ReDOCX.",
    teamFileTypeUnsupported:
      "Ce type de fichier n’est pas autorisé par les pièces jointes d’équipe sécurisées ReDOCX. Téléchargez-le ou partagez-le via une autre application.",
    shareSuccess: "Partage sécurisé effectué avec les membres de l’organisation ReDOCX.",
    sharePartial:
      "Le fichier a été partagé avec certains membres, mais une ou plusieurs livraisons ont échoué.",
    signInRequired: "Connectez-vous pour partager avec des membres de votre organisation ReDOCX.",
    outputActions: "Actions de sortie",
    fileShared: "Fichier partagé avec succès.",
    organizationMember: "Membre de l’organisation",
    outputTitle: "Sortie ReDOCX",
    securePrintPreview: "Aperçu d’impression sécurisé ReDOCX",
    sharedFrom: "Partagé depuis ReDOCX : {filename}",
    shareOneOfMany: "Le fichier a été partagé avec 1 membre sur {total}. {error}",
    shareManyOfMany: "Le fichier a été partagé avec {delivered} membres sur {total}.",
  },
};

// Exact provider-independent billing messages. Never display unknown raw provider
// errors in French; keep a conservative instruction to check before paying again.
const billingCollectionMessagesFr = {
  "A billing operation is already in progress. Check its status shortly.": "Une opération de facturation est déjà en cours. Vérifiez son état dans quelques instants.",
  "This payment cannot be retried. Check its current state or start a new subscription after expiry.": "Ce paiement ne peut pas être relancé. Vérifiez son état ou souscrivez un nouvel abonnement après expiration.",
  "Update the payment method before retrying this declined payment.": "Mettez à jour le moyen de paiement avant de relancer ce paiement refusé.",
  "The failed native invoice could not be confirmed.": "Impossible de confirmer l’échec de la facture du fournisseur.",
  "The previous payment is not definitively closed. Do not submit a second charge.": "Le paiement précédent n’est pas définitivement clôturé. Ne lancez pas un second prélèvement.",
  "The previous payment outcome needs verification before retrying.": "Le résultat du paiement précédent doit être vérifié avant toute nouvelle tentative.",
  "This renewal cannot start another payment. Check its status before proceeding.": "Ce renouvellement ne peut pas lancer un autre paiement. Vérifiez son état avant de continuer.",
  "The previous payment is still being verified. Check its status before paying again.": "Le paiement précédent est toujours en cours de vérification. Vérifiez son état avant de payer à nouveau.",
  "There is no unpaid renewal available for this subscription.": "Aucun renouvellement impayé n’est disponible pour cet abonnement.",
  "Check the existing recovery payment before starting another checkout.": "Vérifiez le paiement de régularisation en cours avant de lancer un autre paiement.",
  "This renewal is unavailable for the current payer.": "Ce renouvellement n’est pas disponible pour le payeur actuel.",
  "The renewal is being updated. Reload Billing to see its current status.": "Le renouvellement est en cours de mise à jour. Actualisez la page Facturation pour consulter son état.",
  "Only the owner can purchase organization seats.": "Seul le propriétaire peut acheter des sièges pour l’organisation.",
  "The current monthly billing period needs reconciliation before seats can be priced.": "La période de facturation mensuelle en cours doit être vérifiée avant de calculer le prix des sièges.",
  "Seat purchases require an active verified period with at least one hour remaining.": "L’achat de sièges exige une période payée vérifiée et active, avec au moins une heure restante.",
  "Choose more seats than your current paid capacity. Removals reduce the next renewal automatically.": "Choisissez un nombre de sièges supérieur à votre capacité payée actuelle. Les suppressions réduisent automatiquement le prochain renouvellement.",
  "Complete the payer handoff before purchasing additional seats.": "Terminez le transfert du payeur avant d’acheter des sièges supplémentaires.",
  "This prorated purchase is below the payment provider's supported minimum. Choose more seats or purchase at renewal; no payment has been taken.": "Cet achat au prorata est inférieur au minimum accepté par le fournisseur de paiement. Choisissez davantage de sièges ou achetez-les au renouvellement ; aucun paiement n’a été prélevé.",
  "A bounded Idempotency-Key is required.": "Une clé d’idempotence valide est requise.",
  "The idempotency key belongs to a different operation.": "La clé d’idempotence correspond à une autre opération.",
  "The quote changed. Review a fresh quote before paying.": "Le devis a changé. Consultez un nouveau devis avant de payer.",
  "A payment is still pending. Check its result before starting another purchase.": "Un paiement est toujours en attente. Vérifiez son résultat avant de lancer un nouvel achat.",
  "Payment operation not found.": "Opération de paiement introuvable.",
  "Finish the pending payment before transferring its payer.": "Terminez le paiement en attente avant de transférer le payeur.",
  "Payment completed after deactivation. Refund confirmation is pending.": "Paiement effectué après la désactivation. La confirmation du remboursement est en attente.",
  "The previous checkout expired. Start a new payment only if it is still available.": "La session de paiement précédente a expiré. Lancez un nouveau paiement uniquement si cette option reste disponible.",
  "Check or complete the existing Paystack checkout.": "Vérifiez ou terminez le paiement Paystack en cours.",
  "Collection stopped: cancellation, account state, or collection deadline.": "Prélèvement arrêté : annulation, état du compte ou échéance de recouvrement atteinte.",
  "Native invoice was paid or replaced; no further recovery debit.": "La facture du fournisseur a été payée ou remplacée ; aucun autre prélèvement de régularisation.",
  "Update the payment method; automatic retries are paused.": "Mettez à jour le moyen de paiement ; les nouvelles tentatives automatiques sont suspendues.",
  "Temporary payment failure; next retry is scheduled.": "Échec temporaire du paiement ; la prochaine tentative est planifiée.",
  "Automatic retry limit or collection deadline reached.": "Limite des tentatives automatiques ou échéance de recouvrement atteinte.",
  "Verify the previous payment before continuing.": "Vérifiez le paiement précédent avant de continuer.",
  "Payment confirmation is pending.": "La confirmation du paiement est en attente.",
  "Complete the existing secure checkout.": "Terminez le paiement sécurisé en cours.",
  "Verifying the original Paystack payment reference.": "Vérification de la référence du paiement Paystack initial.",
  "Retry limit reached.": "Limite de tentatives atteinte.",
  "The payment requires your attention. Check the current payment before continuing.": "Le paiement nécessite votre attention. Vérifiez le paiement en cours avant de continuer.",
  "Awaiting verified payment.": "En attente de la vérification du paiement.",
  "Provider confirmation is pending; the same payment reference will be verified.": "La confirmation du fournisseur est en attente ; la même référence de paiement sera vérifiée.",
  "The updated payment method will be used for the next attempt.": "Le moyen de paiement mis à jour sera utilisé lors de la prochaine tentative.",
  "Verified payment does not match the immutable amount, currency, customer and reference.": "Le paiement vérifié ne correspond pas au montant, à la devise, au client et à la référence enregistrés.",
  "Waiting for the verified renewal payment timestamp.": "En attente de la date vérifiée du paiement de renouvellement.",
  "Provider returned an ambiguous or reversed payment; review required.": "Le fournisseur a signalé un paiement incertain ou annulé ; une vérification est nécessaire.",
  "Native renewal is active again; collection paused to prevent duplicate billing.": "Le renouvellement du fournisseur est de nouveau actif ; le prélèvement est suspendu pour éviter une double facturation.",
  "Stripe response missing beyond the safe idempotency window; do not create another payment.": "La réponse de Stripe est absente au-delà du délai de sécurité de la clé d’idempotence ; ne lancez pas un autre paiement."
};

export function localizeBillingCollectionMessage(message, language, fallback) {
  if (typeof message !== "string" || !message.trim()) return fallback;
  if (language !== "fr") return message;
  return Object.prototype.hasOwnProperty.call(billingCollectionMessagesFr, message.trim())
    ? billingCollectionMessagesFr[message.trim()]
    : "Impossible de confirmer l’état de cette opération. Vérifiez le paiement en cours ou contactez l’assistance avant de payer à nouveau.";
}

export const billingSeatPricingTranslations = {
  en: {
    perSeat: "per seat",
    seatsLabel: "Seats (including you)",
    businessHelp: "Choose between 1 and 19 seats. You count as one seat.",
    enterpriseHelp: "Choose the number of seats you need. You count as one seat.",
    invalidSeats: "Enter a whole number of seats greater than or equal to 1.",
    businessLimit: "Business supports a maximum of 19 seats.",
    total: "Recurring total",
  },
  fr: {
    perSeat: "par siège",
    seatsLabel: "Sièges (vous compris)",
    businessHelp: "Choisissez entre 1 et 19 sièges. Vous comptez comme un siège.",
    enterpriseHelp: "Choisissez le nombre de sièges nécessaires. Vous comptez comme un siège.",
    invalidSeats: "Saisissez un nombre entier de sièges supérieur ou égal à 1.",
    businessLimit: "Le forfait Entreprise est limité à 19 sièges.",
    total: "Total récurrent",
  },
};

export const billingSubscriptionManagementTranslations = {
  en: {
    title: "Manage subscription",
    description:
      "Your paid plan is fixed until the current paid period ends. Cancelling stops the next renewal but keeps access through that date; resuming turns renewal back on for the same plan.",
    periodLocked: "Plan changes are locked until the current paid period ends.",
    planChangesAvailable: "Plan changes available after",
    cancel: "Cancel renewal",
    cancelling: "Scheduling cancellation…",
    resume: "Resume renewal",
    resuming: "Resuming…",
    downgrade: "Schedule downgrade",
    downgrading: "Scheduling downgrade…",
    confirmCancel:
      "Cancel automatic renewal? Your paid access will remain available until the current paid period ends.",
    confirmDowngrade:
      "Schedule this downgrade for the end of the current paid period?",
    periodEnds: "Current paid period ends",
    pendingPlan: "Scheduled plan",
    graceTitle: "Payment needs attention",
    graceDescription:
      "A renewal payment failed. Paid access remains available during the grace period. Update the payment method with your billing provider before",
    accessEnded: "The paid access period ended. A verified renewal payment starts a new billing period.",
    failureCount: "Failed payment events",
    suspendedTitle: "Paid access suspended",
    suspendedDescription:
      "A refund, dispute, or chargeback has suspended paid access. Cancellation remains available to stop future billing. Contact support after the provider case is resolved.",
  },
  fr: {
    title: "Gérer l’abonnement",
    description:
      "Votre forfait payant reste inchangé jusqu’à la fin de la période payée en cours. L’annulation arrête le prochain renouvellement tout en conservant l’accès jusque-là ; la reprise réactive le renouvellement du même forfait.",
    periodLocked: "Les changements de forfait sont bloqués jusqu’à la fin de la période payée en cours.",
    planChangesAvailable: "Changements de forfait disponibles après le",
    cancel: "Annuler le renouvellement",
    cancelling: "Planification de l’annulation…",
    resume: "Reprendre le renouvellement",
    resuming: "Reprise…",
    downgrade: "Planifier la rétrogradation",
    downgrading: "Planification…",
    confirmCancel:
      "Annuler le renouvellement automatique ? Votre accès payant restera disponible jusqu’à la fin de la période payée.",
    confirmDowngrade:
      "Planifier cette rétrogradation pour la fin de la période payée ?",
    periodEnds: "Fin de la période payée",
    pendingPlan: "Offre planifiée",
    graceTitle: "Paiement à vérifier",
    accessEnded: "La période d’accès payant est terminée. Un paiement de renouvellement vérifié lance une nouvelle période de facturation.",
    graceDescription:
      "Un paiement de renouvellement a échoué. L’accès payant reste disponible pendant le délai de grâce. Mettez à jour le moyen de paiement auprès de votre fournisseur avant le",
    failureCount: "Échecs de paiement",
    suspendedTitle: "Accès payant suspendu",
    suspendedDescription:
      "Un remboursement, un litige ou une rétrofacturation a suspendu l’accès payant. L’annulation reste disponible pour arrêter les futurs prélèvements. Contactez le support après la résolution du dossier fournisseur.",
  },
};

export const billingProviderFallbackTranslations = {
  en: {
    title: "Payment provider",
    description: "Paystack processes ReDOCX subscription payments.",
    recommended: "Recommended",
    selected: "Selected",
    configured: "Ready",
    notConfigured: "Not configured",
    checkoutWith: "Checkout with {provider}",
    unavailableForPlan:
      "This payment provider is not configured for this plan yet.",
    paystack: {
      name: "Paystack",
      summary:
        "Recurring payments by card or eligible Nigerian Direct Debit.",
      region_label: "Nigeria / Africa",
    },
    stripe: {
      name: "Stripe",
      summary: "US / Europe cards and international card checkout.",
      region_label: "US / Europe",
    },
  },
  fr: {
    title: "Fournisseur de paiement",
    description: "Paystack traite les paiements d’abonnement ReDOCX.",
    recommended: "Recommandé",
    selected: "Sélectionné",
    configured: "Prêt",
    notConfigured: "Non configuré",
    checkoutWith: "Paiement avec {provider}",
    unavailableForPlan:
      "Ce fournisseur de paiement n’est pas encore configuré pour ce forfait.",
    paystack: {
      name: "Paystack",
      summary:
        "Paiements récurrents par carte ou prélèvement bancaire admissible au Nigeria.",
      region_label: "Nigeria / Afrique",
    },
    stripe: {
      name: "Stripe",
      summary: "Cartes États-Unis / Europe et paiement international.",
      region_label: "États-Unis / Europe",
    },
  },
};

export const billingFallbackPlanTranslations = {
  en: {
    apiMissing:
      "Billing API route is not connected yet. Showing a local plan preview for now.",
    checkoutComingSoon: "Checkout is not connected yet.",
    currentPlanReason: "This is your current plan.",
    checkoutFinalizing:
      "Payment received. ReDOCX is securely confirming it with Paystack.",
    checkoutConfirmationDelayed:
      "Payment was received, but activation has not completed yet. Do not make another payment. ReDOCX will keep reconciling the existing Paystack transaction. Refresh shortly or contact support with your payment reference if this persists.",
    checkoutCancelled:
      "Checkout was cancelled. No changes were made to your plan.",
    plans: {
      free: {
        name: "Free",
        summary: "Start using core ReDOCX tools with limited monthly usage.",
        price_label: "$0",
        billing_period: "Monthly",
        account_count_label: "1 account",
        features: [
          "Limited document processing",
          "Core AI document tools",
          "Basic PDF features",
        ],
      },
      personal: {
        name: "Personal",
        summary: "Higher limits for individual document workflows.",
        price_label: "Pricing unavailable",
        billing_period: "Monthly",
        account_count_label: "1 account",
        features: [
          "More document processing",
          "Redaction and masking workflows",
          "Priority personal usage",
        ],
      },
      business: {
        name: "Business",
        summary: "Team plan for shared document work and collaboration.",
        price_label: "Pricing unavailable",
        billing_period: "Monthly",
        account_count_label: "1–19 seats",
        features: [
          "Team access",
          "Organization collaboration",
          "Business document workflows",
        ],
      },
      enterprise: {
        name: "Enterprise",
        summary:
          "Custom usage, support, and deployment options for larger teams.",
        price_label: "Pricing unavailable",
        billing_period: "Monthly",
        account_count_label: "1+ seats",
        features: ["Custom limits", "Advanced support", "Enterprise controls"],
      },
    },
  },
  fr: {
    apiMissing:
      "La route API de facturation n’est pas encore connectée. Affichage temporaire d’un aperçu local des forfaits.",
    checkoutComingSoon: "Le paiement n’est pas encore connecté.",
    currentPlanReason: "Ceci est votre forfait actuel.",
    checkoutFinalizing:
      "Paiement reçu. ReDOCX le confirme de manière sécurisée auprès de Paystack.",
    checkoutConfirmationDelayed:
      "Le paiement a été reçu, mais l’activation n’est pas encore terminée. N’effectuez pas un nouveau paiement. ReDOCX continuera à rapprocher la transaction Paystack existante. Actualisez la page sous peu ou contactez le support avec votre référence de paiement si le problème persiste.",
    checkoutCancelled:
      "Le paiement a été annulé. Aucun changement n’a été apporté à votre forfait.",
    plans: {
      free: {
        name: "Gratuit",
        summary:
          "Commencez avec les outils ReDOCX essentiels et une utilisation mensuelle limitée.",
        price_label: "0 $",
        billing_period: "Mensuel",
        account_count_label: "1 compte",
        features: [
          "Traitement de documents limité",
          "Outils IA essentiels",
          "Fonctions PDF de base",
        ],
      },
      personal: {
        name: "Personnel",
        summary:
          "Des limites plus élevées pour les flux de documents individuels.",
        price_label: "Tarification indisponible",
        billing_period: "Mensuel",
        account_count_label: "1 compte",
        features: [
          "Plus de traitement de documents",
          "Flux de masquage et de rédaction",
          "Utilisation personnelle prioritaire",
        ],
      },
      business: {
        name: "Business",
        summary: "Forfait d’équipe pour le travail documentaire partagé.",
        price_label: "Tarification indisponible",
        billing_period: "Mensuel",
        account_count_label: "1–19 sièges",
        features: [
          "Accès d’équipe",
          "Collaboration d’organisation",
          "Flux documentaires business",
        ],
      },
      enterprise: {
        name: "Enterprise",
        summary:
          "Options personnalisées d’utilisation, de support et de déploiement.",
        price_label: "Tarification indisponible",
        billing_period: "Mensuel",
        account_count_label: "1+ sièges",
        features: [
          "Limites personnalisées",
          "Support avancé",
          "Contrôles enterprise",
        ],
      },
    },
  },
};

export const editPdfVisualTranslations = {
  en: {
    editorTitle: "Edit directly on the document",
    editorHelp:
      "Choose a tool, then click and drag over the PDF. ReDOCX converts your visual changes into secure PDF operations when you submit.",
    loadingPdf: "Preparing your PDF…",
    renderFailed:
      "The PDF could not be displayed. Confirm that it is a valid, unencrypted PDF.",
    select: "Select",
    correctText: "Correct text",
    addText: "Add text",
    shape: "Shape",
    comment: "Comment",
    removeText: "Remove text",
    highlight: "Highlight",
    whiteout: "Whiteout",
    draw: "Draw",
    image: "Image",
    removeImage: "Remove image",
    signature: "Signature",
    removeSignature: "Remove signature",
    addAndMarkTools: "Add and mark",
    removeTools: "Remove content",
    dragInstruction: "Drag on the page to place this edit.",
    drawInstruction: "Draw directly on the page.",
    imageInstruction: "Choose an image, then drag on the page to place it.",
    selectInstruction: "Select an edit to move, resize, update, or delete it.",
    correctTextInstruction:
      "Click detected text to edit it immediately, or drag around several words or lines.",
    removeInstruction:
      "Drag over the exact content to remove. The operation permanently changes that region in the output PDF.",
    keyboardHelp:
      "Keyboard: arrows move, Shift + arrows resize, Delete removes, and Ctrl/Cmd + Z restores edits. Double-click text to type on the page.",
    currentPage: "Page",
    goToPage: "Go to page",
    previousPage: "Previous page",
    nextPage: "Next page",
    zoomOut: "Zoom out",
    zoomIn: "Zoom in",
    undo: "Undo",
    redo: "Redo",
    clearAll: "Clear all edits",
    inspector: "Edit properties",
    noSelection: "Select an edit on the document to change its properties.",
    replacementText: "Replacement text",
    insertedText: "Text",
    fontFamily: "Font",
    fontSize: "Font size",
    color: "Color",
    bold: "Bold",
    italic: "Italic",
    underline: "Underline",
    strikethrough: "Strikethrough",
    alignment: "Alignment",
    alignLeft: "Align left",
    alignCenter: "Align center",
    alignRight: "Align right",
    justify: "Justify",
    lineSpacing: "Line spacing",
    textOpacity: "Text opacity",
    background: "Text box background",
    border: "Border",
    borderWidth: "Border width",
    padding: "Inner spacing",
    rotation: "Rotation",
    link: "Link",
    linkHelp: "Optional http, https, or mailto link for this text box.",
    autoFit: "Shrink text to fit when needed",
    minimumFontSize: "Minimum font size",
    opacity: "Opacity",
    strokeWidth: "Stroke width",
    shapeType: "Shape type",
    rectangleShape: "Rectangle",
    ellipseShape: "Ellipse",
    lineShape: "Line",
    arrowShape: "Arrow",
    fill: "Fill",
    noFill: "No fill",
    commentText: "Comment",
    commentAuthor: "Author",
    imageFit: "Image fit",
    contain: "Keep proportions",
    stretch: "Fill frame",
    replaceImage: "Replace image",
    signatureType: "Signature type",
    typed: "Typed",
    drawn: "Drawn",
    uploaded: "Uploaded image",
    typedName: "Name shown as signature",
    signaturePad: "Draw signature",
    clearSignature: "Clear signature",
    signatureConsent:
      "I confirm that I am authorized to apply this signature to the document.",
    deleteEdit: "Delete edit",
    duplicateEdit: "Duplicate edit",
    bringForward: "Bring forward",
    sendBackward: "Send backward",
    edits: "Document edits",
    noEdits: "No edits have been added yet.",
    correction: "Text correction",
    textAddition: "Added text",
    textRemoval: "Removed text",
    imageAddition: "Added image",
    imageRemoval: "Removed image",
    signatureAddition: "Signature",
    signatureRemoval: "Removed signature",
    drawing: "Drawing",
    shapeAddition: "Shape",
    commentAddition: "Comment",
    editCount: "edits",
    chooseImage: "Choose image",
    chooseSignatureImage: "Choose signature image",
    noText: "Every text correction or text addition must contain text.",
    noDrawing: "Every drawing must contain at least one stroke.",
    noImage: "Every image edit must include an image.",
    noSignature:
      "Every signature must include a name, drawing, or uploaded image.",
    noComment: "Every comment must contain text.",
    noConsent: "Signature authorization must be confirmed before processing.",
    badLink: "Links must begin with http://, https://, or mailto:.",
    tooManyOperations:
      "This document exceeds the 2000-operation processing limit.",
    tooManyAssets:
      "A single edit request can include at most 25 image or signature files.",
    layerHelp:
      "Comments, highlights and signatures stay above page content. Layer controls reorder within those groups.",
    noSourceText:
      "Correct text requires selectable original text. Select a complete text run; use OCR first for scanned text.",
    badPlacement: "Create a larger edit region inside the page.",
    removeFileConfirm: "Remove this PDF and discard all edits?",
    clearConfirm: "Discard all edits on this PDF?",
    visualWorkflow: "Visual editing workspace",
    hiddenCoordinates:
      "Placement is captured automatically. Users never need to enter page coordinates.",
    selectedFile: "Selected PDF",
    changePdf: "Change PDF",
    readyToProcess:
      "Review the visual edits, then submit the document for processing.",
    processingNote:
      "This workspace shows draft placements. Check the generated PDF for final typography, rotation, fitting, layering and annotation appearance. Correct text verifies the original selectable text before replacement. Whiteout permanently removes selected content; selections crossing forms, annotations or partial vector graphics are rejected.",
    digitalSignatureWarning:
      "Certificate-signed PDFs are rejected to protect signature validity. Edit an unsigned copy, then sign the finished PDF. Visual signatures are not certificate-backed digital signatures.",
    verifiedOutput: "Verified output",
    preparingRequest: "Preparing and validating your edits…",
    secureProcessing: "Uploading and processing the PDF securely…",
    cancelProcessing: "Cancel",
    processingCancelled: "PDF editing was cancelled.",
    unsavedWarning:
      "Your visual edits are not saved until you process the PDF.",
    unsavedLeaveConfirm: "Leave this editor and discard all unprocessed edits?",
    incompleteResult:
      "The PDF editor did not apply every requested edit. No result was accepted.",
    resize: "Resize edit",
    inlineEdit: "Double-click to edit text directly",
    detectedText: "Detected PDF text",
  },
  fr: {
    editorTitle: "Modifiez directement le document",
    editorHelp:
      "Choisissez un outil, puis cliquez-glissez sur le PDF. ReDOCX convertit vos modifications visuelles en opérations PDF sécurisées lors de l’envoi.",
    loadingPdf: "Préparation du PDF…",
    renderFailed:
      "Le PDF ne peut pas être affiché. Vérifiez qu’il est valide et non chiffré.",
    select: "Sélectionner",
    correctText: "Corriger le texte",
    addText: "Ajouter du texte",
    shape: "Forme",
    comment: "Commentaire",
    removeText: "Supprimer le texte",
    highlight: "Surligner",
    whiteout: "Effacer",
    draw: "Dessiner",
    image: "Image",
    removeImage: "Supprimer l’image",
    signature: "Signature",
    removeSignature: "Supprimer la signature",
    addAndMarkTools: "Ajouter et annoter",
    removeTools: "Supprimer du contenu",
    dragInstruction:
      "Faites glisser sur la page pour placer cette modification.",
    drawInstruction: "Dessinez directement sur la page.",
    imageInstruction:
      "Choisissez une image, puis faites glisser pour la placer.",
    selectInstruction:
      "Sélectionnez une modification pour la déplacer, la redimensionner ou la supprimer.",
    correctTextInstruction:
      "Cliquez sur le texte détecté pour le modifier immédiatement, ou encadrez plusieurs mots ou lignes.",
    removeInstruction:
      "Faites glisser précisément sur le contenu à supprimer. L’opération modifie définitivement cette zone dans le PDF de sortie.",
    keyboardHelp:
      "Clavier : les flèches déplacent, Maj + flèches redimensionne, Suppr retire et Ctrl/Cmd + Z restaure. Double-cliquez sur le texte pour saisir directement.",
    currentPage: "Page",
    goToPage: "Aller à la page",
    previousPage: "Page précédente",
    nextPage: "Page suivante",
    zoomOut: "Réduire",
    zoomIn: "Agrandir",
    undo: "Annuler",
    redo: "Rétablir",
    clearAll: "Effacer toutes les modifications",
    inspector: "Propriétés",
    noSelection:
      "Sélectionnez une modification sur le document pour la mettre à jour.",
    replacementText: "Texte de remplacement",
    insertedText: "Texte",
    fontFamily: "Police",
    fontSize: "Taille de police",
    color: "Couleur",
    bold: "Gras",
    italic: "Italique",
    underline: "Souligné",
    strikethrough: "Barré",
    alignment: "Alignement",
    alignLeft: "Aligner à gauche",
    alignCenter: "Centrer",
    alignRight: "Aligner à droite",
    justify: "Justifier",
    lineSpacing: "Interligne",
    textOpacity: "Opacité du texte",
    background: "Arrière-plan de la zone",
    border: "Bordure",
    borderWidth: "Épaisseur de bordure",
    padding: "Marge intérieure",
    rotation: "Rotation",
    link: "Lien",
    linkHelp: "Lien facultatif http, https ou mailto pour cette zone de texte.",
    autoFit: "Réduire le texte pour l’adapter si nécessaire",
    minimumFontSize: "Taille minimale",
    opacity: "Opacité",
    strokeWidth: "Épaisseur du trait",
    shapeType: "Type de forme",
    rectangleShape: "Rectangle",
    ellipseShape: "Ellipse",
    lineShape: "Ligne",
    arrowShape: "Flèche",
    fill: "Remplissage",
    noFill: "Sans remplissage",
    commentText: "Commentaire",
    commentAuthor: "Auteur",
    imageFit: "Ajustement de l’image",
    contain: "Conserver les proportions",
    stretch: "Remplir le cadre",
    replaceImage: "Remplacer l’image",
    signatureType: "Type de signature",
    typed: "Saisie",
    drawn: "Dessinée",
    uploaded: "Image importée",
    typedName: "Nom affiché comme signature",
    signaturePad: "Dessiner la signature",
    clearSignature: "Effacer la signature",
    signatureConsent:
      "Je confirme être autorisé à apposer cette signature au document.",
    deleteEdit: "Supprimer la modification",
    duplicateEdit: "Dupliquer la modification",
    bringForward: "Avancer",
    sendBackward: "Reculer",
    edits: "Modifications du document",
    noEdits: "Aucune modification n’a encore été ajoutée.",
    correction: "Correction de texte",
    textAddition: "Texte ajouté",
    textRemoval: "Texte supprimé",
    imageAddition: "Image ajoutée",
    imageRemoval: "Image supprimée",
    signatureAddition: "Signature",
    signatureRemoval: "Signature supprimée",
    drawing: "Dessin",
    shapeAddition: "Forme",
    commentAddition: "Commentaire",
    editCount: "modifications",
    chooseImage: "Choisir une image",
    chooseSignatureImage: "Choisir une image de signature",
    noText: "Chaque correction ou ajout de texte doit contenir du texte.",
    noDrawing: "Chaque dessin doit contenir au moins un trait.",
    noImage: "Chaque modification d’image doit inclure une image.",
    noSignature:
      "Chaque signature doit inclure un nom, un dessin ou une image.",
    noComment: "Chaque commentaire doit contenir du texte.",
    noConsent:
      "L’autorisation de signature doit être confirmée avant le traitement.",
    badLink: "Les liens doivent commencer par http://, https:// ou mailto:.",
    tooManyOperations: "Ce document dépasse la limite de 2000 opérations.",
    tooManyAssets:
      "Une demande peut contenir au maximum 25 images ou signatures.",
    layerHelp:
      "Commentaires, surlignages et signatures restent au-dessus du contenu. Les commandes réorganisent les couches dans ces groupes.",
    noSourceText:
      "La correction nécessite le texte original sélectionnable. Sélectionnez un segment complet ; utilisez d’abord l’OCR pour un scan.",
    badPlacement: "Créez une zone de modification plus grande dans la page.",
    removeFileConfirm: "Retirer ce PDF et supprimer toutes les modifications ?",
    clearConfirm: "Supprimer toutes les modifications de ce PDF ?",
    visualWorkflow: "Espace de modification visuelle",
    hiddenCoordinates:
      "Le placement est enregistré automatiquement. Aucune coordonnée de page n’est demandée.",
    selectedFile: "PDF sélectionné",
    changePdf: "Changer de PDF",
    readyToProcess:
      "Vérifiez les modifications visuelles, puis envoyez le document.",
    processingNote:
      "Cet espace affiche un brouillon. Vérifiez le PDF généré pour la typographie, la rotation, les couches et les annotations. La correction vérifie le texte original. L’effacement blanc est permanent ; les zones traversant des formulaires, annotations ou graphiques vectoriels partiels sont refusées.",
    digitalSignatureWarning:
      "Les PDF signés par certificat sont refusés pour préserver leur validité. Modifiez une copie non signée, puis signez le PDF final. Une signature visuelle n’est pas une signature numérique par certificat.",
    verifiedOutput: "Sortie vérifiée",
    preparingRequest: "Préparation et validation de vos modifications…",
    secureProcessing: "Envoi et traitement sécurisé du PDF…",
    cancelProcessing: "Annuler",
    processingCancelled: "La modification du PDF a été annulée.",
    unsavedWarning:
      "Vos modifications visuelles ne sont enregistrées qu’après le traitement du PDF.",
    unsavedLeaveConfirm:
      "Quitter cet éditeur et supprimer toutes les modifications non traitées ?",
    incompleteResult:
      "L’éditeur PDF n’a pas appliqué toutes les modifications demandées. Aucun résultat n’a été accepté.",
    resize: "Redimensionner la modification",
    inlineEdit: "Double-cliquez pour modifier le texte directement",
    detectedText: "Texte PDF détecté",
  },
};

export const dataProtectionDocumentTypeOptions = [
  { value: "invoice", labels: { en: "Invoice", fr: "Facture" } },
  { value: "receipt", labels: { en: "Receipt", fr: "Reçu" } },
  { value: "kyc_document", labels: { en: "KYC document", fr: "Document KYC" } },
  {
    value: "bank_statement",
    labels: { en: "Bank statement", fr: "Relevé bancaire" },
  },
  {
    value: "financial_statement",
    labels: { en: "Financial statement", fr: "États financiers" },
  },
  {
    value: "tax_document",
    labels: { en: "Tax document", fr: "Document fiscal" },
  },
  {
    value: "insurance_document",
    labels: { en: "Insurance document", fr: "Document d’assurance" },
  },
  {
    value: "contract",
    labels: { en: "Contract / agreement", fr: "Contrat / accord" },
  },
  {
    value: "legal_document",
    labels: { en: "Legal document", fr: "Document juridique" },
  },
  {
    value: "id_document",
    labels: { en: "Identity document", fr: "Pièce d’identité" },
  },
  {
    value: "medical_record",
    labels: { en: "Medical / health record", fr: "Dossier médical / santé" },
  },
  {
    value: "academic_record",
    labels: {
      en: "Academic record / transcript",
      fr: "Dossier académique / relevé",
    },
  },
  {
    value: "academic_certificate",
    labels: {
      en: "Academic certificate / diploma",
      fr: "Diplôme / certificat académique",
    },
  },
  {
    value: "admission_enrollment_document",
    labels: {
      en: "Admission / enrollment document",
      fr: "Document d’admission / inscription",
    },
  },
  {
    value: "employment_hr_document",
    labels: { en: "Employment / HR document", fr: "Document emploi / RH" },
  },
  {
    value: "payroll_document",
    labels: { en: "Payroll / payslip", fr: "Paie / bulletin de salaire" },
  },
  {
    value: "resume_cv",
    labels: { en: "Résumé / CV", fr: "CV / curriculum vitæ" },
  },
  {
    value: "government_public_record",
    labels: {
      en: "Government / public record",
      fr: "Document gouvernemental / public",
    },
  },
  {
    value: "immigration_travel_document",
    labels: {
      en: "Immigration / travel document",
      fr: "Document d’immigration / voyage",
    },
  },
  {
    value: "property_real_estate_document",
    labels: {
      en: "Property / real-estate document",
      fr: "Document immobilier / foncier",
    },
  },
  {
    value: "business_corporate_document",
    labels: {
      en: "Business / corporate document",
      fr: "Document d’entreprise / société",
    },
  },
  {
    value: "audit_document",
    labels: { en: "Audit document", fr: "Document d’audit" },
  },
  {
    value: "compliance_regulatory_document",
    labels: {
      en: "Compliance / regulatory document",
      fr: "Document de conformité / réglementaire",
    },
  },
  {
    value: "research_technical_document",
    labels: {
      en: "Research / technical document",
      fr: "Document de recherche / technique",
    },
  },
  {
    value: "historical_archival_document",
    labels: {
      en: "Historical / archival document",
      fr: "Document historique / d’archives",
    },
  },
  {
    value: "correspondence",
    labels: {
      en: "Correspondence / letter / memo",
      fr: "Correspondance / lettre / note",
    },
  },
  {
    value: "application_form",
    labels: {
      en: "Application / registration form",
      fr: "Formulaire / demande",
    },
  },
  {
    value: "utility_telecom_document",
    labels: {
      en: "Utility / telecom document",
      fr: "Services publics / télécoms",
    },
  },
  {
    value: "procurement_document",
    labels: {
      en: "Procurement / purchasing document",
      fr: "Approvisionnement / achats",
    },
  },
  {
    value: "policy_procedure_document",
    labels: {
      en: "Policy / procedure / manual",
      fr: "Politique / procédure / manuel",
    },
  },
  {
    value: "general_document",
    labels: { en: "General document", fr: "Document général" },
  },
];

export const teamSettingsSupplementalTranslations = {
  en: {
    backToWorkspace: "Back to Projects & Team",
    backToDashboard: "Back to dashboard",
    unavailableTitle: "Team settings are unavailable",
    unavailableDescription:
      "Team settings are available only to paid Business or Enterprise organization members.",
    ownershipTransferredWithBilling:
      "Ownership transferred. The previous payer will not renew. The new owner must authorize the next renewal before the current paid period ends.",
    handoffTitle: "Next renewal payer",
    handoffDescription:
      "Authorize your payment method now for the next billing period. You will not be charged for the period that is already paid.",
    handoffScheduledDescription:
      "Your next renewal is authorized and scheduled to begin when the current paid period ends.",
    handoffStarts: "Next renewal begins",
    handoffAuthorize: "Authorize next renewal",
    handoffAuthorizing: "Authorizing…",
    handoffReady: "Authorized",
    handoffScheduled: "Next renewal is authorized and scheduled under the new owner.",
    handoffAuthorizationCancelled:
      "Billing authorization was cancelled. The previous owner will still not renew; authorize before the paid period ends to continue automatically.",
  },
  fr: {
    backToWorkspace: "Retour à Projets & équipe",
    backToDashboard: "Retour au tableau de bord",
    unavailableTitle: "Paramètres de l’équipe indisponibles",
    unavailableDescription:
      "Les paramètres de l’équipe sont réservés aux membres payants d’une organisation Business ou Enterprise.",
    ownershipTransferredWithBilling:
      "Propriété transférée. L’ancien payeur ne renouvellera pas. Le nouveau propriétaire doit autoriser le prochain renouvellement avant la fin de la période payée en cours.",
    handoffTitle: "Payeur du prochain renouvellement",
    handoffDescription:
      "Autorisez maintenant votre moyen de paiement pour la prochaine période. Aucun montant ne sera prélevé pour la période déjà payée.",
    handoffScheduledDescription:
      "Votre prochain renouvellement est autorisé et programmé pour commencer à la fin de la période payée en cours.",
    handoffStarts: "Début du prochain renouvellement",
    handoffAuthorize: "Autoriser le prochain renouvellement",
    handoffAuthorizing: "Autorisation…",
    handoffReady: "Autorisé",
    handoffScheduled: "Le prochain renouvellement est autorisé et programmé au nom du nouveau propriétaire.",
    handoffAuthorizationCancelled:
      "L’autorisation de facturation a été annulée. L’ancien propriétaire ne renouvellera toujours pas ; autorisez le paiement avant la fin de la période payée pour continuer automatiquement.",
  },
};

export const projectsTeamWorkspaceTranslations = {
  en: {
    title: "Projects & Team",
    subtitle:
      "Collaborate with your organization through messages, shared files, group workspaces, and video calls.",
    backToDashboard: "Back to dashboard",
    businessChats: "Business Chats",
    back: "Back",
    settings: "Settings",
    enableNotifications: "Enable notifications",
    disableNotifications: "Disable notifications",
    notificationsEnabled: "Notifications enabled",
    notificationsDisabled: "Notifications disabled",
    enablingNotifications: "Enabling…",
    disablingNotifications: "Disabling…",
    sendDocument: "Send document",
    sendDocumentDescription: "Choose a plan member and up to 50 documents to share.",
    chooseRecipient: "Choose a recipient",
    chooseDocument: "Choose documents",
    cancelDocument: "Cancel",
    preparingDocument: "Opening chat...",
    inviteMembersTitle: "Invite members to send documents",
    inviteMembersDescription:
      "Add another member to this Business or Enterprise plan before sharing documents.",
    contactAdminDescription:
      "Ask an organization owner or admin to invite another member before sharing documents.",
    inviteMembers: "Invite members",
    businessGroupChat: "Business group chat",
    subgroups: "Subgroup chats",
    createSubgroup: "New subgroup",
    createSubgroupTitle: "Create a subgroup",
    subgroupDescription:
      "Select members once, then message, call, and share attachments with only this group.",
    subgroupName: "Subgroup name",
    subgroupNamePlaceholder: "For example: Product launch",
    subgroupMembers: "Choose members",
    subgroupMemberLimit: "Up to {count} members including you",
    subgroupMinimum: "Choose at least two other members.",
    subgroupLimitReached: "This plan's subgroup member limit has been reached.",
    createSubgroupChat: "Create & open chat",
    createSubgroupAudioCall: "Create & start audio call",
    createSubgroupVideoCall: "Create & start video call",
    creatingSubgroup: "Creating subgroup…",
    cancel: "Cancel",
    refresh: "Refresh",
    teamMembers: "Team members",
    message: "Message",
    call: "Call",
    audioCall: "Audio call",
    videoCall: "Video call",
    you: "You",
    recentlyJoined: "Recently joined",
    groupWorkspace: "Team group chat",
    createGroupChat: "Create group chat",
    openGroupChat: "Open group chat",
    callGroup: "Video call group",
    ownerOnlyGroup:
      "Only the organization owner can create the team group chat.",
    noMembers: "No other active members found yet.",
    messages: "Messages",
    chooseConversation:
      "Choose a member or the team group chat to start messaging.",
    messagePlaceholder: "Write a message...",
    send: "Send",
    sending: "Sending...",
    realtimeConnecting: "Connecting...",
    messagePending: "Sending...",
    messageFailed: "Failed to send",
    attachFile: "Attach file",
    removeAttachment: "Remove attachment",
    selectedAttachment: "Selected attachment",
    uploadingAttachment: "Uploading...",
    openAttachment: "Open attachment",
    attachmentTooLarge: "Attachment is too large. Maximum size is 20 MB.",
    attachmentUnsupported:
      "This file type is not allowed for secure team messaging.",
    attachmentSecured: "Malware-scanned and encrypted",
    attachmentUnavailable:
      "This legacy attachment is locked until its security migration is complete.",
    attachmentFailed: "Could not send attachments.",
    attachmentTooMany: "A message may contain at most 50 attachments.",
    attachmentMessageTooLarge: "The combined attachment size exceeds 1000 MB.",
    selectedAttachments: "Selected attachments",
    uploadProgress: "Uploading",
    forward: "Forward",
    forwardMessageTitle: "Forward message",
    forwardMessageDescription:
      "Choose one or more organization members. Each member receives this message in their direct conversation.",
    chooseRecipients: "Choose recipients",
    forwardSelected: "Forward to selected members",
    forwarding: "Forwarding...",
    forwardedSuccess: "Message forwarded successfully.",
    forwardedLabel: "Forwarded",
    forwardPartial: "The message was forwarded to some members, but not all.",
    selectRecipient: "Choose at least one member.",
    startCall: "Start video call",
    startAudioCall: "Start audio call",
    startVideoCall: "Start video call",
    scheduleCall: "Schedule call",
    scheduledCalls: "Organization call links",
    scheduledCallDescription:
      "Every active member may create a link. The link identifies the call; organization membership is still checked whenever it is opened or joined.",
    callLinkTitle: "Call title",
    callLinkTitlePlaceholder: "For example: Weekly operations review",
    callLinkDateTime: "Date and time",
    callLinkDuration: "Duration (minutes)",
    callLinkMaximum: "Maximum participants",
    callLinkMemberLimit: "Cannot exceed {count} active organization members.",
    callLinkMedia: "Call type",
    createCallLink: "Create call link",
    creatingCallLink: "Creating link…",
    copyCallLink: "Copy link",
    callLinkCopied: "Call link copied.",
    joinScheduledCall: "Open call",
    cancelScheduledCall: "Cancel link",
    noScheduledCalls: "No organization call links yet.",
    scheduledFor: "Scheduled",
    callRecordings: "Call recordings",
    viewRecordings: "Recordings",
    noCallRecordings: "No completed recording is available for this call.",
    recordingRetentionNotice:
      "Recordings are private, audited, and removed under the organization retention policy unless a legal hold applies.",
    downloadRecording: "Download audio",
    loadingRecordings: "Loading recordings…",
    downloadingRecording: "Downloading audio…",
    joinCall: "Join call",
    returnToCall: "Return to call",
    callEnded: "Call ended",
    callAlreadyActive: "Leave your current call before joining another call.",
    joining: "Joining...",
    starting: "Starting...",
    online: "Online",
    offline: "Offline",
    in_call: "In call",
    unavailableTitle: "Projects & Team is unavailable",
    unavailableDescription:
      "This workspace is only available to active Business or Enterprise organization members.",
    loading: "Loading workspace...",
    directMessage: "Direct message",
    groupChat: "Group chat",
    memberChat: "Member chat",
    noConversations: "No conversations yet.",
    noMessagesOrCalls: "No messages or call logs yet.",
    searchMessages: "Search messages",
    searchPlaceholder: "Search team messages...",
    searchingMessages: "Searching...",
    noSearchResults: "No matching messages.",
    unreadMessages: "Unread messages",
    loadingMessages: "Loading messages…",
    emptyConversation: "No messages yet. Start the conversation.",
    creating: "Creating...",
    opening: "Opening...",
    noGroupYet: "No group chat yet.",
  },
  fr: {
    title: "Projets & équipe",
    subtitle:
      "Collaborez avec votre organisation grâce aux messages, fichiers partagés, espaces de groupe et appels vidéo.",
    backToDashboard: "Retour au tableau de bord",
    businessChats: "Discussions Business",
    back: "Retour",
    settings: "Paramètres",
    enableNotifications: "Activer les notifications",
    disableNotifications: "Désactiver les notifications",
    notificationsEnabled: "Notifications activées",
    notificationsDisabled: "Notifications désactivées",
    enablingNotifications: "Activation…",
    disablingNotifications: "Désactivation…",
    sendDocument: "Envoyer un document",
    sendDocumentDescription:
      "Choisissez un membre du forfait et jusqu’à 50 documents à partager.",
    chooseRecipient: "Choisir un destinataire",
    chooseDocument: "Choisir les documents",
    cancelDocument: "Annuler",
    preparingDocument: "Ouverture de la discussion...",
    inviteMembersTitle: "Invitez des membres pour envoyer des documents",
    inviteMembersDescription:
      "Ajoutez un autre membre à ce forfait Business ou Enterprise avant de partager des documents.",
    contactAdminDescription:
      "Demandez à un propriétaire ou administrateur d’inviter un autre membre avant de partager des documents.",
    inviteMembers: "Inviter des membres",
    businessGroupChat: "Discussion de groupe Business",
    subgroups: "Sous-groupes",
    createSubgroup: "Nouveau sous-groupe",
    createSubgroupTitle: "Créer un sous-groupe",
    subgroupDescription:
      "Sélectionnez les membres, puis échangez des messages, appelez et partagez des pièces jointes uniquement avec ce groupe.",
    subgroupName: "Nom du sous-groupe",
    subgroupNamePlaceholder: "Par exemple : Lancement produit",
    subgroupMembers: "Choisir les membres",
    subgroupMemberLimit: "Jusqu’à {count} membres, vous compris",
    subgroupMinimum: "Choisissez au moins deux autres membres.",
    subgroupLimitReached: "La limite de membres du forfait est atteinte.",
    createSubgroupChat: "Créer et ouvrir la discussion",
    createSubgroupAudioCall: "Créer et démarrer l’appel audio",
    createSubgroupVideoCall: "Créer et démarrer l’appel vidéo",
    creatingSubgroup: "Création du sous-groupe…",
    cancel: "Annuler",
    refresh: "Actualiser",
    teamMembers: "Membres de l’équipe",
    message: "Message",
    call: "Appel",
    audioCall: "Appel audio",
    videoCall: "Appel vidéo",
    you: "Vous",
    recentlyJoined: "Récemment rejoint",
    groupWorkspace: "Groupe de l’équipe",
    createGroupChat: "Créer le groupe",
    openGroupChat: "Ouvrir le groupe",
    callGroup: "Appel vidéo de groupe",
    ownerOnlyGroup:
      "Seul le propriétaire de l’organisation peut créer le groupe de l’équipe.",
    noMembers: "Aucun autre membre actif pour le moment.",
    messages: "Messages",
    chooseConversation:
      "Choisissez un membre ou le groupe de l’équipe pour commencer.",
    messagePlaceholder: "Écrire un message...",
    send: "Envoyer",
    sending: "Envoi...",
    realtimeConnecting: "Connexion...",
    messagePending: "Envoi...",
    messageFailed: "Échec de l’envoi",
    attachFile: "Joindre un fichier",
    removeAttachment: "Retirer la pièce jointe",
    selectedAttachment: "Pièce jointe sélectionnée",
    uploadingAttachment: "Téléversement...",
    openAttachment: "Ouvrir la pièce jointe",
    attachmentTooLarge:
      "La pièce jointe est trop volumineuse. Taille maximale : 20 Mo.",
    attachmentUnsupported:
      "Ce type de fichier n’est pas autorisé pour la messagerie d’équipe sécurisée.",
    attachmentSecured: "Analysé contre les logiciels malveillants et chiffré",
    attachmentUnavailable:
      "Cette ancienne pièce jointe est verrouillée jusqu’à la fin de sa migration de sécurité.",
    attachmentFailed: "Impossible d’envoyer les pièces jointes.",
    attachmentTooMany: "Un message peut contenir au maximum 50 pièces jointes.",
    attachmentMessageTooLarge: "La taille totale des pièces jointes dépasse 1000 Mo.",
    selectedAttachments: "Pièces jointes sélectionnées",
    uploadProgress: "Téléversement",
    forward: "Transférer",
    forwardMessageTitle: "Transférer le message",
    forwardMessageDescription:
      "Choisissez un ou plusieurs membres. Chaque membre recevra ce message dans sa conversation directe.",
    chooseRecipients: "Choisir les destinataires",
    forwardSelected: "Transférer aux membres sélectionnés",
    forwarding: "Transfert...",
    forwardedSuccess: "Message transféré avec succès.",
    forwardedLabel: "Transféré",
    forwardPartial: "Le message a été transféré à certains membres, mais pas à tous.",
    selectRecipient: "Choisissez au moins un membre.",
    startCall: "Démarrer l’appel vidéo",
    startAudioCall: "Démarrer un appel audio",
    startVideoCall: "Démarrer un appel vidéo",
    scheduleCall: "Planifier un appel",
    scheduledCalls: "Liens d’appel de l’organisation",
    scheduledCallDescription:
      "Chaque membre actif peut créer un lien. Le lien identifie l’appel; l’appartenance à l’organisation est toujours vérifiée à l’ouverture et à la connexion.",
    callLinkTitle: "Titre de l’appel",
    callLinkTitlePlaceholder: "Par exemple : Revue hebdomadaire des opérations",
    callLinkDateTime: "Date et heure",
    callLinkDuration: "Durée (minutes)",
    callLinkMaximum: "Participants maximum",
    callLinkMemberLimit: "Ne peut pas dépasser {count} membres actifs.",
    callLinkMedia: "Type d’appel",
    createCallLink: "Créer le lien d’appel",
    creatingCallLink: "Création du lien…",
    copyCallLink: "Copier le lien",
    callLinkCopied: "Lien d’appel copié.",
    joinScheduledCall: "Ouvrir l’appel",
    cancelScheduledCall: "Annuler le lien",
    noScheduledCalls: "Aucun lien d’appel d’organisation pour le moment.",
    scheduledFor: "Planifié",
    callRecordings: "Enregistrements de l’appel",
    viewRecordings: "Enregistrements",
    noCallRecordings:
      "Aucun enregistrement terminé n’est disponible pour cet appel.",
    recordingRetentionNotice:
      "Les enregistrements sont privés, audités et supprimés selon la politique de conservation de l’organisation, sauf obligation de conservation légale.",
    downloadRecording: "Télécharger l’audio",
    loadingRecordings: "Chargement des enregistrements…",
    downloadingRecording: "Téléchargement de l’audio…",
    joinCall: "Rejoindre l’appel",
    returnToCall: "Revenir à l’appel",
    callEnded: "Appel terminé",
    callAlreadyActive:
      "Quittez votre appel actuel avant de rejoindre un autre appel.",
    joining: "Connexion...",
    starting: "Démarrage...",
    online: "En ligne",
    offline: "Hors ligne",
    in_call: "En appel",
    unavailableTitle: "Projets & équipe indisponible",
    unavailableDescription:
      "Cet espace est réservé aux membres actifs d’une organisation Business ou Enterprise.",
    loading: "Chargement de l’espace...",
    directMessage: "Message direct",
    groupChat: "Groupe",
    memberChat: "Conversation membre",
    noConversations: "Aucune conversation pour le moment.",
    noMessagesOrCalls: "Aucun message ni journal d’appel pour le moment.",
    searchMessages: "Rechercher des messages",
    searchPlaceholder: "Rechercher dans les messages...",
    searchingMessages: "Recherche...",
    noSearchResults: "Aucun message correspondant.",
    unreadMessages: "Messages non lus",
    loadingMessages: "Chargement des messages…",
    emptyConversation: "Aucun message pour le moment. Lancez la discussion.",
    creating: "Création...",
    opening: "Ouverture...",
    noGroupYet: "Aucun groupe pour le moment.",
  },
};

export const pdfToolsLockActionTranslations = {
  en: {
    key: "lockPdf",
    name: "Lock PDF",
    route: "/pdf-tools/lock",
    comingSoon: false,
  },
  fr: {
    key: "lockPdf",
    name: "Verrouiller un PDF",
    route: "/pdf-tools/lock",
    comingSoon: false,
  },
};

export const lockPdfPageTranslations = {
  en: {
    processingLabel: "PDF locking in progress",
    processingTitle: "Locking {count} PDFs...",
    processingSingleTitle: "Locking your PDF...",
    processingHelp: "Keep this page open. Your downloads will appear here when processing finishes.",
    singleCompletedTitle: "Your PDF is locked and ready",
    outputUnavailableTitle: "PDF download unavailable",
    batchCompletedTitle: "{count} PDFs locked successfully",
    batchIssuesTitle: "PDF locking finished with issues",
    batchFailedTitle: "No PDFs were locked",
    batchCompletedHelp: "{ready} of {total} PDFs are ready to download. Review each file below.",
    back: "Back",
    badge: "PDF tools · Security",
    title: "Lock PDF with password",
    loading: "Checking account...",
    aes256Only: "AES-256 encryption",
    uploadTitle: "PDF files",
    uploadHelp:
      "Allowed: .pdf only. The uploaded PDF must be unsigned, not encrypted or password-protected. Digital signatures should be applied after Locking.",
    chooseFiles: "Choose PDF file(s)",
    batchFeatureLabel: "PDF locking",
    batchPaidOnly:
      "Batch PDF Lock is available only on Personal, Business, and Enterprise plans. Select one PDF or upgrade your plan.",
    noFile: "Choose a PDF file to lock.",
    passwordTitle: "Password",
    passwordLabel: "PDF password",
    confirmPasswordLabel: "Confirm PDF password",
    passwordLengthRule: "Use {min} to {max} characters.",
    passwordCharacterCount: "{count} characters",
    passwordRequired: "Enter a password for the PDF.",
    passwordTooShort: "The PDF password must contain at least {min} characters.",
    passwordTooLong: "The PDF password must contain at most {max} characters.",
    passwordMismatch: "The password confirmation does not match.",
    showPassword: "Show password",
    hidePassword: "Hide password",
    securityOptionsTitle: "Encryption & permissions",
    securityOptionsHelp:
      "Permissions apply after opening with the user password and are enforced by compatible PDF readers. Annotations also permit form filling; accessibility remains available.",
    encryptionLabel: "Encryption",
    encryptionValue: "AES-256",
    allowPrinting: "Allow printing",
    allowPrintingHelp: "Permit standard and high-quality printing after unlock.",
    allowCopying: "Allow copying",
    allowCopyingHelp: "Permit copying text and other extractable PDF content.",
    allowModifying: "Allow modifying",
    allowModifyingHelp: "Permit content edits and document assembly, including inserting, deleting and rotating pages.",
    allowAnnotations: "Allow annotations",
    allowAnnotationsHelp: "Permit comments and annotation changes. PDF rules also permit filling existing form fields when this is enabled.",
    allowFormFilling: "Allow form filling",
    allowFormFillingHelp: "Permit filling existing compatible form fields, including signature fields, without enabling other annotations.",
    formFillingRequiredByAnnotations: "Enabled by Allow annotations, as required by PDF permission rules. Turn annotations off to control form filling separately.",
    allowAccessibility: "Accessibility access (always enabled)",
    allowAccessibilityHelp:
      "Accessibility extraction remains available to assistive technologies.",
    outputFilename: "Output filename",
    batchOutputFilename: "Each source file → <source>.locked.pdf",
    batchOutputHelp:
      "Every file in the batch receives its own source-derived .locked.pdf filename.",
    lock: "Lock PDF",
    lockBatch: "Lock PDFs",
    locking: "Locking PDF...",
    resultTitle: "Locked PDF ready",
    resultDescription:
      "The generated PDF is password-protected with AES-256 using the permissions you selected.",
    resultFilename: "File",
    resultEncryption: "Protection",
    download: "Download locked PDF",
    passwordReminder:
      "Keep the password separately and provide it only to intended recipients. The downloaded PDF requires that password to open.",
    batchResultsTitle: "Batch Lock results",
    batchResultLabels: {
      compactDownload: "Download PDF",
      outputsList: "PDF Lock results and downloads",
      downloadUnavailable: "without a download",
      succeeded: "succeeded",
      failed: "failed",
      plan: "plan",
      workers: "workers",
      processedSuccessfully: "Locked successfully.",
      fileFailed: "This PDF could not be locked.",
      downloadReady: "Locked PDF ready",
      downloadOutput: "Download locked PDF",
      resultReady: "Result ready",
      convertedOutput: "Locked output",
      noOutput:
        "Locking succeeded, but the response did not contain a downloadable artifact.",
      downloadableOutputs: "downloadable output",
      inlineResults: "inline result",
    },
  },
  fr: {
    processingLabel: "Verrouillage PDF en cours",
    processingTitle: "Verrouillage de {count} PDF...",
    processingSingleTitle: "Verrouillage de votre PDF...",
    processingHelp: "Gardez cette page ouverte. Vos téléchargements apparaîtront ici à la fin du traitement.",
    singleCompletedTitle: "Votre PDF est verrouillé et prêt",
    outputUnavailableTitle: "Téléchargement du PDF indisponible",
    batchCompletedTitle: "{count} PDF verrouillés avec succès",
    batchIssuesTitle: "Verrouillage PDF terminé avec des problèmes",
    batchFailedTitle: "Aucun PDF n’a été verrouillé",
    batchCompletedHelp: "{ready} PDF sur {total} sont prêts à être téléchargés. Consultez chaque fichier ci-dessous.",
    back: "Retour",
    badge: "Outils PDF · Sécurité",
    title: "Verrouiller le PDF avec un mot de passe",
    loading: "Vérification du compte...",
    aes256Only: "Chiffrement AES-256",
    uploadTitle: "Fichiers PDF",
    uploadHelp:
      "Autorisé : .pdf uniquement. Le PDF téléversé ne doit être ni signé, ni chiffré ni protégé par mot de passe. Les signatures numériques doivent être apposées après le verrouillage.",
    chooseFiles: "Choisir un ou plusieurs PDF",
    batchFeatureLabel: "verrouillage PDF",
    batchPaidOnly:
      "Le verrouillage PDF par lot est réservé aux forfaits Personal, Business et Enterprise. Sélectionnez un seul PDF ou changez de forfait.",
    noFile: "Choisissez un fichier PDF à verrouiller.",
    passwordTitle: "Mot de passe",
    passwordLabel: "Mot de passe du PDF",
    confirmPasswordLabel: "Confirmer le mot de passe du PDF",
    passwordLengthRule: "Utilisez de {min} à {max} caractères.",
    passwordCharacterCount: "{count} caractères",
    passwordRequired: "Saisissez un mot de passe pour le PDF.",
    passwordTooShort:
      "Le mot de passe du PDF doit contenir au moins {min} caractères.",
    passwordTooLong:
      "Le mot de passe du PDF doit contenir au maximum {max} caractères.",
    passwordMismatch: "La confirmation du mot de passe ne correspond pas.",
    showPassword: "Afficher le mot de passe",
    hidePassword: "Masquer le mot de passe",
    securityOptionsTitle: "Chiffrement et autorisations",
    securityOptionsHelp:
      "Les autorisations s’appliquent après l’ouverture avec le mot de passe utilisateur dans les lecteurs PDF compatibles. Les annotations autorisent aussi le remplissage des formulaires ; l’accessibilité reste disponible.",
    encryptionLabel: "Chiffrement",
    encryptionValue: "AES-256",
    allowPrinting: "Autoriser l’impression",
    allowPrintingHelp:
      "Autoriser l’impression standard et haute qualité après déverrouillage.",
    allowCopying: "Autoriser la copie",
    allowCopyingHelp:
      "Autoriser la copie du texte et des autres contenus PDF extractibles.",
    allowModifying: "Autoriser les modifications",
    allowModifyingHelp: "Autoriser les modifications du contenu et l’assemblage du document, y compris l’insertion, la suppression et la rotation des pages.",
    allowAnnotations: "Autoriser les annotations",
    allowAnnotationsHelp:
      "Autoriser les commentaires et les modifications d’annotations. Les règles PDF autorisent aussi le remplissage des champs existants lorsque cette option est activée.",
    allowFormFilling: "Autoriser le remplissage des formulaires",
    allowFormFillingHelp:
      "Autoriser le remplissage des champs compatibles existants, y compris les champs de signature, sans activer les autres annotations.",
    formFillingRequiredByAnnotations: "Activé par l’autorisation des annotations, conformément aux règles PDF. Désactivez les annotations pour contrôler le remplissage séparément.",
    allowAccessibility: "Accès d’accessibilité (toujours activé)",
    allowAccessibilityHelp:
      "L’extraction reste disponible pour les technologies d’assistance.",
    outputFilename: "Nom du fichier de sortie",
    batchOutputFilename: "Chaque source → <source>.locked.pdf",
    batchOutputHelp:
      "Chaque fichier du lot reçoit son propre nom .locked.pdf dérivé du fichier source.",
    lock: "Verrouiller le PDF",
    lockBatch: "Verrouiller les PDF",
    locking: "Verrouillage du PDF...",
    resultTitle: "PDF verrouillé prêt",
    resultDescription:
      "Le PDF généré est protégé par mot de passe avec AES-256 et les autorisations sélectionnées.",
    resultFilename: "Fichier",
    resultEncryption: "Protection",
    download: "Télécharger le PDF verrouillé",
    passwordReminder:
      "Conservez le mot de passe séparément et transmettez-le uniquement aux destinataires prévus. Le PDF téléchargé exige ce mot de passe pour s’ouvrir.",
    batchResultsTitle: "Résultats du verrouillage par lot",
    batchResultLabels: {
      compactDownload: "Télécharger le PDF",
      outputsList: "Résultats et téléchargements du verrouillage PDF",
      downloadUnavailable: "sans téléchargement",
      succeeded: "réussis",
      failed: "échoués",
      plan: "forfait",
      workers: "workers",
      processedSuccessfully: "Verrouillé avec succès.",
      fileFailed: "Ce PDF n’a pas pu être verrouillé.",
      downloadReady: "PDF verrouillé prêt",
      downloadOutput: "Télécharger le PDF verrouillé",
      resultReady: "Résultat prêt",
      convertedOutput: "Sortie verrouillée",
      noOutput:
        "Le verrouillage a réussi, mais la réponse ne contient aucun fichier téléchargeable.",
      downloadableOutputs: "sortie téléchargeable",
      inlineResults: "résultat intégré",
    },
  },
};

export const dataProtectionSensitiveLabelTranslations = {
  en: {
    name: "Name",
    email_address: "Email address",
    phone_number: "Phone number",
    account_number: "Account number",
    card_number: "Card number",
    national_id: "National / government ID (SSN, SIN, NIN)",
    tax_id: "Tax ID",
    passport_number: "Passport number",
    contact_address: "Contact address",
    date_of_birth: "Date of birth",
    age: "Age",
    signature: "Signature",
    custom_mask: "Custom mask",
  },
  fr: {
    name: "Nom",
    email_address: "Adresse e-mail",
    phone_number: "Numéro de téléphone",
    account_number: "Numéro de compte",
    card_number: "Numéro de carte",
    national_id: "Identifiant national / gouvernemental (SSN, SIN, NIN)",
    tax_id: "Identifiant fiscal",
    passport_number: "Numéro de passeport",
    contact_address: "Adresse de contact",
    date_of_birth: "Date de naissance",
    age: "Âge",
    signature: "Signature",
    custom_mask: "Masquage personnalisé",
  },
};

export const grammarPageTranslations = {
  en: {
    badge: "Grammar correction",
    title: "Correct grammar while preserving the original meaning",
    description: "Upload a PDF, Word document, or paste a text.",
    fileMode: "Upload file",
    textMode: "Type or paste text",
    uploadTitle: "Upload content to correct",
    allowedFileInputs: "Allowed: .pdf and .docx.",
    outputExtensionWillBe: "Output extension will be",
    pasteTextLabel: "Paste text to correct",
    pasteTextPlaceholder: "Paste or type the text you want to correct...",
    unsupportedFileType:
      "Unsupported file type: {ext}. Only .pdf and .docx uploads are allowed. PNG, JPG, JPEG and other image formats are rejected.",
    fileTooLarge: "File is too large. Maximum allowed size is {maxSize} MB.",
    correctionFailed: "Something went wrong while correcting the grammar.",
    correctingGrammar: "Correcting grammar...",
    grammarCorrect: "Correct grammar",
    formatPolicy: "Format policy",
    policySubtitle: "Grammar fixes without rewriting intent",
    allowedUploadsLabel: "Allowed uploads:",
    inlineInputLabel: "Inline input:",
    rejectedAutomaticallyLabel: "Rejected automatically:",
    outputRuleLabel: "Output rule:",
    inlineInputValue: "treated as .txt",
    rejectedAutomaticallyValue: ".png, .jpg, .jpeg, and unsupported file types",
    outputRuleValue: "output extension mirrors the input extension",
    correctionOutputTitle: "Corrected output",
    previewEmpty: "Your corrected text will appear here.",
    outputExtensionLabel: "Output extension:",
    downloadCorrectedFile: "Download corrected file",
  },
  fr: {
    badge: "Correction grammaticale",
    title: "Corriger la grammaire tout en préservant le sens d’origine",
    description: "Importez un PDF ou un document Word, ou collez du texte.",
    fileMode: "Importer un fichier",
    textMode: "Saisir ou coller du texte",
    uploadTitle: "Importer le contenu à corriger",
    allowedFileInputs: "Autorisés : .pdf et .docx.",
    outputExtensionWillBe: "L’extension du fichier de sortie sera",
    pasteTextLabel: "Collez le texte à corriger",
    pasteTextPlaceholder: "Collez ou saisissez le texte à corriger...",
    unsupportedFileType:
      "Type de fichier non pris en charge : {ext}. Seuls les fichiers .pdf et .docx peuvent être importés. Les formats PNG, JPG, JPEG et les autres formats d’image sont refusés.",
    fileTooLarge:
      "Le fichier est trop volumineux. La taille maximale autorisée est de {maxSize} Mo.",
    correctionFailed:
      "Une erreur est survenue pendant la correction grammaticale.",
    correctingGrammar: "Correction grammaticale en cours...",
    grammarCorrect: "Corriger la grammaire",
    formatPolicy: "Règles de format",
    policySubtitle: "Corrections grammaticales sans réécriture de l’intention",
    allowedUploadsLabel: "Fichiers autorisés :",
    inlineInputLabel: "Texte saisi :",
    rejectedAutomaticallyLabel: "Rejetés automatiquement :",
    outputRuleLabel: "Règle de sortie :",
    inlineInputValue: "traité comme un fichier .txt",
    rejectedAutomaticallyValue:
      ".png, .jpg, .jpeg et types de fichiers non pris en charge",
    outputRuleValue: "l’extension de sortie reprend celle de l’entrée",
    correctionOutputTitle: "Texte corrigé",
    previewEmpty: "Votre texte corrigé apparaîtra ici.",
    outputExtensionLabel: "Extension de sortie :",
    downloadCorrectedFile: "Télécharger le fichier corrigé",
  },
};

export const completedEnvelopePageTranslations = {
  en: {
    secureSign: "Secure ReDOCX Sign",
    loading: "Loading completed envelope...",
    completeTitle: "Signing is complete",
    envelopeLabel: "Envelope",
    downloadHelp:
      "This secure link lets you download the final signed PDF and its audit certificate.",
    downloadSignedPdf: "Download signed PDF",
    downloadSignedEnvelope: "Download signed envelope",
    downloadCertificate: "Download certificate",
  },
  fr: {
    secureSign: "Signature ReDOCX sécurisée",
    loading: "Chargement de l’enveloppe finalisée...",
    completeTitle: "La signature est terminée",
    envelopeLabel: "Enveloppe",
    downloadHelp:
      "Ce lien sécurisé vous permet de télécharger le PDF signé final ainsi que son certificat d’audit.",
    downloadSignedPdf: "Télécharger le PDF signé",
    downloadSignedEnvelope: "Télécharger l’enveloppe signée",
    downloadCertificate: "Télécharger le certificat",
  },
};

export const recipientSigningPageTranslations = {
  en: {
    title: "Review and sign document",
    loading: "Loading your secure signing request...",
    invalid: "This signing link is invalid or no longer available.",
    document: "Document",
    envelopeDocuments: "Envelope documents",
    reviewEveryDocument: "Review every document in the envelope before signing.",
    fields: "Complete the requested fields",
    signature: "Your signature",
    initials: "Your initials",
    signatureHelp: "Type your full name as your electronic signature.",
    initialsHelp: "Use the initials you want placed in initials boxes.",
    instructions:
      "Review the document, complete the requested fields, confirm your consent, then select Sign document.",
    requiredField: "Complete all required fields before signing.",
    requiredCheckbox: "Please check every required confirmation box.",
    consent:
      "I have reviewed the document and agree to use this electronic signature.",
    submit: "Sign document",
    signing: "Applying signature...",
    completed: "Your signature was applied successfully.",
    completedHelp:
      "You are finished. The sender will be able to continue the signing process, and you can safely close this page.",
    secureSign: "Secure ReDOCX Sign",
    requestedFor: "Requested for",
    autoFilled: "filled automatically by ReDOCX",
    noAssignedSignature: "No signature or initials field is assigned to you.",
    enterLegalSignature: "Enter your legal signature.",
    enterInitials: "Enter your initials.",
    consentRequired: "You must accept the electronic-signature consent statement.",
    fieldLabels: {
      name: "Full name",
      email: "Email address",
      date_signed: "Date signed",
      text: "Text",
      checkbox: "Confirmation",
      signature: "Signature",
      initials: "Initials",
      fallback: "Field",
    },
  },
  fr: {
    title: "Vérifier et signer le document",
    loading: "Chargement de votre demande de signature sécurisée...",
    invalid: "Ce lien de signature est invalide ou n’est plus disponible.",
    document: "Document",
    envelopeDocuments: "Documents de l’enveloppe",
    reviewEveryDocument: "Vérifiez chaque document de l’enveloppe avant de signer.",
    fields: "Renseignez les champs demandés",
    signature: "Votre signature",
    initials: "Vos initiales",
    signatureHelp: "Saisissez votre nom complet comme signature électronique.",
    initialsHelp: "Saisissez les initiales à placer dans les champs prévus.",
    instructions:
      "Vérifiez le document, renseignez les champs demandés, confirmez votre consentement, puis sélectionnez Signer le document.",
    requiredField: "Renseignez tous les champs obligatoires avant de signer.",
    requiredCheckbox: "Cochez toutes les cases de confirmation obligatoires.",
    consent:
      "J’ai vérifié le document et j’accepte d’utiliser cette signature électronique.",
    submit: "Signer le document",
    signing: "Application de la signature...",
    completed: "Votre signature a été appliquée avec succès.",
    completedHelp:
      "Vous avez terminé. L’expéditeur pourra poursuivre le processus de signature et vous pouvez fermer cette page en toute sécurité.",
    secureSign: "Signature ReDOCX sécurisée",
    requestedFor: "Demandé pour",
    autoFilled: "renseigné automatiquement par ReDOCX",
    noAssignedSignature: "Aucun champ de signature ou d’initiales ne vous est attribué.",
    enterLegalSignature: "Saisissez votre signature légale.",
    enterInitials: "Saisissez vos initiales.",
    consentRequired: "Vous devez accepter la déclaration de consentement à la signature électronique.",
    fieldLabels: {
      name: "Nom complet",
      email: "Adresse e-mail",
      date_signed: "Date de signature",
      text: "Texte",
      checkbox: "Confirmation",
      signature: "Signature",
      initials: "Initiales",
      fallback: "Champ",
    },
  },
};

export const legacyTeamMessagesPageTranslations = {
  en: { opening: "Opening Projects & Team…" },
  fr: { opening: "Ouverture de Projets & équipe…" },
};




// Centralized user-facing error translations. Canonical codes mirror backend/errors.py.
export const errorTranslations = {
  en: {
    STAGED_DOWNLOAD_UNAVAILABLE: "Large-file downloads are temporarily unavailable. Please try again.",
    STAGED_DOWNLOAD_SIZE_EXCEEDED: "The output exceeds temporary download capacity.",
    STAGED_DOWNLOAD_RATE_LIMITED: "Large-download capacity has been reached. Please try again later.",
    STAGED_UPLOAD_FAILED: "The large-file upload failed. Please try again.",
    STAGED_UPLOAD_UNAVAILABLE: "Large-file uploads are temporarily unavailable. Please try again.",
    STAGED_UPLOAD_INVALID: "This upload has expired, was already used, or belongs to another session. Select your files again.",
    INVALID_STAGED_UPLOAD: "The upload reference or file selection is invalid. Select your files again.",
    STAGED_UPLOAD_SIZE_EXCEEDED: "The selected files exceed the upload size or format limits.",
    STAGED_UPLOAD_SIZE_MISMATCH: "An uploaded file does not match its expected size. Upload it again.",
    STAGED_UPLOAD_INCOMPLETE: "The upload is incomplete. Please try again.",
    STAGED_UPLOAD_TIMEOUT: "Retrieving the uploaded files took too long. Please try again.",
    STAGED_UPLOAD_RATE_LIMITED: "Large-upload capacity has been reached. Please try again later.",
    VAULT_FREE_UPLOAD_COUNT_EXCEEDED:
      "Your Free plan allows up to 5 files per Vault upload. Select 5 files or fewer.",
    VAULT_FREE_UPLOAD_SIZE_EXCEEDED:
      "Your Free plan allows a combined total of 20 MB per Vault upload. Reduce the total size of the selected files.",
    VAULT_PERSONAL_UPLOAD_COUNT_EXCEEDED:
      "Your Personal plan allows up to 20 files per Vault upload. Select 20 files or fewer.",
    VAULT_PERSONAL_UPLOAD_SIZE_EXCEEDED:
      "Your Personal plan allows a combined total of 100 MB per Vault upload. Reduce the total size of the selected files.",
    VAULT_BUSINESS_UPLOAD_COUNT_EXCEEDED:
      "Your Business plan allows up to 50 files per Vault upload. Select 50 files or fewer.",
    VAULT_BUSINESS_UPLOAD_SIZE_EXCEEDED:
      "Your Business plan allows a combined total of 250 MB per Vault upload. Reduce the total size of the selected files.",
    VAULT_ENTERPRISE_UPLOAD_COUNT_EXCEEDED:
      "Your Enterprise plan allows up to 100 files per Vault upload. Select 100 files or fewer.",
    VAULT_ENTERPRISE_UPLOAD_SIZE_EXCEEDED:
      "Your Enterprise plan allows a combined total of 500 MB per Vault upload. Reduce the total size of the selected files.",
    INPUT_REQUIRED: "Provide the required input and try again.",
    INVALID_REQUEST:
      "Some request information is invalid. Please review it and try again.",
    INVALID_MEDIA_DURATION:
      "The media duration could not be validated or exceeds the allowed limit.",
    INVALID_ACTION: "This action is not supported.",
    INVALID_UPLOAD_METADATA:
      "The uploaded file is missing required information. Please choose the file again.",
    INVALID_FILE_ENCODING: "This text file must use UTF-8 encoding.",
    UNSUPPORTED_FILE_TYPE: "That file type is not supported for this feature.",
    UNSUPPORTED_CONVERSION_PAIR: "That conversion is not supported.",
    UNSUPPORTED_OUTPUT_FORMAT: "That output format is not supported.",
    FILE_EMPTY: "The selected file is empty.",
    FILE_TOO_LARGE:
      "The file is larger than the allowed limit for this feature.",
    PASSWORD_PROTECTED_FILE:
      "Password-protected or encrypted files are not supported for this operation. Use an unlocked file.",
    UNSAFE_FILE:
      "This file could not be accepted safely. Check the file and try a trusted copy.",
    MALWARE_DETECTED:
      "This file was blocked because it failed the malware safety check.",
    UPLOAD_SECURITY_UNAVAILABLE:
      "Secure file checking is temporarily unavailable. Please try again later.",
    SCANNER_BUSY: "Secure file checking is busy. Please retry shortly.",
    SCANNER_TIMEOUT: "Secure file checking took too long. Please retry.",
    SCAN_LIMIT_EXCEEDED: "This file could not be fully inspected within security limits.",
    PROCESSING_CAPACITY_REACHED: "Processing is busy. Please retry shortly.",
    PROCESSING_WORKER_UNAVAILABLE: "Processing service was interrupted. Check the result before retrying.",
    EXTRACTION_FAILED: "We couldn't read usable content from this file.",
    SOURCE_FILE_NOT_FOUND:
      "The required file is no longer available. Please upload it again.",
    UPLOAD_PERSIST_FAILED:
      "We couldn't save the uploaded file. Please try again.",
    RESOURCE_NOT_FOUND: "The requested item could not be found.",
    RESOURCE_GONE: "This item is no longer available.",
    REQUEST_CONFLICT:
      "This action can't be completed in the item's current state. Refresh and try again if appropriate.",
    REQUEST_TOO_EARLY: "This action is not available yet.",
    METHOD_NOT_ALLOWED:
      "This operation is not available for the requested action.",
    PAYLOAD_TOO_LARGE: "The request is larger than the allowed limit.",
    PROCESSING_FAILED: "We couldn't complete processing for this request.",
    EXPLANATION_SOURCE_INCOMPLETE:
      "We couldn't read all of this document clearly. Please upload a clearer PDF or Word copy, or paste the text.",
    EXPLANATION_SOURCE_LIMIT:
      "This document exceeds Explain's processing limits. Use a shorter document of up to 20 pages and 5,000 words, or paste the text.",
    EXPLANATION_QUALITY_FAILED:
      "We couldn't produce a clear, reliable explanation of all the content. Please try again.",
    PDF_LAYOUT_FAILED:
      "We couldn't preserve this PDF's layout while preparing the output. Try the original Word document or paste the text.",
    PDF_TO_DOCX_FIDELITY_FAILED:
      "We couldn't preserve this PDF's content and layout in an editable Word document.",
    PDF_LOCK_SIGNED_SOURCE:
      "This PDF already contains a digital signature. Use an unsigned original, lock it first, then apply digital signatures.",
    PDF_LOCK_PRESERVATION_FAILED:
      "This PDF could not be preserved and verified safely. No locked PDF was created. Try an unsigned original exported again from its source application.",
    PROCESSING_OUTPUT_MISSING:
      "Processing finished, but the expected output could not be prepared.",
    PROCESSING_RESOURCE_LIMIT:
      "This file could not be processed within the available resource limits.",
    PREVIEW_UNAVAILABLE: "The preview is temporarily unavailable.",
    WORKFLOW_PREREQUISITE_REQUIRED:
      "Complete the required previous step before continuing.",
    FEATURE_NOT_AVAILABLE:
      "This feature isn't available for the current account or plan.",
    FEATURE_NOT_CONFIGURED: "This feature is temporarily unavailable.",
    ESIGNATURE_SEAL_NOT_CONFIGURED: "Secure E-Signature sealing is not configured. Contact ReDOCX support. No new signing operation was completed.",
    ESIGNATURE_PROVIDER_UNAVAILABLE: "Secure document sealing could not be completed. Contact ReDOCX support before retrying.",
    RATE_LIMIT_EXCEEDED:
      "You've reached a usage limit for this operation. Please try again later.",
    RATE_LIMIT_UNAVAILABLE:
      "We can't verify usage limits right now. Please try again later.",
    PLAN_REQUIRED: "This feature requires an eligible ReDOCX plan.",
    PLAN_LIMIT_EXCEEDED: "The current account or plan limit has been reached.",
    AUTHORIZATION_REQUIRED: "Please sign in to continue.",
    INVALID_TOKEN: "Your session is invalid or expired. Please sign in again.",
    PERMISSION_DENIED: "You don't have permission to perform this action.",
    INSUFFICIENT_SCOPE: "You don't have permission to use this feature.",
    AUTH_PROVIDER_UNAVAILABLE:
      "Account authentication services are temporarily unavailable. Please try again later.",
    ACCOUNT_DELETED: "This account is no longer available.",
    ACCOUNT_DEACTIVATED:
      "This account is currently deactivated. Restore it before continuing, if restoration is still available.",
    ACCOUNT_OPERATION_PENDING: "Another account operation is in progress. Try again in a few seconds.",
    BILLING_REQUEST_ENDED: "This billing request has ended. Try again from Billing.",
    ACCOUNT_RECOVERY_EXPIRED: "The account restoration window has ended.",
    ACCOUNT_OPERATION_FAILED:
      "We couldn't complete the account request. Please try again.",
    BILLING_UNAVAILABLE:
      "Billing is temporarily unavailable. Please try again before starting another payment.",
    BILLING_CONFLICT:
      "This billing change can't be completed in the current subscription state.",
    SUBSCRIPTION_PERIOD_LOCKED:
      "Your paid plan cannot be changed until the current paid period ends. You can still cancel or resume renewal.",
    PAYMENT_PENDING:
      "Payment confirmation is still pending. Please don't make another payment; try the confirmation again shortly.",
    PAYMENT_VERIFICATION_FAILED:
      "We couldn't verify this payment safely. No entitlement was changed. Please retry verification or contact support if you were charged.",
    SUBSCRIPTION_OPERATION_FAILED:
      "We couldn't update the subscription safely. Please try again; don't start a second subscription.",
    INVALID_WEBHOOK: "The payment notification could not be verified.",
    ORGANIZATION_ACCESS_DENIED:
      "You no longer have access to this organization or conversation.",
    ORGANIZATION_PERMISSION_REQUIRED:
      "Your organization role doesn't permit this action.",
    ORGANIZATION_SEAT_LIMIT_REACHED:
      "The organization has reached the account limit for its current plan.",
    TEAM_SERVICE_UNAVAILABLE:
      "This team service is temporarily unavailable. Please try again later.",
    CONVERSATION_NOT_FOUND: "This conversation is no longer available.",
    ATTACHMENT_INVALID: "This attachment could not be accepted safely.",
    ATTACHMENT_NOT_FOUND: "This attachment is no longer available.",
    ATTACHMENT_TOO_LARGE: "This attachment is larger than the allowed limit.",
    ATTACHMENT_QUOTA_EXCEEDED:
      "The organization has reached its secure attachment storage limit.",
    ATTACHMENT_SECURITY_UNAVAILABLE:
      "Secure attachment processing is temporarily unavailable. Please try again later.",
    ATTACHMENT_INTEGRITY_FAILED:
      "This attachment could not be verified safely and cannot be opened.",
    BATCH_UPLOAD_INVALID:
      "The selected batch does not meet this feature's batch requirements.",
    BATCH_UPLOAD_PLAN_REQUIRED:
      "Batch processing requires an eligible paid plan.",
    DUPLICATE_UPLOAD:
      "One or more selected files duplicate another file in this batch.",
    CALL_NOT_FOUND: "This call is no longer available.",
    CALL_ACCESS_DENIED:
      "You don't have permission to perform this call action.",
    CALL_STATE_CONFLICT:
      "This call action isn't available in the call's current state.",
    CALL_RECORDING_CONSENT_REQUIRED:
      "Recording can start only after the required participant consent is recorded.",
    UPSTREAM_TIMEOUT:
      "The processing service took too long to respond. Please try again.",
    UPSTREAM_SERVICE_ERROR:
      "A processing service could not complete the request. Please try again.",
    SERVICE_UNAVAILABLE:
      "This service is temporarily unavailable. Please try again later.",
    INTERNAL_ERROR: "We couldn't complete the request.",
    INPUT_REQUIRED_ADD_FILE_OR_TEXT: "Add a file or enter text to continue.",
    BILLING_SCHEMA_UNAVAILABLE:
      "Billing is temporarily unavailable. No payment was started. Please try again later.",
    PRESENCE_PROVIDER_MANAGED:
      "Call presence is managed automatically and can't be changed manually.",
    INPUT_FILE_REQUIRED: "Choose the required file to continue.",
    INLINE_TEXT_REQUIRED: "Enter some text to continue.",
    QUESTIONS_REQUIRED_BEFORE_ANSWERS:
      "Generate questions first, then generate answers.",
    PDF_REGION_NO_MATCH:
      "No matching content was found in the selected PDF region.",
    OCR_UNAVAILABLE: "OCR is temporarily unavailable.",
    OCR_LANGUAGE_INVALID: "One of the OCR language settings is invalid.",
    SINGLE_INPUT_REQUIRED: "Provide one input source only and try again.",
    REALTIME_ACTION_UNSUPPORTED: "That realtime action is not supported.",
    REALTIME_MESSAGE_FAILED: "The realtime message could not be processed.",
    SIGNATURE_AREA_TOO_SMALL:
      "The selected signature area is too small. Choose a larger area and try again.",
    SIGNING_SERVICE_UNAVAILABLE:
      "The signing service is temporarily unavailable.",
    ATTACHMENT_SECURITY_PENDING:
      "This attachment is temporarily unavailable while its security state is being verified.",
    COMPLETION_LINK_INVALID:
      "This completion link is invalid or no longer available.",
    COMPLETED_ENVELOPE_LOAD_FAILED: "Could not load the completed envelope.",
    COMPLETED_ENVELOPE_DOWNLOAD_FAILED:
      "Could not download the completed file.",
    SIGNING_LINK_INVALID:
      "This signing link is invalid or no longer available.",
    SIGNATURE_APPLY_FAILED: "Could not apply your signature.",
    OUTPUT_ARTIFACT_REQUEST_FAILED: "Could not retrieve the processed output.",
    BROWSER_FILE_PREPARE_UNAVAILABLE:
      "This browser cannot prepare files for sharing.",
    OUTPUT_FILE_UNAVAILABLE: "The output file is not available.",
    OUTPUT_FILE_EMPTY: "The output file is empty.",
    OUTPUT_SHARE_PREPARE_FAILED: "Could not prepare the output for sharing.",
    ORGANIZATION_MEMBERS_LOAD_FAILED:
      "Could not load organization members for sharing.",
    SECURE_CONVERSATION_RESOLVE_FAILED:
      "Could not resolve the secure ReDOCX conversation.",
    SECURE_ATTACHMENT_REFERENCE_MISSING:
      "The secure attachment was sent but no message reference was returned.",
    DELIVERY_CONFIRMATION_FAILED:
      "The remaining deliveries could not be confirmed.",
    SECURE_SHARE_FAILED: "Could not share the output securely.",
    BACKEND_RESULT_MISSING: "The backend returned no result.",
    BACKEND_RESPONSE_INVALID: "The backend returned an unexpected response.",
    DOCUMENT_TYPE_UNSUPPORTED:
      "The document type detector returned an unsupported type.",
    MEDIA_DURATION_READ_FAILED: "Could not read the media duration.",
    NO_SPEECH_DETECTED:
      "No intelligible speech was detected. Speak clearly or try a recording with audible speech.",
    BATCH_MEDIA_TYPE_MISMATCH:
      "All files in a speech-to-text batch must use the same media type.",
    TRANSCRIPT_TEXT_MISSING: "The backend returned no transcript text.",
    TRANSCRIPT_ARTIFACT_MISSING:
      "The transcript was generated, but no PDF download file was returned.",
    TRANSCRIPT_SUBTITLES_MISSING:
      "The transcript was generated, but synchronized subtitle timing or playback media was not returned.",
    RECORDING_DOWNLOAD_FAILED: "Could not download the call recording.",
    SUBGROUP_CREATE_FAILED: "Could not create the subgroup conversation.",
    MESSAGE_FORWARD_FAILED: "Could not forward the message.",
    COMPRESSION_JOB_TIMEOUT:
      "Compression has been processing for too long. Keep the job ID and try the status request again.",
    COMPRESSION_RESULT_MISSING:
      "Compression completed without a downloadable result.",
    COMPRESSION_FAILED: "PDF compression failed.",
    COMPRESSION_JOB_STATUS_FAILED: "Could not read compression job status.",
    SIGNATURE_IMAGE_PREPARE_FAILED: "Could not prepare the signature image.",
    CONVERTED_OUTPUT_UNAVAILABLE: "The converted output is not available.",
    CONVERTED_OUTPUT_EMPTY: "The converted output is empty.",
    CONVERTED_SHARE_PREPARE_FAILED:
      "Could not prepare the converted file for sharing.",
    CONVERTED_SECURE_SHARE_FAILED:
      "Could not share the converted file securely.",
    TEAM_REQUEST_FAILED: "The team request could not be completed.",
    PRINT_ARCHIVE_UNSUPPORTED:
      "ZIP packages cannot be printed directly. Download and extract the package, then print the required document.",
    PRINT_UNSUPPORTED:
      "This output format cannot be printed directly. Download the file and open it in an application that supports printing.",
    PRINT_FAILED: "Could not prepare this output for printing.",
  },
  fr: {
    STAGED_DOWNLOAD_UNAVAILABLE: "Le téléchargement de fichiers volumineux est temporairement indisponible. Veuillez réessayer.",
    STAGED_DOWNLOAD_SIZE_EXCEEDED: "Le fichier dépasse la capacité de téléchargement temporaire.",
    STAGED_DOWNLOAD_RATE_LIMITED: "La capacité de téléchargement est atteinte. Veuillez réessayer plus tard.",
    STAGED_UPLOAD_FAILED: "L’envoi des fichiers volumineux a échoué. Veuillez réessayer.",
    STAGED_UPLOAD_UNAVAILABLE: "L’envoi de fichiers volumineux est temporairement indisponible. Veuillez réessayer.",
    STAGED_UPLOAD_INVALID: "Cet envoi a expiré, a déjà été utilisé ou appartient à une autre session. Sélectionnez à nouveau vos fichiers.",
    INVALID_STAGED_UPLOAD: "La référence d’envoi ou la sélection de fichiers est invalide. Sélectionnez à nouveau vos fichiers.",
    STAGED_UPLOAD_SIZE_EXCEEDED: "Les fichiers sélectionnés dépassent les limites de taille ou de format.",
    STAGED_UPLOAD_SIZE_MISMATCH: "La taille d’un fichier envoyé ne correspond pas à la taille attendue. Envoyez-le à nouveau.",
    STAGED_UPLOAD_INCOMPLETE: "L’envoi est incomplet. Veuillez réessayer.",
    STAGED_UPLOAD_TIMEOUT: "La récupération des fichiers envoyés a pris trop de temps. Veuillez réessayer.",
    STAGED_UPLOAD_RATE_LIMITED: "La capacité d’envoi de fichiers volumineux a été atteinte. Veuillez réessayer plus tard.",
    VAULT_FREE_UPLOAD_COUNT_EXCEEDED:
      "Votre offre gratuite autorise jusqu’à 5 fichiers par envoi au coffre-fort. Sélectionnez au maximum 5 fichiers.",
    VAULT_FREE_UPLOAD_SIZE_EXCEEDED:
      "Votre offre gratuite autorise un total cumulé de 20 Mo par envoi au coffre-fort. Réduisez la taille totale des fichiers sélectionnés.",
    VAULT_PERSONAL_UPLOAD_COUNT_EXCEEDED:
      "Votre offre Personnelle autorise jusqu’à 20 fichiers par envoi au coffre-fort. Sélectionnez au maximum 20 fichiers.",
    VAULT_PERSONAL_UPLOAD_SIZE_EXCEEDED:
      "Votre offre Personnelle autorise un total cumulé de 100 Mo par envoi au coffre-fort. Réduisez la taille totale des fichiers sélectionnés.",
    VAULT_BUSINESS_UPLOAD_COUNT_EXCEEDED:
      "Votre offre Business autorise jusqu’à 50 fichiers par envoi au coffre-fort. Sélectionnez au maximum 50 fichiers.",
    VAULT_BUSINESS_UPLOAD_SIZE_EXCEEDED:
      "Votre offre Business autorise un total cumulé de 250 Mo par envoi au coffre-fort. Réduisez la taille totale des fichiers sélectionnés.",
    VAULT_ENTERPRISE_UPLOAD_COUNT_EXCEEDED:
      "Votre offre Entreprise autorise jusqu’à 100 fichiers par envoi au coffre-fort. Sélectionnez au maximum 100 fichiers.",
    VAULT_ENTERPRISE_UPLOAD_SIZE_EXCEEDED:
      "Votre offre Entreprise autorise un total cumulé de 500 Mo par envoi au coffre-fort. Réduisez la taille totale des fichiers sélectionnés.",
    INPUT_REQUIRED: "Renseignez l’entrée requise puis réessayez.",
    INVALID_REQUEST:
      "Certaines informations de la requête sont invalides. Vérifiez-les puis réessayez.",
    INVALID_MEDIA_DURATION:
      "La durée du média n’a pas pu être validée ou dépasse la limite autorisée.",
    INVALID_ACTION: "Cette action n’est pas prise en charge.",
    INVALID_UPLOAD_METADATA:
      "Le fichier importé ne contient pas toutes les informations requises. Sélectionnez-le de nouveau.",
    INVALID_FILE_ENCODING: "Ce fichier texte doit être encodé en UTF-8.",
    UNSUPPORTED_FILE_TYPE:
      "Ce type de fichier n’est pas pris en charge pour cette fonctionnalité.",
    UNSUPPORTED_CONVERSION_PAIR: "Cette conversion n’est pas prise en charge.",
    UNSUPPORTED_OUTPUT_FORMAT: "Ce format de sortie n’est pas pris en charge.",
    FILE_EMPTY: "Le fichier sélectionné est vide.",
    FILE_TOO_LARGE:
      "Le fichier dépasse la taille autorisée pour cette fonctionnalité.",
    PASSWORD_PROTECTED_FILE:
      "Les fichiers protégés par mot de passe ou chiffrés ne sont pas pris en charge pour cette opération. Utilisez un fichier déverrouillé.",
    UNSAFE_FILE:
      "Ce fichier n’a pas pu être accepté en toute sécurité. Vérifiez-le et réessayez avec une copie fiable.",
    MALWARE_DETECTED:
      "Ce fichier a été bloqué car il n’a pas satisfait au contrôle de sécurité contre les logiciels malveillants.",
    UPLOAD_SECURITY_UNAVAILABLE:
      "Le contrôle sécurisé des fichiers est temporairement indisponible. Réessayez plus tard.",
    SCANNER_BUSY: "Le contrôle sécurisé des fichiers est occupé. Réessayez bientôt.",
    SCANNER_TIMEOUT: "Le contrôle sécurisé des fichiers a pris trop de temps. Réessayez.",
    SCAN_LIMIT_EXCEEDED: "Ce fichier n’a pas pu être entièrement inspecté dans les limites de sécurité.",
    PROCESSING_CAPACITY_REACHED: "Le service de traitement est occupé. Réessayez bientôt.",
    PROCESSING_WORKER_UNAVAILABLE: "Le traitement a été interrompu. Vérifiez le résultat avant de réessayer.",
    EXTRACTION_FAILED:
      "Nous n’avons pas pu extraire de contenu exploitable de ce fichier.",
    SOURCE_FILE_NOT_FOUND:
      "Le fichier requis n’est plus disponible. Importez-le de nouveau.",
    UPLOAD_PERSIST_FAILED:
      "Nous n’avons pas pu enregistrer le fichier importé. Réessayez.",
    RESOURCE_NOT_FOUND: "L’élément demandé est introuvable.",
    RESOURCE_GONE: "Cet élément n’est plus disponible.",
    REQUEST_CONFLICT:
      "Cette action ne peut pas être effectuée dans l’état actuel de l’élément. Actualisez la page et réessayez si nécessaire.",
    REQUEST_TOO_EARLY: "Cette action n’est pas encore disponible.",
    METHOD_NOT_ALLOWED:
      "Cette opération n’est pas disponible pour l’action demandée.",
    PAYLOAD_TOO_LARGE: "La requête dépasse la taille autorisée.",
    PROCESSING_FAILED:
      "Nous n’avons pas pu terminer le traitement de cette requête.",
    EXPLANATION_SOURCE_INCOMPLETE:
      "Nous n’avons pas pu lire clairement l’ensemble de ce document. Importez une copie PDF ou Word plus lisible, ou collez le texte.",
    EXPLANATION_SOURCE_LIMIT:
      "Ce document dépasse les limites de traitement de la fonctionnalité Expliquer. Utilisez un document plus court, de 20 pages et 5 000 mots au maximum, ou collez le texte.",
    EXPLANATION_QUALITY_FAILED:
      "Nous n’avons pas pu produire une explication claire et fiable de l’ensemble du contenu. Veuillez réessayer.",
    PDF_LAYOUT_FAILED:
      "Nous n’avons pas pu préserver la mise en page de ce PDF lors de la préparation du résultat. Essayez le document Word d’origine ou collez le texte.",
    PDF_TO_DOCX_FIDELITY_FAILED:
      "Nous n’avons pas pu préserver le contenu et la mise en page de ce PDF dans un document Word modifiable.",
    PDF_LOCK_SIGNED_SOURCE:
      "Ce PDF contient déjà une signature numérique. Utilisez un original non signé, verrouillez-le, puis appliquez les signatures numériques.",
    PDF_LOCK_PRESERVATION_FAILED:
      "Ce PDF n’a pas pu être conservé et vérifié de manière sûre. Aucun PDF verrouillé n’a été créé. Essayez un original non signé réexporté depuis son application source.",
    PROCESSING_OUTPUT_MISSING:
      "Le traitement est terminé, mais la sortie attendue n’a pas pu être préparée.",
    PROCESSING_RESOURCE_LIMIT:
      "Ce fichier n’a pas pu être traité avec les ressources disponibles.",
    PREVIEW_UNAVAILABLE: "L’aperçu est temporairement indisponible.",
    WORKFLOW_PREREQUISITE_REQUIRED:
      "Terminez l’étape précédente requise avant de continuer.",
    FEATURE_NOT_AVAILABLE:
      "Cette fonctionnalité n’est pas disponible pour ce compte ou ce forfait.",
    FEATURE_NOT_CONFIGURED:
      "Cette fonctionnalité est temporairement indisponible.",
    ESIGNATURE_SEAL_NOT_CONFIGURED: "Le scellement sécurisé des signatures électroniques n’est pas configuré. Contactez l’assistance ReDOCX. Aucune nouvelle opération de signature n’a été finalisée.",
    ESIGNATURE_PROVIDER_UNAVAILABLE: "Le scellement sécurisé du document n’a pas pu être finalisé. Contactez l’assistance ReDOCX avant de réessayer.",
    RATE_LIMIT_EXCEEDED:
      "Vous avez atteint une limite d’utilisation pour cette opération. Réessayez plus tard.",
    RATE_LIMIT_UNAVAILABLE:
      "Nous ne pouvons pas vérifier les limites d’utilisation pour le moment. Réessayez plus tard.",
    PLAN_REQUIRED: "Cette fonctionnalité nécessite un forfait ReDOCX éligible.",
    PLAN_LIMIT_EXCEEDED:
      "La limite actuelle du compte ou du forfait a été atteinte.",
    AUTHORIZATION_REQUIRED: "Connectez-vous pour continuer.",
    INVALID_TOKEN: "Votre session est invalide ou a expiré. Reconnectez-vous.",
    PERMISSION_DENIED:
      "Vous n’avez pas l’autorisation d’effectuer cette action.",
    INSUFFICIENT_SCOPE:
      "Vous n’avez pas l’autorisation d’utiliser cette fonctionnalité.",
    AUTH_PROVIDER_UNAVAILABLE:
      "Les services d’authentification du compte sont temporairement indisponibles. Réessayez plus tard.",
    ACCOUNT_DELETED: "Ce compte n’est plus disponible.",
    ACCOUNT_DEACTIVATED:
      "Ce compte est actuellement désactivé. Restaurez-le avant de continuer si la restauration est encore possible.",
    ACCOUNT_OPERATION_PENDING: "Une opération sur votre compte est en cours. Réessayez dans quelques secondes.",
    BILLING_REQUEST_ENDED: "Cette demande de facturation est terminée. Réessayez depuis la page Facturation.",
    ACCOUNT_RECOVERY_EXPIRED:
      "La période de restauration du compte est terminée.",
    ACCOUNT_OPERATION_FAILED:
      "Nous n’avons pas pu terminer l’opération sur le compte. Réessayez.",
    BILLING_UNAVAILABLE:
      "La facturation est temporairement indisponible. Réessayez avant d’effectuer un autre paiement.",
    BILLING_CONFLICT:
      "Cette modification de facturation ne peut pas être effectuée dans l’état actuel de l’abonnement.",
    SUBSCRIPTION_PERIOD_LOCKED:
      "Votre forfait payant ne peut pas être modifié avant la fin de la période payée en cours. Vous pouvez toujours annuler ou reprendre le renouvellement.",
    PAYMENT_PENDING:
      "La confirmation du paiement est toujours en attente. N’effectuez pas un autre paiement ; réessayez la confirmation dans quelques instants.",
    PAYMENT_VERIFICATION_FAILED:
      "Nous n’avons pas pu vérifier ce paiement de manière sécurisée. Aucun droit d’accès n’a été modifié. Réessayez la vérification ou contactez le support si vous avez été débité.",
    SUBSCRIPTION_OPERATION_FAILED:
      "Nous n’avons pas pu mettre à jour l’abonnement de manière sécurisée. Réessayez et ne créez pas un second abonnement.",
    INVALID_WEBHOOK: "La notification de paiement n’a pas pu être vérifiée.",
    ORGANIZATION_ACCESS_DENIED:
      "Vous n’avez plus accès à cette organisation ou à cette conversation.",
    ORGANIZATION_PERMISSION_REQUIRED:
      "Votre rôle dans l’organisation n’autorise pas cette action.",
    ORGANIZATION_SEAT_LIMIT_REACHED:
      "L’organisation a atteint la limite de comptes de son forfait actuel.",
    TEAM_SERVICE_UNAVAILABLE:
      "Ce service d’équipe est temporairement indisponible. Réessayez plus tard.",
    CONVERSATION_NOT_FOUND: "Cette conversation n’est plus disponible.",
    ATTACHMENT_INVALID:
      "Cette pièce jointe n’a pas pu être acceptée en toute sécurité.",
    ATTACHMENT_NOT_FOUND: "Cette pièce jointe n’est plus disponible.",
    ATTACHMENT_TOO_LARGE: "Cette pièce jointe dépasse la taille autorisée.",
    ATTACHMENT_QUOTA_EXCEEDED:
      "L’organisation a atteint sa limite de stockage sécurisé pour les pièces jointes.",
    ATTACHMENT_SECURITY_UNAVAILABLE:
      "Le traitement sécurisé des pièces jointes est temporairement indisponible. Réessayez plus tard.",
    ATTACHMENT_INTEGRITY_FAILED:
      "Cette pièce jointe n’a pas pu être vérifiée en toute sécurité et ne peut pas être ouverte.",
    BATCH_UPLOAD_INVALID:
      "La sélection de fichiers ne respecte pas les exigences de traitement par lot de cette fonctionnalité.",
    BATCH_UPLOAD_PLAN_REQUIRED:
      "Le traitement par lot nécessite un forfait payant éligible.",
    DUPLICATE_UPLOAD:
      "Un ou plusieurs fichiers sélectionnés dupliquent un autre fichier de ce lot.",
    CALL_NOT_FOUND: "Cet appel n’est plus disponible.",
    CALL_ACCESS_DENIED:
      "Vous n’avez pas l’autorisation d’effectuer cette action d’appel.",
    CALL_STATE_CONFLICT:
      "Cette action n’est pas disponible dans l’état actuel de l’appel.",
    CALL_RECORDING_CONSENT_REQUIRED:
      "L’enregistrement ne peut commencer qu’après l’enregistrement du consentement requis des participants.",
    UPSTREAM_TIMEOUT:
      "Le service de traitement a mis trop de temps à répondre. Réessayez.",
    UPSTREAM_SERVICE_ERROR:
      "Un service de traitement n’a pas pu terminer la requête. Réessayez.",
    SERVICE_UNAVAILABLE:
      "Ce service est temporairement indisponible. Réessayez plus tard.",
    INTERNAL_ERROR: "Nous n’avons pas pu terminer la requête.",
    INPUT_REQUIRED_ADD_FILE_OR_TEXT:
      "Ajoutez un fichier ou saisissez du texte pour continuer.",
    BILLING_SCHEMA_UNAVAILABLE:
      "La facturation est temporairement indisponible. Aucun paiement n’a été lancé. Réessayez plus tard.",
    PRESENCE_PROVIDER_MANAGED:
      "La présence d’appel est gérée automatiquement et ne peut pas être modifiée manuellement.",
    INPUT_FILE_REQUIRED: "Sélectionnez le fichier requis pour continuer.",
    INLINE_TEXT_REQUIRED: "Saisissez du texte pour continuer.",
    QUESTIONS_REQUIRED_BEFORE_ANSWERS:
      "Générez d’abord les questions, puis générez les réponses.",
    PDF_REGION_NO_MATCH:
      "Aucun contenu correspondant n’a été trouvé dans la zone PDF sélectionnée.",
    OCR_UNAVAILABLE: "La reconnaissance OCR est temporairement indisponible.",
    OCR_LANGUAGE_INVALID: "L’un des paramètres de langue OCR est invalide.",
    SINGLE_INPUT_REQUIRED:
      "Fournissez une seule source d’entrée puis réessayez.",
    REALTIME_ACTION_UNSUPPORTED:
      "Cette action en temps réel n’est pas prise en charge.",
    REALTIME_MESSAGE_FAILED: "Le message en temps réel n’a pas pu être traité.",
    SIGNATURE_AREA_TOO_SMALL:
      "La zone de signature sélectionnée est trop petite. Choisissez une zone plus grande puis réessayez.",
    SIGNING_SERVICE_UNAVAILABLE:
      "Le service de signature est temporairement indisponible.",
    ATTACHMENT_SECURITY_PENDING:
      "Cette pièce jointe est temporairement indisponible pendant la vérification de son état de sécurité.",
    COMPLETION_LINK_INVALID:
      "Ce lien de finalisation est invalide ou n’est plus disponible.",
    COMPLETED_ENVELOPE_LOAD_FAILED:
      "Impossible de charger l’enveloppe finalisée.",
    COMPLETED_ENVELOPE_DOWNLOAD_FAILED:
      "Impossible de télécharger le fichier finalisé.",
    SIGNING_LINK_INVALID:
      "Ce lien de signature est invalide ou n’est plus disponible.",
    SIGNATURE_APPLY_FAILED: "Impossible d’appliquer votre signature.",
    OUTPUT_ARTIFACT_REQUEST_FAILED:
      "Impossible de récupérer la sortie traitée.",
    BROWSER_FILE_PREPARE_UNAVAILABLE:
      "Ce navigateur ne peut pas préparer les fichiers pour le partage.",
    OUTPUT_FILE_UNAVAILABLE: "Le fichier de sortie n’est pas disponible.",
    OUTPUT_FILE_EMPTY: "Le fichier de sortie est vide.",
    OUTPUT_SHARE_PREPARE_FAILED:
      "Impossible de préparer la sortie pour le partage.",
    ORGANIZATION_MEMBERS_LOAD_FAILED:
      "Impossible de charger les membres de l’organisation pour le partage.",
    SECURE_CONVERSATION_RESOLVE_FAILED:
      "Impossible de résoudre la conversation ReDOCX sécurisée.",
    SECURE_ATTACHMENT_REFERENCE_MISSING:
      "La pièce jointe sécurisée a été envoyée, mais aucune référence de message n’a été retournée.",
    DELIVERY_CONFIRMATION_FAILED:
      "Les livraisons restantes n’ont pas pu être confirmées.",
    SECURE_SHARE_FAILED:
      "Impossible de partager la sortie de manière sécurisée.",
    BACKEND_RESULT_MISSING: "Le serveur n’a retourné aucun résultat.",
    BACKEND_RESPONSE_INVALID: "Le serveur a retourné une réponse inattendue.",
    DOCUMENT_TYPE_UNSUPPORTED:
      "Le détecteur de type de document a retourné un type non pris en charge.",
    MEDIA_DURATION_READ_FAILED: "Impossible de lire la durée du média.",
    NO_SPEECH_DETECTED:
      "Aucune parole intelligible n’a été détectée. Parlez clairement ou essayez un enregistrement contenant une voix audible.",
    BATCH_MEDIA_TYPE_MISMATCH:
      "Tous les fichiers d’un lot de transcription doivent utiliser le même type de média.",
    TRANSCRIPT_TEXT_MISSING:
      "Le serveur n’a retourné aucun texte de transcription.",
    TRANSCRIPT_ARTIFACT_MISSING:
      "La transcription a été générée, mais aucun fichier PDF téléchargeable n’a été retourné.",
    TRANSCRIPT_SUBTITLES_MISSING:
      "La transcription a été générée, mais la synchronisation des sous-titres ou le média de lecture n’a pas été retourné.",
    RECORDING_DOWNLOAD_FAILED:
      "Impossible de télécharger l’enregistrement de l’appel.",
    SUBGROUP_CREATE_FAILED:
      "Impossible de créer la conversation du sous-groupe.",
    MESSAGE_FORWARD_FAILED: "Impossible de transférer le message.",
    COMPRESSION_JOB_TIMEOUT:
      "La compression dure depuis trop longtemps. Conservez l’identifiant de la tâche et réessayez la demande d’état.",
    COMPRESSION_RESULT_MISSING:
      "La compression est terminée, mais aucun résultat téléchargeable n’a été produit.",
    COMPRESSION_FAILED: "La compression du PDF a échoué.",
    COMPRESSION_JOB_STATUS_FAILED:
      "Impossible de lire l’état de la tâche de compression.",
    SIGNATURE_IMAGE_PREPARE_FAILED:
      "Impossible de préparer l’image de signature.",
    CONVERTED_OUTPUT_UNAVAILABLE: "Le fichier converti n’est pas disponible.",
    CONVERTED_OUTPUT_EMPTY: "Le fichier converti est vide.",
    CONVERTED_SHARE_PREPARE_FAILED:
      "Impossible de préparer le fichier converti pour le partage.",
    CONVERTED_SECURE_SHARE_FAILED:
      "Impossible de partager le fichier converti de manière sécurisée.",
    TEAM_REQUEST_FAILED: "La requête d’équipe n’a pas pu être effectuée.",
    PRINT_ARCHIVE_UNSUPPORTED:
      "Les archives ZIP ne peuvent pas être imprimées directement. Téléchargez et extrayez l’archive, puis imprimez le document requis.",
    PRINT_UNSUPPORTED:
      "Ce format de sortie ne peut pas être imprimé directement. Téléchargez le fichier et ouvrez-le dans une application compatible avec l’impression.",
    PRINT_FAILED: "Impossible de préparer cette sortie pour l’impression.",
  },
};

export const backendErrorCodeAliases = {
  explanation_source_incomplete: "EXPLANATION_SOURCE_INCOMPLETE",
  explanation_source_limit: "EXPLANATION_SOURCE_LIMIT",
  explanation_quality_failed: "EXPLANATION_QUALITY_FAILED",
  ai_output_invalid: "UPSTREAM_SERVICE_ERROR",
  account_deactivated: "ACCOUNT_DEACTIVATED",
  account_deactivated_pending_deletion: "ACCOUNT_DEACTIVATED",
  account_deactivation_in_progress: "ACCOUNT_DEACTIVATED",
  account_deactivation_pending_retry: "ACCOUNT_OPERATION_FAILED",
  account_delete_failed: "ACCOUNT_OPERATION_FAILED",
  account_deleted: "ACCOUNT_DELETED",
  account_lifecycle_not_configured: "ACCOUNT_OPERATION_FAILED",
  account_lifecycle_unavailable: "ACCOUNT_OPERATION_FAILED",
  account_load_failed: "ACCOUNT_OPERATION_FAILED",
  account_operation_failed: "ACCOUNT_OPERATION_FAILED",
  account_operation_pending: "ACCOUNT_OPERATION_PENDING",
  account_lifecycle_restricted: "ACCOUNT_DEACTIVATED",
  account_recovery_expired: "ACCOUNT_RECOVERY_EXPIRED",
  account_restore_failed: "ACCOUNT_OPERATION_FAILED",
  account_restore_window_elapsed: "ACCOUNT_RECOVERY_EXPIRED",
  account_update_failed: "ACCOUNT_OPERATION_FAILED",
  active_subscription_required: "BILLING_CONFLICT",
  ai_timeout: "UPSTREAM_TIMEOUT",
  already_on_plan: "BILLING_CONFLICT",
  asr_provider_error: "UPSTREAM_SERVICE_ERROR",
  asr_provider_http_error: "UPSTREAM_SERVICE_ERROR",
  asr_provider_invalid_response: "UPSTREAM_SERVICE_ERROR",
  asr_provider_unavailable: "UPSTREAM_SERVICE_ERROR",
  asr_timeout: "UPSTREAM_TIMEOUT",
  insufficient_speech_detected: "NO_SPEECH_DETECTED",
  attachment_content_mismatch: "ATTACHMENT_INVALID",
  attachment_decryption_key_unavailable: "ATTACHMENT_SECURITY_UNAVAILABLE",
  attachment_download_failed: "TEAM_SERVICE_UNAVAILABLE",
  attachment_encryption_configuration_invalid: "ATTACHMENT_SECURITY_UNAVAILABLE",
  attachment_encryption_not_configured: "ATTACHMENT_SECURITY_UNAVAILABLE",
  attachment_encryption_unsupported: "ATTACHMENT_SECURITY_UNAVAILABLE",
  attachment_image_validator_unavailable: "ATTACHMENT_SECURITY_UNAVAILABLE",
  attachment_integrity_failed: "ATTACHMENT_INTEGRITY_FAILED",
  attachment_integrity_failure: "ATTACHMENT_INTEGRITY_FAILED",
  attachment_invalid: "ATTACHMENT_INVALID",
  attachment_media_validator_unavailable: "ATTACHMENT_SECURITY_UNAVAILABLE",
  attachment_not_forwardable: "REQUEST_CONFLICT",
  attachment_not_found: "ATTACHMENT_NOT_FOUND",
  attachment_not_secured: "ATTACHMENT_SECURITY_UNAVAILABLE",
  attachment_quota_exceeded: "ATTACHMENT_QUOTA_EXCEEDED",
  attachment_request_too_large: "PAYLOAD_TOO_LARGE",
  attachment_required: "ATTACHMENT_INVALID",
  attachment_scanner_database_stale: "ATTACHMENT_SECURITY_UNAVAILABLE",
  attachment_scanner_database_unavailable: "ATTACHMENT_SECURITY_UNAVAILABLE",
  attachment_scanner_unavailable: "ATTACHMENT_SECURITY_UNAVAILABLE",
  attachment_security_schema_not_ready: "ATTACHMENT_SECURITY_UNAVAILABLE",
  attachment_security_storage_unavailable: "ATTACHMENT_SECURITY_UNAVAILABLE",
  attachment_security_unavailable: "ATTACHMENT_SECURITY_UNAVAILABLE",
  attachment_send_failed: "TEAM_SERVICE_UNAVAILABLE",
  attachment_storage_quota_exceeded: "ATTACHMENT_QUOTA_EXCEEDED",
  attachment_too_large: "ATTACHMENT_TOO_LARGE",
  auth0_delete_failed: "AUTH_PROVIDER_UNAVAILABLE",
  auth0_management_forbidden: "AUTH_PROVIDER_UNAVAILABLE",
  auth0_management_invalid_response: "AUTH_PROVIDER_UNAVAILABLE",
  auth0_management_not_configured: "AUTH_PROVIDER_UNAVAILABLE",
  auth0_management_unavailable: "AUTH_PROVIDER_UNAVAILABLE",
  auth0_management_validation_failed: "AUTH_PROVIDER_UNAVAILABLE",
  auth_provider_unavailable: "AUTH_PROVIDER_UNAVAILABLE",
  authorization_required: "AUTHORIZATION_REQUIRED",
  batch_upload_invalid: "BATCH_UPLOAD_INVALID",
  batch_upload_plan_required: "BATCH_UPLOAD_PLAN_REQUIRED",
  batch_upload_limit_exceeded: "PLAN_LIMIT_EXCEEDED",
  billing_access_revoked: "BILLING_CONFLICT",
  billing_conflict: "BILLING_CONFLICT",
  subscription_period_locked: "SUBSCRIPTION_PERIOD_LOCKED",
  billing_handoff_pending: "BILLING_CONFLICT",
  billing_handoff_expired: "BILLING_CONFLICT",
  billing_handoff_authorization_required: "BILLING_CONFLICT",
  billing_handoff_new_owner_required: "ORGANIZATION_PERMISSION_REQUIRED",
  ownership_transfer_renewal_stop_failed: "SUBSCRIPTION_OPERATION_FAILED",
  billing_period_reconciliation_required: "BILLING_CONFLICT",
  billing_operation_conflict: "BILLING_CONFLICT",
  billing_plans_failed: "BILLING_UNAVAILABLE",
  billing_provider_not_configured: "BILLING_UNAVAILABLE",
  billing_schema_not_ready: "BILLING_UNAVAILABLE",
  billing_subscription_reference_missing: "BILLING_CONFLICT",
  billing_unavailable: "BILLING_UNAVAILABLE",
  billing_webhook_failed: "INVALID_WEBHOOK",
  billing_webhook_processing_failed: "INVALID_WEBHOOK",
  call_access_denied: "CALL_ACCESS_DENIED",
  call_already_active: "CALL_STATE_CONFLICT",
  call_already_joined: "CALL_STATE_CONFLICT",
  call_decline_failed: "TEAM_SERVICE_UNAVAILABLE",
  call_end_failed: "TEAM_SERVICE_UNAVAILABLE",
  call_expired: "CALL_STATE_CONFLICT",
  call_host_required: "CALL_ACCESS_DENIED",
  call_invitation_required: "CALL_ACCESS_DENIED",
  call_join_failed: "TEAM_SERVICE_UNAVAILABLE",
  call_leave_failed: "TEAM_SERVICE_UNAVAILABLE",
  call_link_cancelled: "CALL_STATE_CONFLICT",
  call_link_completed: "CALL_STATE_CONFLICT",
  call_link_expired: "CALL_STATE_CONFLICT",
  call_link_has_active_call: "CALL_STATE_CONFLICT",
  call_link_not_found: "CALL_NOT_FOUND",
  call_link_owner_required: "CALL_ACCESS_DENIED",
  call_link_too_early: "CALL_STATE_CONFLICT",
  call_not_active: "CALL_STATE_CONFLICT",
  call_not_found: "CALL_NOT_FOUND",
  call_not_joinable: "CALL_STATE_CONFLICT",
  call_participant_limit_reached: "CALL_STATE_CONFLICT",
  call_participant_not_found: "CALL_NOT_FOUND",
  call_participant_not_joinable: "CALL_ACCESS_DENIED",
  call_participant_required: "CALL_ACCESS_DENIED",
  call_recording_consent_required: "CALL_RECORDING_CONSENT_REQUIRED",
  call_recording_disabled: "CALL_ACCESS_DENIED",
  call_replay_failed: "TEAM_SERVICE_UNAVAILABLE",
  call_start_failed: "TEAM_SERVICE_UNAVAILABLE",
  call_state_conflict: "CALL_STATE_CONFLICT",
  call_telemetry_failed: "TEAM_SERVICE_UNAVAILABLE",
  call_telemetry_not_ready: "TEAM_SERVICE_UNAVAILABLE",
  checkout_provider_failed: "PAYMENT_VERIFICATION_FAILED",
  client_message_id_conflict: "REQUEST_CONFLICT",
  completion_link_invalid: "COMPLETION_LINK_INVALID",
  compression_job_not_found: "RESOURCE_NOT_FOUND",
  conversation_access_denied: "ORGANIZATION_ACCESS_DENIED",
  conversation_create_failed: "TEAM_SERVICE_UNAVAILABLE",
  conversation_not_found: "CONVERSATION_NOT_FOUND",
  conversations_load_failed: "TEAM_SERVICE_UNAVAILABLE",
  dangerous_double_extension: "ATTACHMENT_INVALID",
  downgrade_not_allowed: "BILLING_CONFLICT",
  duplicate_batch_upload: "DUPLICATE_UPLOAD",
  duplicate_upload: "DUPLICATE_UPLOAD",
  email_required: "REQUEST_CONFLICT",
  empty_attachment: "ATTACHMENT_INVALID",
  empty_policy_update: "INVALID_REQUEST",
  external_subscription_cancellation_failed: "SUBSCRIPTION_OPERATION_FAILED",
  external_subscription_cancellation_unsupported: "BILLING_CONFLICT",
  external_subscription_reference_missing: "BILLING_CONFLICT",
  extraction_failed: "EXTRACTION_FAILED",
  feature_not_available: "FEATURE_NOT_AVAILABLE",
  feature_not_configured: "FEATURE_NOT_CONFIGURED",
  file_empty: "FILE_EMPTY",
  file_too_large: "FILE_TOO_LARGE",
  free_account_device_limit_exceeded: "PLAN_LIMIT_EXCEEDED",
  free_device_already_bound: "PLAN_LIMIT_EXCEEDED",
  idempotency_key_reused: "BILLING_CONFLICT",
  input_required: "INPUT_REQUIRED",
  insufficient_scope: "INSUFFICIENT_SCOPE",
  internal_error: "INTERNAL_ERROR",
  invalid_account_delete_request: "INVALID_REQUEST",
  invalid_action: "INVALID_ACTION",
  invalid_attachment: "ATTACHMENT_INVALID",
  invalid_attachment_filename: "ATTACHMENT_INVALID",
  invalid_batch_upload: "BATCH_UPLOAD_INVALID",
  invalid_billing_request: "INVALID_REQUEST",
  invalid_billing_state: "INVALID_REQUEST",
  invalid_billing_webhook: "INVALID_WEBHOOK",
  invalid_checkout_seat_count: "BILLING_CONFLICT",
  invalid_conversation: "INVALID_REQUEST",
  invalid_conversation_members: "INVALID_REQUEST",
  invalid_file_encoding: "INVALID_FILE_ENCODING",
  invalid_forward_request: "INVALID_REQUEST",
  invalid_idempotency_key: "INVALID_REQUEST",
  invalid_image: "ATTACHMENT_INVALID",
  invalid_invitation: "INVALID_REQUEST",
  invalid_json_attachment: "ATTACHMENT_INVALID",
  invalid_media_attachment: "ATTACHMENT_INVALID",
  invalid_member: "INVALID_REQUEST",
  invalid_member_update: "INVALID_REQUEST",
  invalid_message: "INVALID_REQUEST",
  invalid_message_cursor: "INVALID_REQUEST",
  invalid_office_document: "ATTACHMENT_INVALID",
  invalid_organization: "INVALID_REQUEST",
  invalid_organization_name: "INVALID_REQUEST",
  invalid_ownership_transfer: "INVALID_REQUEST",
  invalid_paystack_confirmation: "INVALID_REQUEST",
  invalid_pdf: "ATTACHMENT_INVALID",
  invalid_realtime_frame: "INVALID_REQUEST",
  invalid_request: "INVALID_REQUEST",
  invalid_seat_count: "INVALID_REQUEST",
  invalid_setting: "INVALID_REQUEST",
  invalid_subscription: "INVALID_REQUEST",
  invalid_text_attachment: "ATTACHMENT_INVALID",
  invalid_token: "INVALID_TOKEN",
  invalid_upload_metadata: "INVALID_UPLOAD_METADATA",
  invalid_webhook: "INVALID_WEBHOOK",
  invalid_webhook_signature: "INVALID_WEBHOOK",
  invitation_accept_failed: "TEAM_SERVICE_UNAVAILABLE",
  invitation_acceptance_required: "REQUEST_CONFLICT",
  invitation_cancel_denied: "ORGANIZATION_PERMISSION_REQUIRED",
  invitation_deny_failed: "TEAM_SERVICE_UNAVAILABLE",
  invitation_not_found: "RESOURCE_NOT_FOUND",
  joined_call_participant_required: "CALL_STATE_CONFLICT",
  jwks_invalid: "AUTH_PROVIDER_UNAVAILABLE",
  jwks_unavailable: "AUTH_PROVIDER_UNAVAILABLE",
  last_owner_required: "REQUEST_CONFLICT",
  livekit_not_configured: "TEAM_SERVICE_UNAVAILABLE",
  livekit_sdk_missing: "TEAM_SERVICE_UNAVAILABLE",
  malware_detected: "MALWARE_DETECTED",
  max_accounts_below_active_members: "ORGANIZATION_SEAT_LIMIT_REACHED",
  media_duration_limit_exceeded: "ATTACHMENT_INVALID",
  member_invite_failed: "TEAM_SERVICE_UNAVAILABLE",
  member_not_found: "RESOURCE_NOT_FOUND",
  member_remove_failed: "TEAM_SERVICE_UNAVAILABLE",
  member_update_failed: "TEAM_SERVICE_UNAVAILABLE",
  message_forward_failed: "TEAM_SERVICE_UNAVAILABLE",
  message_not_forwardable: "REQUEST_CONFLICT",
  message_not_found: "RESOURCE_NOT_FOUND",
  message_notifications_load_failed: "TEAM_SERVICE_UNAVAILABLE",
  message_replay_failed: "TEAM_SERVICE_UNAVAILABLE",
  message_send_failed: "TEAM_SERVICE_UNAVAILABLE",
  messages_load_failed: "TEAM_SERVICE_UNAVAILABLE",
  method_not_allowed: "METHOD_NOT_ALLOWED",
  new_owner_must_be_active_member: "REQUEST_CONFLICT",
  not_enough_call_participants: "CALL_STATE_CONFLICT",
  not_enough_organization_members: "CALL_STATE_CONFLICT",
  organization_access_denied: "ORGANIZATION_ACCESS_DENIED",
  organization_admin_required: "ORGANIZATION_PERMISSION_REQUIRED",
  organization_create_failed: "TEAM_SERVICE_UNAVAILABLE",
  organization_leave_failed: "TEAM_SERVICE_UNAVAILABLE",
  organization_load_failed: "TEAM_SERVICE_UNAVAILABLE",
  organization_name_required: "INVALID_REQUEST",
  organization_not_found: "RESOURCE_NOT_FOUND",
  organization_owner_required: "ORGANIZATION_PERMISSION_REQUIRED",
  organization_permission_required: "ORGANIZATION_PERMISSION_REQUIRED",
  organization_seat_limit_reached: "ORGANIZATION_SEAT_LIMIT_REACHED",
  organization_update_failed: "TEAM_SERVICE_UNAVAILABLE",
  organizations_load_failed: "TEAM_SERVICE_UNAVAILABLE",
  owner_invitation_cancel_denied: "ORGANIZATION_PERMISSION_REQUIRED",
  ownership_transfer_failed: "TEAM_SERVICE_UNAVAILABLE",
  ownership_transfer_or_member_removal_required: "REQUEST_CONFLICT",
  paid_concurrency_limit_exceeded: "RATE_LIMIT_EXCEEDED",
  paid_plan_account_limit_exceeded: "PLAN_LIMIT_EXCEEDED",
  paid_subscription_required: "BILLING_CONFLICT",
  participant_limit_exceeds_membership: "INVALID_REQUEST",
  password_protected_file: "PASSWORD_PROTECTED_FILE",
  payload_too_large: "PAYLOAD_TOO_LARGE",
  payment_pending: "PAYMENT_PENDING",
  payment_verification_failed: "PAYMENT_VERIFICATION_FAILED",
  paystack_activation_failed: "PAYMENT_VERIFICATION_FAILED",
  paystack_activation_not_reflected: "PAYMENT_PENDING",
  paystack_checkout_amount_mismatch: "PAYMENT_VERIFICATION_FAILED",
  paystack_checkout_amount_missing: "PAYMENT_VERIFICATION_FAILED",
  paystack_checkout_email_mismatch: "PAYMENT_VERIFICATION_FAILED",
  paystack_checkout_identity_mismatch: "PAYMENT_VERIFICATION_FAILED",
  paystack_checkout_not_found: "PAYMENT_VERIFICATION_FAILED",
  paystack_checkout_plan_mismatch: "PAYMENT_VERIFICATION_FAILED",
  paystack_confirmation_failed: "PAYMENT_PENDING",
  paystack_payment_not_confirmed: "PAYMENT_PENDING",
  paystack_verification_failed: "PAYMENT_VERIFICATION_FAILED",
  pdf_page_limit_exceeded: "ATTACHMENT_INVALID",
  pdf_tool_free_window_exceeded: "RATE_LIMIT_EXCEEDED",
  pdf_tool_guest_trial_used: "AUTHORIZATION_REQUIRED",
  permission_denied: "PERMISSION_DENIED",
  plan_limit_exceeded: "PLAN_LIMIT_EXCEEDED",
  plan_owner_immutable: "ORGANIZATION_PERMISSION_REQUIRED",
  plan_required: "PLAN_REQUIRED",
  presence_load_failed: "TEAM_SERVICE_UNAVAILABLE",
  presence_provider_controlled: "REQUEST_CONFLICT",
  presence_service_unavailable: "TEAM_SERVICE_UNAVAILABLE",
  preview_unavailable: "PREVIEW_UNAVAILABLE",
  print_preview_unavailable: "PREVIEW_UNAVAILABLE",
  processing_failed: "PROCESSING_FAILED",
  pdf_lock_signed_source: "PDF_LOCK_SIGNED_SOURCE",
  pdf_lock_preservation_failed: "PDF_LOCK_PRESERVATION_FAILED",
  processing_output_missing: "PROCESSING_OUTPUT_MISSING",
  processing_resource_limit: "PROCESSING_RESOURCE_LIMIT",
  provider_switch_requires_cancellation: "BILLING_CONFLICT",
  rate_limit_anonymous_device_secret_missing: "RATE_LIMIT_UNAVAILABLE",
  rate_limit_device_secret_missing: "RATE_LIMIT_UNAVAILABLE",
  rate_limit_exceeded: "RATE_LIMIT_EXCEEDED",
  rate_limit_unavailable: "RATE_LIMIT_UNAVAILABLE",
  realtime_identity_change_denied: "PERMISSION_DENIED",
  recording_already_open: "CALL_STATE_CONFLICT",
  recording_consent_required: "CALL_RECORDING_CONSENT_REQUIRED",
  recording_not_found: "RESOURCE_NOT_FOUND",
  recording_not_open: "CALL_STATE_CONFLICT",
  recording_requires_two_participants: "CALL_STATE_CONFLICT",
  request_conflict: "REQUEST_CONFLICT",
  request_too_early: "REQUEST_TOO_EARLY",
  resource_gone: "RESOURCE_GONE",
  resource_not_found: "RESOURCE_NOT_FOUND",
  seat_count_below_active_members: "BILLING_CONFLICT",
  seat_limit_reached: "ORGANIZATION_SEAT_LIMIT_REACHED",
  self_invite_not_allowed: "REQUEST_CONFLICT",
  service_unavailable: "SERVICE_UNAVAILABLE",
  signing_backend_unavailable: "SIGNING_SERVICE_UNAVAILABLE",
  signing_link_expired: "RESOURCE_GONE",
  signing_link_invalid: "SIGNING_LINK_INVALID",
  signing_not_available: "REQUEST_CONFLICT",
  signing_service_unavailable: "SERVICE_UNAVAILABLE",
  source_file_not_found: "SOURCE_FILE_NOT_FOUND",
  subgroup_member_limit_exceeded: "INVALID_REQUEST",
  subgroup_members_required: "INVALID_REQUEST",
  subscription_change_failed: "SUBSCRIPTION_OPERATION_FAILED",
  subscription_load_failed: "SUBSCRIPTION_OPERATION_FAILED",
  subscription_operation_failed: "SUBSCRIPTION_OPERATION_FAILED",
  subscription_resume_failed: "ACCOUNT_OPERATION_FAILED",
  subscription_update_failed: "SUBSCRIPTION_OPERATION_FAILED",
  target_plan_required: "BILLING_CONFLICT",
  team_communications_unavailable: "PLAN_REQUIRED",
  team_service_unavailable: "TEAM_SERVICE_UNAVAILABLE",
  too_many_attachments: "PAYLOAD_TOO_LARGE",
  unknown_attachment_encryption_key: "ATTACHMENT_SECURITY_UNAVAILABLE",
  unsafe_file: "UNSAFE_FILE",
  unsafe_image_dimensions: "ATTACHMENT_INVALID",
  unsafe_image_frames: "ATTACHMENT_INVALID",
  unsafe_media_content: "ATTACHMENT_INVALID",
  unsafe_office_archive: "ATTACHMENT_INVALID",
  unsafe_office_content: "ATTACHMENT_INVALID",
  unsafe_pdf_content: "ATTACHMENT_INVALID",
  unsafe_pdf_structure: "ATTACHMENT_INVALID",
  unsupported_account_realtime_event: "INVALID_ACTION",
  unsupported_attachment_type: "ATTACHMENT_INVALID",
  unsupported_conversion_pair: "UNSUPPORTED_CONVERSION_PAIR",
  unsupported_encrypted_document: "ATTACHMENT_INVALID",
  unsupported_file_type: "UNSUPPORTED_FILE_TYPE",
  unsupported_output_format: "UNSUPPORTED_OUTPUT_FORMAT",
  unsupported_realtime_event: "INVALID_ACTION",
  upgrade_intent_failed: "BILLING_UNAVAILABLE",
  upgrade_not_allowed: "BILLING_CONFLICT",
  upload_persist_failed: "UPLOAD_PERSIST_FAILED",
  upload_security_unavailable: "UPLOAD_SECURITY_UNAVAILABLE",
  upstream_service_error: "UPSTREAM_SERVICE_ERROR",
  upstream_timeout: "UPSTREAM_TIMEOUT",
  user_deleted: "ACCOUNT_DELETED",
  user_not_found: "ACCOUNT_DELETED",
  web_push_not_configured: "TEAM_SERVICE_UNAVAILABLE",
  websocket_origin_denied: "PERMISSION_DENIED",
  websocket_origin_required: "PERMISSION_DENIED",
  workflow_prerequisite_required: "WORKFLOW_PREREQUISITE_REQUIRED",
};

const backendFriendlyMessageTranslationKeys = {
  "This billing request has ended. Try again from Billing.": "BILLING_REQUEST_ENDED",
  "Add a file or enter text to continue.": "INPUT_REQUIRED_ADD_FILE_OR_TEXT",
  "Billing is temporarily unavailable. No payment was started. Please try again later.": "BILLING_SCHEMA_UNAVAILABLE",
  "Call presence is managed automatically and can't be changed manually.": "PRESENCE_PROVIDER_MANAGED",
  "Choose the required file to continue.": "INPUT_FILE_REQUIRED",
  "Enter some text to continue.": "INLINE_TEXT_REQUIRED",
  "Generate questions first, then generate answers.": "QUESTIONS_REQUIRED_BEFORE_ANSWERS",
  "No matching content was found in the selected PDF region.": "PDF_REGION_NO_MATCH",
  "OCR is temporarily unavailable.": "OCR_UNAVAILABLE",
  "One of the OCR language settings is invalid.": "OCR_LANGUAGE_INVALID",
  "Provide one input source only and try again.": "SINGLE_INPUT_REQUIRED",
  "That realtime action is not supported.": "REALTIME_ACTION_UNSUPPORTED",
  "The realtime message could not be processed.": "REALTIME_MESSAGE_FAILED",
  "The selected signature area is too small. Choose a larger area and try again.": "SIGNATURE_AREA_TOO_SMALL",
  "The signing service is temporarily unavailable.": "SIGNING_SERVICE_UNAVAILABLE",
  "This attachment is temporarily unavailable while its security state is being verified.": "ATTACHMENT_SECURITY_PENDING",
};

function normalizedErrorLocale(language) {
  return String(language || "en").trim().toLowerCase().startsWith("fr") ? "fr" : "en";
}

function normalizeErrorCodeCandidate(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  if (errorTranslations.en[raw]) return raw;
  const upper = raw.replace(/[\s-]+/g, "_").toUpperCase();
  if (errorTranslations.en[upper]) return upper;
  return backendErrorCodeAliases[raw.toLowerCase()] || "";
}

function errorPayloadCandidates(value) {
  if (!value || typeof value !== "object") return [];
  const payload = value.payload && typeof value.payload === "object" ? value.payload : value;
  return [
    value.translationKey,
    value.code,
    payload?.error?.translation_key,
    payload?.error?.translationKey,
    payload?.error?.code,
    payload?.detail?.translation_key,
    payload?.detail?.translationKey,
    payload?.detail?.error,
    payload?.code,
    payload?.errorCode,
  ];
}

function errorMessageCandidates(value) {
  if (!value || typeof value !== "object") return [];
  const payload = value.payload && typeof value.payload === "object" ? value.payload : value;
  return [
    payload?.error?.message,
    payload?.detail?.message,
    typeof payload?.detail === "string" ? payload.detail : "",
    payload?.message,
  ];
}

export function resolveErrorTranslationKey(errorOrCode, fallbackCode = "INTERNAL_ERROR") {
  if (typeof errorOrCode === "string") {
    return normalizeErrorCodeCandidate(errorOrCode) || normalizeErrorCodeCandidate(fallbackCode) || "INTERNAL_ERROR";
  }

  for (const message of errorMessageCandidates(errorOrCode)) {
    const exactKey = backendFriendlyMessageTranslationKeys[String(message || "").trim()];
    if (exactKey) return exactKey;
  }

  for (const candidate of errorPayloadCandidates(errorOrCode)) {
    const key = normalizeErrorCodeCandidate(candidate);
    if (key) return key;
  }

  const messageAsCode = normalizeErrorCodeCandidate(errorOrCode?.message);
  if (messageAsCode) return messageAsCode;

  return normalizeErrorCodeCandidate(fallbackCode) || "INTERNAL_ERROR";
}

export function resolveErrorMessage(errorOrCode, language = "en", fallbackCode = "INTERNAL_ERROR") {
  const locale = normalizedErrorLocale(language);
  const key = resolveErrorTranslationKey(errorOrCode, fallbackCode);
  return (
    errorTranslations[locale]?.[key] ||
    errorTranslations.en[key] ||
    errorTranslations[locale]?.INTERNAL_ERROR ||
    errorTranslations.en.INTERNAL_ERROR
  );
}


// Residual page-level UI copy that is shared by the page implementations but does
// not belong to their historical page translation objects. Keeping this in one
// module prevents page-local language dictionaries and English-only UI fallbacks.
export const pageRuntimeTranslations = {
  billing: {
    en: {
      paymentVerified: "Payment verified. Your plan is active.",
      subscriptionUpdated: "Subscription updated.",
    },
    fr: {
      paymentVerified: "Paiement vérifié. Votre forfait est actif.",
      subscriptionUpdated: "Abonnement mis à jour.",
    },
  },
  compressPdf: {
    en: {
      queued: "Compression job queued.",
      completed: "Compression completed.",
      jobId: "Job ID:",
      compressedPdfTitle: "Compressed PDF",
      batchResultsTitle: "Batch PDF compression results",
      batchOutputTitle: "Batch PDF compression output",
      statuses: {
        queued: "Queued",
        processing: "Processing",
        completed: "Completed",
        failed: "Failed",
        cancelled: "Cancelled",
      },
      batchProgress: "{completed}/{total} complete · {status}",
      batchJobsComplete: "{completed}/{total} compression jobs complete",
    },
    fr: {
      queued: "Tâche de compression mise en file d’attente.",
      completed: "Compression terminée.",
      jobId: "Identifiant de la tâche :",
      compressedPdfTitle: "PDF compressé",
      batchResultsTitle: "Résultats de compression PDF par lot",
      batchOutputTitle: "Sortie de compression PDF par lot",
      statuses: {
        queued: "En attente",
        processing: "Traitement en cours",
        completed: "Terminé",
        failed: "Échec",
        cancelled: "Annulé",
      },
      batchProgress: "{completed}/{total} terminé(s) · {status}",
      batchJobsComplete: "{completed}/{total} tâches de compression terminées",
    },
  },
  compliance: {
    en: { reportTitle: "Compliance report" },
    fr: { reportTitle: "Rapport de conformité" },
  },
  editPdf: {
    en: {
      pdfLimit: "PDF · 100 MB maximum",
      pagesHash: "page(s) · SHA-256",
      outputTitle: "Edited PDF",
    },
    fr: {
      pdfLimit: "PDF · 100 Mo maximum",
      pagesHash: "page(s) · SHA-256",
      outputTitle: "PDF modifié",
    },
  },
  splitPdf: {
    en: { outputTitle: "Split PDF output" },
    fr: { outputTitle: "Sortie du PDF fractionné" },
  },
  generateQuestions: {
    en: {
      batchQuestionsTitle: "Batch generated questions",
      batchAnswersTitle: "Batch generated answers",
      batchReady: "Batch questions ready",
      questionsParsedAcross: "questions parsed across",
      parsedSummaryOne: "{questions} questions parsed across {files} file.",
      parsedSummaryMany: "{questions} questions parsed across {files} files.",
    },
    fr: {
      batchQuestionsTitle: "Questions générées par lot",
      batchAnswersTitle: "Réponses générées par lot",
      batchReady: "Questions du lot prêtes",
      questionsParsedAcross: "questions analysées sur",
      parsedSummaryOne: "{questions} questions analysées dans {files} fichier.",
      parsedSummaryMany:
        "{questions} questions analysées dans {files} fichiers.",
    },
  },
  dataMask: {
    en: { outputTitle: "Masked output", previewTitle: "Processed preview" },
    fr: { outputTitle: "Sortie masquée", previewTitle: "Aperçu traité" },
  },
  redact: {
    en: { outputTitle: "Redacted output", previewTitle: "Processed preview" },
    fr: { outputTitle: "Sortie expurgée", previewTitle: "Aperçu traité" },
  },
  teamSettings: {
    en: {
      teamMember: "Team member",
      noEmail: "No email available",
      requestFailed: "Request failed",
      ownershipTransferred: "Plan ownership was transferred.",
      newOwner: "New owner",
      transferring: "Transferring...",
      transfer: "Transfer",
    },
    fr: {
      teamMember: "Membre de l’équipe",
      noEmail: "Aucune adresse e-mail disponible",
      requestFailed: "La requête a échoué",
      ownershipTransferred: "La propriété du forfait a été transférée.",
      newOwner: "Nouveau propriétaire",
      transferring: "Transfert en cours...",
      transfer: "Transférer",
    },
  },
  summarize: {
    en: {
      chooseFile: "Please choose a file.",
      enterText: "Please enter text to summarize.",
      batchResultsTitle: "Batch summarization results",
      batchOutputTitle: "Batch summarization output",
      downloadFile: "Download summarized file",
      outputTitle: "Summarized output",
    },
    fr: {
      chooseFile: "Veuillez choisir un fichier.",
      enterText: "Veuillez saisir le texte à résumer.",
      batchResultsTitle: "Résultats de résumé par lot",
      batchOutputTitle: "Sortie de résumé par lot",
      downloadFile: "Télécharger le fichier résumé",
      outputTitle: "Sortie résumée",
    },
  },
  projectsTeam: {
    en: {
      requestFailed: "Request failed",
      noEmail: "No email available",
      teamMember: "Team member",
      attachment: "Attachment",
      moreAttachments: "and {count} more attachments",
      audioDescription: "OGG audio",
      minuteUnit: "min ·",
      teamName: "Team",
    },
    fr: {
      requestFailed: "La requête a échoué",
      noEmail: "Aucune adresse e-mail disponible",
      teamMember: "Membre de l’équipe",
      attachment: "Pièce jointe",
      moreAttachments: "et {count} autres pièces jointes",
      audioDescription: "Audio OGG",
      minuteUnit: "min ·",
      teamName: "Équipe",
    },
  },
  transcribe: {
    en: {
      batchResultsTitle: "Batch speech-to-text results",
      batchOutputTitle: "Batch speech-to-text output",
      downloadPdf: "Download PDF transcript",
      outputTitle: "Transcript output",
    },
    fr: {
      batchResultsTitle: "Résultats de transcription par lot",
      batchOutputTitle: "Sortie de transcription par lot",
      downloadPdf: "Télécharger la transcription PDF",
      outputTitle: "Sortie de transcription",
    },
  },
  translate: {
    en: {
      batchResultsTitle: "Batch translation results",
      batchOutputTitle: "Batch translation output",
      downloadFile: "Download translated file",
      outputTitle: "Translated output",
    },
    fr: {
      batchResultsTitle: "Résultats de traduction par lot",
      batchOutputTitle: "Sortie de traduction par lot",
      downloadFile: "Télécharger le fichier traduit",
      outputTitle: "Sortie traduite",
    },
  },
  convert: {
    en: {
      excelWorkbook: "Excel workbook",
      htmlDocument: "HTML document",
      powerpointPresentation: "PowerPoint presentation",
      pdfA: "PDF/A (.pdf)",
      downloadOutput: "Download output",
      convertedFile: "Converted file",
      downloadReady: "Download ready",
      convertedReady: "Your converted file is ready to download.",
      missingDownload:
        "Conversion finished, but the backend did not return a download URL.",
      conversionResult: "Conversion result",
      batchResultsTitle: "Batch conversion results",
      batchOutputTitle: "Batch conversion output",
      outputTitle: "Converted output",
      fileShared: "File shared successfully.",
    },
    fr: {
      excelWorkbook: "Classeur Excel",
      htmlDocument: "Document HTML",
      powerpointPresentation: "Présentation PowerPoint",
      pdfA: "PDF/A (.pdf)",
      downloadOutput: "Télécharger la sortie",
      convertedFile: "Fichier converti",
      downloadReady: "Téléchargement prêt",
      convertedReady: "Votre fichier converti est prêt à être téléchargé.",
      missingDownload:
        "La conversion est terminée, mais le serveur n’a retourné aucune URL de téléchargement.",
      conversionResult: "Résultat de conversion",
      batchResultsTitle: "Résultats de conversion par lot",
      batchOutputTitle: "Sortie de conversion par lot",
      outputTitle: "Sortie convertie",
      fileShared: "Fichier partagé avec succès.",
    },
  },
  eSignature: {
    en: { fieldFallback: "{type} {number}" },
    fr: { fieldFallback: "{type} {number}" },
  },
  explain: {
    en: {
      batchResultsTitle: "Batch explanation results",
      batchOutputTitle: "Batch explanation output",
      fileLabel: "File:",
      formatLabel: "Format:",
      sizeLabel: "Size:",
      downloadFile: "Download explained file",
      outputTitle: "Explained output",
    },
    fr: {
      batchResultsTitle: "Résultats d’explication par lot",
      batchOutputTitle: "Sortie d’explication par lot",
      fileLabel: "Fichier :",
      formatLabel: "Format :",
      sizeLabel: "Taille :",
      downloadFile: "Télécharger le fichier expliqué",
      outputTitle: "Sortie expliquée",
    },
  },
  structuredExtraction: {
    en: {
      maxFiles: "Structured extraction accepts a maximum of {count} files.",
      documentLabel: "Document {number}",
      outputTitle: "Structured extraction output",
    },
    fr: {
      maxFiles: "L’extraction structurée accepte au maximum {count} fichiers.",
      documentLabel: "Document {number}",
      outputTitle: "Sortie de l’extraction structurée",
    },
  },
  grammar: {
    en: {
      chooseFile: "Please choose a file.",
      enterText: "Please enter text to correct.",
      batchResultsTitle: "Batch grammar correction results",
      batchOutputTitle: "Batch grammar correction output",
      fileLabel: "File:",
      formatLabel: "Format:",
      sizeLabel: "Size:",
      outputTitle: "Grammar-corrected output",
    },
    fr: {
      chooseFile: "Veuillez choisir un fichier.",
      enterText: "Veuillez saisir le texte à corriger.",
      batchResultsTitle: "Résultats de correction grammaticale par lot",
      batchOutputTitle: "Sortie de correction grammaticale par lot",
      fileLabel: "Fichier :",
      formatLabel: "Format :",
      sizeLabel: "Taille :",
      outputTitle: "Sortie corrigée grammaticalement",
    },
  },
  combinePdf: {
    en: { outputTitle: "Combined PDF" },
    fr: { outputTitle: "PDF combiné" },
  },
  home: {
    en: {
      openSidebar: "Open sidebar",
      closeSidebar: "Close sidebar",
      openAccountMenu: "Open account menu",
    },
    fr: {
      openSidebar: "Ouvrir la barre latérale",
      closeSidebar: "Fermer la barre latérale",
      openAccountMenu: "Ouvrir le menu du compte",
    },
  },
};

export function getPageRuntimeCopy(section, language = "en") {
  const locale = language === "fr" ? "fr" : "en";
  return pageRuntimeTranslations?.[section]?.[locale] || pageRuntimeTranslations?.[section]?.en || {};
}


// Vault UI and batch messages; upload limits for other features are unchanged.
export const vaultPageTranslations = {
  en: {
    locale: "en",
    selectedFiles: (count, size) => `${count} file(s) selected · ${size} total`,
    batchSummary: (saved, failed) => `${saved} file(s) saved to Vault. ${failed} failed.`,
    batchResults: "Upload results",
    savedFile: "Saved securely",
    removeFile: "Remove file",
    failedFilesRetained: "Only failed files remain selected. Retry them when you are ready.",
    back: "Back",
    badge: "Encrypted private storage",
    title: "Store files and documents securely in vault",
    fileMode: "Files",
    textMode: "Private text",
    chooseFile: "Choose files",
    textLabel: "Private text",
    textPlaceholder: "Enter the private text you want to store...",
    store: "Store securely",
    storing: "Storing...",
    stored: "Stored securely in Vault.",
    itemsTitle: "Vault",
    loading: "Loading Vault...",
    empty: "Your Vault is empty.",
    fileItem: "File",
    textItem: "Private text",
    retrieve: "Open",
    download: "Download",
    delete: "Delete",
    loadMore: "Load more",
    loadingMore: "Loading...",
    previewTitle: "Private text",
    close: "Close",
    deleteTitle: "Delete Vault item?",
    deleteBody:
      "This permanently removes the encrypted Vault item. This action cannot be undone.",
    cancel: "Cancel",
    confirmDelete: "Delete permanently",
    deleting: "Deleting...",
    deleted: "Vault item deleted.",
    signInTitle: "Sign in required",
    signInBody: "Vault is available only to authenticated ReDOCX users.",
    signIn: "Sign in",
    invalidFile: "Select at least one non-empty file.",
    unsafeFilename: "The selected filename is not safe. Rename the file and try again.",
    invalidText: "Enter non-empty private text within the Vault size limit.",
    requestFailed: "The Vault request could not be completed.",
    unavailable: "Vault is temporarily unavailable. Your saved items could not be loaded. Please try again later.",
    integrityFailed: "This saved item could not be verified. Other readable Vault items remain accessible.",
    listFailed: "Your Vault could not be loaded. Please try again later.",
    partialWarning: "Some saved items could not be read. Their entries are shown as unavailable.",
    itemUnavailable: "Unavailable saved item",
    notFound: "This Vault item could not be found.",
    downloadFailed: "The download could not be completed. Please try again.",
    created: "Created",
    size: "Size",
  },
  fr: {
    locale: "fr",
    selectedFiles: (count, size) => `${count} fichier(s) sélectionné(s) · ${size} au total`,
    batchSummary: (saved, failed) => `${saved} fichier(s) enregistré(s). ${failed} échec(s).`,
    batchResults: "Résultats de l’envoi",
    savedFile: "Enregistré en sécurité",
    removeFile: "Retirer le fichier",
    failedFilesRetained: "Seuls les fichiers en échec restent sélectionnés. Réessayez lorsque vous êtes prêt.",
    back: "Retour",
    badge: "Stockage privé chiffré",
    title: "Stockez vos fichiers et documents en toute sécurité dans le coffre-fort",
    fileMode: "Fichiers",
    textMode: "Texte privé",
    chooseFile: "Choisir des fichiers",
    textLabel: "Texte privé",
    textPlaceholder: "Saisissez le texte privé à stocker...",
    store: "Stocker en sécurité",
    storing: "Stockage...",
    stored: "Stocké en sécurité dans le coffre-fort.",
    itemsTitle: "Coffre-fort",
    loading: "Chargement du coffre-fort...",
    empty: "Votre coffre-fort est vide.",
    fileItem: "Fichier",
    textItem: "Texte privé",
    retrieve: "Ouvrir",
    download: "Télécharger",
    delete: "Supprimer",
    loadMore: "Charger plus",
    loadingMore: "Chargement...",
    previewTitle: "Texte privé",
    close: "Fermer",
    deleteTitle: "Supprimer cet élément ?",
    deleteBody:
      "Cette action supprime définitivement l’élément chiffré du coffre-fort et ne peut pas être annulée.",
    cancel: "Annuler",
    confirmDelete: "Supprimer définitivement",
    deleting: "Suppression...",
    deleted: "Élément supprimé du coffre-fort.",
    signInTitle: "Connexion requise",
    signInBody: "Le coffre-fort est réservé aux utilisateurs ReDOCX authentifiés.",
    signIn: "Se connecter",
    invalidFile: "Sélectionnez au moins un fichier non vide.",
    unsafeFilename: "Le nom du fichier n’est pas sûr. Renommez-le puis réessayez.",
    invalidText: "Saisissez un texte privé non vide dans la limite autorisée.",
    requestFailed: "La requête du coffre-fort n’a pas pu être exécutée.",
    unavailable: "Le coffre-fort est temporairement indisponible. Vos éléments enregistrés n’ont pas pu être chargés. Réessayez plus tard.",
    integrityFailed: "Cet élément enregistré n’a pas pu être vérifié. Les autres éléments lisibles restent accessibles.",
    listFailed: "Le coffre-fort n’a pas pu être chargé. Réessayez plus tard.",
    partialWarning: "Certains éléments enregistrés n’ont pas pu être lus. Ils sont indiqués comme indisponibles.",
    itemUnavailable: "Élément enregistré indisponible",
    notFound: "Cet élément du coffre-fort est introuvable.",
    downloadFailed: "Le téléchargement n’a pas pu être terminé. Réessayez.",
    created: "Créé",
    size: "Taille",
  },
};

export const structuredExtractionReviewTranslations = {
  en: {
    chooseFiles: "Choose files",
    removeFile: "Remove {name}",
    duplicateFiles: "Duplicate files were skipped.",
    checking: "Checking files…",
    extractingHelp: "Reading your documents and organizing the results…",
    fieldHelp: "Separate field names with commas.",
    fieldExample: "MAC IDs, Date, S/N",
    reviewViews: "Result views",
    views: {
      fields: "Fields",
      source_tables: "Source tables",
      records: "Records",
      technical_json: "Technical JSON",
    },
    formats: { xlsx: "Excel (.xlsx)", csv: "CSV (.csv)", json: "JSON (.json)" },
    completeWorkbook: "Complete Excel workbook",
    downloadTechnical: "Download complete JSON",
    preparingDownload: "Preparing download…",
    downloadError: "Could not prepare the download.",
    loadingPreview: "Loading preview…",
    previewError: "Could not load the preview.",
    jsonPreview: "JSON preview",
    jsonShortened: "This preview was shortened. The download contains the complete technical result.",
    dataShortened: "The preview was shortened. The download contains the full selected data.",
    rowCount: "Showing {shown} of {total} rows.",
    chooseTable: "Source table",
    tableName: "{name} · Table {table}",
    columns: "Columns",
    noSourceTables: "No source tables were found.",
    noViewData: "No data is available in this view.",
    noData: "No reliable data was found. Try a clearer copy or enter the specific fields you need.",
    documentReview: "Document review",
    coverage: "{found} of {requested} requested fields found across all documents.",
    sourceLine: "Extracted line {line}",
    fieldStatus: { found: "Found", needs_review: "Needs review", not_found: "Not found" },
  },
  fr: {
    chooseFiles: "Choisir des fichiers",
    removeFile: "Retirer {name}",
    duplicateFiles: "Les fichiers en double ont été ignorés.",
    checking: "Vérification des fichiers…",
    extractingHelp: "Lecture et organisation des données de vos documents…",
    fieldHelp: "Séparez les noms de champs par des virgules.",
    fieldExample: "Identifiants MAC, Date, N° de série",
    reviewViews: "Vues des résultats",
    views: {
      fields: "Champs",
      source_tables: "Tableaux sources",
      records: "Enregistrements",
      technical_json: "JSON technique",
    },
    formats: { xlsx: "Excel (.xlsx)", csv: "CSV (.csv)", json: "JSON (.json)" },
    completeWorkbook: "Classeur Excel complet",
    downloadTechnical: "Télécharger le JSON complet",
    preparingDownload: "Préparation du téléchargement…",
    downloadError: "Impossible de préparer le téléchargement.",
    loadingPreview: "Chargement de l’aperçu…",
    previewError: "Impossible de charger l’aperçu.",
    jsonPreview: "Aperçu JSON",
    jsonShortened: "Cet aperçu a été raccourci. Le téléchargement contient le résultat technique complet.",
    dataShortened: "L’aperçu a été raccourci. Le téléchargement contient toutes les données sélectionnées.",
    rowCount: "{shown} lignes affichées sur {total}.",
    chooseTable: "Tableau source",
    tableName: "{name} · Tableau {table}",
    columns: "Colonnes",
    noSourceTables: "Aucun tableau source trouvé.",
    noViewData: "Aucune donnée dans cette vue.",
    noData: "Aucune donnée fiable n’a été trouvée. Essayez une copie plus lisible ou indiquez les champs nécessaires.",
    documentReview: "Vérification des documents",
    coverage: "{found} champs trouvés sur {requested} demandés pour l’ensemble des documents.",
    sourceLine: "Ligne extraite {line}",
    fieldStatus: { found: "Trouvé", needs_review: "À vérifier", not_found: "Introuvable" },
  },
};
