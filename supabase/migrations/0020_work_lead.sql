-- ============================================================
-- 店舗責任者: 管理者画面には入れないが、所属店舗の「実働時間」だけ見て入力できる人
--   staff.work_lead : true ならその人（LINE連携済み・在籍中）は所属店舗の実働を見て入力できる
--   できること  : 実働の表を見る・日ごとの実働入力（終業・通しの休憩・デリバリー担当）・一人ずつの修正・CSV
--   できないこと: 締め確定・解除、締め日・支給日の設定、シフトの出勤・休み、区分・定休日・募集の変更
-- 0019 を実行済みのプロジェクトで、SQL Editor に貼り付けて実行してください。何度実行しても安全です
-- ============================================================

alter table public.staff add column if not exists work_lead boolean not null default false;

-- ログイン中の人が、その店舗の店舗責任者か
create or replace function public.is_work_lead(p_store uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.staff s
    join public.staff_stores ss on ss.staff_id = s.id
    where s.profile_id = auth.uid() and s.active and s.work_lead and ss.store_id = p_store);
$$;

-- 実働（個別に直した分）: 所属店舗のシフトの分だけ見て書ける（締め確定の期間は 0016 のトリガーで止まる）
drop policy if exists "work_logs_select_lead" on public.work_logs;
drop policy if exists "work_logs_write_lead" on public.work_logs;
create policy "work_logs_select_lead" on public.work_logs for select to authenticated
  using (exists (select 1 from public.requests r where r.id = request_id and public.is_work_lead(r.store_id)));
create policy "work_logs_write_lead" on public.work_logs for all to authenticated
  using (exists (select 1 from public.requests r where r.id = request_id and public.is_work_lead(r.store_id)))
  with check (exists (select 1 from public.requests r where r.id = request_id and public.is_work_lead(r.store_id)));

-- 日ごとの実働入力（day_settings.work_hours / delivery）: 所属店舗の分だけ書ける
drop policy if exists "day_settings_insert_lead" on public.day_settings;
drop policy if exists "day_settings_update_lead" on public.day_settings;
create policy "day_settings_insert_lead" on public.day_settings for insert to authenticated
  with check (public.is_work_lead(store_id));
create policy "day_settings_update_lead" on public.day_settings for update to authenticated
  using (public.is_work_lead(store_id)) with check (public.is_work_lead(store_id));

-- 管理者以外は work_hours / delivery 以外の列（区分・定休日・募集など）を変えられない
create or replace function public.day_settings_guard_lead()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.is_manager() then return new; end if;
  if tg_op = 'INSERT' then
    if new.day_type is not null or new.recruit or new.closed is not null then
      raise exception '実働の入力以外は管理者だけが変更できます';
    end if;
  elsif (to_jsonb(new) - 'work_hours' - 'delivery') is distinct from (to_jsonb(old) - 'work_hours' - 'delivery') then
    raise exception '実働の入力以外は管理者だけが変更できます';
  end if;
  return new;
end $$;
drop trigger if exists day_settings_guard_lead on public.day_settings;
create trigger day_settings_guard_lead before insert or update on public.day_settings
  for each row execute function public.day_settings_guard_lead();
