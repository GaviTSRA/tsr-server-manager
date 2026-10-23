CREATE TYPE restart_policy AS ENUM ('no', 'on-failure', 'unless-stopped', 'always');

CREATE TABLE servers (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "owner_id" uuid NOT NULL,
  "name" varchar NOT NULL,
  "server_type" varchar NOT NULL,
  "container_id" varchar,
  "options" json NOT NULL,
  "ports" integer[] NOT NULL,
  "cpu_limit" real NOT NULL,
  "ram_limit" integer NOT NULL,
  "restart_policy" restart_policy DEFAULT 'no' NOT NULL,
  "restart_retry_count" integer DEFAULT 1 NOT NULL
);

