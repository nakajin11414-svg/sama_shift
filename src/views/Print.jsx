import { useEffect, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { WD, PARTS, PART_KEYS, LINE, RED, CLOSED_BG, OFFICE, CUSTOM, OFF_WISH, slotShort, slotStyle, shortHasStore, dayColor, covers, canOffice } from "../lib/util.js";
import { Btn } from "../ui.jsx";
import { parseRules, DEFAULT_EMP_SLOT } from "../lib/autoshift.js";

// 月全体のシフトを店舗ごとに印刷する（A4横・1店舗1ページ）
//   kind: "wish"（シフト希望。管理者用）／ "published"（確定シフト）
//   stores: 印刷できる店舗のデータ（data.allStores の要素）
//   シフト希望は「調整後」（出勤・休みを決めた今の状態）か「希望のみ」（スタッフが出した元の希望）を選べる
export function PrintButton({ stores, days, mk, kind, small }) {
  const [sel, setSel] = useState(""); // "" = すべての店舗
  const [mode, setMode] = useState("adjusted"); // シフト希望の印刷内容: "adjusted" = 調整後 / "original" = 希望のみ
  const [job, setJob] = useState(null); // 印刷中の店舗リスト
  useEffect(() => { if (sel && !stores.some((D) => D.store.id === sel)) setSel(""); });
  // Safari などはクリック処理の外（setTimeout 等）から window.print() を呼ぶと
  // 「自動印刷」とみなしてブロックするため、クリック処理の中で同期的に描画→印刷する
  const doPrint = () => {
    const list = stores.filter((D) => !sel || D.store.id === sel);
    const done = () => { window.removeEventListener("afterprint", done); setJob(null); };
    window.addEventListener("afterprint", done);
    flushSync(() => setJob(list)); // 印刷用の表をすぐ DOM に出す
    window.print();
  };
  if (!stores.length) return null;
  return (
    <div className="flex items-center gap-1">
      {kind === "wish" && (
        <select value={mode} onChange={(e) => setMode(e.target.value)} title="印刷する内容"
          className="border rounded px-1 py-1.5 text-xs bg-white" style={{ borderColor: LINE }}>
          <option value="adjusted">調整後</option>
          <option value="original">希望のみ</option>
        </select>
      )}
      {stores.length > 1 && (
        <select value={sel} onChange={(e) => setSel(e.target.value)} title="印刷する店舗"
          className="border rounded px-1 py-1.5 text-xs bg-white" style={{ borderColor: LINE }}>
          <option value="">すべての店舗</option>
          {stores.map((D) => <option key={D.store.id} value={D.store.id}>{D.store.name}</option>)}
        </select>
      )}
      <Btn small={small} onClick={doPrint}>印刷</Btn>
      {job && createPortal(
        <div className="print-area">
          {job.map((D) => <PrintSheet key={D.store.id} D={D} days={days} mk={mk} kind={kind} original={kind === "wish" && mode === "original"} />)}
        </div>,
        document.body,
      )}
    </div>
  );
}

const cell = { border: "1px solid #999", padding: "1px 0", textAlign: "center", whiteSpace: "nowrap", overflow: "hidden" };
// 凡例の色見本（画面のシフトの色と同じ）
const Chip = ({ s, children }) => <span style={{ background: s.bg, color: s.fg, padding: "0 3px", borderRadius: 2 }}>{children}</span>;
const THROUGH = slotStyle({ type: "parts", parts: ["lunch", "dinner"] });

// スタッフが出した元の希望（管理者が枠を変えていたら desired に残っている元の枠。出勤・休みの決定は見ない）
// 管理者が決めた行（assigned: 運営・社員の出勤予定を決めた・シフト変更で入れた）は希望ではないので外す
// 運営・社員は休み希望しか入れられない（代理入力も同じ）ので、休み以外の行は管理者が決めたもの
//   → assigned の印がない古い行（0024 より前に決めた分）も外せる
const wishOf = (r, s) => (r && !r.assigned && !(canOffice(s) && r.type !== "off") ? { ...r, ...(r.desired || {}), status: "pending" } : null);

// original: シフト希望を「希望のみ」で印刷する（調整前の元の希望と、希望の人数）
function PrintSheet({ D, days, mk, kind, original }) {
  const wish = kind === "wish";
  const [y, m] = mk.split("-").map(Number);
  const rowOf = (s, k) => {
    const r = D.requests[s.id]?.[k];
    if (r) return original ? wishOf(r, s) : wish || r.status === "approved" ? r : null;
    return wish ? (original ? wishOf(D.sharedOf(s.id, k), s) : D.sharedOf(s.id, k)) || null : null;
  };
  // 出勤予定: 運営・社員で希望のない日（画面の「出勤予定」と同じ。定休日は除く）
  //   希望のみでは、管理者が決めた出勤・休み（assigned）の日も、決める前の出勤予定として出す
  const planned = (s, d) => wish && canOffice(s) && !D.isClosed(d) && !rowOf(s, d.k);
  // 出勤予定の枠（自動作成と同じ: 店舗の条件文の「社員は〜」「運営は〜」、なければ通し）
  const rules = original ? parseRules(D.store.auto_rules || "", D.staffInStore).rules : null;
  const plannedSlot = (s) => (s.position === "operation" ? rules.opSlot : rules.empSlot) || DEFAULT_EMP_SLOT;
  // 希望のみ: 枠ごとの希望の人数（この店舗の希望と出勤予定。休み希望・研修中は数えない。画面の出勤人数と同じ数え方）
  const wishCount = (d, p) => D.staffInStore.filter((s) => {
    if (s.position === "trainee") return false;
    const w = wishOf(D.requests[s.id]?.[d.k], s);
    if (w) return w.type !== "off" && covers(w, p, D.windows);
    return planned(s, d) && covers(plannedSlot(s), p, D.windows);
  }).length;
  const staff = D.staffInStore.filter((s) => days.some((d) => rowOf(s, d.k) || planned(s, d)));
  const text = (s, d) => {
    const r = rowOf(s, d.k);
    if (!r) return planned(s, d) ? "予" : "";
    const own = r.store_id === D.store.id;
    const base = (own || shortHasStore(r) ? "" : `(${D.storeName(r.store_id).slice(0, 1)})`) + slotShort(r);
    if (!wish || original || r.type === "off") return base;
    return base + (r.status === "rejected" ? "×" : "");
  };
  const now = new Date();
  return (
    <section className="print-page">
      <div style={{ display: "flex", alignItems: "baseline", gap: 12, marginBottom: 4 }}>
        <b style={{ fontSize: 14 }}>{D.store.name}　{y}年{m}月　{wish ? (original ? "シフト希望（希望のみ）" : "シフト希望") : "確定シフト"}</b>
        {!wish && !D.published && <span style={{ fontSize: 10 }}>（未公開）</span>}
        <span style={{ marginLeft: "auto", fontSize: 9 }}>
          {wish && (original ? "(他) = 他店の希望　予 = 出勤予定（運営・社員）　" : "× 休み　(他) = 他店の希望　予 = 出勤予定（運営・社員）　")}
          <Chip s={PARTS.prep}>仕</Chip>=仕込み <Chip s={PARTS.lunch}>ラ</Chip>=ランチ <Chip s={PARTS.dinner}>デ</Chip>=ディナー <Chip s={THROUGH}>通</Chip>=通し <Chip s={OFFICE}>事通・事ラ・事デ</Chip>=事務（通し・ランチ・ディナー） 事ラ+デ=ランチ事務＋ディナー出勤 <Chip s={CUSTOM}>時間</Chip>=時間指定 <Chip s={OFF_WISH}>休</Chip>=休み希望　印刷 {now.getMonth() + 1}/{now.getDate()}
        </span>
      </div>
      <table style={{ borderCollapse: "collapse", width: "100%", tableLayout: "fixed", fontSize: 9 }}>
        <colgroup><col style={{ width: "11%" }} />{days.map((d) => <col key={d.k} />)}</colgroup>
        <thead>
          <tr>
            <th style={{ ...cell, textAlign: "left", paddingLeft: 3 }}>名前</th>
            {days.map((d) => {
              const hol = D.isHoliday(d);
              return (
                <th key={d.k} style={{ ...cell, fontWeight: "normal", background: D.isClosed(d) ? CLOSED_BG : hol ? "#F7F2F2" : undefined, color: dayColor(d, hol) }}>
                  {d.d}<br />{WD[d.w]}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {staff.length === 0 && <tr><td colSpan={days.length + 1} style={{ ...cell, padding: 8 }}>{wish ? "希望はありません" : "出勤の人がいません"}</td></tr>}
          {staff.map((s) => (
            <tr key={s.id}>
              <td style={{ ...cell, textAlign: "left", paddingLeft: 3 }}>{s.name}</td>
              {days.map((d) => {
                const r = rowOf(s, d.k);
                // 色: この店舗の希望・出勤は画面と同じ枠の色。他店の分と「休み」にした希望は色なし（灰色の字）
                const other = r && r.store_id !== D.store.id, rejected = wish && !original && r?.status === "rejected";
                const st = r && !other && !rejected ? slotStyle(r) : null;
                return (
                  <td key={d.k} style={{ ...cell, background: st ? st.bg : D.isClosed(d) ? CLOSED_BG : undefined, color: st ? st.fg : r || planned(s, d) ? "#777" : undefined, textDecoration: rejected ? "line-through" : undefined }}>
                    {text(s, d)}
                  </td>
                );
              })}
            </tr>
          ))}
          {PART_KEYS.map((p) => (
            <tr key={p}>
              <td style={{ ...cell, textAlign: "left", paddingLeft: 3, background: PARTS[p].bg, color: PARTS[p].fg }}>{PARTS[p].label}（{original ? "希望" : "出勤"}/基準）</td>
              {days.map((d) => {
                if (D.isClosed(d)) return <td key={d.k} style={{ ...cell, background: CLOSED_BG }}>定休</td>;
                const n = original ? wishCount(d, p) : D.counts[d.k][p].n, need = D.ruleFor(d)[p];
                return <td key={d.k} style={{ ...cell, background: "#f4f4f4", fontWeight: n < need ? "bold" : undefined, color: n < need ? RED : undefined }}>{need || n ? `${n}/${need}` : ""}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
