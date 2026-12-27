-- 0018_vip_prices.sql
-- Additive: display prices for VIP plans (edited from Admin > System settings).
-- Payments themselves are not wired yet; these prices are what the VIP page shows.

insert into public.system_settings (key, value) values
  ('vip_monthly_price', '"$4.99"'::jsonb),
  ('vip_yearly_price', '"$39.99"'::jsonb),
  ('vip_lifetime_price', '"$99.99"'::jsonb)
on conflict (key) do nothing;
