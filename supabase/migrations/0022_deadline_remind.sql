-- ============================================================
-- 締切当日の朝9時（日本時間）に、シフト希望のリマインドをLINEで自動送信する
--   month_settings.reminded_for : リマインドを送った締切日（締切日を変えたら、新しい締切日の朝にもう一度送る）
--   pg_cron / pg_net            : 毎朝 Edge Function line-remind を呼ぶのに使う
-- 実行したあと、README の「締切当日のリマインド」のSQL（毎朝の予約）も実行してください
-- 何度実行しても安全です
-- ============================================================

alter table public.month_settings add column if not exists reminded_for date;

create extension if not exists pg_cron;
create extension if not exists pg_net;
