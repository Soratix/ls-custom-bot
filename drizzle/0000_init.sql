CREATE TABLE `absences` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` text NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text NOT NULL,
	`reason` text,
	`status` text DEFAULT 'en_cours' NOT NULL,
	`channel_id` text,
	`message_id` text,
	`reminded_on` text,
	`extensions` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`closed_at` integer,
	`closed_by` text
);
--> statement-breakpoint
CREATE INDEX `absences_user_idx` ON `absences` (`user_id`);--> statement-breakpoint
CREATE INDEX `absences_status_idx` ON `absences` (`status`);--> statement-breakpoint
CREATE TABLE `dossier_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` text NOT NULL,
	`type` text NOT NULL,
	`details` text NOT NULL,
	`by_user_id` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `dossier_events_user_idx` ON `dossier_events` (`user_id`);--> statement-breakpoint
CREATE TABLE `dossiers` (
	`user_id` text PRIMARY KEY NOT NULL,
	`thread_id` text,
	`archived` integer DEFAULT false NOT NULL,
	`hired_on` text NOT NULL,
	`archived_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `fiches` (
	`user_id` text PRIMARY KEY NOT NULL,
	`prenom` text NOT NULL,
	`nom` text NOT NULL,
	`updated_at` integer NOT NULL,
	`updated_by` text
);
--> statement-breakpoint
CREATE TABLE `grades` (
	`role_id` text PRIMARY KEY NOT NULL,
	`prefix` text DEFAULT '' NOT NULL,
	`direction` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE `partenaire_membres` (
	`partenaire_id` integer NOT NULL,
	`user_id` text NOT NULL,
	PRIMARY KEY(`partenaire_id`, `user_id`)
);
--> statement-breakpoint
CREATE TABLE `partenaires` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`channel_id` text,
	`archived` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`created_by` text
);
--> statement-breakpoint
CREATE TABLE `services` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` text NOT NULL,
	`started_at` integer NOT NULL,
	`ended_at` integer,
	`end_reason` text,
	`confirmed_at` integer NOT NULL,
	`asked_at` integer,
	`waiting_since` integer,
	`last_ask_at` integer,
	`reminders` integer DEFAULT 0 NOT NULL,
	`ask_channel_id` text,
	`ask_message_id` text,
	`review` integer DEFAULT false NOT NULL,
	`edited_by` text
);
--> statement-breakpoint
CREATE INDEX `services_user_idx` ON `services` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `services_ouvert_idx` ON `services` (`user_id`) WHERE "services"."ended_at" is null;--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at` integer NOT NULL,
	`updated_by` text
);
--> statement-breakpoint
CREATE TABLE `ticket_types` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`emoji` text,
	`description` text,
	`staff_role_ids` text NOT NULL,
	`opener` text DEFAULT 'tous' NOT NULL,
	`questions` text NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tickets` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`type_id` integer NOT NULL,
	`user_id` text NOT NULL,
	`channel_id` text,
	`status` text DEFAULT 'ouvert' NOT NULL,
	`answers` text NOT NULL,
	`claimed_by` text,
	`claimed_at` integer,
	`opened_at` integer NOT NULL,
	`closed_at` integer,
	`closed_by` text,
	`close_reason` text
);
--> statement-breakpoint
CREATE INDEX `tickets_user_idx` ON `tickets` (`user_id`);--> statement-breakpoint
CREATE INDEX `tickets_channel_idx` ON `tickets` (`channel_id`);