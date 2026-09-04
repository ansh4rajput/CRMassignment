begin;

create index if not exists assignments_deadline_idx
  on public.assignments (deadline);

create index if not exists assignments_status_idx
  on public.assignments (status);

create index if not exists assignments_priority_idx
  on public.assignments (priority);

create index if not exists assignments_client_id_idx
  on public.assignments (client_id);

create index if not exists assignments_assigned_writer_id_idx
  on public.assignments (assigned_writer_id);

create index if not exists files_assignment_created_at_idx
  on public.files (assignment_id, created_at desc);

create index if not exists payments_assignment_id_idx
  on public.payments (assignment_id);

create index if not exists payments_created_at_idx
  on public.payments (created_at desc);

create index if not exists timeline_events_created_at_idx
  on public.timeline_events (created_at desc);

create index if not exists timeline_events_assignment_created_at_idx
  on public.timeline_events (assignment_id, created_at desc);

create index if not exists assignments_status_deadline_idx
  on public.assignments (status, deadline);

commit;
