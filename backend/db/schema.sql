CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS officers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('officer','manager','admin')),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS managed_scenarios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  incident_type TEXT NOT NULL,
  level TEXT NOT NULL CHECK (level IN ('Basic','Intermediate','Advanced')),
  scenario_json JSONB NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft','published','unpublished')),
  version INTEGER NOT NULL DEFAULT 1,
  created_by UUID NOT NULL REFERENCES officers(id),
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS scenario_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  officer_id UUID NOT NULL REFERENCES officers(id),
  scenario_id UUID REFERENCES managed_scenarios(id),
  incident_type TEXT NOT NULL,
  level TEXT NOT NULL CHECK (level IN ('Basic','Intermediate','Advanced')),
  scenario_state JSONB NOT NULL,
  variation_fingerprint TEXT,
  system_score INTEGER CHECK (system_score BETWEEN 1 AND 100),
  management_score INTEGER CHECK (management_score BETWEEN 1 AND 100),
  management_comments TEXT,
  review_status TEXT NOT NULL DEFAULT 'pending_review',
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_attempts_officer ON scenario_attempts(officer_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_attempts_incident ON scenario_attempts(incident_type, started_at DESC);
