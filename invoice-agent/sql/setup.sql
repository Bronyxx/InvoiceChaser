CREATE SCHEMA IF NOT EXISTS chaser;
-- One current draft per organization and invoice. No writes to billing tables.
CREATE TABLE IF NOT EXISTS chaser.drafts (
 org text NOT NULL, invoice_id text NOT NULL, revision text NOT NULL,
 tone text NOT NULL, age_at_creation int NOT NULL, writer text NOT NULL,
 recipient text NOT NULL, subject text NOT NULL, body text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(org,invoice_id)
);

CREATE TABLE IF NOT EXISTS chaser.claims (
  org text NOT NULL, invoice_id text NOT NULL,
  owner text NOT NULL, expires_at timestamptz NOT NULL,
  PRIMARY KEY (org, invoice_id));