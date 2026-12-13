import type { SupportedLocale } from "@/config/locales";
import type {
  HerdCountOption,
  MovementDirection,
  ReportStatus,
  SafetyAlertSeverity,
  VerificationStatus,
} from "@/types";

export interface CitizenMessages {
  localeNotice: string | null;
  nav: {
    overview: string;
    reportSighting: string;
    myReports: string;
    safetyAlerts: string;
  };
  dashboard: {
    portalLabel: string;
    greetingPrefix: string;
    greetingDefaultName: string;
    localityUnknown: string;
    supportingText: string;
    demoBanner: string;
    primaryCtaTitle: string;
    primaryCtaDescription: string;
    primaryCtaButton: string;
    quickActionsTitle: string;
    quickActions: {
      report: string;
      myReports: string;
      alerts: string;
      guidelines: string;
    };
    summaryTitle: string;
    summaryCards: {
      totalReports: string;
      awaitingVerification: string;
      verifiedReports: string;
      activeAlerts: string;
    };
    recentReportsTitle: string;
    recentReportsSubtitle: string;
    viewAllReports: string;
    noReportsYet: string;
    nearbyAlertsTitle: string;
    nearbyAlertsSubtitle: string;
    alertAbsenceDisclaimer: string;
    viewAllAlerts: string;
    viewDetails: string;
    closeDetails: string;
  };
  reportForm: {
    pageTitle: string;
    pageSubtitle: string;
    demoNotice: string;
    steps: {
      details: string;
      evidenceLocation: string;
      reviewSubmit: string;
    };
    stepPrefix: string;
    backButton: string;
    nextButton: string;
    submitButton: string;
    submittingButton: string;
    details: {
      sectionTitle: string;
      observedAtLabel: string;
      observedAtHint: string;
      countLabel: string;
      localityLabel: string;
      localityPlaceholder: string;
      districtLabel: string;
      districtPlaceholder: string;
      directionLabel: string;
      descriptionLabel: string;
      descriptionPlaceholder: string;
    };
    evidence: {
      sectionTitle: string;
      photoTitle: string;
      photoSafetyBanner: string;
      photoDropPrompt: string;
      photoSelectButton: string;
      photoCameraButton: string;
      photoConstraints: string;
      photoReplaceButton: string;
      photoRemoveButton: string;
      voiceTitle: string;
      voiceSubtitle: string;
      voiceStartButton: string;
      voiceStopButton: string;
      voiceDeleteButton: string;
      voiceRecordAgainButton: string;
      voiceUnsupported: string;
      voicePermissionDenied: string;
      voiceTextAlternativeNote: string;
      locationTitle: string;
      locationAccuracyNote: string;
      useCurrentLocationButton: string;
      locatingLabel: string;
      retryLocationButton: string;
      gpsCapturedLabel: string;
      accuracyLabel: string;
      differsToggleLabel: string;
      manualFallbackLabel: string;
      manualCorrectionHint: string;
    };
    review: {
      sectionTitle: string;
      sectionSubtitle: string;
      editSection: string;
      observationGroup: string;
      evidenceGroup: string;
      locationGroup: string;
      noPhotoAttached: string;
      noVoiceAttached: string;
      noDescription: string;
      gpsAttached: string;
      gpsNotAttached: string;
      submissionNote: string;
    };
    confirmation: {
      title: string;
      demoTitle: string;
      referenceIdLabel: string;
      submissionStatusLabel: string;
      verificationStatusLabel: string;
      emergencyDisclaimer: string;
      demoAuthoritiesNote: string;
      viewReportsButton: string;
      returnDashboardButton: string;
    };
  };
  myReports: {
    pageTitle: string;
    pageSubtitle: string;
    searchPlaceholder: string;
    allStatusesFilter: string;
    emptyTitle: string;
    emptyDescription: string;
    loadingText: string;
    errorTitle: string;
    retryButton: string;
    reportIdLabel: string;
    observedAtLabel: string;
    locationLabel: string;
    submissionStatusLabel: string;
    verificationStatusLabel: string;
    evidenceLabel: string;
    photoAttached: string;
    voiceAttached: string;
    gpsAttached: string;
    noAttachments: string;
    officerNoteLabel: string;
    submittedDemoTag: string;
    submittedApiTag: string;
  };
  alerts: {
    pageTitle: string;
    pageSubtitle: string;
    demoBanner: string;
    activeSectionTitle: string;
    previousSectionTitle: string;
    noActiveAlerts: string;
    localityLabel: string;
    publishedLabel: string;
    guidanceHeading: string;
    publicPrivacyNote: string;
    sampleAlertLabel: string;
    loadingAlertsText: string;
    errorAlertsTitle: string;
  };
  guidelines: {
    title: string;
    subtitle: string;
    disclaimer: string;
    items: readonly string[];
  };
  labels: {
    herdCount: Record<HerdCountOption, string>;
    direction: Record<MovementDirection, string>;
    reportStatus: Record<ReportStatus, string>;
    verificationStatus: Record<VerificationStatus, string>;
    alertSeverity: Record<SafetyAlertSeverity, string>;
  };
}

const EN_CITIZEN_MESSAGES: CitizenMessages = {
  localeNotice: null,
  nav: {
    overview: "Overview",
    reportSighting: "Report Sighting",
    myReports: "My Reports",
    safetyAlerts: "Safety Alerts",
  },
  dashboard: {
    portalLabel: "Community Safety Portal",
    greetingPrefix: "Welcome,",
    greetingDefaultName: "Community Observer",
    localityUnknown: "Locality not set",
    supportingText:
      "Share safe-distance elephant sightings and check verified movement advisories in your area.",
    demoBanner:
      "Demonstration mode · Showing sample reports and sample advisories. No live forest authorities are connected.",
    primaryCtaTitle: "Report an Elephant Sighting",
    primaryCtaDescription:
      "Submit an observation with optional photo, voice note, and location only when you are in a safe place.",
    primaryCtaButton: "Report Sighting",
    quickActionsTitle: "Quick actions",
    quickActions: {
      report: "Report a sighting",
      myReports: "My reports",
      alerts: "Safety alerts",
      guidelines: "Safety guidelines",
    },
    summaryTitle: "Personal report summary (Demonstration)",
    summaryCards: {
      totalReports: "Total submitted reports",
      awaitingVerification: "Awaiting verification",
      verifiedReports: "Verified reports",
      activeAlerts: "Active safety alerts",
    },
    recentReportsTitle: "Recent reports",
    recentReportsSubtitle: "Your submitted sighting logs",
    viewAllReports: "View all reports",
    noReportsYet: "You have not submitted any sighting reports yet.",
    nearbyAlertsTitle: "Nearby safety alerts",
    nearbyAlertsSubtitle: "Sample community advisories (general locality only)",
    alertAbsenceDisclaimer:
      "No active alert does not guarantee absence of wildlife. Always remain cautious near forest edges.",
    viewAllAlerts: "All safety alerts",
    viewDetails: "View details",
    closeDetails: "Close",
  },
  reportForm: {
    pageTitle: "Report an Elephant Sighting",
    pageSubtitle:
      "Provide what you safely observed. Unknown details can be left as Unknown.",
    demoNotice:
      "Demonstration mode: Submitting adds a fictional report to your demo history only. No real forest officer is notified.",
    steps: {
      details: "Sighting details",
      evidenceLocation: "Evidence & location",
      reviewSubmit: "Review & submit",
    },
    stepPrefix: "Step",
    backButton: "Back",
    nextButton: "Continue",
    submitButton: "Submit sighting report",
    submittingButton: "Submitting report...",
    details: {
      sectionTitle: "1. Sighting details",
      observedAtLabel: "Date and time of observation",
      observedAtHint: "Defaults to the current local time; adjust if observed earlier.",
      countLabel: "Number of elephants observed",
      localityLabel: "Approximate location or village name",
      localityPlaceholder: "e.g. Near Kapilas forest road, Sadar Block",
      districtLabel: "District or block (optional)",
      districtPlaceholder: "e.g. Dhenkanal",
      directionLabel: "Movement direction (if safely observed)",
      descriptionLabel: "Situation description (optional)",
      descriptionPlaceholder:
        "Briefly describe what was seen, nearby roads, crops, or village boundary.",
    },
    evidence: {
      sectionTitle: "2. Evidence and location",
      photoTitle: "Photographic evidence (optional)",
      photoSafetyBanner:
        "Only upload photos taken from a safe distance. Do not approach or follow elephants.",
      photoDropPrompt: "Drag and drop a photograph here, or choose a file",
      photoSelectButton: "Choose photo",
      photoCameraButton: "Take photo",
      photoConstraints: "JPG, PNG, or WebP up to 5 MB.",
      photoReplaceButton: "Replace photo",
      photoRemoveButton: "Remove photo",
      voiceTitle: "Voice description (optional)",
      voiceSubtitle:
        "Record a short Odia or English voice note or upload an audio file. Gemini AI transcribes and summarizes it for forest officers upon submission.",
      voiceStartButton: "Start recording",
      voiceStopButton: "Stop recording",
      voiceDeleteButton: "Delete",
      voiceRecordAgainButton: "Record again",
      voiceUnsupported:
        "Voice recording is not supported in this browser. Please use the text description field instead.",
      voicePermissionDenied:
        "Microphone permission was denied. You can allow microphone access in your browser settings or type a text description in Step 1.",
      voiceTextAlternativeNote:
        "Text description from Step 1 remains available if you prefer not to record audio.",
      locationTitle: "Observation location",
      locationAccuracyNote:
        "Your current device GPS location may differ from where the elephant was sighted. You can edit the village or locality name below.",
      useCurrentLocationButton: "Use my current location",
      locatingLabel: "Getting current location...",
      retryLocationButton: "Retry GPS",
      gpsCapturedLabel: "Current device coordinates captured",
      accuracyLabel: "Accuracy",
      differsToggleLabel:
        "The sighting happened at a different spot than my current GPS location",
      manualFallbackLabel: "Confirm or adjust observation locality",
      manualCorrectionHint:
        "GPS is optional. If GPS fails or is unavailable, the village or locality name is sufficient.",
    },
    review: {
      sectionTitle: "3. Review and submit",
      sectionSubtitle:
        "Check your observation details before submitting. You can edit any section without losing data.",
      editSection: "Edit",
      observationGroup: "Observation details",
      evidenceGroup: "Attached evidence",
      locationGroup: "Location information",
      noPhotoAttached: "No photograph attached",
      noVoiceAttached: "No voice recording attached",
      noDescription: "No additional description provided",
      gpsAttached: "Device GPS attached",
      gpsNotAttached: "Locality text only (no GPS coordinates attached)",
      submissionNote:
        "Submitting a report logs an observation for verification and does not dispatch immediate emergency services.",
    },
    confirmation: {
      title: "Sighting report submitted",
      demoTitle: "Demonstration report recorded",
      referenceIdLabel: "Report reference ID",
      submissionStatusLabel: "Submission status",
      verificationStatusLabel: "Verification status",
      emergencyDisclaimer:
        "Submitting a sighting report does not guarantee immediate emergency assistance. Prioritise personal safety and move away from wildlife corridors.",
      demoAuthoritiesNote:
        "Demonstration notice: This submission was stored in your local demo session only. No real forest officer or emergency authority has been notified.",
      viewReportsButton: "View my reports",
      returnDashboardButton: "Return to dashboard",
    },
  },
  myReports: {
    pageTitle: "My Reports",
    pageSubtitle: "Track submitted sightings and verification progress.",
    searchPlaceholder: "Search by report ID or locality...",
    allStatusesFilter: "All statuses",
    emptyTitle: "No matching reports",
    emptyDescription:
      "No sighting reports match your current search or filter criteria.",
    loadingText: "Loading your submitted reports...",
    errorTitle: "Unable to load reports",
    retryButton: "Try again",
    reportIdLabel: "Report ID",
    observedAtLabel: "Observed",
    locationLabel: "General location",
    submissionStatusLabel: "Submission",
    verificationStatusLabel: "Verification",
    evidenceLabel: "Attachments",
    photoAttached: "Photo",
    voiceAttached: "Voice note",
    gpsAttached: "GPS",
    noAttachments: "Text only",
    officerNoteLabel: "Verification note",
    submittedDemoTag: "Demo submission",
    submittedApiTag: "Submitted",
  },
  alerts: {
    pageTitle: "Safety Alerts",
    pageSubtitle:
      "Community movement advisories and safe-distance precautions.",
    demoBanner:
      "Demonstration information · Sample alerts are shown for testing. General locality only; exact wildlife coordinates are not published.",
    activeSectionTitle: "Active advisories",
    previousSectionTitle: "Previous advisories",
    noActiveAlerts: "No active demonstration alerts for this view.",
    localityLabel: "General area",
    publishedLabel: "Published",
    guidanceHeading: "Recommended precautions",
    publicPrivacyNote:
      "Exact elephant GPS coordinates and responder positions are withheld from public views for wildlife and community safety.",
    sampleAlertLabel: "Sample alert",
    loadingAlertsText: "Loading safety advisories...",
    errorAlertsTitle: "Unable to load safety alerts",
  },
  guidelines: {
    title: "Safety Guidelines",
    subtitle: "General precautions for communities near forest corridors",
    disclaimer:
      "General awareness guidance only. Always follow official instructions from local forest authorities.",
    items: [
      "Maintain a safe distance from elephants at all times, especially around dusk and night.",
      "Do not approach, chase, shout at, or attempt to drive elephants away on your own.",
      "Do not try to take photographs or videos at close range.",
      "Move calmly to a safe structure or clear area and follow instructions from local forest personnel.",
      "Submit a sighting report only after you have reached a safe location.",
    ],
  },
  labels: {
    herdCount: {
      "1": "1 elephant",
      "2_TO_3": "2–3 elephants",
      "4_TO_6": "4–6 elephants",
      "7_PLUS": "7 or more",
      UNKNOWN: "Unknown",
    },
    direction: {
      NORTH: "North",
      SOUTH: "South",
      EAST: "East",
      WEST: "West",
      STATIONARY: "Stationary / Grazing",
      UNKNOWN: "Unknown",
    },
    reportStatus: {
      SUBMITTED: "Submitted",
      UNDER_REVIEW: "Under review",
      VERIFIED: "Verified",
      UNABLE_TO_VERIFY: "Unable to verify",
      RESOLVED: "Resolved",
    },
    verificationStatus: {
      PENDING_VERIFICATION: "Pending verification",
      UNDER_REVIEW: "Under review",
      VERIFIED: "Verified",
      UNABLE_TO_VERIFY: "Unable to verify",
      RESOLVED: "Resolved",
    },
    alertSeverity: {
      HIGH: "High advisory",
      ADVISORY: "Caution advisory",
      RESOLVED: "All clear (past)",
    },
  },
};

/**
 * Provisional Odia ("or") translation dictionary.
 * Marked as draft requiring native Odia speaker review before operational/emergency deployment.
 */
const OR_CITIZEN_MESSAGES: CitizenMessages = {
  localeNotice:
    "ଓଡ଼ିଆ ଅନୁବାଦ (Draft) — ଏହି ଓଡ଼ିଆ ପାଠ୍ୟ ପ୍ରାଥମିକ ଅଟେ ଏବଂ ଜରୁରୀକାଳୀନ ସୂଚନା ପାଇଁ ମୂଳ ଓଡ଼ିଆ ଭାଷାଭାଷୀଙ୍କ ଦ୍ୱାରା ସମୀକ୍ଷା ଆବଶ୍ୟକ କରେ। (Provisional draft — requires native-speaker review; not certified for emergency communication.)",
  nav: {
    overview: "ମୁଖ୍ୟ ପୃଷ୍ଠା",
    reportSighting: "ସୂଚନା ଦିଅନ୍ତୁ",
    myReports: "ମୋ ରିପୋର୍ଟ",
    safetyAlerts: "ସୁରକ୍ଷା ସୂଚନା",
  },
  dashboard: {
    portalLabel: "ସମୁଦାୟ ସୁରକ୍ଷା ପୋର୍ଟାଲ୍",
    greetingPrefix: "ସ୍ୱାଗତ,",
    greetingDefaultName: "ସମୁଦାୟ ପର୍ଯ୍ୟବେକ୍ଷକ",
    localityUnknown: "ଅଞ୍ଚଳ ଉଲ୍ଲେଖ ନାହିଁ",
    supportingText:
      "ନିରାପଦ ଦୂରତାରୁ ହାତୀ ଦେଖିବା ସୂଚନା ଦିଅନ୍ତୁ ଏବଂ ନିକଟସ୍ଥ ସୁରକ୍ଷା ସୂଚନା ଦେଖନ୍ତୁ।",
    demoBanner:
      "ଡେମୋ ମୋଡ୍ · ନମୁନା ରିପୋର୍ଟ ଏବଂ ନମୁନା ସୂଚନା ଦେଖାଯାଉଛି। କୌଣସି ପ୍ରକୃତ ବନ ଅଧିକାରୀ ସଂଯୁକ୍ତ ନାହାନ୍ତି।",
    primaryCtaTitle: "ହାତୀ ଦେଖିବା ସୂଚନା ଦିଅନ୍ତୁ",
    primaryCtaDescription:
      "ନିରାପଦ ସ୍ଥାନରେ ଥିବା ସମୟରେ ଫଟୋ, ଭଏସ୍ ବିବରଣୀ ଏବଂ ସ୍ଥାନ ସହିତ ସୂଚନା ପଠାନ୍ତୁ।",
    primaryCtaButton: "ସୂଚନା ଦିଅନ୍ତୁ",
    quickActionsTitle: "ତ୍ୱରିତ କାର୍ଯ୍ୟ",
    quickActions: {
      report: "ସୂଚନା ଦିଅନ୍ତୁ",
      myReports: "ମୋ ରିପୋର୍ଟ",
      alerts: "ସୁରକ୍ଷା ସୂଚନା",
      guidelines: "ସୁରକ୍ଷା ନିୟମାବଳୀ",
    },
    summaryTitle: "ବ୍ୟକ୍ତିଗତ ରିପୋର୍ଟ ସାରାଂଶ (ଡେମୋ)",
    summaryCards: {
      totalReports: "ମୋଟ ଦାଖଲ ରିପୋର୍ଟ",
      awaitingVerification: "ଯାଞ୍ଚ ଅପେକ୍ଷାରେ",
      verifiedReports: "ଯାଞ୍ଚ ହୋଇଥିବା ରିପୋର୍ଟ",
      activeAlerts: "ସକ୍ରିୟ ସୁରକ୍ଷା ସୂଚନା",
    },
    recentReportsTitle: "ସାମ୍ପ୍ରତିକ ରିପୋର୍ଟ",
    recentReportsSubtitle: "ଆପଣ ଦାଖଲ କରିଥିବା ହାତୀ ଦେଖିବା ତାଲିକା",
    viewAllReports: "ସବୁ ରିପୋର୍ଟ ଦେଖନ୍ତୁ",
    noReportsYet: "ଆପଣ ଏପର୍ଯ୍ୟନ୍ତ କୌଣସି ରିପୋର୍ଟ ଦାଖଲ କରିନାହାନ୍ତି।",
    nearbyAlertsTitle: "ନିକଟସ୍ଥ ସୁରକ୍ଷା ସୂଚନା",
    nearbyAlertsSubtitle: "ନମୁନା ସମୁଦାୟ ସୂଚନା (ସାଧାରଣ ଅଞ୍ଚଳ)",
    alertAbsenceDisclaimer:
      "କୌଣସି ସୂଚନା ନଥିଲେ ମଧ୍ୟ ବନ୍ୟପ୍ରାଣୀ ନଥିବା ନିଶ୍ଚିତ ନୁହେଁ। ଜଙ୍ଗଲ ଧାରରେ ସର୍ବଦା ସତର୍କ ରୁହନ୍ତୁ।",
    viewAllAlerts: "ସବୁ ସୁରକ୍ଷା ସୂଚନା",
    viewDetails: "ବିବରଣୀ ଦେଖନ୍ତୁ",
    closeDetails: "ବନ୍ଦ କରନ୍ତୁ",
  },
  reportForm: {
    pageTitle: "ହାତୀ ଦେଖିବା ସୂଚନା ଦିଅନ୍ତୁ",
    pageSubtitle:
      "ନିରାପଦ ଭାବରେ ଯାହା ଦେଖିଛନ୍ତି ତାହା ଲେଖନ୍ତୁ। ଅଜଣା ତଥ୍ୟକୁ 'ଅଜଣା' ରଖିପାରିବେ।",
    demoNotice:
      "ଡେମୋ ମୋଡ୍: ଦାଖଲ କଲେ ଏହା କେବଳ ଆପଣଙ୍କ ଡେମୋ ତାଲିକାରେ ଯୋଡ଼ାଯିବ। କୌଣସି ପ୍ରକୃତ ଅଧିକାରୀଙ୍କୁ ସୂଚନା ଦିଆଯିବ ନାହିଁ।",
    steps: {
      details: "ଦର୍ଶନ ବିବରଣୀ",
      evidenceLocation: "ପ୍ରମାଣ ଓ ସ୍ଥାନ",
      reviewSubmit: "ସମୀକ୍ଷା ଓ ଦାଖଲ",
    },
    stepPrefix: "ପର୍ଯ୍ୟାୟ",
    backButton: "ପଛକୁ",
    nextButton: "ଆଗକୁ ବଢ଼ନ୍ତୁ",
    submitButton: "ରିପୋର୍ଟ ଦାଖଲ କରନ୍ତୁ",
    submittingButton: "ଦାଖଲ ହେଉଛି...",
    details: {
      sectionTitle: "୧. ଦେଖିବା ବିବରଣୀ",
      observedAtLabel: "ଦେଖିବାର ତାରିଖ ଓ ସମୟ",
      observedAtHint: "ବର୍ତ୍ତମାନର ସମୟ ସ୍ୱୟଂଚାଳିତ ଅଟେ; ଆବଶ୍ୟକ ହେଲେ ବଦଳାନ୍ତୁ।",
      countLabel: "ଦେଖାଯାଇଥିବା ହାତୀ ସଂଖ୍ୟା",
      localityLabel: "ଆନୁମାନିକ ସ୍ଥାନ କିମ୍ବା ଗାଁର ନାମ",
      localityPlaceholder: "ଉଦାହରଣ: କପିଳାସ ଜଙ୍ଗଲ ରାସ୍ତା ନିକଟରେ",
      districtLabel: "ଜିଲ୍ଲା କିମ୍ବା ବ୍ଲକ୍ (ଇଚ୍ଛାଧୀନ)",
      districtPlaceholder: "ଉଦାହରଣ: ଢେଙ୍କାନାଳ",
      directionLabel: "ଗତିର ଦିଗ (ଯଦି ନିରାପଦରେ ଦେଖାଯାଇଥାଏ)",
      descriptionLabel: "ପରିସ୍ଥିତିର ବିବରଣୀ (ଇଚ୍ଛାଧୀନ)",
      descriptionPlaceholder:
        "କଣ ଦେଖିଲେ, ନିକଟସ୍ଥ ରାସ୍ତା, ଫସଲ କିମ୍ବା ଗାଁ ସୀମା ବିଷୟରେ ସଂକ୍ଷେପରେ ଲେଖନ୍ତୁ।",
    },
    evidence: {
      sectionTitle: "୨. ପ୍ରମାଣ ଏବଂ ସ୍ଥାନ",
      photoTitle: "ଫଟୋ ପ୍ରମାଣ (ଇଚ୍ଛାଧୀନ)",
      photoSafetyBanner:
        "କେବଳ ନିରାପଦ ଦୂରତାରୁ ନିଆଯାଇଥିବା ଫଟୋ ଅପଲୋଡ୍ କରନ୍ତୁ। ହାତୀ ପାଖକୁ ଯାଆନ୍ତୁ ନାହିଁ କିମ୍ବା ପିଛା କରନ୍ତୁ ନାହିଁ।",
      photoDropPrompt: "ଏଠାରେ ଫଟୋ ଛାଡ଼ନ୍ତୁ କିମ୍ବା ଫାଇଲ୍ ବାଛନ୍ତୁ",
      photoSelectButton: "ଫଟୋ ବାଛନ୍ତୁ",
      photoCameraButton: "ଫଟୋ ଉଠାନ୍ତୁ",
      photoConstraints: "JPG, PNG, କିମ୍ବା WebP (ସର୍ବାଧିକ 5 MB)।",
      photoReplaceButton: "ଫଟୋ ବଦଳାନ୍ତୁ",
      photoRemoveButton: "ଫଟୋ ହଟାନ୍ତୁ",
      voiceTitle: "ଭଏସ୍ ବିବରଣୀ (ଇଚ୍ଛାଧୀନ)",
      voiceSubtitle:
        "ଟାଇପ୍ କରିବା ଅସୁବିଧା ହେଲେ ଓଡ଼ିଆ କିମ୍ବା ଇଂରାଜୀରେ ଅଡିଓ ରେକର୍ଡ କିମ୍ବା ଫାଇଲ୍ ଅପଲୋଡ୍ କରନ୍ତୁ। ଦାଖଲ ପରେ AI ଏହାକୁ ସ୍ୱୟଂଚାଳିତ ଭାବେ ଲେଖା ଓ ସାରାଂଶରେ ରୂପାନ୍ତର କରେ।",
      voiceStartButton: "ରେକର୍ଡିଂ ଆରମ୍ଭ କରନ୍ତୁ",
      voiceStopButton: "ରେକର୍ଡିଂ ବନ୍ଦ କରନ୍ତୁ",
      voiceDeleteButton: "ହଟାନ୍ତୁ",
      voiceRecordAgainButton: "ପୁଣି ରେକର୍ଡ କରନ୍ତୁ",
      voiceUnsupported:
        "ଏହି ବ୍ରାଉଜରରେ ଭଏସ୍ ରେକର୍ଡିଂ ସମର୍ଥିତ ନୁହେଁ। ଦୟାକରି ଲେଖା ବିବରଣୀ ବ୍ୟବହାର କରନ୍ତୁ।",
      voicePermissionDenied:
        "ମାଇକ୍ରୋଫୋନ୍ ଅନୁମତି ମିଳିନାହିଁ। ସେଟିଂରୁ ଅନୁମତି ଦିଅନ୍ତୁ କିମ୍ବା ପର୍ଯ୍ୟାୟ ୧ ରେ ଲେଖନ୍ତୁ।",
      voiceTextAlternativeNote:
        "ଯଦି ଅଡିଓ ରେକର୍ଡ କରିବାକୁ ଚାହୁଁନାହାନ୍ତି, ପର୍ଯ୍ୟାୟ ୧ ର ଲେଖା ବିବରଣୀ ବ୍ୟବହାର କରିପାରିବେ।",
      locationTitle: "ଦେଖିବା ସ୍ଥାନ",
      locationAccuracyNote:
        "ଆପଣଙ୍କ ବର୍ତ୍ତମାନର GPS ସ୍ଥାନ ହାତୀ ଦେଖାଯାଇଥିବା ସ୍ଥାନଠାରୁ ଭିନ୍ନ ହୋଇପାରେ। ନିମ୍ନରେ ଗାଁ ବା ଅଞ୍ଚଳ ନାମ ସଂଶୋଧନ କରିପାରିବେ।",
      useCurrentLocationButton: "ମୋ ବର୍ତ୍ତମାନର ସ୍ଥାନ ବ୍ୟବହାର କରନ୍ତୁ",
      locatingLabel: "ସ୍ଥାନ ଖୋଜାଯାଉଛି...",
      retryLocationButton: "ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ",
      gpsCapturedLabel: "ବର୍ତ୍ତମାନର ଡିଭାଇସ୍ GPS ସଂଗୃହୀତ ହୋଇଛି",
      accuracyLabel: "ସଠିକତା",
      differsToggleLabel:
        "ହାତୀ ଦେଖାଯାଇଥିବା ସ୍ଥାନ ମୋ ବର୍ତ୍ତମାନର GPS ସ୍ଥାନଠାରୁ ଅଲଗା",
      manualFallbackLabel: "ସ୍ଥାନର ନାମ ନିଶ୍ଚିତ କିମ୍ବା ସଂଶୋଧନ କରନ୍ତୁ",
      manualCorrectionHint:
        "GPS ବାଧ୍ୟତାମୂଳକ ନୁହେଁ। ଗାଁ କିମ୍ବା ଅଞ୍ଚଳର ନାମ ଯଥେଷ୍ଟ ଅଟେ।",
    },
    review: {
      sectionTitle: "୩. ସମୀକ୍ଷା ଏବଂ ଦାଖଲ",
      sectionSubtitle:
        "ଦାଖଲ କରିବା ପୂର୍ବରୁ ବିବରଣୀ ଯାଞ୍ଚ କରନ୍ତୁ। କୌଣସି ଅଂଶ ବଦଳାଇପାରିବେ।",
      editSection: "ସଂଶୋଧନ",
      observationGroup: "ଦେଖିବା ବିବରଣୀ",
      evidenceGroup: "ସଂଲଗ୍ନ ପ୍ରମାଣ",
      locationGroup: "ସ୍ଥାନ ସୂଚନା",
      noPhotoAttached: "କୌଣସି ଫଟୋ ସଂଲଗ୍ନ ନାହିଁ",
      noVoiceAttached: "କୌଣସି ଭଏସ୍ ରେକର୍ଡିଂ ସଂଲଗ୍ନ ନାହିଁ",
      noDescription: "କୌଣସି ଅତିରିକ୍ତ ବିବରଣୀ ନାହିଁ",
      gpsAttached: "ଡିଭାଇସ୍ GPS ସଂଲଗ୍ନ ଅଛି",
      gpsNotAttached: "କେବଳ ସ୍ଥାନର ନାମ (GPS ନାହିଁ)",
      submissionNote:
        "ରିପୋର୍ଟ ଦାଖଲ କରିବା ଦ୍ୱାରା ତୁରନ୍ତ ଜରୁରୀକାଳୀନ ସହାୟତା ମିଳିବାର ଗ୍ୟାରେଣ୍ଟି ନଥାଏ।",
    },
    confirmation: {
      title: "ରିପୋର୍ଟ ଦାଖଲ ହୋଇଛି",
      demoTitle: "ଡେମୋ ରିପୋର୍ଟ ସଂରକ୍ଷିତ ହୋଇଛି",
      referenceIdLabel: "ରିପୋର୍ଟ ସନ୍ଦର୍ଭ ନମ୍ବର",
      submissionStatusLabel: "ଦାଖଲ ସ୍ଥିତି",
      verificationStatusLabel: "ଯାଞ୍ଚ ସ୍ଥିତି",
      emergencyDisclaimer:
        "ରିପୋର୍ଟ ଦାଖଲ କରିବା ଦ୍ୱାରା ତୁରନ୍ତ ଜରୁରୀକାଳୀନ ସହାୟତା ନିଶ୍ଚିତ ନୁହେଁ। ନିଜ ସୁରକ୍ଷାକୁ ପ୍ରାଧାନ୍ୟ ଦିଅନ୍ତୁ।",
      demoAuthoritiesNote:
        "ଡେମୋ ସୂଚନା: ଏହା କେବଳ ଆପଣଙ୍କ ସ୍ଥାନୀୟ ଡେମୋ ସେସନରେ ରଖାଯାଇଛି। କୌଣସି ପ୍ରକୃତ ବନ ଅଧିକାରୀଙ୍କୁ ସୂଚନା ଦିଆଯାଇନାହିଁ।",
      viewReportsButton: "ମୋ ରିପୋର୍ଟ ଦେଖନ୍ତୁ",
      returnDashboardButton: "ମୁଖ୍ୟ ପୃଷ୍ଠାକୁ ଫେରନ୍ତୁ",
    },
  },
  myReports: {
    pageTitle: "ମୋ ରିପୋର୍ଟ",
    pageSubtitle: "ଦାଖଲ ହୋଇଥିବା ସୂଚନା ଏବଂ ଯାଞ୍ଚ ସ୍ଥିତି ଦେଖନ୍ତୁ।",
    searchPlaceholder: "ରିପୋର୍ଟ ID କିମ୍ବା ଅଞ୍ଚଳ ଖୋଜନ୍ତୁ...",
    allStatusesFilter: "ସବୁ ସ୍ଥିତି",
    emptyTitle: "କୌଣସି ରିପୋର୍ଟ ମିଳିଲା ନାହିଁ",
    emptyDescription: "ଆପଣଙ୍କ ଖୋଜା ସହିତ ମେଳ ଖାଉଥିବା କୌଣସି ରିପୋର୍ଟ ନାହିଁ।",
    loadingText: "ଆପଣଙ୍କ ରିପୋର୍ଟ ଲୋଡ୍ ହେଉଛି...",
    errorTitle: "ରିପୋର୍ଟ ଲୋଡ୍ ହୋଇପାରିଲା ନାହିଁ",
    retryButton: "ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ",
    reportIdLabel: "ରିପୋର୍ଟ ID",
    observedAtLabel: "ଦେଖିବା ସମୟ",
    locationLabel: "ସାଧାରଣ ସ୍ଥାନ",
    submissionStatusLabel: "ଦାଖଲ",
    verificationStatusLabel: "ଯାଞ୍ଚ",
    evidenceLabel: "ସଂଲଗ୍ନ",
    photoAttached: "ଫଟୋ",
    voiceAttached: "ଭଏସ୍",
    gpsAttached: "GPS",
    noAttachments: "କେବଳ ଲେଖା",
    officerNoteLabel: "ଯାଞ୍ଚ ଟିପ୍ପଣୀ",
    submittedDemoTag: "ଡେମୋ ଦାଖଲ",
    submittedApiTag: "ଦାଖଲ",
  },
  alerts: {
    pageTitle: "ସୁରକ୍ଷା ସୂଚନା",
    pageSubtitle: "ସମୁଦାୟ ସତର୍କତା ଏବଂ ନିରାପଦ ଦୂରତା ପରାମର୍ଶ।",
    demoBanner:
      "ଡେମୋ ସୂଚନା · ପରୀକ୍ଷଣ ପାଇଁ ନମୁନା ସୂଚନା ଦେଖାଯାଉଛି। କେବଳ ସାଧାରଣ ଅଞ୍ଚଳ; ସଠିକ୍ ସ୍ଥାନ ପ୍ରକାଶିତ ନୁହେଁ।",
    activeSectionTitle: "ସକ୍ରିୟ ସୂଚନା",
    previousSectionTitle: "ପୂର୍ବ ସୂଚନା",
    noActiveAlerts: "ଏହି ଦୃଶ୍ୟରେ କୌଣସି ସକ୍ରିୟ ଡେମୋ ସୂଚନା ନାହିଁ।",
    localityLabel: "ସାଧାରଣ ଅଞ୍ଚଳ",
    publishedLabel: "ପ୍ରକାଶିତ",
    guidanceHeading: "ସୁପାରିଶ କରାଯାଇଥିବା ସତର୍କତା",
    publicPrivacyNote:
      "ବନ୍ୟପ୍ରାଣୀ ଓ ଜନସୁରକ୍ଷା ପାଇଁ ସଠିକ୍ GPS ସ୍ଥାନ ସାର୍ବଜନୀନ କରାଯାଏ ନାହିଁ।",
    sampleAlertLabel: "ନମୁନା ସୂଚନା",
    loadingAlertsText: "ସୁରକ୍ଷା ସୂଚନା ଲୋଡ୍ ହେଉଛି...",
    errorAlertsTitle: "ସୁରକ୍ଷା ସୂଚନା ଲୋଡ୍ ହୋଇପାରିଲା ନାହିଁ",
  },
  guidelines: {
    title: "ସୁରକ୍ଷା ନିୟମାବଳୀ",
    subtitle: "ଜଙ୍ଗଲ ଅଞ୍ଚଳ ନିକଟରେ ରହୁଥିବା ସମୁଦାୟଙ୍କ ପାଇଁ ସାଧାରଣ ସତର୍କତା",
    disclaimer:
      "ଏହା କେବଳ ସାଧାରଣ ସଚେତନତା। ସର୍ବଦା ସ୍ଥାନୀୟ ବନ ବିଭାଗର ନିର୍ଦ୍ଦେଶ ପାଳନ କରନ୍ତୁ।",
    items: [
      "ବିଶେଷ କରି ସନ୍ଧ୍ୟା ଓ ରାତି ସମୟରେ ହାତୀଠାରୁ ନିରାପଦ ଦୂରତା ବଜାୟ ରଖନ୍ତୁ।",
      "ନିଜେ ହାତୀ ପାଖକୁ ଯାଆନ୍ତୁ ନାହିଁ, ଗୋଡ଼ାନ୍ତୁ ନାହିଁ କିମ୍ବା ଉତ୍ତେଜିତ କରନ୍ତୁ ନାହିଁ।",
      "ନିକଟରୁ ଫଟୋ କିମ୍ବା ଭିଡିଓ ଉଠାଇବାକୁ ଚେଷ୍ଟା କରନ୍ତୁ ନାହିଁ।",
      "ଶାନ୍ତ ଭାବରେ ନିରାପଦ ସ୍ଥାନକୁ ଯାଆନ୍ତୁ ଏବଂ ସ୍ଥାନୀୟ ବନ କର୍ମଚାରୀଙ୍କ ନିର୍ଦ୍ଦେଶ ମାନନ୍ତୁ।",
      "କେବଳ ନିରାପଦ ସ୍ଥାନରେ ପହଞ୍ଚିବା ପରେ ହିଁ ରିପୋର୍ଟ ଦାଖଲ କରନ୍ତୁ।",
    ],
  },
  labels: {
    herdCount: {
      "1": "୧ଟି ହାତୀ",
      "2_TO_3": "୨–୩ଟି ହାତୀ",
      "4_TO_6": "୪–୬ଟି ହାତୀ",
      "7_PLUS": "୭ କିମ୍ବା ଅଧିକ",
      UNKNOWN: "ଅଜଣା",
    },
    direction: {
      NORTH: "ଉତ୍ତର",
      SOUTH: "ଦକ୍ଷିଣ",
      EAST: "ପୂର୍ବ",
      WEST: "ପଶ୍ଚିମ",
      STATIONARY: "ସ୍ଥିର / ଚରୁଛି",
      UNKNOWN: "ଅଜଣା",
    },
    reportStatus: {
      SUBMITTED: "ଦାଖଲ ହୋଇଛି",
      UNDER_REVIEW: "ସମୀକ୍ଷାଧୀନ",
      VERIFIED: "ଯାଞ୍ଚ ହୋଇଛି",
      UNABLE_TO_VERIFY: "ଯାଞ୍ଚ ସମ୍ଭବ ନୁହେଁ",
      RESOLVED: "ସମାଧାନ ହୋଇଛି",
    },
    verificationStatus: {
      PENDING_VERIFICATION: "ଯାଞ୍ଚ ଅପେକ୍ଷାରେ",
      UNDER_REVIEW: "ସମୀକ୍ଷାଧୀନ",
      VERIFIED: "ଯାଞ୍ଚ ହୋଇଛି",
      UNABLE_TO_VERIFY: "ଯାଞ୍ଚ ସମ୍ଭବ ନୁହେଁ",
      RESOLVED: "ସମାଧାନ ହୋଇଛି",
    },
    alertSeverity: {
      HIGH: "ଉଚ୍ଚ ସତର୍କତା",
      ADVISORY: "ସତର୍କତା ପରାମର୍ଶ",
      RESOLVED: "ସ୍ଥିତି ସାମାନ୍ୟ (ପୂର୍ବ)",
    },
  },
};

const CITIZEN_MESSAGES_BY_LOCALE: Record<SupportedLocale, CitizenMessages> = {
  en: EN_CITIZEN_MESSAGES,
  or: OR_CITIZEN_MESSAGES,
};

export function getCitizenMessages(locale: SupportedLocale): CitizenMessages {
  return CITIZEN_MESSAGES_BY_LOCALE[locale];
}
