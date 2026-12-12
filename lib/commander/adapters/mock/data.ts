import type {
  AuthorizedTeamLocation,
  IncidentRecord,
  IncidentTimelineEntry,
  PatrolTeamRecord,
  RouteObstructionRecord,
  RouteRecord,
  SightingRecord,
  VillageRecord,
} from "../../types";

/**
 * Clearly fictional in-memory mock dataset for Milestone 2 testing and development.
 * These records do not represent real incidents, live wildlife positions, or live patrol GPS.
 */

export const MOCK_INCIDENTS: readonly IncidentRecord[] = [
  {
    incidentId: "inc-001",
    title: "Herd movement near Salbari agricultural boundary (FICTIONAL)",
    description:
      "Officer-verified report of a 7-elephant herd moving toward cultivated paddy fields along the northern forest edge.",
    verificationStatus: "OFFICER_VERIFIED",
    priority: "CRITICAL",
    location: { lat: 21.842, lng: 86.318 },
    reportedAt: "2026-12-12T06:15:00+05:30",
    updatedAt: "2026-12-12T06:40:00+05:30",
    verifiedByOfficerId: "off-dfo-01",
    verifiedAt: "2026-12-12T06:32:00+05:30",
  },
  {
    incidentId: "inc-002",
    title: "Unverified crop-raiding call near Jamuna fringe (FICTIONAL)",
    description:
      "Citizen hotline report of two elephants near village boundary fencing. Awaiting field officer verification.",
    verificationStatus: "UNVERIFIED_REPORT",
    priority: "HIGH",
    location: { lat: 21.805, lng: 86.295 },
    reportedAt: "2026-12-12T07:05:00+05:30",
    updatedAt: "2026-12-12T07:05:00+05:30",
  },
  {
    incidentId: "inc-003",
    title: "Corridor crossing near East Range watchtower (FICTIONAL)",
    description:
      "Verified solitary bull elephant crossing seasonal stream corridor; currently moving away from settlements.",
    verificationStatus: "OFFICER_VERIFIED",
    priority: "MEDIUM",
    location: { lat: 21.889, lng: 86.365 },
    reportedAt: "2026-12-12T05:20:00+05:30",
    updatedAt: "2026-12-12T06:10:00+05:30",
    verifiedByOfficerId: "off-ro-03",
    verifiedAt: "2026-12-12T05:45:00+05:30",
  },
  {
    incidentId: "inc-004",
    title: "Resolved highway shoulder crossing (FICTIONAL)",
    description:
      "Earlier herd crossing safely guided back into core reserve.",
    verificationStatus: "RESOLVED",
    priority: "LOW",
    location: { lat: 21.77, lng: 86.25 },
    reportedAt: "2026-12-11T21:10:00+05:30",
    updatedAt: "2026-12-11T23:30:00+05:30",
    verifiedByOfficerId: "off-ro-02",
    verifiedAt: "2026-12-11T21:25:00+05:30",
  },
];

export const MOCK_SIGHTINGS: readonly SightingRecord[] = [
  {
    sightingId: "sight-101",
    incidentId: "inc-001",
    location: { lat: 21.842, lng: 86.318 },
    herdSizeEstimate: 7,
    behaviorNotes: "Foraging slowly along boundary trench; two calves present.",
    observedAt: "2026-12-12T06:28:00+05:30",
    verifiedByOfficer: true,
    verifiedByOfficerId: "off-dfo-01",
    sourceType: "PATROL_OBSERVATION",
  },
  {
    sightingId: "sight-102",
    incidentId: "inc-001",
    location: { lat: 21.846, lng: 86.324 },
    herdSizeEstimate: 6,
    behaviorNotes: "Acoustic/tripwire sensor alert on northern buffer path.",
    observedAt: "2026-12-12T06:12:00+05:30",
    verifiedByOfficer: false,
    sourceType: "SENSOR_TRIGGER",
  },
  {
    sightingId: "sight-103",
    incidentId: "inc-002",
    location: { lat: 21.805, lng: 86.295 },
    herdSizeEstimate: 2,
    behaviorNotes: "Reported by resident near southern banana grove.",
    observedAt: "2026-12-12T07:02:00+05:30",
    verifiedByOfficer: false,
    sourceType: "CITIZEN_REPORT",
  },
  {
    sightingId: "sight-104",
    incidentId: "inc-003",
    location: { lat: 21.889, lng: 86.365 },
    herdSizeEstimate: 1,
    behaviorNotes: "Calm bull moving northeast toward reserve core.",
    observedAt: "2026-12-12T05:40:00+05:30",
    verifiedByOfficer: true,
    verifiedByOfficerId: "off-ro-03",
    sourceType: "PATROL_OBSERVATION",
  },
];

export const MOCK_VILLAGES: readonly VillageRecord[] = [
  {
    villageId: "vil-001",
    name: "Salbari Hamlet (Fictional)",
    location: { lat: 21.852, lng: 86.329 },
    estimatedPopulation: 1150,
    vulnerabilityNotes:
      "Adjacent to unfenced paddy fields; primary school on southern edge.",
  },
  {
    villageId: "vil-002",
    name: "Kendua Settlement (Fictional)",
    location: { lat: 21.825, lng: 86.348 },
    estimatedPopulation: 620,
    vulnerabilityNotes: "Located along secondary elephant movement corridor.",
  },
  {
    villageId: "vil-003",
    name: "Jamuna Fringe (Fictional)",
    location: { lat: 21.795, lng: 86.288 },
    estimatedPopulation: 840,
    vulnerabilityNotes: "Solar fencing partially damaged along eastern boundary.",
  },
  {
    villageId: "vil-004",
    name: "Pipili Ridge (Fictional)",
    location: { lat: 21.92, lng: 86.41 },
    estimatedPopulation: 410,
    vulnerabilityNotes: "Elevated ridge; low direct corridor overlap.",
  },
];

export const MOCK_PATROL_TEAMS: readonly PatrolTeamRecord[] = [
  {
    teamId: "team-alpha",
    callSign: "Gaja-Alpha-1",
    status: "AVAILABLE",
    memberCount: 5,
    capabilities: ["CROWD_MANAGEMENT", "HERD_GUIDANCE", "NIGHT_THERMAL"],
  },
  {
    teamId: "team-bravo",
    callSign: "Gaja-Bravo-2",
    status: "AVAILABLE",
    memberCount: 4,
    capabilities: ["RAPID_RESPONSE", "MEDICAL_SUPPORT", "DRONE_RECON"],
  },
  {
    teamId: "team-charlie",
    callSign: "Gaja-Charlie-3",
    status: "EN_ROUTE",
    memberCount: 4,
    capabilities: ["HERD_GUIDANCE", "SOLAR_FENCE_REPAIR"],
    assignedIncidentId: "inc-003",
  },
  {
    teamId: "team-delta",
    callSign: "Gaja-Delta-4",
    status: "OFF_DUTY",
    memberCount: 3,
    capabilities: ["COMMUNITY_LIAISON"],
  },
];

export const MOCK_AUTHORIZED_TEAM_LOCATIONS: readonly AuthorizedTeamLocation[] =
  [
    {
      teamId: "team-alpha",
      location: { lat: 21.828, lng: 86.302 },
      recordedAt: "2026-12-12T07:00:00+05:30",
      headingDegrees: 45,
      authorizedForCommanderRead: true,
    },
    {
      teamId: "team-bravo",
      location: { lat: 21.868, lng: 86.34 },
      recordedAt: "2026-12-12T06:58:00+05:30",
      headingDegrees: 210,
      authorizedForCommanderRead: true,
    },
    {
      teamId: "team-charlie",
      location: { lat: 21.875, lng: 86.355 },
      recordedAt: "2026-12-12T07:04:00+05:30",
      headingDegrees: 30,
      authorizedForCommanderRead: true,
    },
    // team-delta is OFF_DUTY and intentionally has no authorized location exposed.
  ];

export const MOCK_OBSTRUCTIONS: readonly RouteObstructionRecord[] = [
  {
    obstructionId: "obs-001",
    routeId: "route-river-bridge",
    reason: "Fallen sal tree blocking single-lane timber bridge",
    severity: "IMPASSABLE",
    reportedAt: "2026-12-12T06:20:00+05:30",
    location: { lat: 21.835, lng: 86.31 },
  },
  {
    obstructionId: "obs-002",
    routeId: "route-forest-track",
    reason: "Heavy mud from overnight rain; 4x4 vehicles only",
    severity: "MINOR",
    reportedAt: "2026-12-12T05:50:00+05:30",
    location: { lat: 21.855, lng: 86.332 },
  },
];

export const MOCK_ROUTES: readonly RouteRecord[] = [
  {
    routeId: "route-north-corridor",
    name: "Northern Range Perimeter Road (Fictional)",
    origin: { lat: 21.828, lng: 86.302 },
    destination: { lat: 21.842, lng: 86.318 },
    estimatedTravelMinutes: 14,
    distanceKm: 5.2,
    passability: "CLEAR",
    obstructions: [],
  },
  {
    routeId: "route-river-bridge",
    name: "Khadkai Timber Bridge Shortcut (Fictional)",
    origin: { lat: 21.828, lng: 86.302 },
    destination: { lat: 21.842, lng: 86.318 },
    estimatedTravelMinutes: 9,
    distanceKm: 3.1,
    passability: "OBSTRUCTED",
    obstructions: [MOCK_OBSTRUCTIONS[0]],
  },
  {
    routeId: "route-forest-track",
    name: "East Range Firebreak Track (Fictional)",
    origin: { lat: 21.868, lng: 86.34 },
    destination: { lat: 21.842, lng: 86.318 },
    estimatedTravelMinutes: 18,
    distanceKm: 4.4,
    passability: "RESTRICTED",
    obstructions: [MOCK_OBSTRUCTIONS[1]],
  },
];

export const MOCK_TIMELINES: readonly IncidentTimelineEntry[] = [
  {
    entryId: "tl-001",
    incidentId: "inc-001",
    timestamp: "2026-12-12T06:12:00+05:30",
    category: "SIGHTING",
    summary: "Acoustic/tripwire sensor triggered on northern buffer path.",
  },
  {
    entryId: "tl-002",
    incidentId: "inc-001",
    timestamp: "2026-12-12T06:15:00+05:30",
    category: "REPORT",
    summary: "Incident inc-001 opened from buffer sector alert.",
  },
  {
    entryId: "tl-003",
    incidentId: "inc-001",
    timestamp: "2026-12-12T06:32:00+05:30",
    category: "VERIFICATION",
    summary: "DFO off-dfo-01 verified 7-elephant herd near Salbari boundary.",
    actorId: "off-dfo-01",
  },
  {
    entryId: "tl-004",
    incidentId: "inc-001",
    timestamp: "2026-12-12T06:38:00+05:30",
    category: "ROUTE",
    summary: "Khadkai Timber Bridge reported IMPASSABLE due to fallen tree.",
  },
  {
    entryId: "tl-005",
    incidentId: "inc-002",
    timestamp: "2026-12-12T07:05:00+05:30",
    category: "REPORT",
    summary:
      "Unverified citizen report logged near Jamuna fringe; awaiting officer verification.",
  },
  {
    entryId: "tl-006",
    incidentId: "inc-003",
    timestamp: "2026-12-12T05:45:00+05:30",
    category: "VERIFICATION",
    summary: "Range officer verified solitary bull crossing East Range stream.",
    actorId: "off-ro-03",
  },
];
