-- INSERT ... RETURNING prüft die SELECT-Policy, bevor der AFTER-Trigger den Ersteller
-- als Admin einträgt. Deshalb darf der Ersteller seine Gruppe immer sehen.
drop policy groups_select on groups;
create policy groups_select on groups for select using (is_member(id) or created_by = auth.uid());
