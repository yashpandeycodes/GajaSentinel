export const API_ENDPOINTS = {
  incidents: {
    list: "/api/v1/incidents",
    byId: (incidentId: string) => `/api/v1/incidents/${incidentId}`,
    verify: (incidentId: string) => `/api/v1/incidents/${incidentId}/verify`,
  },
  responders: {
    list: "/api/v1/responders",
    telemetry: "/api/v1/responders/telemetry",
  },
  intelligence: {
    corridors: "/api/v1/intelligence/corridors",
  },
  zones: {
    list: "/api/v1/zones",
  },
} as const;
