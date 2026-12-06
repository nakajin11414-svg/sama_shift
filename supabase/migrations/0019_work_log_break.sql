-- ============================================================
-- 実働の休憩を一人ずつ決められるようにする
--   work_logs.break_custom : true なら break_min（個別に決めた休憩）をそのまま使う
--                            false なら、これまでどおり枠と日ごとの入力から休憩を計算する
-- SQL Editor に貼り付けて実行してください。何度実行しても安全です
-- ============================================================

alter table public.work_logs add column if not exists break_custom boolean not null default false;
