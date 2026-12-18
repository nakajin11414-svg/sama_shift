// 締切当日のリマインド: 今日（日本時間）がシフト希望の締切の店舗・月を探し、その店舗のスタッフにLINEで送る
// 毎朝9時（日本時間 = UTC 0時）に pg_cron から呼ぶ（README「締切当日のリマインド」参照）
// ログインした人ではなく pg_cron から呼ぶので Verify JWT はオフにし、代わりに x-cron-secret ヘッダーで確認する
// 同じ締切日には1回だけ送る（month_settings.reminded_for に送った締切日を保存）
// 友だち追加していない人には送れないので、プロフィール取得（404 = 未追加）で確認してから送る
// Secrets: LINE_MESSAGING_TOKEN（必須）、CRON_SECRET（必須・pg_cron と同じ値）、APP_URL（任意・本文の最後に付ける）

import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const LINE_TOKEN = Deno.env.get("LINE_MESSAGING_TOKEN") ?? "";
const CRON_SECRET = Deno.env.get("CRON_SECRET") ?? "";
const APP_URL = Deno.env.get("APP_URL") ?? "";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

// 表示用（line-notify と同じ表記）
const WD = ["日", "月", "火", "水", "木", "金", "土"];
const fmtDate = (k: string) => {
  const [y, m, d] = k.split("-").map(Number);
  return `${m}/${d}(${WD[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]})`;
};
// 日本時間の今日 "YYYY-MM-DD"
const todayJst = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

// 友だち追加しているか（プロフィールが取れれば追加済み、404 なら未追加・ブロック）
async function isFriend(userId: string): Promise<boolean> {
  const res = await fetch(`https://api.line.me/v2/bot/profile/${encodeURIComponent(userId)}`, {
    headers: { Authorization: `Bearer ${LINE_TOKEN}` },
  });
  if (res.status === 404) return false;
  if (!res.ok) throw new Error(`LINEのプロフィール取得に失敗しました（${res.status}）: ${await res.text()}`);
  return true;
}

async function multicast(to: string[], text: string) {
  for (let i = 0; i < to.length; i += 500) {
    const res = await fetch("https://api.line.me/v2/bot/message/multicast", {
      method: "POST",
      headers: { Authorization: `Bearer ${LINE_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ to: to.slice(i, i + 500), messages: [{ type: "text", text }] }),
    });
    if (!res.ok) throw new Error(`LINEの送信に失敗しました（${res.status}）: ${await res.text()}`);
  }
}

Deno.serve(async (req) => {
  try {
    if (!CRON_SECRET || req.headers.get("x-cron-secret") !== CRON_SECRET) return json({ error: "forbidden" }, 403);
    if (!LINE_TOKEN) return json({ error: "LINE_MESSAGING_TOKEN が設定されていません" }, 500);
    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });

    // 今日が締切で、この締切日のリマインドをまだ送っていない店舗・月
    const today = todayJst();
    const { data: due, error } = await admin.from("month_settings").select("store_id, month, deadline, reminded_for").eq("deadline", today);
    if (error) return json({ error: "締切の取得に失敗しました", detail: error.message }, 500);
    const todo = (due ?? []).filter((d) => d.reminded_for !== d.deadline);

    const now = new Date().toISOString();
    const results = [];
    for (const d of todo) {
      const { data: store } = await admin.from("stores").select("name").eq("id", d.store_id).maybeSingle();
      if (!store) continue;
      const [y, m] = String(d.month).split("-").map(Number);
      let text = `【締切日のお知らせ】${store.name}\n今日 ${fmtDate(d.deadline)} は${y}年${m}月分のシフト希望の締切です！\nまだの方は今日中に${APP_URL ? "以下のURLから" : "アプリから"}入力をお願いします！`;
      if (APP_URL) text += `\n${APP_URL}`;

      // 宛先: その店舗に所属する、在籍中で LINE 連携済みのスタッフ
      const { data: ms, error: e1 } = await admin.from("staff_stores").select("staff_id").eq("store_id", d.store_id);
      if (e1) throw new Error(`所属の取得に失敗しました: ${e1.message}`);
      const ids = (ms ?? []).map((x) => x.staff_id);
      const { data: staff, error: e2 } = ids.length
        ? await admin.from("staff").select("id, name, profile_id").eq("active", true).not("profile_id", "is", null).in("id", ids)
        : { data: [], error: null };
      if (e2) throw new Error(`名簿の取得に失敗しました: ${e2.message}`);
      const pids = (staff ?? []).map((s) => s.profile_id as string);
      const { data: profs, error: e3 } = pids.length
        ? await admin.from("profiles").select("id, line_user_id").in("id", pids)
        : { data: [], error: null };
      if (e3) throw new Error(`プロフィールの取得に失敗しました: ${e3.message}`);
      const lineOf = Object.fromEntries((profs ?? []).map((p) => [p.id, p.line_user_id]));
      const targets = (staff ?? []).filter((s) => lineOf[s.profile_id as string]);

      // 友だち追加の確認と保存
      const friends: string[] = [], friendPids: string[] = [], notFriendPids: string[] = [], notFriend: string[] = [];
      for (const s of targets) {
        const lid = lineOf[s.profile_id as string] as string;
        if (await isFriend(lid)) { friends.push(lid); friendPids.push(s.profile_id as string); }
        else { notFriendPids.push(s.profile_id as string); notFriend.push(s.name); }
      }
      if (friendPids.length) await admin.from("profiles").update({ line_friend: true, line_friend_checked_at: now }).in("id", friendPids);
      if (notFriendPids.length) await admin.from("profiles").update({ line_friend: false, line_friend_checked_at: now }).in("id", notFriendPids);

      // 同じLINEアカウントに2回送らないように重複を除く
      const to = [...new Set(friends)];
      if (to.length) await multicast(to, text);
      const { error: e4 } = await admin.from("month_settings").update({ reminded_for: d.deadline }).eq("store_id", d.store_id).eq("month", d.month);
      if (e4) throw new Error(`送信しましたが、送信済みの保存に失敗しました: ${e4.message}`);
      results.push({ store: store.name, month: d.month, sent: to.length, not_friend: notFriend });
    }
    return json({ ok: true, today, results });
  } catch (e) {
    return json({ error: "予期しないエラー", detail: String(e) }, 500);
  }
});
