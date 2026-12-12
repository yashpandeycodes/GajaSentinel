-- =============================================================================
-- GAJASENTINEL - Member 3 PostGIS Spatial Schema Requirements
-- Coordinate System: WGS84 (EPSG:4326) using PostGIS GEOGRAPHY for meter-accurate
-- distance, radius (ST_DWithin), and point-in-polygon queries across Odisha.
--
-- OWNERSHIP NOTE:
-- Member 2 owns core relational tables (users, divisions, incidents, responders,
-- assignments). Member 3 requires the spatial extensions, columns, and indexes
-- below. If Member 2 already defines core tables, merge only the spatial
-- columns/indexes and Member 3 operational tables (responder_location_history,
-- geofences, geofence_events, incident_clusters, road_obstructions).
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Forest Divisions
CREATE TABLE IF NOT EXISTS divisions (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  district TEXT NOT NULL,
  boundary GEOGRAPHY(Polygon, 4326),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_divisions_boundary_gist
  ON divisions USING GIST (boundary);

-- 2. Villages / Settlements (for exposure & nearby village queries)
CREATE TABLE IF NOT EXISTS villages (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  division_id TEXT NOT NULL REFERENCES divisions(id) ON DELETE RESTRICT,
  population INTEGER NOT NULL DEFAULT 0,
  center GEOGRAPHY(Point, 4326) NOT NULL,
  boundary GEOGRAPHY(Polygon, 4326),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_villages_division ON villages(division_id);
CREATE INDEX IF NOT EXISTS idx_villages_center_gist ON villages USING GIST (center);
CREATE INDEX IF NOT EXISTS idx_villages_boundary_gist ON villages USING GIST (boundary);

-- 3. Patrol Responders & Teams (operational availability read contract)
CREATE TABLE IF NOT EXISTS responders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE,
  team_name TEXT NOT NULL,
  division_id TEXT NOT NULL REFERENCES divisions(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'offline'
    CHECK (status IN ('available', 'dispatched', 'on_scene', 'unavailable', 'offline')),
  tracking_consent BOOLEAN NOT NULL DEFAULT FALSE,
  active_duty BOOLEAN NOT NULL DEFAULT FALSE,
  capabilities JSONB NOT NULL DEFAULT '[]'::jsonb,
  active_assignment_count INTEGER NOT NULL DEFAULT 0,
  max_workload INTEGER NOT NULL DEFAULT 2,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_responders_division_status
  ON responders(division_id, status);

-- 4. Incident Spatial Clusters (advisory spatial-temporal groupings)
CREATE TABLE IF NOT EXISTS incident_clusters (
  id TEXT PRIMARY KEY,
  division_id TEXT NOT NULL REFERENCES divisions(id) ON DELETE RESTRICT,
  centroid GEOGRAPHY(Point, 4326) NOT NULL,
  radius_meters DOUBLE PRECISION NOT NULL,
  incident_count INTEGER NOT NULL DEFAULT 1,
  verified_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'advisory'
    CHECK (status IN ('advisory', 'corroborated', 'resolved')),
  window_start TIMESTAMPTZ NOT NULL,
  window_end TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_incident_clusters_centroid_gist
  ON incident_clusters USING GIST (centroid);

-- 5. Incidents / Sightings (spatial projection required by Member 3)
CREATE TABLE IF NOT EXISTS incidents (
  id TEXT PRIMARY KEY,
  division_id TEXT NOT NULL REFERENCES divisions(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'reported'
    CHECK (status IN ('reported', 'verified', 'assigned', 'in_progress', 'resolved', 'false_alarm')),
  verification_status TEXT NOT NULL DEFAULT 'unverified'
    CHECK (verification_status IN ('unverified', 'pending_review', 'verified', 'rejected')),
  severity TEXT NOT NULL DEFAULT 'medium'
    CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  location GEOGRAPHY(Point, 4326) NOT NULL,
  -- Redacted/coarsened location safe for public citizen maps
  public_location GEOGRAPHY(Point, 4326),
  cluster_id TEXT REFERENCES incident_clusters(id) ON DELETE SET NULL,
  reported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  verified_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_incidents_division_status ON incidents(division_id, status);
CREATE INDEX IF NOT EXISTS idx_incidents_location_gist ON incidents USING GIST (location);
CREATE INDEX IF NOT EXISTS idx_incidents_reported_at ON incidents(reported_at DESC);

-- 6. Historical Responder GPS Breadcrumbs (PostgreSQL persistence, NOT Redis)
CREATE TABLE IF NOT EXISTS responder_location_history (
  id BIGSERIAL PRIMARY KEY,
  event_id TEXT NOT NULL UNIQUE,
  responder_id TEXT NOT NULL REFERENCES responders(id) ON DELETE CASCADE,
  assignment_id TEXT,
  location GEOGRAPHY(Point, 4326) NOT NULL,
  accuracy_meters DOUBLE PRECISION NOT NULL,
  speed_mps DOUBLE PRECISION,
  heading_deg DOUBLE PRECISION,
  recorded_at TIMESTAMPTZ NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_resp_loc_hist_resp_time
  ON responder_location_history(responder_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_resp_loc_hist_location_gist
  ON responder_location_history USING GIST (location);

-- 7. Geofences (Circular and Polygon alert/corridor/settlement zones)
CREATE TABLE IF NOT EXISTS geofences (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  division_id TEXT NOT NULL REFERENCES divisions(id) ON DELETE RESTRICT,
  zone_type TEXT NOT NULL
    CHECK (zone_type IN ('village_buffer', 'elephant_corridor', 'incident_perimeter', 'restricted_forest', 'alert_zone')),
  fence_kind TEXT NOT NULL CHECK (fence_kind IN ('circle', 'polygon')),
  center GEOGRAPHY(Point, 4326),
  radius_meters DOUBLE PRECISION,
  polygon GEOGRAPHY(Polygon, 4326),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_geofence_geometry CHECK (
    (fence_kind = 'circle' AND center IS NOT NULL AND radius_meters IS NOT NULL AND radius_meters > 0)
    OR
    (fence_kind = 'polygon' AND polygon IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_geofences_division_active ON geofences(division_id, is_active);
CREATE INDEX IF NOT EXISTS idx_geofences_center_gist ON geofences USING GIST (center);
CREATE INDEX IF NOT EXISTS idx_geofences_polygon_gist ON geofences USING GIST (polygon);

-- 8. Geofence Transition Audit Log (enter/exit signals for officer review)
CREATE TABLE IF NOT EXISTS geofence_events (
  id BIGSERIAL PRIMARY KEY,
  event_id TEXT NOT NULL UNIQUE,
  geofence_id TEXT NOT NULL REFERENCES geofences(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('responder', 'incident')),
  entity_id TEXT NOT NULL,
  transition TEXT NOT NULL CHECK (transition IN ('enter', 'exit')),
  location GEOGRAPHY(Point, 4326) NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_geofence_events_entity_time
  ON geofence_events(entity_type, entity_id, occurred_at DESC);

-- 9. Road Obstructions (reported by responders/officers; triggers reassessment)
CREATE TABLE IF NOT EXISTS road_obstructions (
  id TEXT PRIMARY KEY,
  division_id TEXT NOT NULL REFERENCES divisions(id) ON DELETE RESTRICT,
  incident_id TEXT REFERENCES incidents(id) ON DELETE SET NULL,
  reported_by_user_id TEXT NOT NULL,
  description TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'high' CHECK (severity IN ('low', 'medium', 'high', 'blocking')),
  location GEOGRAPHY(Point, 4326) NOT NULL,
  radius_meters DOUBLE PRECISION NOT NULL DEFAULT 250,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  reported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_road_obstructions_active_gist
  ON road_obstructions USING GIST (location) WHERE is_active = TRUE;

-- 10. Real-Time Domain Event Outbox / Audit Log
CREATE TABLE IF NOT EXISTS realtime_domain_events (
  id BIGSERIAL PRIMARY KEY,
  event_id TEXT NOT NULL UNIQUE,
  event_name TEXT NOT NULL,
  room TEXT NOT NULL,
  actor_user_id TEXT,
  payload JSONB NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_realtime_domain_events_room_time
  ON realtime_domain_events(room, occurred_at DESC);
