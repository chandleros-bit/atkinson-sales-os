# 02a: Updog MCP tool inventory

Companion to `02-data-model.md`. Generated 2026-12-19 from the Updog MCP (`https://whats.updogcrm.com/api/mcp`), signed in as the Bayway account.

**How this was gathered (all OBSERVED unless the Kind column says INFERRED):**
- The tool names are the full list the MCP exposes to this client.
- Inputs come from `updog_0_toolbox mode=list`, Updog's own catalog. I paged through the first 261 tools in its order and saved them; a few more were read one at a time. The other tools' schemas weren't paged because the later pages are large write schemas. Their Kind is inferred from the tool name and marked so.
- "called" means I ran that read through `updog_0_toolbox mode=call`. That gateway refuses writes, so no write could run by accident. Response shapes for those reads are in `02-data-model.md` §9.
- I ran no write tools. Every write except `updog_text_write` comes back as a pending action that a person has to confirm in Updog.
- The Bayway Updog account is empty (0 contacts, leads, loans), so no client data was returned. Inputs show field names only.

**What the MCP says about itself** (`updog_get_capabilities`): 30 domains, 416 callable tools, permission `write`, tier `pro`. Staff, auth, secrets, schedulers and webhooks are excluded. OAuth, payment and file uploads need the browser.

**Rate limit:** 60 requests a minute per connection (stated in `updog_contact_get`'s description). The public REST API allows 120 a minute.

Total tools: 423. Input schemas captured: 261. Read tools called: 20.


### account (1)

| Tool | Kind | Inputs | Source |
|---|---|---|---|
| `updog_account_access` | read | (none) | MCP catalog |

### activities (14)

| Tool | Kind | Inputs | Source |
|---|---|---|---|
| `updog_activities_list` | read | startDate, endDate, timezone, pageSize, cursor | MCP catalog |
| `updog_activities_log_bulk` | write (confirm) | body | MCP catalog |
| `updog_activity_add_contacts` | write (confirm) | activityId, contactIds | MCP catalog |
| `updog_activity_calls_today` | read | (none) | MCP catalog |
| `updog_activity_correct` | write (confirm) | id, outcome, label | MCP catalog |
| `updog_activity_delete` | write (confirm) | id | MCP catalog |
| `updog_activity_get` | read | id | MCP catalog |
| `updog_activity_log` | write (confirm) | schema read in chat, not saved | MCP catalog |
| `updog_activity_personal_best` | read | timezone | MCP catalog |
| `updog_activity_progress` | read | timezone, window | MCP catalog; called |
| `updog_streak_current` | read | timezone | MCP catalog; called |
| `updog_streak_freeze_mode` | write (confirm) | schema read in chat, not saved | MCP catalog |
| `updog_streak_freeze_use` | write (confirm) | schema read in chat, not saved | MCP catalog |
| `updog_streak_history` | read | startDate, endDate | MCP catalog |

### assistant (6)

| Tool | Kind | Inputs | Source |
|---|---|---|---|
| `updog_ask_tempo_usage` | read | (none) | MCP catalog |
| `updog_conversation_delete` | write (confirm) | schema read in chat, not saved | MCP catalog |
| `updog_conversation_get` | read | id | MCP catalog |
| `updog_conversation_message_rate` | write (confirm) | schema read in chat, not saved | MCP catalog |
| `updog_conversation_rename` | write (confirm) | schema read in chat, not saved | MCP catalog |
| `updog_conversations_list` | read | (none) | MCP catalog |

### billing (10)

| Tool | Kind | Inputs | Source |
|---|---|---|---|
| `updog_affiliate_summary` | read | (none) | MCP catalog |
| `updog_billing_assistants_offer` | read | (none) | MCP catalog |
| `updog_billing_assistants_status` | read | (none) | MCP catalog |
| `updog_billing_keep_pro` | write (confirm) | schema read in chat, not saved | MCP catalog |
| `updog_billing_managed_offer` | read | (none) | MCP catalog |
| `updog_billing_managed_status` | read | (none) | MCP catalog |
| `updog_billing_price` | read | (none) | MCP catalog |
| `updog_billing_upgrade_confirm` | write (confirm) | schema read in chat, not saved | MCP catalog |
| `updog_billing_upgrade_preview` | read | (none) | MCP catalog |
| `updog_company_rate_get` | read | (none) | MCP catalog |

### branches (27)

| Tool | Kind | Inputs | Source |
|---|---|---|---|
| `updog_branch_board` | read | board, window, from, to, view, branch, timezone | MCP catalog |
| `updog_branch_conversion` | read | timezone, today, window, branch, week | MCP catalog |
| `updog_branch_effort` | read | timezone, today, window, branch, week | MCP catalog |
| `updog_branch_invite` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_branch_invite_suggestions` | read | (none) | MCP catalog |
| `updog_branch_loans` | read | tab, window, q, stage, purpose, type, agent, closing, lock, setAside, sort, lo, milestone, risk, page | MCP catalog |
| `updog_branch_not_on_updog` | read | q, offset | MCP catalog |
| `updog_branch_overview` | read | timezone, today, window, branch, week | MCP catalog |
| `updog_branch_people` | read | (none) | MCP catalog |
| `updog_branch_refi` | read | comp, drop, kind, years, min, lo | MCP catalog |
| `updog_branch_week` | read | timezone, today, window, branch, week | MCP catalog |
| `updog_branch_yesterday` | read | timezone, today | MCP catalog |
| `updog_company_branches_get` | read | (none) | MCP catalog |
| `updog_company_conversion` | read | timezone, today, window, branch, week | MCP catalog |
| `updog_company_effort` | read | timezone, today, window, branch, week | MCP catalog |
| `updog_company_invite_suggestions` | read | (none) | MCP catalog |
| `updog_company_loans` | read | tab, window, q, stage, purpose, type, agent, closing, lock, setAside, sort, lo, milestone, risk, branch, page | MCP catalog |
| `updog_company_not_on_updog` | read | q, offset | MCP catalog |
| `updog_company_overview` | read | timezone, today, window, branch, week | MCP catalog |
| `updog_company_people` | read | (none) | MCP catalog |
| `updog_company_refi` | read | comp, drop, kind, years, min, lo, branch | MCP catalog |
| `updog_company_week` | read | timezone, today, window, branch, week | MCP catalog |
| `updog_company_yesterday` | read | timezone, today | MCP catalog |
| `updog_my_branch` | read | (none) | MCP catalog |
| `updog_team_home` | read | timezone, today, range | MCP catalog |
| `updog_team_share_get` | read | id | MCP catalog |
| `updog_team_shares_list` | read | level | MCP catalog |

### brand (7)

| Tool | Kind | Inputs | Source |
|---|---|---|---|
| `updog_branch_brand_build_get` | read | (none) | MCP catalog |
| `updog_branch_brand_get` | read | (none) | MCP catalog |
| `updog_brand_build_get` | read | (none) | MCP catalog |
| `updog_brand_build_start` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_brand_get` | read | (none) | MCP catalog |
| `updog_company_brand_build_get` | read | (none) | MCP catalog |
| `updog_company_brand_get` | read | (none) | MCP catalog |

### calendar (19)

| Tool | Kind | Inputs | Source |
|---|---|---|---|
| `updog_calendar_day_get` | read | date, timezone | MCP catalog |
| `updog_calendar_disconnect` | write (confirm) | schema read in chat, not saved | MCP catalog |
| `updog_calendar_event_create` | write (confirm) | schema read in chat, not saved | MCP catalog |
| `updog_calendar_event_delete` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_calendar_event_get` | read | id | MCP catalog |
| `updog_calendar_event_update` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_calendar_series_update` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_call_queue_add` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_call_queue_get` | read | eventId | MCP catalog |
| `updog_call_queue_remove` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_call_queue_reorder` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_call_queue_set_status` | read (INFERRED from name) | not paged | MCP tool list |
| `updog_call_suggestion_counts` | read | eventId | MCP catalog |
| `updog_call_suggestion_dismiss` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_call_suggestion_snooze` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_call_suggestions_list` | read | eventId, area | MCP catalog |
| `updog_how_to_updog_add` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_how_to_updog_get` | read | all | MCP catalog |
| `updog_your_day_get` | read | (none) | MCP catalog; called |

### cards (11)

| Tool | Kind | Inputs | Source |
|---|---|---|---|
| `updog_card_batch_status` | read | batchId | MCP catalog |
| `updog_card_order_cancel` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_card_orders_list` | read | cursor | MCP catalog |
| `updog_card_payment_method_summary` | read | (none) | MCP catalog |
| `updog_card_sender_get` | read | (none) | MCP catalog |
| `updog_card_sender_update` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_card_suggestion_dismiss` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_card_suggestions_list` | read | (none) | MCP catalog |
| `updog_card_suggestions_mark_seen` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_cards_catalogue` | read | (none) | MCP catalog |
| `updog_cards_order_batch` | write (INFERRED from name) | not paged | MCP tool list |

### contacts (33)

| Tool | Kind | Inputs | Source |
|---|---|---|---|
| `updog_contact_activity_history` | read | id, pageSize, cursor | MCP catalog |
| `updog_contact_birthdays` | read | timezone, range | MCP catalog |
| `updog_contact_create` | write (confirm) | account.FirstName, account.LastName, account.PersonEmail, account.Phone, account.PersonMobilePhone, account.Work_Phone__pc, account.PersonHomePhone, account.... | MCP catalog |
| `updog_contact_delete` | write (confirm) | id | MCP catalog |
| `updog_contact_duplicates` | read | id | MCP catalog |
| `updog_contact_filter_create` | write (confirm) | name, root | MCP catalog |
| `updog_contact_filter_delete` | write (confirm) | id | MCP catalog |
| `updog_contact_filter_update` | write (confirm) | id, name, root | MCP catalog |
| `updog_contact_filters_list` | read | (none) | MCP catalog |
| `updog_contact_find_duplicate` | read | FirstName, LastName, PersonEmail, Phone | MCP catalog |
| `updog_contact_get` | read | id | MCP catalog |
| `updog_contact_loan_add` | write (confirm) | contactId, key, fundedOn, loanAmount, interestRate, creditScore, loanType, loanPurpose, propertyStreet, propertyCity, propertyState, propertyZip | MCP catalog |
| `updog_contact_loans_by_role` | read | contactId | MCP catalog |
| `updog_contact_merge_history` | read | id | MCP catalog |
| `updog_contact_profile` | read | contactId | MCP catalog |
| `updog_contact_tags_list` | read | (none) | MCP catalog; called |
| `updog_contact_upcoming_events` | read | contactId | MCP catalog |
| `updog_contact_update` | write (confirm) | id, account.FirstName, account.LastName, account.Phone, account.PersonMobilePhone, account.Work_Phone__pc, account.PersonHomePhone, account.PersonEmail, acco... | MCP catalog |
| `updog_contacts_add_tags` | write (confirm) | selection, tags | MCP catalog |
| `updog_contacts_bulk_delete` | write (confirm) | contactIds | MCP catalog |
| `updog_contacts_get_many` | read | contactIds | MCP catalog |
| `updog_contacts_last_calls` | read | (none) | MCP catalog |
| `updog_contacts_list` | read | tag, pageSize, cursor | MCP catalog; called |
| `updog_contacts_loans` | read | contactId, pageSize, cursor | MCP catalog |
| `updog_contacts_merge` | write (confirm) | parentRecordId, duplicateRecordIds, fields, draftValues, draftTags, entryPoint | MCP catalog |
| `updog_contacts_merge_candidates` | read | contactIds | MCP catalog |
| `updog_contacts_remove_tags` | write (confirm) | selection, tags | MCP catalog |
| `updog_contacts_search` | read | q, people | MCP catalog |
| `updog_custom_field_create` | write (confirm) | list, label, kind, options | MCP catalog |
| `updog_custom_field_update` | write (confirm) | id, label, options, move, confirmRemove | MCP catalog |
| `updog_custom_fields_list` | read | (none) | MCP catalog; called |
| `updog_loan_anniversaries` | read | timezone, range | MCP catalog |
| `updog_profile_photo_remove` | write (confirm) | (none) | MCP catalog |

### email (65)

| Tool | Kind | Inputs | Source |
|---|---|---|---|
| `updog_client_update_needs_get` | read | loanId | MCP catalog |
| `updog_client_update_needs_update` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_client_updates_get` | read | (none) | MCP catalog |
| `updog_client_updates_week_get` | read | (none) | MCP catalog |
| `updog_contact_email_status` | read | id, enrollmentCursor, pendingCursor | MCP catalog |
| `updog_email_audience_get` | read | id, cursor | MCP catalog |
| `updog_email_audience_preview` | read (INFERRED from name) | not paged | MCP tool list |
| `updog_email_automation_enable` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_email_automation_pause` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_email_broadcast_cancel` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_email_broadcast_runs` | read | id, cursor, limit | MCP catalog |
| `updog_email_bulk_get` | read | id, cursor | MCP catalog |
| `updog_email_bulk_list` | read | cursor, limit | MCP catalog |
| `updog_email_bulk_preview` | read (INFERRED from name) | not paged | MCP tool list |
| `updog_email_bulk_queue` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_email_bulk_review` | read | id, cursor | MCP catalog |
| `updog_email_campaign_archive` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_email_campaign_create` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_email_campaign_get` | read | id | MCP catalog |
| `updog_email_campaign_preview` | read (INFERRED from name) | not paged | MCP tool list |
| `updog_email_campaign_publish` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_email_campaign_repeat_update` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_email_campaign_schedule` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_email_campaign_test` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_email_campaign_update` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_email_campaigns` | read | cursor, limit, kind, archived | MCP catalog |
| `updog_email_consent_log` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_email_consent_suggested` | read | (none) | MCP catalog |
| `updog_email_consent_summary` | read | (none) | MCP catalog |
| `updog_email_import_campaign_preview` | write (confirm) | schema read in chat, not saved | MCP catalog |
| `updog_email_import_progress` | read | id, cursor | MCP catalog |
| `updog_email_managed_activate` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_email_managed_catalogue` | read | (none) | MCP catalog; called |
| `updog_email_managed_coming_up` | read | key | MCP catalog |
| `updog_email_managed_edition_skip` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_email_managed_import_confirmation` | read | input.submissionId, input.category, input.marketing.version, input.marketing.campaignIds, input.marketing.evidence.topic, input.marketing.evidence.method, in... | MCP catalog |
| `updog_email_managed_import_review` | read (INFERRED from name) | not paged | MCP tool list |
| `updog_email_managed_pause` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_email_managed_program_pause` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_email_managed_resume` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_email_managed_resume_preview` | read (INFERRED from name) | not paged | MCP tool list |
| `updog_email_managed_review` | read | id | MCP catalog |
| `updog_email_managed_review_items` | read | id, cursor, reason | MCP catalog |
| `updog_email_managed_review_start` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_email_managed_section_get` | read | key | MCP catalog |
| `updog_email_managed_sent` | read | key | MCP catalog |
| `updog_email_managed_wording_get` | read | key | MCP catalog |
| `updog_email_overview` | read | from, to | MCP catalog |
| `updog_email_permission_group` | read | selection, cursor | MCP catalog |
| `updog_email_preview_step` | read | id, reviewId, stepIndex | MCP catalog |
| `updog_email_report` | read | query | MCP catalog |
| `updog_email_send_projection` | read | id, runId, count, startsAt, stopsAt, timezone | MCP catalog |
| `updog_email_sender` | read | (none) | MCP catalog |
| `updog_email_sending_domain` | read | (none) | MCP catalog |
| `updog_email_sign_up_page` | read | (none) | MCP catalog |
| `updog_email_signature_defaults` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_email_signature_get` | read | id | MCP catalog |
| `updog_email_signatures` | read | (none) | MCP catalog |
| `updog_email_status` | read | (none) | MCP catalog |
| `updog_email_usage` | read | (none) | MCP catalog |
| `updog_email_weekly_report` | read | week | MCP catalog |
| `updog_loan_update_template_get` | read | milestone | MCP catalog |
| `updog_loan_updates_get` | read | (none) | MCP catalog; called |
| `updog_partner_updates_get` | read | (none) | MCP catalog |
| `updog_partner_updates_week_get` | read | (none) | MCP catalog |

### gateway (4)

| Tool | Kind | Inputs | Source |
|---|---|---|---|
| `updog_0_toolbox` | read gateway (cannot write) | see tool | MCP tool list |
| `updog_confirm_action` | write (confirms a pending action) | see tool | MCP tool list |
| `updog_get_action` | read | see tool | MCP tool list |
| `updog_get_capabilities` | read | see tool | MCP tool list |

### gifts (5)

| Tool | Kind | Inputs | Source |
|---|---|---|---|
| `updog_gift_order` | read | id | MCP catalog |
| `updog_gift_order_cancel` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_gift_orders` | read | contactId, state, cursor | MCP catalog |
| `updog_gift_product` | read | id | MCP catalog |
| `updog_gift_products` | read | (none) | MCP catalog |

### goals (8)

| Tool | Kind | Inputs | Source |
|---|---|---|---|
| `updog_goal_check_in` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_goal_check_in_undo` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_goal_create` | write (confirm) | schema read in chat, not saved | MCP catalog |
| `updog_goal_history` | read | id, today, periods | MCP catalog |
| `updog_goal_update` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_goals_history` | read | today, periods | MCP catalog |
| `updog_goals_list` | read | today | MCP catalog; called |
| `updog_setup_checklist_get` | read | (none) | MCP catalog |

### imports (5)

| Tool | Kind | Inputs | Source |
|---|---|---|---|
| `updog_import_check_duplicates` | read | rows | MCP catalog |
| `updog_import_duplicate_preview` | read | rows | MCP catalog |
| `updog_import_guide` | read (INFERRED from name) | not paged | MCP tool list |
| `updog_import_submit` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_imports_list` | read | (none) | MCP catalog |

### insights (7)

| Tool | Kind | Inputs | Source |
|---|---|---|---|
| `updog_home_activity_trend` | read | timezone, grain | MCP catalog |
| `updog_home_recruiting_summary` | read | timezone | MCP catalog |
| `updog_insights_effort` | read | timezone, today, lo, window | MCP catalog |
| `updog_insights_funnel` | read | timezone, today, lo, window | MCP catalog; called |
| `updog_insights_growth` | read | timezone, today, lo, window | MCP catalog |
| `updog_insights_overview` | read | timezone, today, lo, window | MCP catalog |
| `updog_wrapped_get` | read | month | MCP catalog |

### integrations (7)

| Tool | Kind | Inputs | Source |
|---|---|---|---|
| `updog_addresses_validate` | read | addresses | MCP catalog |
| `updog_arive_connection_status` | read | (none) | MCP catalog; called |
| `updog_bulk_text_status` | read | jobId | MCP catalog |
| `updog_phoneburner_status` | read | (none) | MCP catalog |
| `updog_retr_contact_sync_stats` | write (confirm) | schema read in chat, not saved | MCP catalog |
| `updog_retr_pending_dismiss` | write (confirm) | schema read in chat, not saved | MCP catalog |
| `updog_retr_pending_list` | read | kind | MCP catalog |

### journeys (22)

| Tool | Kind | Inputs | Source |
|---|---|---|---|
| `updog_contact_journey_runs` | read | contactId | MCP catalog |
| `updog_journey_archive` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_journey_create` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_journey_crowded_days_get` | read | (none) | MCP catalog |
| `updog_journey_duplicate` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_journey_get` | read | journeyId | MCP catalog; called |
| `updog_journey_home_tasks` | read | (none) | MCP catalog |
| `updog_journey_open_loans_get` | read | journeyId | MCP catalog |
| `updog_journey_open_loans_start` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_journey_review_get` | read | dueId | MCP catalog |
| `updog_journey_run_cancel` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_journey_run_get` | read | runId | MCP catalog |
| `updog_journey_run_pause` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_journey_run_resume` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_journey_run_start` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_journey_save` | write (confirm) | schema read in chat, not saved | MCP catalog |
| `updog_journey_step_advance` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_journey_switch` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_journey_task_rails` | read | (none) | MCP catalog |
| `updog_journey_working_hours_get` | read | (none) | MCP catalog |
| `updog_journey_working_hours_update` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_journeys_list` | read | (none) | MCP catalog; called |

### landing-pages (6)

| Tool | Kind | Inputs | Source |
|---|---|---|---|
| `updog_landing_page_draft_create` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_landing_page_get` | read | id | MCP catalog |
| `updog_landing_page_numbers` | read | id, period | MCP catalog |
| `updog_landing_page_request_create` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_landing_page_requests_list` | read | (none) | MCP catalog |
| `updog_landing_pages_list` | read | (none) | MCP catalog |

### leads (19)

| Tool | Kind | Inputs | Source |
|---|---|---|---|
| `updog_lead_arive_convert` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_lead_arive_create_or_retry` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_lead_arive_get` | read | leadId | MCP catalog |
| `updog_lead_arive_update` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_lead_create` | write (confirm) | schema read in chat, not saved | MCP catalog |
| `updog_lead_credit_report_date_set` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_lead_duplicates` | read | leadId | MCP catalog |
| `updog_lead_get` | read | leadId | MCP catalog |
| `updog_lead_impacts` | read | leadId, pageSize, cursor | MCP catalog |
| `updog_lead_link_loan` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_lead_loan_details_update` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_lead_loan_fields_update` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_lead_loan_get` | read | leadId | MCP catalog |
| `updog_lead_received_date_set` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_lead_revive` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_lead_score_history` | read | leadId, dateRange | MCP catalog |
| `updog_lead_unlink_loan` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_lead_update_status` | write (confirm) | schema read in chat, not saved | MCP catalog |
| `updog_leads_list` | read | status, pageSize, cursor | MCP catalog; called |

### loans (26)

| Tool | Kind | Inputs | Source |
|---|---|---|---|
| `updog_insurance_quotes_get` | read | (none) | MCP catalog |
| `updog_loan_buyer_agent_set` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_loan_co_borrower_add` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_loan_co_borrower_remove` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_loan_comparison_create` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_loan_comparison_get` | read | id | MCP catalog |
| `updog_loan_comparisons_list` | read | (none) | MCP catalog |
| `updog_loan_fields_update` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_loan_insurance_quote_get` | read | loanId | MCP catalog |
| `updog_loan_lead_match_answer` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_loan_listing_agent_set` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_loan_referral_answer` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_loan_referral_partner_set` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_loan_sources_list` | read | (none) | MCP catalog; called |
| `updog_loans_lead_matches` | read | (none) | MCP catalog |
| `updog_loans_referral_review` | read | (none) | MCP catalog |
| `updog_loans_search` | read | q | MCP catalog |
| `updog_pipeline_list` | read | tab, window, q, stage, purpose, type, agent, closing, lock, setAside, sort, pageSize, cursor | MCP catalog; called |
| `updog_pipeline_loan_documents` | read | id | MCP catalog |
| `updog_pipeline_loan_get` | read | id | MCP catalog |
| `updog_pipeline_loan_narrative_get` | read | id | MCP catalog |
| `updog_pipeline_loan_narrative_update` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_pipeline_loan_status_move` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_refi_opportunities_list` | read | comp | MCP catalog; called |
| `updog_uploaded_loan_get` | read | id | MCP catalog |
| `updog_uploaded_loan_update` | write (INFERRED from name) | not paged | MCP tool list |

### message-templates (4)

| Tool | Kind | Inputs | Source |
|---|---|---|---|
| `updog_message_template_create` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_message_template_delete` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_message_template_update` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_message_templates_list` | read | (none) | MCP catalog |

### notes (6)

| Tool | Kind | Inputs | Source |
|---|---|---|---|
| `updog_contact_notes_get` | read | contactId, pageSize, cursor | MCP catalog |
| `updog_contacts_notes_get` | read | contactIds | MCP catalog |
| `updog_note_create` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_note_delete` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_note_get` | read | id | MCP catalog |
| `updog_note_update` | write (INFERRED from name) | not paged | MCP tool list |

### organization (1)

| Tool | Kind | Inputs | Source |
|---|---|---|---|
| `updog_organization_users` | read | (none) | MCP catalog |

### other (11)

| Tool | Kind | Inputs | Source |
|---|---|---|---|
| `updog_gifts_send` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_keep_going_start` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_keep_going_stop` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_notes_bulk_create` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_todo_complete` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_todo_create` | write (confirm) | schema read in chat, not saved | MCP catalog |
| `updog_todo_delete` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_todo_reopen` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_todo_schedule` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_todo_update` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_user_mark_seen` | write (INFERRED from name) | not paged | MCP tool list |

### recruiting (11)

| Tool | Kind | Inputs | Source |
|---|---|---|---|
| `updog_recruit_create` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_recruit_get` | read | id, by, timezone | MCP catalog |
| `updog_recruit_move` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_recruit_snooze` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_recruit_sync_production` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_recruit_unsnooze` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_recruit_update` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_recruiting_settings_get` | read | (none) | MCP catalog |
| `updog_recruiting_settings_update` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_recruits_list` | read | stage, snoozed, q, timezone | MCP catalog |
| `updog_recruits_search` | read | q | MCP catalog |

### relationships (16)

| Tool | Kind | Inputs | Source |
|---|---|---|---|
| `updog_relationship_duplicates` | read | id | MCP catalog |
| `updog_relationship_impacts` | read | id, pageSize, cursor | MCP catalog |
| `updog_relationship_network` | read | (none) | MCP catalog |
| `updog_relationship_referrals` | read | id | MCP catalog |
| `updog_relationship_referred_loans` | read | id | MCP catalog |
| `updog_relationship_score_history` | read | id, dateRange | MCP catalog |
| `updog_relationship_score_stats` | read | id | MCP catalog |
| `updog_relationship_start_tracking` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_relationship_stop_tracking` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_relationship_team` | read | id | MCP catalog |
| `updog_relationship_update` | write (confirm) | schema read in chat, not saved | MCP catalog |
| `updog_relationship_validate` | read | id | MCP catalog |
| `updog_relationships_brokerages` | read | (none) | MCP catalog |
| `updog_relationships_list` | read | pageSize, cursor, dateRange | MCP catalog; called |
| `updog_relationships_starred` | read | pageSize, cursor | MCP catalog |
| `updog_relationships_trending` | read | pageSize, cursor, trendDirection | MCP catalog |

### social (45)

| Tool | Kind | Inputs | Source |
|---|---|---|---|
| `updog_leaderboard_get` | read | board, window, from, to, league, timezone | MCP catalog |
| `updog_leaderboard_standing` | read | board, window, from, to, league, timezone | MCP catalog |
| `updog_league_board_change` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_league_chat_mark_read` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_league_chat_read` | read | id, before | MCP catalog |
| `updog_league_create` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_league_delete` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_league_get` | read | id | MCP catalog |
| `updog_league_invitable_people` | read | id | MCP catalog |
| `updog_league_invite_accept` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_league_invite_decline` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_league_invite_link_preview` | read | token | MCP catalog |
| `updog_league_invite_people` | read (INFERRED from name) | not paged | MCP tool list |
| `updog_league_invites_list` | read | (none) | MCP catalog |
| `updog_league_join` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_league_join_by_link` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_league_leave_or_remove_member` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_league_members_list` | read | id | MCP catalog |
| `updog_league_message_send` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_league_power_hours` | read | id | MCP catalog |
| `updog_league_prizes_get` | read | id | MCP catalog |
| `updog_league_season_standings` | read | id, key | MCP catalog |
| `updog_league_seasons_list` | read | id, limit, before | MCP catalog |
| `updog_league_top_finishes` | read | (none) | MCP catalog |
| `updog_leagues_list` | read | (none) | MCP catalog |
| `updog_power_hour_accept` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_power_hour_call_log` | read | roomId | MCP catalog |
| `updog_power_hour_cancel` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_power_hour_create` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_power_hour_decline` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_power_hour_get` | read | roomId | MCP catalog |
| `updog_power_hour_invite_people` | read (INFERRED from name) | not paged | MCP tool list |
| `updog_power_hour_invites` | read | (none) | MCP catalog |
| `updog_power_hour_leaderboard` | read | roomId | MCP catalog |
| `updog_power_hour_message_send` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_power_hour_messages` | read | roomId, since | MCP catalog |
| `updog_power_hour_series_list` | read | (none) | MCP catalog |
| `updog_power_hour_update` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_power_hours_list` | read | (none) | MCP catalog |
| `updog_prizes_list` | read | (none) | MCP catalog |
| `updog_social_blocks_list` | read | (none) | MCP catalog |
| `updog_social_connections_list` | read | (none) | MCP catalog |
| `updog_social_coworkers_list` | read | (none) | MCP catalog |
| `updog_social_people_search` | read | q | MCP catalog |
| `updog_social_profile_get` | read | (none) | MCP catalog |

### social-posts (16)

| Tool | Kind | Inputs | Source |
|---|---|---|---|
| `updog_social_block` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_social_connection_accept` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_social_connection_remove` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_social_connection_request` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_social_invite_coworkers` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_social_join` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_social_leave` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_social_post_draft_create` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_social_post_files` | read | id | MCP catalog |
| `updog_social_post_get` | read | id | MCP catalog |
| `updog_social_post_ideas` | read | (none) | MCP catalog |
| `updog_social_post_library` | read | (none) | MCP catalog |
| `updog_social_post_results` | read | month | MCP catalog |
| `updog_social_post_week_approve` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_social_posts_list` | read | tab, week, month, cursor, ready | MCP catalog |
| `updog_social_unblock` | write (INFERRED from name) | not paged | MCP tool list |

### support (4)

| Tool | Kind | Inputs | Source |
|---|---|---|---|
| `updog_help_guides_search` | read | q, area | MCP catalog |
| `updog_help_request_submit` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_help_requests_list` | read | (none) | MCP catalog |
| `updog_whats_new_get` | read | (none) | MCP catalog |

### texts (4)

| Tool | Kind | Inputs | Source |
|---|---|---|---|
| `updog_contact_texts` | read | contact, pageSize, cursor | MCP catalog |
| `updog_group_text_write` | write (INFERRED from name) | not paged | MCP tool list |
| `updog_mac_status` | read | (none) | MCP catalog; called |
| `updog_text_write` | write (no confirm; stages a text the LO must send) | schema read in chat, not saved | MCP catalog |

### todos (1)

| Tool | Kind | Inputs | Source |
|---|---|---|---|
| `updog_todos_list` | read | (none) | MCP catalog; called |

### video-messages (2)

| Tool | Kind | Inputs | Source |
|---|---|---|---|
| `updog_video_message_get` | read | id | MCP catalog |
| `updog_video_messages_list` | read | (none) | MCP catalog |
