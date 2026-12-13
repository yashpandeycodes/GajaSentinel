export const API_ENDPOINTS = {
  auth: {
    login: "/api/v1/auth/login",
    demoLogin: "/api/v1/auth/demo-login",
    register: "/api/v1/auth/register",
    me: "/api/v1/auth/me",
    logout: "/api/v1/auth/logout",
    verifyRole: "/api/v1/auth/verify-role",
    socketToken: "/api/v1/auth/socket-token",
  },
  reports: {
    list: "/api/v1/reports",
    create: "/api/v1/reports",
    byId: (reportId: string) => `/api/v1/reports/${reportId}`,
    verify: (reportId: string) => `/api/v1/reports/${reportId}/verify`,
  },
  alerts: {
    list: "/api/v1/alerts",
    acknowledge: "/api/v1/alerts/acknowledge",
  },
  incidents: {
    list: "/api/v1/incidents",
    stats: "/api/v1/incidents/stats",
    byId: (incidentId: string) => `/api/v1/incidents/${incidentId}`,
    status: (incidentId: string) => `/api/v1/incidents/${incidentId}/status`,
    risk: (incidentId: string) => `/api/v1/incidents/${incidentId}/risk`,
    verify: (incidentId: string) => `/api/v1/incidents/${incidentId}/verify`,
  },
  assignments: {
    list: "/api/v1/assignments",
    create: "/api/v1/assignments",
    byId: (assignmentId: string) => `/api/v1/assignments/${assignmentId}`,
    status: (assignmentId: string) =>
      `/api/v1/assignments/${assignmentId}/status`,
    observations: (assignmentId: string) =>
      `/api/v1/assignments/${assignmentId}/observations`,
  },
  responders: {
    list: "/api/v1/responders",
    me: "/api/v1/responders/me",
    meStatus: "/api/v1/responders/me/status",
    telemetry: "/api/v1/responders/telemetry",
  },
  commander: {
    evaluate: "/api/commander/evaluate",
    recommendations: "/api/commander/recommendations",
  },
  ai: {
    health: "/api/v1/ai/health",
    audit: "/api/v1/ai/audit",
    briefing: "/api/v1/ai/briefing",
    commander: "/api/v1/ai/commander",
    commanderReplan: "/api/v1/ai/commander/replan",
    commanderDecision: (planId: string) =>
      `/api/v1/ai/commander/${planId}/decision`,
    incidentSummary: (incidentId: string) =>
      `/api/v1/ai/incidents/${incidentId}/summary`,
    duplicates: "/api/v1/ai/duplicates",
    correlations: "/api/v1/ai/correlations",
    sightingImage: "/api/v1/ai/sightings/image",
    sightingVoice: "/api/v1/ai/sightings/voice",
    sightingVideo: "/api/v1/ai/sightings/video",
  },
  geo: {
    snapshot: "/api/v1/geo/snapshot",
    reverse: "/api/v1/geo/reverse",
  },
  admin: {
    users: "/api/v1/admin/users",
    overview: "/api/v1/admin/overview",
    areas: "/api/v1/admin/areas",
    settings: "/api/v1/admin/settings",
  },
  intelligence: {
    corridors: "/api/v1/intelligence/corridors",
  },
  zones: {
    list: "/api/v1/zones",
  },
} as const;
