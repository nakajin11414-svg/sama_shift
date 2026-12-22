import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/data.js";
import { parseRules, solve, RULE_EXAMPLES } from "../lib/autoshift.js";
import { PARTS, LINE, RED, NAVY, STATUS, OFF_WISH, fmt, pad, dayColor, slotShort, slotStyle } from "../lib/util.js";
import { Btn, Card } from "../ui.jsx";

// シフト管理の「自動作成」: 条件を選んで案を作り、確認してから反映する
//   対象は「この店舗だけ」か「全店舗まとめて」（両方の店舗に所属する人は、足りない方の店舗にも回せる）
export function AutoShiftPanel({ data, days, mk }) {
  const S = data.store;
  const multi = data.allStores.length > 1;
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState("one"); // "one" = この店舗だけ / "all" = 全店舗まとめて
  const [text, setText] = useState(S.auto_rules || "");
  const [plan, setPlan] = useState(null);
  const [busy, setBusy] = useState(false);
  const [recruitShort, setRecruitShort] = useState(true); // 反映するとき、足りない日を募集中にする
  useEffect(() => { setText(S.auto_rules || ""); }, [S.id, S.auto_rules]);
  useEffect(() => { setPlan(null); }, [S.id, mk, scope]);
  const parsed = useMemo(() => parseRules(text, data.staffInStore), [text, data.staffInStore]);
  const save = (v = text) => { if (v !== (S.auto_rules || "")) api.updateStore(S.id, { auto_rules: v }); };
  // 条件の追加・削除（保存の形は1行1文のまま）
  const setAndSave = (v) => { setText(v); save(v); };
  const addLine = (line) => setAndSave([...text.split(/\r?\n/).filter((l) => l.trim()), line].join("\n"));
  const removeLine = (idx) => setAndSave(text.split(/\r?\n/).filter((_, i) => i !== idx).filter((l) => l.trim()).join("\n"));
  const [freeText, setFreeText] = useState(false);

  // 対象の店舗（表示中の店舗が先頭）と、店舗ごとの条件（表示中の店舗は編集中の内容）
  const all = multi && scope === "all";
  const Ds = all ? data.allStores : [data];
  const others = all ? data.otherStores.map((D) => ({ D, p: parseRules(D.store.auto_rules || "", D.staffInStore) })) : [];
  const t0 = new Date();
  const today = `${t0.getFullYear()}-${pad(t0.getMonth() + 1)}-${pad(t0.getDate())}`;
  const make = () => {
    setBusy(true);
    // 計算中の表示を先に出す
    setTimeout(() => {
      try { setPlan({ ...solve(Ds, days, [parsed.rules, ...others.map((o) => o.p.rules)], today), multi: all }); }
      finally { setBusy(false); }
    }, 30);
  };
  const apply = async () => {
    const n = plan.changes.length;
    const where = all ? Ds.map((D) => D.store.name).join("・") : S.name;
    // 人数かデリバリーが足りない日のうち、まだ募集中でない日
    const recruit = recruitShort ? [...new Map([...plan.report.short, ...plan.report.skill.filter((x) => x.delivery)]
      .filter(({ store, d }) => !data.allStores.find((D) => D.store.id === store.id)?.isRecruit(d.k))
      .map(({ store, d }) => [`${store.id}|${d.k}`, { storeId: store.id, date: d.k }])).values()] : [];
    if (!n && !recruit.length) { setPlan(null); return; }
    const decided = plan.changes.filter((c) => c.r?.status === "approved").length;
    const pub = Ds.filter((D) => D.published).map((D) => D.store.name);
    if (!confirm(`${where} の ${mk.replace("-", "年")}月に、この案（${n}件）を反映しますか？${recruit.length ? `\n足りない ${recruit.length} 日を募集中にします。` : ""}${decided ? `\n決定済みの出勤を ${decided} 件変えます。${pub.length ? `（${pub.join("・")}は公開中です。スタッフの確定シフトも変わります）` : ""}` : ""}\n反映した後も「元に戻す」で戻せます。`)) return;
    setBusy(true);
    try { await api.applyAutoShift(plan.changes, recruit); setPlan(null); } finally { setBusy(false); }
  };

  const ngCount = parsed.lines.filter((l) => !l.ok).length;
  const beforeDeadline = Ds.filter((D) => D.deadline && !D.deadlinePassed).map((D) => D.store.name);
  return (
    <Card className="px-4 py-3 mb-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => setOpen(!open)} className="font-medium">{open ? "▼" : "▶"} 自動作成</button>
        <span className="text-xs opacity-60">条件を選んで、未定の希望と運営・社員の出勤予定の「出勤・休み」の案を作ります。確認してから反映します</span>
      </div>
      {open && (
        <div className="mt-3 flex flex-wrap gap-4 items-start">
          <div className="flex-1 min-w-[min(20rem,100%)]">
            {multi && (
              <div className="flex flex-wrap items-center gap-2 mb-3">
                <span className="text-xs opacity-70">対象</span>
                <div className="flex rounded overflow-hidden text-xs" style={{ border: `1px solid ${LINE}` }}>
                  {[["one", `${S.name}だけ`], ["all", `全店舗まとめて（${data.allStores.map((D) => D.store.name).join("・")}）`]].map(([v, l]) => (
                    <button key={v} onClick={() => setScope(v)} className="px-3 py-1.5"
                      style={scope === v ? { background: NAVY, color: "#fff" } : { background: "#fff" }}>{l}</button>
                  ))}
                </div>
                {all && <span className="text-xs opacity-60 basis-full">両方の店舗に所属している人は、希望を出した店舗のほか、人が足りないもう一方の店舗にも同じ枠で回します（同じ日はどちらか1店舗）。</span>}
              </div>
            )}
            <div className="text-xs opacity-70 mb-1">条件（{S.name}用に保存されます）</div>
            {parsed.lines.length === 0 ? <div className="text-xs opacity-60 mb-1">条件はまだありません。下で選んで追加してください（なくても案は作れます）。</div> : (
              <ul className="mb-2 space-y-1">
                {parsed.lines.map((l) => (
                  <li key={l.idx} className="flex items-center gap-2 px-2 py-1 rounded text-sm" style={{ background: l.ok ? "#F4F6F8" : "#FDF3F3", color: l.ok ? undefined : RED }}>
                    <span className="flex-1">{l.ok ? l.desc : `${l.text}（${l.error}）`}</span>
                    <button onClick={() => removeLine(l.idx)} className="text-xs opacity-60 hover:opacity-100" title="この条件を消す">✕</button>
                  </li>
                ))}
              </ul>
            )}
            <RuleBuilder staff={data.staffInStore} onAdd={addLine} />
            <button onClick={() => setFreeText(!freeText)} className="mt-2 text-xs underline opacity-60">{freeText ? "文章での入力を閉じる" : "文章で書く"}</button>
            {freeText && (
              <textarea value={text} onChange={(e) => setText(e.target.value)} onBlur={() => save()} rows={6}
                placeholder={RULE_EXAMPLES.join("\n")}
                className="mt-1 w-full border rounded px-2 py-1.5 text-sm" style={{ borderColor: LINE }} />
            )}
            <details className="mt-2 text-xs opacity-80" style={{ display: freeText ? undefined : "none" }}>
              <summary className="cursor-pointer">書き方</summary>
              <ul className="mt-1 list-disc pl-5 space-y-0.5">
                <li>AさんとBさんはなるべく一緒 ／ 必ず一緒（同じ日にこの店舗で出勤）</li>
                <li>CさんとDさんはなるべく別 ／ 必ず別</li>
                <li>社員の休みは月8日以上（書かなければ「社員の休み」の日数を使います）／ Eさんの休みは月6日以上</li>
                <li>Fさんは月10日まで ／ Fさんは月5日以上（「社員」「アルバイト」「全員」も使えます）</li>
                <li>5連勤以上はなし ／ 連勤は4日まで</li>
                <li>社員は通しで入れる ／ 運営は通しで入れる（仕込み・ランチ・ディナー・通しの組み合わせ。書かなければ通し）</li>
                <li>名前の「さん」は付けても付けなくてもかまいません。日数は全店舗の出勤で数えます</li>
              </ul>
            </details>
            {others.map(({ D, p }) => (
              <div key={D.store.id} className="mt-2 text-xs">
                <span className="opacity-70">{D.store.name}の条件（{D.store.name}を表示すると編集できます）：</span>
                {p.lines.filter((l) => l.ok).length === 0 ? <span className="opacity-60">なし</span>
                  : <span>{p.lines.filter((l) => l.ok).map((l) => l.desc).join("／")}</span>}
              </div>
            ))}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Btn tone="primary" disabled={busy} onClick={make}>{busy ? "計算中…" : plan ? "作り直す" : "案を作る"}</Btn>
              {ngCount > 0 && <span className="text-xs" style={{ color: RED }}>赤い条件（{ngCount}件）は使いません</span>}
              {beforeDeadline.length > 0 && <span className="text-xs opacity-70">{beforeDeadline.join("・")}は締切前です。この後に届く希望は案に入りません</span>}
            </div>
          </div>
          {plan && <PlanView plan={plan} busy={busy} onApply={apply} onCancel={() => setPlan(null)} recruit={recruitShort} setRecruit={setRecruitShort} />}
        </div>
      )}
    </Card>
  );
}

// 選んで条件を追加する（できた条件は文章の形で保存する）
const KINDS = [
  ["together", "一緒にしたい人"],
  ["apart", "別の日にしたい人"],
  ["minOff", "休みの日数（下限）"],
  ["maxDays", "出勤の日数（上限）"],
  ["minDays", "出勤の日数（下限）"],
  ["maxRun", "連勤の上限"],
  ["empSlot", "運営・社員の出勤の枠"],
];
function RuleBuilder({ staff, onAdd }) {
  const [kind, setKind] = useState("together");
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [must, setMust] = useState(false);
  const [who, setWho] = useState("g:社員");
  const [n, setN] = useState("");
  const [parts, setParts] = useState(["lunch", "dinner"]);
  const [slotWho, setSlotWho] = useState("社員");
  const nameOf = (id) => `${staff.find((s) => s.id === id)?.name ?? ""}さん`;
  const whoText = who.startsWith("g:") ? who.slice(2) : nameOf(who);
  const num = Number(n);
  const okNum = n !== "" && Number.isInteger(num) && num >= 0 && num <= 31;

  const line =
    kind === "together" || kind === "apart" ? (a && b && a !== b ? `${nameOf(a)}と${nameOf(b)}は${must ? "必ず" : "なるべく"}${kind === "together" ? "一緒" : "別"}` : null)
    : kind === "minOff" ? (okNum ? `${whoText}の休みは月${num}日以上` : null)
    : kind === "maxDays" ? (okNum ? `${whoText}は月${num}日まで` : null)
    : kind === "minDays" ? (okNum ? `${whoText}は月${num}日以上` : null)
    : kind === "maxRun" ? (okNum && num >= 1 ? `連勤は${num}日まで` : null)
    : parts.length ? `${slotWho}は${["prep", "lunch", "dinner"].filter((p) => parts.includes(p)).map((p) => PARTS[p].label).join("＋")}で入れる` : null;

  const sel = "border rounded px-1 py-1 text-sm bg-white";
  const person = (v, set, ph) => (
    <select value={v} onChange={(e) => set(e.target.value)} className={sel} style={{ borderColor: LINE }}>
      <option value="">{ph}</option>
      {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
    </select>
  );
  const whoSel = (groups) => (
    <select value={who} onChange={(e) => setWho(e.target.value)} className={sel} style={{ borderColor: LINE }}>
      {groups.map((g) => <option key={g} value={`g:${g}`}>{g === "全員" ? "全員" : `${g}全員`}</option>)}
      {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
    </select>
  );
  const numIn = (unit, pre = "月") => (
    <span className="inline-flex items-center gap-1">{pre}
      <input type="number" min={0} max={31} value={n} onChange={(e) => setN(e.target.value)}
        className="w-16 border rounded px-1 py-1 text-sm tabular-nums" style={{ borderColor: LINE }} />{unit}
    </span>
  );
  const add = () => { if (!line) return; onAdd(line); setA(""); setB(""); setN(""); };

  return (
    <div className="flex flex-wrap items-center gap-1.5 px-2 py-2 rounded" style={{ border: `1px dashed ${LINE}` }}>
      <select value={kind} onChange={(e) => { setKind(e.target.value); setWho(e.target.value === "minOff" ? "g:社員" : "g:アルバイト"); }}
        className={sel} style={{ borderColor: LINE }}>
        {KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
      {(kind === "together" || kind === "apart") && <>
        {person(a, setA, "1人目")}と{person(b, setB, "2人目")}を
        <select value={must ? "1" : ""} onChange={(e) => setMust(!!e.target.value)} className={sel} style={{ borderColor: LINE }}>
          <option value="">なるべく</option><option value="1">必ず</option>
        </select>
        {kind === "together" ? "同じ日に" : "別の日に"}
      </>}
      {kind === "minOff" && <>{whoSel(["社員"])}の休みは{numIn("日以上")}</>}
      {kind === "maxDays" && <>{whoSel(["社員", "アルバイト", "全員"])}の出勤は{numIn("日まで")}</>}
      {kind === "minDays" && <>{whoSel(["社員", "アルバイト", "全員"])}の出勤は{numIn("日以上")}</>}
      {kind === "maxRun" && <>連勤は{numIn("日まで", "")}</>}
      {kind === "empSlot" && <><select value={slotWho} onChange={(e) => setSlotWho(e.target.value)} className={sel} style={{ borderColor: LINE }}><option>社員</option><option>運営</option></select>の出勤予定を
        {["prep", "lunch", "dinner"].map((p) => (
          <label key={p} className="inline-flex items-center gap-0.5">
            <input type="checkbox" checked={parts.includes(p)} onChange={(e) => setParts(e.target.checked ? [...parts, p] : parts.filter((x) => x !== p))} />
            {PARTS[p].label}
          </label>
        ))}で入れる
      </>}
      <Btn small tone="primary" disabled={!line} onClick={add}>追加</Btn>
    </div>
  );
}

const WORK_KINDS = ["approve", "move", "empWork"];
function PlanView({ plan, busy, onApply, onCancel, recruit, setRecruit }) {
  const { changes, report, multi } = plan;
  if (!changes.length && !report.short.length) return (
    <div className="flex-1 min-w-[min(20rem,100%)] text-sm opacity-70">決めるものがありません（今日以降に未定の希望も、運営・社員の出勤予定もありません）。</div>
  );
  const cnt = (f) => changes.filter(f).length;
  const isWork = (c) => WORK_KINDS.includes(c.kind);
  const wasOn = (c) => c.r?.status === "approved"; // 決定済みの出勤を変えるもの
  const mark = (store) => (multi ? store.name.slice(0, 1) : "");
  // 日ごとにまとめる
  const byDay = [];
  for (const c of changes) {
    let g = byDay.find((x) => x.d.k === c.day.k);
    if (!g) byDay.push(g = { d: c.day, items: [] });
    g.items.push(c);
  }
  byDay.sort((a, b) => (a.d.k < b.d.k ? -1 : 1));
  const chip = (c, j) => {
    const on = isWork(c);
    const st = on ? slotStyle(c.slot) : c.kind === "empOff" ? OFF_WISH : STATUS.rejected;
    const label = on ? mark(c.store) + slotShort(c.slot) : "休";
    const tips = [
      c.kind === "move" && `${c.store.name}に回します`,
      c.trim && c.r && `希望（${slotShort(c.r)}）の一部にします`,
      wasOn(c) && `決定済みの出勤（${slotShort(c.r)}）を変えます`,
    ].filter(Boolean);
    return (
      <span key={`${c.staff.id}:${j}`} className="inline-flex items-center gap-0.5 mr-2 whitespace-nowrap" style={{ opacity: on ? 1 : 0.6, textDecoration: on ? undefined : "line-through" }}
        title={tips.length ? `${c.staff.name}さん：${tips.join("。")}` : undefined}>
        {wasOn(c) && <span className="text-xs px-0.5 rounded" style={{ background: "#F6EBD6", color: "#7A4A00" }}>決</span>}
        {c.staff.name}
        <span className="px-1 rounded text-xs" style={{ background: st.bg, color: st.fg, outline: c.kind === "move" ? `1.5px solid ${NAVY}` : undefined }}>{c.kind === "move" && "→"}{label}</span>
        {c.trim && c.r && <span className="text-xs opacity-60">（希望{slotShort(c.r)}）</span>}
      </span>
    );
  };
  return (
    <div className="flex-1 min-w-[min(24rem,100%)]">
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <span className="font-medium">案</span>
        <span className="text-xs opacity-70">
          未定の希望 → 出勤 {cnt((c) => isWork(c) && c.r && !wasOn(c))}{cnt((c) => c.trim && c.r && !wasOn(c)) > 0 && `（うち枠を減らす ${cnt((c) => c.trim && c.r && !wasOn(c))}）`}{cnt((c) => c.kind === "move" && !wasOn(c)) > 0 && `（うち別の店舗 ${cnt((c) => c.kind === "move" && !wasOn(c))}）`}・休み {cnt((c) => c.kind === "reject" && !wasOn(c))}
          {cnt(wasOn) > 0 && `　決定済みの出勤を変更 ${cnt(wasOn)}（うち休み ${cnt((c) => wasOn(c) && c.kind === "reject")}）`}
          {cnt((c) => c.kind === "empWork" || c.kind === "empOff") > 0 && `　運営・社員の出勤予定 → 出勤 ${cnt((c) => c.kind === "empWork")}・休み ${cnt((c) => c.kind === "empOff")}`}
        </span>
        <span className="ml-auto flex gap-1">
          <Btn small tone="primary" disabled={busy} onClick={onApply}>反映する</Btn>
          <Btn small disabled={busy} onClick={onCancel}>やめる</Btn>
        </span>
      </div>

      <div className="text-xs space-y-1 mb-2 px-2 py-1.5 rounded" style={{ background: "#F4F6F8" }}>
        <div>
          <b style={{ color: report.short.length ? RED : "#0F3A24" }}>人数が足りない日：{report.short.length}日</b>
          {report.short.length > 0 && <span className="ml-1">（{report.short.map(({ store, d, lack }) => `${multi ? store.name : ""}${fmt(d.k)} ${lack.map(([p, n]) => `${PARTS[p].short}-${n}`).join("")}`).join("、")}）</span>}
        </div>
        {report.over.length > 0 && (
          <div>
            <b style={{ color: "#7A4A00" }}>人数が多い日：{report.over.length}日</b>
            <span className="ml-1">（{report.over.map(({ store, d, extra }) => `${multi ? store.name : ""}${fmt(d.k)} ${extra.map(([p, n]) => `${PARTS[p].short}+${n}`).join("")}`).join("、")}）</span>
            <span className="ml-1 opacity-70">条件（必ず一緒・出勤日数の下限など）や、時間指定・事務の出勤で減らせない分です</span>
          </div>
        )}
        {(report.short.length > 0 || report.skill.some((x) => x.delivery)) && (
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={recruit} onChange={(e) => setRecruit(e.target.checked)} />
            反映するとき、人数かデリバリーが足りない日を「募集中」にする（あとで「募集を告知」でLINEに送れます）
          </label>
        )}
        {report.skill.length > 0 && <div style={{ color: RED }}>配達・厨房・仕込みが足りない日：{report.skill.map(({ store, d }) => `${multi ? store.name : ""}${fmt(d.k)}`).join("、")}</div>}
        {report.pairs.map((p) => <div key={p.label + p.together}>{p.label}（{p.together ? "一緒" : "別"}）：同じ日 {p.same}日</div>)}
        {report.broken.length > 0 && (
          <div style={{ color: RED }}>守れなかった条件：{report.broken.join("／")}</div>
        )}
        <div className="opacity-80">
          出勤日数（全店舗）：{report.people.filter((x) => x.days > 0).map((x) => `${x.s.name} ${x.days}`).join("・")}
        </div>
      </div>

      <div className="text-xs opacity-60 mb-1">変わるところ（取り消し線は休み。「決」は決定済みの出勤を変えるもの、（希望○）は希望の枠の一部にしたもの{multi ? "。枠の前の1文字は店舗、「→」は別の店舗に回す人" : ""}）</div>
      <ul className="max-h-80 overflow-y-auto divide-y text-sm" style={{ borderColor: "#EEF1F3" }}>
        {byDay.map(({ d, items }) => (
          <li key={d.k} className="py-1 flex gap-2">
            <span className="tabular-nums w-16 shrink-0" style={{ color: dayColor(d, false) }}>{fmt(d.k)}</span>
            <span className="flex flex-wrap">{[...items].sort((a, b) => WORK_KINDS.includes(b.kind) - WORK_KINDS.includes(a.kind) || (a.store.name < b.store.name ? -1 : 1)).map(chip)}</span>
          </li>
        ))}
      </ul>
      <div className="text-xs opacity-60 mt-1" style={{ color: NAVY }}>反映した後も、これまでどおり1件ずつ直せます。</div>
    </div>
  );
}
