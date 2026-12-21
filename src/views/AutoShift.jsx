import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/data.js";
import { parseRules, solve, RULE_EXAMPLES, DEFAULT_EMP_SLOT } from "../lib/autoshift.js";
import { PARTS, LINE, RED, NAVY, STATUS, OFF_WISH, fmt, pad, dayColor, slotShort, slotStyle } from "../lib/util.js";
import { Btn, Card } from "../ui.jsx";

// シフト管理の「自動作成」: 条件を書いて案を作り、確認してから反映する
export function AutoShiftPanel({ data, days, mk }) {
  const S = data.store;
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(S.auto_rules || "");
  const [plan, setPlan] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setText(S.auto_rules || ""); }, [S.id, S.auto_rules]);
  useEffect(() => { setPlan(null); }, [S.id, mk]);
  const parsed = useMemo(() => parseRules(text, data.staffInStore), [text, data.staffInStore]);
  const save = () => { if (text !== (S.auto_rules || "")) api.updateStore(S.id, { auto_rules: text }); };

  const t0 = new Date();
  const today = `${t0.getFullYear()}-${pad(t0.getMonth() + 1)}-${pad(t0.getDate())}`;
  const make = () => {
    setBusy(true);
    // 計算中の表示を先に出す
    setTimeout(() => { setPlan(solve(data, days, parsed.rules, today)); setBusy(false); }, 30);
  };
  const apply = async () => {
    const n = plan.changes.length;
    if (!confirm(`${S.name} の ${mk.replace("-", "年")}月に、この案（${n}件）を反映しますか？\n決定済みの出勤・休みは変わりません。`)) return;
    setBusy(true);
    try { await api.applyAutoShift(S.id, plan.changes); setPlan(null); } finally { setBusy(false); }
  };

  const ngCount = parsed.lines.filter((l) => !l.ok).length;
  return (
    <Card className="px-4 py-3 mb-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => setOpen(!open)} className="font-medium">{open ? "▼" : "▶"} 自動作成</button>
        <span className="text-xs opacity-60">条件を書いて、未定の希望と社員の出勤予定の「出勤・休み」の案を作ります。確認してから反映します</span>
      </div>
      {open && (
        <div className="mt-3 flex flex-wrap gap-4 items-start">
          <div className="flex-1 min-w-[min(20rem,100%)]">
            <div className="text-xs opacity-70 mb-1">条件（1行に1つ。{S.name}用に保存されます）</div>
            <textarea value={text} onChange={(e) => setText(e.target.value)} onBlur={save} rows={6}
              placeholder={RULE_EXAMPLES.join("\n")}
              className="w-full border rounded px-2 py-1.5 text-sm" style={{ borderColor: LINE }} />
            {parsed.lines.length > 0 && (
              <ul className="mt-1 text-xs space-y-0.5">
                {parsed.lines.map((l, i) => (
                  <li key={i} style={{ color: l.ok ? "#0F3A24" : RED }}>{l.ok ? "✓ " : "✕ "}{l.ok ? l.desc : `${l.text} → ${l.error}`}</li>
                ))}
              </ul>
            )}
            <details className="mt-2 text-xs opacity-80">
              <summary className="cursor-pointer">書き方</summary>
              <ul className="mt-1 list-disc pl-5 space-y-0.5">
                <li>AさんとBさんはなるべく一緒 ／ 必ず一緒（同じ日にこの店舗で出勤）</li>
                <li>CさんとDさんはなるべく別 ／ 必ず別</li>
                <li>社員の休みは月8日以上（書かなければ「社員の休み」の日数を使います）／ Eさんの休みは月6日以上</li>
                <li>Fさんは月10日まで ／ Fさんは月5日以上（「社員」「アルバイト」「全員」も使えます）</li>
                <li>5連勤以上はなし ／ 連勤は4日まで</li>
                <li>社員は通しで入れる（仕込み・ランチ・ディナー・通しの組み合わせ。書かなければ通し）</li>
                <li>名前の「さん」は付けても付けなくてもかまいません。日数は全店舗の出勤で数えます</li>
              </ul>
            </details>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Btn tone="primary" disabled={busy} onClick={make}>{busy ? "計算中…" : plan ? "作り直す" : "案を作る"}</Btn>
              {ngCount > 0 && <span className="text-xs" style={{ color: RED }}>読み取れない行（{ngCount}行）は使いません</span>}
              {data.deadline && !data.deadlinePassed && <span className="text-xs opacity-70">締切前です。この後に届く希望は案に入りません</span>}
            </div>
          </div>
          {plan && <PlanView plan={plan} busy={busy} onApply={apply} onCancel={() => setPlan(null)} empSlot={parsed.rules.empSlot || DEFAULT_EMP_SLOT} />}
        </div>
      )}
    </Card>
  );
}

function PlanView({ plan, busy, onApply, onCancel, empSlot }) {
  const { changes, report } = plan;
  if (!changes.length) return (
    <div className="flex-1 min-w-[min(20rem,100%)] text-sm opacity-70">決めるものがありません（今日以降に未定の希望も、社員の出勤予定もありません）。</div>
  );
  const cnt = (kind, on) => changes.filter((c) => c.kind === kind && c.on === on).length;
  // 日ごとにまとめる
  const byDay = [];
  for (const c of changes) {
    let g = byDay.find((x) => x.d.k === c.day.k);
    if (!g) byDay.push(g = { d: c.day, items: [] });
    g.items.push(c);
  }
  byDay.sort((a, b) => (a.d.k < b.d.k ? -1 : 1));
  const chip = (c) => {
    const st = c.on ? slotStyle(c.kind === "emp" ? empSlot : c.r) : c.kind === "emp" ? OFF_WISH : STATUS.rejected;
    const label = c.on ? slotShort(c.kind === "emp" ? empSlot : c.r) : "休";
    return (
      <span key={`${c.staff.id}`} className="inline-flex items-center gap-0.5 mr-2 whitespace-nowrap" style={{ opacity: c.on ? 1 : 0.6, textDecoration: c.on ? undefined : "line-through" }}>
        {c.staff.name}<span className="px-1 rounded text-xs" style={{ background: st.bg, color: st.fg }}>{label}</span>
      </span>
    );
  };
  return (
    <div className="flex-1 min-w-[min(24rem,100%)]">
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <span className="font-medium">案</span>
        <span className="text-xs opacity-70">未定の希望 → 出勤 {cnt("req", true)}・休み {cnt("req", false)}{(cnt("emp", true) + cnt("emp", false)) > 0 && `　社員の出勤予定 → 出勤 ${cnt("emp", true)}・休み ${cnt("emp", false)}`}</span>
        <span className="ml-auto flex gap-1">
          <Btn small tone="primary" disabled={busy} onClick={onApply}>反映する</Btn>
          <Btn small disabled={busy} onClick={onCancel}>やめる</Btn>
        </span>
      </div>

      <div className="text-xs space-y-1 mb-2 px-2 py-1.5 rounded" style={{ background: "#F4F6F8" }}>
        <div>
          <b style={{ color: report.short.length ? RED : "#0F3A24" }}>人数が足りない日：{report.short.length}日</b>
          {report.short.length > 0 && <span className="ml-1">（{report.short.map(({ d, lack }) => `${fmt(d.k)} ${lack.map(([p, n]) => `${PARTS[p].short}-${n}`).join("")}`).join("、")}）</span>}
        </div>
        {report.skill.length > 0 && <div style={{ color: RED }}>配達・厨房・仕込みが足りない日：{report.skill.map(({ d }) => fmt(d.k)).join("、")}</div>}
        {report.pairs.map((p) => <div key={p.label}>{p.label}（{p.together ? "一緒" : "別"}）：同じ日 {p.same}日</div>)}
        {report.broken.length > 0 && (
          <div style={{ color: RED }}>守れなかった条件：{report.broken.join("／")}</div>
        )}
        <div className="opacity-80">
          出勤日数：{report.people.filter((x) => x.days > 0).map((x) => `${x.s.name} ${x.days}`).join("・")}
        </div>
      </div>

      <div className="text-xs opacity-60 mb-1">変わるところ（取り消し線は休み）</div>
      <ul className="max-h-80 overflow-y-auto divide-y text-sm" style={{ borderColor: "#EEF1F3" }}>
        {byDay.map(({ d, items }) => (
          <li key={d.k} className="py-1 flex gap-2">
            <span className="tabular-nums w-16 shrink-0" style={{ color: dayColor(d, false) }}>{fmt(d.k)}</span>
            <span className="flex flex-wrap">{[...items].sort((a, b) => b.on - a.on).map(chip)}</span>
          </li>
        ))}
      </ul>
      <div className="text-xs opacity-60 mt-1" style={{ color: NAVY }}>反映した後も、これまでどおり1件ずつ直せます。</div>
    </div>
  );
}
