export type ConnectionStatus = "standby" | "connected" | "degraded" | "offline";

export interface MapZonePlaceholder {
  id: string;
  code: string;
  name: string;
  riskLevel: "critical" | "elevated" | "monitored";
  gridPosition: {
    topPercent: number;
    leftPercent: number;
  };
  activeUnits: number;
  recentSightings: number;
  settlementsNearby?: number;
}

export interface MapResponderMarker {
  id: string;
  callsign: string;
  sector: string;
  status: "available" | "en-route";
  gridPosition: {
    topPercent: number;
    leftPercent: number;
  };
}

export interface IntelligenceAdvisory {
  id: string;
  corridorName: string;
  windowLabel: string;
  confidenceLabel: string;
  summary: string;
  riskLevel: "high" | "moderate";
}
