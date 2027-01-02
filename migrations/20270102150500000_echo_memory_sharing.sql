-- Up Migration
ALTER TABLE echo_memory ADD COLUMN private_only boolean NOT NULL DEFAULT false;
