-- Funktionen nicht für Abgemeldete; Trigger-Funktionen gar nicht per API aufrufbar.
-- Angemeldete brauchen EXECUTE auf den Hilfsfunktionen, weil die RLS-Policies sie aufrufen.
revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function
  public.is_member(uuid), public.is_admin(uuid), public.shares_group(uuid),
  public.is_run_shopper(uuid), public.is_run_member(uuid),
  public.order_run(uuid), public.order_owner(uuid), public.run_accepts_orders(uuid),
  public.receipt_run(text),
  public.get_shopper_payout(uuid), public.get_invite(text), public.join_group(text),
  public.rotate_invite(uuid), public.run_order_stats(uuid)
to authenticated;

-- Neue Funktionen künftig nicht automatisch für alle freigeben
alter default privileges in schema public revoke execute on functions from public, anon;
