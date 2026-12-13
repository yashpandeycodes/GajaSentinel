export type ConnectionStatus = "standby" | "connected" | "degraded" | "offline";

export interface MapZonePlaceholder {
  id: string;
  code: string;
  name: string;
  riskLevel: "critical" | "elevated" | "monitored";
  latitude?: number;
  longitude?: number;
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
  latitude?: number;
  longitude?: number;
  gridPosition: {
    topPercent: number;
    leftPercent: number;
  };
}

export interface MapGeofenceOverlay {
  id: string;
  lat: number;
  lng: number;
  name: string;
  radiusMeters?: number;
}

export interface MapObstructionOverlay {
  id: string;
  lat: number;
  lng: number;
  severity: string;
  description: string;
}

export interface IntelligenceAdvisory {
  id: string;
  corridorName: string;
  windowLabel: string;
  confidenceLabel: string;
  summary: string;
  riskLevel: "high" | "moderate";
}
