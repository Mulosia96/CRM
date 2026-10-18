ALTER POLICY "accounts_select" ON "accounts" TO authenticated USING ("accounts"."id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "accounts_update" ON "accounts" TO authenticated USING ("accounts"."id" in (select public.owner_account_ids())) WITH CHECK ("accounts"."id" in (select public.owner_account_ids()));--> statement-breakpoint
ALTER POLICY "memberships_select" ON "memberships" TO authenticated USING ("memberships"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "memberships_insert" ON "memberships" TO authenticated WITH CHECK ("memberships"."account_id" in (select public.owner_account_ids()));--> statement-breakpoint
ALTER POLICY "memberships_update" ON "memberships" TO authenticated USING ("memberships"."account_id" in (select public.owner_account_ids())) WITH CHECK ("memberships"."account_id" in (select public.owner_account_ids()));--> statement-breakpoint
ALTER POLICY "memberships_delete" ON "memberships" TO authenticated USING ("memberships"."account_id" in (select public.owner_account_ids()));--> statement-breakpoint
ALTER POLICY "bulk_operation_items_select" ON "bulk_operation_items" TO authenticated USING ("bulk_operation_items"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "bulk_operation_items_insert" ON "bulk_operation_items" TO authenticated WITH CHECK ("bulk_operation_items"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "bulk_operation_items_update" ON "bulk_operation_items" TO authenticated USING ("bulk_operation_items"."account_id" in (select public.member_account_ids())) WITH CHECK ("bulk_operation_items"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "bulk_operation_items_delete" ON "bulk_operation_items" TO authenticated USING ("bulk_operation_items"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "bulk_operations_select" ON "bulk_operations" TO authenticated USING ("bulk_operations"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "bulk_operations_insert" ON "bulk_operations" TO authenticated WITH CHECK ("bulk_operations"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "bulk_operations_update" ON "bulk_operations" TO authenticated USING ("bulk_operations"."account_id" in (select public.member_account_ids())) WITH CHECK ("bulk_operations"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "bulk_operations_delete" ON "bulk_operations" TO authenticated USING ("bulk_operations"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "companies_select" ON "companies" TO authenticated USING ("companies"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "companies_insert" ON "companies" TO authenticated WITH CHECK ("companies"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "companies_update" ON "companies" TO authenticated USING ("companies"."account_id" in (select public.member_account_ids())) WITH CHECK ("companies"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "companies_delete" ON "companies" TO authenticated USING ("companies"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "contact_companies_select" ON "contact_companies" TO authenticated USING ("contact_companies"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "contact_companies_insert" ON "contact_companies" TO authenticated WITH CHECK ("contact_companies"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "contact_companies_update" ON "contact_companies" TO authenticated USING ("contact_companies"."account_id" in (select public.member_account_ids())) WITH CHECK ("contact_companies"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "contact_companies_delete" ON "contact_companies" TO authenticated USING ("contact_companies"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "contacts_select" ON "contacts" TO authenticated USING ("contacts"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "contacts_insert" ON "contacts" TO authenticated WITH CHECK ("contacts"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "contacts_update" ON "contacts" TO authenticated USING ("contacts"."account_id" in (select public.member_account_ids())) WITH CHECK ("contacts"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "contacts_delete" ON "contacts" TO authenticated USING ("contacts"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "custom_field_defs_select" ON "custom_field_defs" TO authenticated USING ("custom_field_defs"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "custom_field_defs_insert" ON "custom_field_defs" TO authenticated WITH CHECK ("custom_field_defs"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "custom_field_defs_update" ON "custom_field_defs" TO authenticated USING ("custom_field_defs"."account_id" in (select public.member_account_ids())) WITH CHECK ("custom_field_defs"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "custom_field_defs_delete" ON "custom_field_defs" TO authenticated USING ("custom_field_defs"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "entity_tags_select" ON "entity_tags" TO authenticated USING ("entity_tags"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "entity_tags_insert" ON "entity_tags" TO authenticated WITH CHECK ("entity_tags"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "entity_tags_update" ON "entity_tags" TO authenticated USING ("entity_tags"."account_id" in (select public.member_account_ids())) WITH CHECK ("entity_tags"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "entity_tags_delete" ON "entity_tags" TO authenticated USING ("entity_tags"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "tags_select" ON "tags" TO authenticated USING ("tags"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "tags_insert" ON "tags" TO authenticated WITH CHECK ("tags"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "tags_update" ON "tags" TO authenticated USING ("tags"."account_id" in (select public.member_account_ids())) WITH CHECK ("tags"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "tags_delete" ON "tags" TO authenticated USING ("tags"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "import_uploads_select" ON "import_uploads" TO authenticated USING ("import_uploads"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "import_uploads_insert" ON "import_uploads" TO authenticated WITH CHECK ("import_uploads"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "import_uploads_update" ON "import_uploads" TO authenticated USING ("import_uploads"."account_id" in (select public.member_account_ids())) WITH CHECK ("import_uploads"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "import_uploads_delete" ON "import_uploads" TO authenticated USING ("import_uploads"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "audit_log_select" ON "audit_log" TO authenticated USING ("audit_log"."account_id" in (select public.owner_account_ids()));--> statement-breakpoint
ALTER POLICY "audit_log_insert" ON "audit_log" TO authenticated WITH CHECK ("audit_log"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "timeline_events_select" ON "timeline_events" TO authenticated USING ("timeline_events"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "timeline_events_insert" ON "timeline_events" TO authenticated WITH CHECK ("timeline_events"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "timeline_events_update" ON "timeline_events" TO authenticated USING ("timeline_events"."account_id" in (select public.member_account_ids())) WITH CHECK ("timeline_events"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "timeline_events_delete" ON "timeline_events" TO authenticated USING ("timeline_events"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "segment_members_select" ON "segment_members" TO authenticated USING ("segment_members"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "segment_members_insert" ON "segment_members" TO authenticated WITH CHECK ("segment_members"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "segment_members_update" ON "segment_members" TO authenticated USING ("segment_members"."account_id" in (select public.member_account_ids())) WITH CHECK ("segment_members"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "segment_members_delete" ON "segment_members" TO authenticated USING ("segment_members"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "segments_select" ON "segments" TO authenticated USING ("segments"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "segments_insert" ON "segments" TO authenticated WITH CHECK ("segments"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "segments_update" ON "segments" TO authenticated USING ("segments"."account_id" in (select public.member_account_ids())) WITH CHECK ("segments"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
ALTER POLICY "segments_delete" ON "segments" TO authenticated USING ("segments"."account_id" in (select public.member_account_ids()));