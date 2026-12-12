import type { SafetyAlert, SightingReport } from "@/types";

/**
 * Fictional development-only demo citizen reports.
 * Scoped by reporterUserId so demo citizens only view their own demo reports.
 * Never persisted with sensitive GPS coordinates or raw media files.
 */
export const DEMO_CITIZEN_REPORTS: readonly SightingReport[] = [
  {
    id: "DEMO-RPT-1038",
    reporterUserId: "demo-citizen-01",
    observedAtIso: "2026-12-12T06:25:00+05:30",
    submittedAtIso: "2026-12-12T06:34:00+05:30",
    elephantCount: "2_TO_3",
    localityName: "Kapilas Fringe Road, Sadar Block",
    districtOrBlock: "Dhenkanal",
    hasGpsCoordinates: true,
    gpsAccuracyMeters: 28,
    movementDirection: "EAST",
    description:
      "Observed two adult elephants moving along the forest edge away from farmland.",
    hasPhotoEvidence: true,
    hasVoiceEvidence: false,
    submissionStatus: "DEMO_SUBMITTED",
    verificationStatus: "VERIFIED",
    reportStatus: "VERIFIED",
    officerNote: "Sample note: Verified with nearby patrol log.",
    isDemo: true,
  },
  {
    id: "DEMO-RPT-1034",
    reporterUserId: "demo-citizen-01",
    observedAtIso: "2026-12-11T19:15:00+05:30",
    submittedAtIso: "2026-12-11T19:22:00+05:30",
    elephantCount: "UNKNOWN",
    localityName: "Mahulia Tank Embankment",
    districtOrBlock: "Dhenkanal",
    hasGpsCoordinates: false,
    movementDirection: "UNKNOWN",
    description:
      "Fresh footprints and broken branches noticed near the outer canal path after dusk.",
    hasPhotoEvidence: false,
    hasVoiceEvidence: true,
    voiceDurationSeconds: 18,
    submissionStatus: "DEMO_SUBMITTED",
    verificationStatus: "UNDER_REVIEW",
    reportStatus: "UNDER_REVIEW",
    isDemo: true,
  },
  {
    id: "DEMO-RPT-1021",
    reporterUserId: "demo-citizen-01",
    observedAtIso: "2026-12-09T05:50:00+05:30",
    submittedAtIso: "2026-12-09T06:05:00+05:30",
    elephantCount: "1",
    localityName: "Gondia Buffer Crossing",
    districtOrBlock: "Dhenkanal",
    hasGpsCoordinates: true,
    gpsAccuracyMeters: 45,
    movementDirection: "NORTH",
    description: "Lone elephant crossed back toward the reserve hill line.",
    hasPhotoEvidence: false,
    hasVoiceEvidence: false,
    submissionStatus: "DEMO_SUBMITTED",
    verificationStatus: "RESOLVED",
    reportStatus: "RESOLVED",
    officerNote: "Sample note: Herd returned into reserve boundary.",
    isDemo: true,
  },
];

/**
 * Fictional demonstration safety alerts.
 * Contains general affected locality only — never precise elephant GPS or responder locations,
 * and never invents emergency contact numbers.
 */
export const DEMO_SAFETY_ALERTS: readonly SafetyAlert[] = [
  {
    id: "DEMO-ALT-204",
    severity: "HIGH",
    affectedLocality: "East Basin & Kapilas Buffer Fringe",
    publishedAtLabel: "Today, 07:10",
    publishedAtIso: "2026-12-12T07:10:00+05:30",
    title: "Evening movement advisory near outer paddy perimeter",
    summary:
      "Sample advisory: Elephant movement reported near the eastern forest edge. Avoid isolated paths along the reserve boundary after sunset.",
    guidanceSteps: [
      "Avoid walking along unfenced agricultural edges after dusk.",
      "Keep exterior household lighting on where safe.",
      "Do not gather near sightings or attempt to drive animals away.",
    ],
    isActive: true,
    isDemo: true,
  },
  {
    id: "DEMO-ALT-201",
    severity: "ADVISORY",
    affectedLocality: "North Corridor & Mahulia Canal Stretch",
    publishedAtLabel: "Yesterday, 18:45",
    publishedAtIso: "2026-12-11T18:45:00+05:30",
    title: "Routine dusk caution along seasonal crossing zone",
    summary:
      "Sample advisory: Seasonal elephant crossing corridor active during evening hours. Exercise caution on rural connecting roads.",
    guidanceSteps: [
      "Travel in daylight where possible and keep a safe distance if movement is seen.",
      "Follow instructions issued by local forest authorities.",
    ],
    isActive: true,
    isDemo: true,
  },
  {
    id: "DEMO-ALT-195",
    severity: "RESOLVED",
    affectedLocality: "Gondia Outer Settlement Road",
    publishedAtLabel: "2 days ago",
    publishedAtIso: "2026-12-10T09:15:00+05:30",
    title: "Previous movement advisory closed",
    summary:
      "Sample advisory: Earlier movement moved back toward the reserve interior. Standard forest-edge caution continues to apply.",
    guidanceSteps: [
      "Continue standard evening vigilance near forest boundary roads.",
    ],
    isActive: false,
    isDemo: true,
  },
];
