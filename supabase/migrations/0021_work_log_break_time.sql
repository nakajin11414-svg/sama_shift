-- ============================================================
-- 個別の休憩を「開始〜終了の時刻」で入れる
--   work_logs.break_start / break_end : 個別に決めた休憩の時刻（break_custom が true のときに使う）
--   break_min にはこの2つから計算した分数を入れる（実働の計算は今までどおり break_min を使う）
-- 0019 を実行済みのプロジェクトで、SQL Editor に貼り付けて実行してください。何度実行しても安全です
-- ============================================================

alter table public.work_logs add column if not exists break_start time;
alter table public.work_logs add column if not exists break_end time;
