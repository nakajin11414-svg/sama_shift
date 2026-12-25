# シフト表アプリ セットアップ手順

LINEログインで使うシフト希望・承認・公開アプリです。
構成: React (Vite) ＋ Supabase（DB・認証・Edge Function）＋ Vercel（公開）。

## 既にv1を動かしている場合（v2への更新）

1. Supabase の **SQL Editor** で `supabase/migrations/0002_stores_prep_announcements_worklogs.sql` を実行する（既存のデータは「本店」という店舗に引き継がれます）。続けて `0003_day_work_hours.sql`、`0004_day_delivery.sql`、`0005_staff_skills.sql`、`0006_staff_position.sql`、`0007_closed_days.sql`、`0008_deadline_change_requests.sql`、`0009_employee_days_off.sql`、`0010_request_desired.sql`、`0011_office_day.sql`、`0012_day_off_wish.sql`、`0013_trainee.sql`、`0014_line_notify.sql`、`0015_announcement_media.sql`、`0016_pay_period.sql`、`0017_manager_notify.sql`、`0018_store_staff_order.sql`、`0023_auto_rules.sql`、`0024_request_assigned.sql` も実行する（実働時間の一括入力・デリバリー担当・できる仕事・役職・定休日・締切と変更依頼・社員の休み日数・枠を変えての出勤・事務日・運営と社員の休み希望・研修中・LINE通知・お知らせの画像と動画・給与期間で実働を管理する・LINE通知を管理者に分けて送る・店舗ごとの並び順・シフトの自動作成・印刷の「希望のみ」の機能の追加用）
2. GitHub のファイルをこのフォルダの内容で置き換える（`src/` 以下と `package.json`）
3. Edge Function `unlink-line` を追加する（下の「4. Edge Function」参照。LINE連携の解除に使います）。LINE通知を使う場合は `line-notify` も追加する（下の「LINE通知」参照）
4. Vercel が自動で再デプロイするのを待つ

## 新規セットアップ

### 1. コードを GitHub に置く
新しいリポジトリを作り、このフォルダの中身をそのままアップロード（`node_modules` と `.env` は除く）。

### 2. Supabase
1. **New project**（リージョンは Northeast Asia (Tokyo)）
2. **SQL Editor** で `supabase/migrations/0001_schema.sql` を実行、続けて `0002_...sql`、`0003_...sql`、`0004_...sql`、`0005_...sql`、`0006_...sql`、`0007_...sql`、`0008_...sql`、`0009_...sql`、`0010_...sql`、`0011_...sql`、`0012_...sql`、`0013_...sql`、`0014_...sql`、`0015_...sql`、`0016_...sql`、`0017_...sql`、`0018_...sql` の順に実行
3. **Authentication → Providers → Email** が有効であることを確認（メールは送りません。セッション発行に内部で使うだけ）
4. **Project Settings → API** の Project URL と `anon` キーをメモ

### 3. LINE Developers
1. プロバイダーを作成 → **LINEログイン** チャネルを作成（アプリタイプ: ウェブアプリ）
2. **チャネル基本設定** のチャネルIDとチャネルシークレットをメモ
3. **LINEログイン設定** のコールバックURLに `https://<あなたのアプリ>.vercel.app/callback` を登録
4. チャネルを「開発中」→「公開済み」にする

### 4. Edge Function
ダッシュボードの **Edge Functions → Deploy a new function** で名前を `line-login` にし、`supabase/functions/line-login/index.ts` の内容を貼って Deploy。
**Secrets** に `LINE_CHANNEL_ID` と `LINE_CHANNEL_SECRET` を追加し、関数の設定で **Verify JWT** をオフにする。

続けて同じ手順で、名前を `unlink-line` にして `supabase/functions/unlink-line/index.ts` を Deploy（LINE連携の解除用。こちらは **Verify JWT はオンのまま**、Secrets の追加も不要）。

### 5. Vercel
リポジトリを選び、Framework Preset は **Vite**。Environment Variables に次の3つを追加して Deploy。

| 名前 | 値 |
|---|---|
| `VITE_SUPABASE_URL` | Supabase の Project URL |
| `VITE_SUPABASE_ANON_KEY` | Supabase の anon キー |
| `VITE_LINE_CHANNEL_ID` | LINE のチャネルID |

### 6. 運用開始
1. 管理者になる人が最初にログインする（最初の人が自動で管理者）
2. 「管理者 → 店舗・基準人数」で店舗を確認・追加
3. 「スタッフ名簿」で名前を作る、または URL を LINE グループに送ってログインしてもらい、登録待ちから登録
4. 名簿で所属店舗と「できる仕事」（デリバリー・厨房）を設定

## LINE通知

お知らせ・シフト公開・募集をスタッフに、変更依頼・募集への希望を管理者に、LINE公式アカウント（Messaging API）から本人のLINEに送る機能です。使わない場合は設定不要です（0014 と 0017 のSQLだけは実行してください）。

**更新するとき:** `supabase/functions/line-notify/index.ts` を変更したら、ダッシュボードの Edge Functions → `line-notify` → Code に貼り直して Deploy してください（Secrets はそのまま）。

### 1. Messaging API チャネルを作る
1. [LINE Official Account Manager](https://manager.line.biz/) で公式アカウントを作成する。**LINEログインのチャネルと同じプロバイダー**を選ぶこと（プロバイダーが違うとユーザーIDが一致せず、送れません）
2. Official Account Manager の **設定 → Messaging API** で「Messaging APIを利用する」→ 同じプロバイダーを選ぶ
3. [LINE Developers](https://developers.line.biz/) でそのプロバイダーに **Messaging API** チャネルができているので、**Messaging API設定** の「チャネルアクセストークン（長期）」を発行してメモ
4. 応答メッセージ・あいさつメッセージは必要に応じて Official Account Manager で設定（オフにしても通知は届きます）
5. 公式アカウントのベーシックID（`@` から始まるID）をメモ

### 2. ログインチャネルとリンクする（任意・推奨）
LINE Developers の **LINEログインチャネル → チャネル基本設定 → リンクされたLINE公式アカウント** で、上の公式アカウントを選ぶ。
ログイン画面で「友だち追加」のオプションが出せるようになります。リンクしなくても、同じプロバイダーなら通知は送れます。

### 3. Edge Function と Secrets
1. **Edge Functions → Deploy a new function** で名前を `line-notify` にし、`supabase/functions/line-notify/index.ts` の内容を貼って Deploy（**Verify JWT はオンのまま**）
2. **Edge Functions → Secrets** に次を追加

| 名前 | 値 |
|---|---|
| `LINE_MESSAGING_TOKEN` | 1-3 のチャネルアクセストークン（必須） |
| `APP_URL` | アプリのURL（例 `https://<あなたのアプリ>.vercel.app`）。任意。メッセージの最後に付きます |

### 4. アプリ側の設定
「管理者 → スタッフ名簿」の一番上の「LINE通知」に公式アカウントID（`@` の後ろ）を入れ、表示される友だち追加リンクをスタッフに送ります。使い方は管理者マニュアルの「LINE通知」を参照。

- 送れるのは公式アカウントを友だち追加した人だけです（送る前に自動で確認し、名簿に「通知○／✕」を表示します）
- 無料プランでは月の送信数に上限があります（1人に1通 = 1通。お知らせを30人に送ると30通）。上限は Official Account Manager で確認してください

### 5. 締切当日のリマインド（任意）
シフト希望の締切日の朝9時（日本時間）に、その店舗のスタッフへ「今日は締切です」とLINEで自動送信します。締切日を設定している店舗・月すべてが対象で、同じ締切日には1回だけ送ります（締切日を変えると、新しい締切日の朝にもう一度送ります）。

1. SQL Editor で `supabase/migrations/0022_deadline_remind.sql` を実行する
2. 合言葉を決める（推測されにくい長い英数字。例: パスワード生成ツールで32文字）
3. **Edge Functions → Secrets** に `CRON_SECRET` = 2 の合言葉 を追加（`LINE_MESSAGING_TOKEN`・`APP_URL` は line-notify と共通）
4. **Edge Functions → Deploy a new function** で名前を `line-remind` にし、`supabase/functions/line-remind/index.ts` の内容を貼って Deploy。関数の設定で **Verify JWT をオフ** にする（合言葉で確認します）
5. SQL Editor で次を実行する（`<PROJECT_REF>` はプロジェクトURL `https://xxxx.supabase.co` の `xxxx`、`<CRON_SECRET>` は 2 の合言葉）

```sql
select cron.schedule(
  'line-deadline-remind',
  '0 0 * * *',  -- 毎日 UTC 0:00 = 日本時間 9:00
  $$ select net.http_post(
       url := 'https://<PROJECT_REF>.supabase.co/functions/v1/line-remind',
       headers := '{"Content-Type": "application/json", "x-cron-secret": "<CRON_SECRET>"}'::jsonb,
       body := '{}'::jsonb
     ) $$
);
```

- 止めるとき: `select cron.unschedule('line-deadline-remind');`
- 送れたかの確認: **Edge Functions → line-remind → Logs**（`results` に店舗ごとの送信人数）。予約の実行履歴は `select * from cron.job_run_details order by start_time desc limit 10;`

## 開発メモ
- ローカル: `.env.example` を `.env` にコピーして値を入れ、`npm install && npm run dev`
- 日本の祝日（振替休日・国民の休日を含む）は自動で「土日祝」になります。それ以外の日は店舗の `holidays`（SQL）か、承認画面で日ごとに「土日祝」に切り替え
- 時間指定の希望は、店舗ごとに設定した枠の時間帯（仕込み 9〜10:30、ランチ 10:30〜15、ディナー 17〜22 が初期値）と重なる枠に数えます
- マニュアルは `src/content/*.md` を編集するだけで更新されます

## 困ったとき
| 症状 | 確認するところ |
|---|---|
| LINEでログイン→「400 Bad Request」 | LINE のコールバックURLが完全一致しているか |
| 「LINEのトークン取得に失敗」 | Edge Function の Secrets、Verify JWT がオフか |
| 自分以外がログインできない | LINE チャネルが「公開済み」か |
| 読み込みエラー | SQL（0001〜0024）が最後まで実行されているか |
| LINE通知で「LINE_MESSAGING_TOKEN が設定されていません」 | `line-notify` の Secrets |
| 締切当日のリマインドが届かない | 0022 のSQLと予約のSQLを実行したか、`line-remind` の Verify JWT がオフか、Secrets の `CRON_SECRET` と予約のSQLの合言葉が同じか |
| LINE通知で「今月のLINE送信数が足りない／上限に達した」 | 無料プランの月の送信数を使い切った。翌月1日に戻る。急ぐなら Official Account Manager → 利用と請求 でプランを変更 |
| LINE通知で全員「通知✕」になる | 公式アカウントがLINEログインのチャネルと同じプロバイダーか、友だち追加されているか |
| 他の人の操作が自動反映されない | Database → Publications → supabase_realtime で各テーブルをオン |
