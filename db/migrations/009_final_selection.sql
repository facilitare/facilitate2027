-- Final selection: the working columns the selection team kept in a spreadsheet.
alter table applications add column if not exists selection_status text
  check (selection_status in ('deffo_accept','likely_accept','undecided','on_hold','likely_reject','deffo_reject'));
alter table applications add column if not exists selection_topic text;
alter table applications add column if not exists selection_note text;
alter table applications add column if not exists selection_agreed boolean not null default false;
alter table applications add column if not exists email_drafted_at timestamptz;
alter table applications add column if not exists email_sent_at timestamptz;
