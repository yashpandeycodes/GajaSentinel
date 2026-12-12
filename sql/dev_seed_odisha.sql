-- =============================================================================
-- GAJASENTINEL - Optional Local Development Seed Data (Odisha Conflict Zones)
-- Do NOT run in production. Intended only for local testing/demonstrations.
-- =============================================================================

INSERT INTO divisions (id, name, district) VALUES
  ('div-similipal', 'Similipal Tiger Reserve Division', 'Mayurbhanj'),
  ('div-dhenkanal', 'Dhenkanal Forest Division', 'Dhenkanal')
ON CONFLICT (id) DO NOTHING;

INSERT INTO villages (id, name, division_id, population, center) VALUES
  ('vil-jashipur', 'Jashipur Fringe Hamlet', 'div-similipal', 1850, ST_SetSRID(ST_MakePoint(86.0825, 21.9681), 4326)::geography),
  ('vil-karanjia', 'Karanjia East Settlement', 'div-similipal', 2400, ST_SetSRID(ST_MakePoint(85.9652, 21.7736), 4326)::geography),
  ('vil-hindol', 'Hindol Buffer Village', 'div-dhenkanal', 1620, ST_SetSRID(ST_MakePoint(85.2031, 20.6085), 4326)::geography)
ON CONFLICT (id) DO NOTHING;

INSERT INTO responders (id, user_id, team_name, division_id, status, tracking_consent, active_duty, capabilities, active_assignment_count, max_workload) VALUES
  ('resp-alpha-1', 'user-resp-1', 'Similipal Rapid Response Alpha', 'div-similipal', 'available', TRUE, TRUE, '["tranquilizer_kit","night_vision","crowd_control"]'::jsonb, 0, 2),
  ('resp-bravo-2', 'user-resp-2', 'Karanjia Forest Patrol Bravo', 'div-similipal', 'available', TRUE, TRUE, '["crowd_control","drone_support"]'::jsonb, 1, 2),
  ('resp-delta-1', 'user-resp-3', 'Dhenkanal Elephant Squad Delta', 'div-dhenkanal', 'available', TRUE, TRUE, '["tranquilizer_kit","crowd_control"]'::jsonb, 0, 2)
ON CONFLICT (id) DO NOTHING;

INSERT INTO geofences (id, name, division_id, zone_type, fence_kind, center, radius_meters, is_active) VALUES
  ('gf-jashipur-buffer', 'Jashipur Settlement Safety Buffer', 'div-similipal', 'village_buffer', 'circle', ST_SetSRID(ST_MakePoint(86.0825, 21.9681), 4326)::geography, 1500, TRUE)
ON CONFLICT (id) DO NOTHING;
