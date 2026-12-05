-- 014_chat_titled_by.sql
--
-- records who gave each chat its title.
--
-- model:
--   * chats.titled_by is 'user' once the user has named the chat and
--     'assistant' once an assistant has. NULL means the chat still has the
--     title it was created with.
--   * an assistant names a chat only while titled_by is not 'user', so a name
--     the user chose is never replaced.
--
-- key design choices:
--   * a column, not a key in chats.metadata: the rule above is one condition
--     on the update that renames, so two renames cannot race past it.
--   * every chat that exists before this migration becomes 'user'. nothing
--     recorded who named them, and a title that cannot be attributed is
--     treated as the user's.
--   * existing rows are filled by a column default that is then dropped, not
--     by an update: an update would fire trg_chats_updated_at and mark every
--     chat as changed now.

begin;

-------------------------------------------------------------------------------
-- 1. chats.titled_by
-------------------------------------------------------------------------------
alter table chats
    add column titled_by varchar(16) default 'user'
        check (titled_by in ('user', 'assistant'));

alter table chats
    alter column titled_by drop default;

comment on column chats.titled_by is
    'who gave the chat its title: user or assistant. NULL while it has the title it was created with.';

-------------------------------------------------------------------------------
-- 2. record this migration
-------------------------------------------------------------------------------
insert into schema_migrations (version, name)
values (14, '014_chat_titled_by')
on conflict (version) do nothing;

commit;
