DO $$
BEGIN
  CREATE TYPE restart_policy AS ENUM ('no', 'on-failure', 'unless-stopped', 'always');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END
$$;

CREATE TABLE IF NOT EXISTS servers (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "owner_id" uuid NOT NULL,
  "name" varchar NOT NULL,
  "server_type" varchar NOT NULL,
  "container_id" varchar,
  "needs_recreate" boolean NOT NULL DEFAULT false,
  "options" json NOT NULL,
  "ports" integer[] NOT NULL,
  "cpu_limit" real NOT NULL,
  "ram_limit" integer NOT NULL,
  "restart_policy" restart_policy DEFAULT 'no' NOT NULL,
  "restart_retry_count" integer DEFAULT 1 NOT NULL,
  "install_steps" json NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS statistics (
  "server_id" uuid NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
  "timestamp" timestamptz NOT NULL,
  "cpu" real NOT NULL,
  "ram" bigint NOT NULL,
  "network_in" bigint NOT NULL,
  "network_out" bigint NOT NULL,
  PRIMARY KEY (server_id, "timestamp")
);

CREATE TABLE IF NOT EXISTS logs (
  "server_id" uuid NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
  "timestamp" timestamptz NOT NULL,
  "user_id" uuid NOT NULL,
  "log" text NOT NULL,
  "success" boolean NOT NULL,
  PRIMARY KEY (server_id, "timestamp", user_id)
);

CREATE TABLE IF NOT EXISTS permissions (
  "id" varchar(40) NOT NULL UNIQUE PRIMARY KEY,
  "name" text NOT NULL,
  "description" text NOT NULL,
  "server_type" varchar(40)
);

CREATE TABLE IF NOT EXISTS assignedpermissions (
  "server_id" uuid NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
  "user_id" uuid NOT NULL,
  "permission_id" varchar(40) NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (server_id, user_id, permission_id)
);
