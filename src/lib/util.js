export const WD = ["日", "月", "火", "水", "木", "金", "土"];
export const NAVY = "#1F2A44";
export const LINE = "#D5DCE2";
export const RED = "#9B2C2C";
export const CLOSED_BG = "#E4E7EA"; // 定休日の背景

// 枠（仕込み・ランチ・ディナー）
export const PARTS = {
  prep: { label: "仕込み", short: "仕", bg: "#C9D8C2", fg: "#1F3A18" },
  lunch: { label: "ランチ", short: "ラ", bg: "#F3D27A", fg: "#4A3600" },
  dinner: { label: "ディナー", short: "デ", bg: "#B99BC6", fg: "#2B1234" },
};
export const PART_KEYS = ["prep", "lunch", "dinner"];
export const CUSTOM = { label: "時間指定", short: "他", bg: "#CFD8DE", fg: "#1F2A44" };
// 事務日（運営・社員のみ）。出勤日に数えるが、仕込み・ランチ・ディナーの人数には数えない
export const OFFICE = { label: "事務", short: "事", bg: "#D9D2E9", fg: "#2E2257" };
export const OFFICE_POSITIONS = ["operation", "employee"];
export const canOffice = (s) => OFFICE_POSITIONS.includes(s?.position);
// 運営・社員の休み希望（出勤には数えない）
export const OFF_WISH = { label: "休み希望", short: "休", bg: "#F7E4E4", fg: "#7A1E1E" };
export const isWork = (r) => !!r && r.type !== "off";
// 実働時間を出すのはアルバイトだけ
// （研修中もアルバイトとして実働時間を出す）
export const isPartTime = (s) => ["part_time", "trainee"].includes(s?.position || "part_time");
export const STATUS = {
  pending: { label: "未定", bg: "#EEF1F3", fg: "#5A6B7A" },
  approved: { label: "出勤", bg: "#CFE8D8", fg: "#0F3A24" },
  rejected: { label: "休み", bg: "#F7E4E4", fg: "#7A1E1E" },
};
// 変更依頼の状態
export const CHANGE_STATUS = {
  pending: { label: "確認待ち", bg: "#F6EBD6", fg: "#7A4A00" },
  approved: { label: "承諾", bg: "#CFE8D8", fg: "#0F3A24" },
  rejected: { label: "却下", bg: "#F7E4E4", fg: "#7A1E1E" },
};
export const TYPE = {
  weekday: { label: "平日", fg: NAVY },
  holiday: { label: "土日祝", fg: RED },
  event: { label: "イベント", fg: "#7A4A00" },
};
export const SKILLS = {
  can_delivery: { label: "デリバリー", short: "配" },
  can_kitchen: { label: "厨房", short: "厨" },
  can_prep: { label: "仕込み", short: "仕" },
  can_mid: { label: "中堅", short: "中" },
  can_hall: { label: "ホール", short: "ホ" },
};
export const POSITIONS = { operation: "運営", employee: "社員", part_time: "アルバイト", trainee: "研修中" };
export const skillShort =(s) => Object.entries(SKILLS).filter(([k]) => s[k]).map(([, sk]) => sk.short).join("");
export const DEFAULT_WINDOWS = { prep: [9, 10.5], lunch: [10.5, 15], dinner: [17, 22] }; // 時（10.5 = 10:30）
// 時（小数）→ 表示用 "10:30" / "11時"
export const hourLabel = (h) => (h % 1 ? `${Math.floor(h)}:${pad(Math.round((h % 1) * 60))}` : `${h}時`);
// 基準人数の初期値（delivery / kitchen はランチ・ディナーそれぞれに必要なデリバリー・厨房の人数。prepper は仕込みの枠に必要な仕込みができる人の数）
export const DEFAULT_RULE = { prep: 0, lunch: 0, dinner: 0, delivery: 1, kitchen: 1, prepper: 1 };
export const SKILL_PARTS = ["lunch", "dinner"];

// デリバリー・厨房の不足。両方できる人は、どちらか一方にしか数えない
// 戻り値: { delivery, kitchen, either, prepper }（either = 両方できる人が足りず、どちらかがあと何人足りないか）
export function skillShortage(c, rule, part) {
  const on = SKILL_PARTS.includes(part);
  const d = on ? rule.delivery || 0 : 0, k = on ? rule.kitchen || 0 : 0;
  const delivery = Math.max(0, d - c.onlyDelivery - c.both);
  const kitchen = Math.max(0, k - c.onlyKitchen - c.both);
  const total = Math.max(0, Math.max(0, d - c.onlyDelivery) + Math.max(0, k - c.onlyKitchen) - c.both);
  const either = Math.max(0, total - delivery - kitchen);
  const prepper = part === "prep" ? Math.max(0, (rule.prepper || 0) - c.prepper) : 0;
  return { delivery, kitchen, either, prepper, any: delivery + kitchen + either + prepper > 0 };
}

export const pad = (n) => String(n).padStart(2, "0");
export const dkey = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
export const mkey = (y, m) => `${y}-${pad(m + 1)}`;
export const fmt = (k) => {
  const [y, m, d] = k.split("-").map(Number);
  return `${m}/${d}(${WD[new Date(y, m - 1, d).getDay()]})`;
};
export const hhmm = (t) => (t ? t.slice(0, 5) : "");

// ---------- 給与期間（締め日の翌日〜次の締め日） ----------
// 締め日 closingDay は 1〜28。28 は「月末締め」として扱う（2月や30日の月でも破綻しない）
// 支給日 payDay は 1〜31（その月に無い日は月末）。支給日が締め日以前なら、支給は締めの翌月
// supabase/migrations/0016_pay_period.sql の pay_period_key と同じ計算
export const DEFAULT_PAY = { closingDay: 15, payDay: 25 };
const lastDayOf = (y, m0) => new Date(y, m0 + 1, 0).getDate();
const isEom = (c) => c >= 28;
const md = (k) => { const [, m, d] = k.split("-").map(Number); return `${m}/${d}`; };
// 期間の終わりの月（y, m0）から期間を作る
function payPeriodByEnd(y, m0, closingDay, payDay) {
  const e = new Date(y, m0, 1), ey = e.getFullYear(), em = e.getMonth();
  const endOf = (yy, mm) => (isEom(closingDay) ? lastDayOf(yy, mm) : closingDay);
  const p = new Date(ey, em - 1, 1), py = p.getFullYear(), pm = p.getMonth();
  const s = new Date(py, pm, endOf(py, pm) + 1);
  const start = dkey(s.getFullYear(), s.getMonth(), s.getDate());
  const end = dkey(ey, em, endOf(ey, em));
  const pay = new Date(ey, em + (isEom(closingDay) || payDay <= closingDay ? 1 : 0), 1);
  const payY = pay.getFullYear(), payM = pay.getMonth();
  const payD = Math.min(payDay, lastDayOf(payY, payM));
  const key = mkey(payY, payM);
  return {
    key, start, end, payMonth: key, payDate: dkey(payY, payM, payD), endYm: { y: ey, m: em }, closingDay, payDay,
    label: `${payM + 1}月${payD}日支給分（${md(start)}〜${md(end)}）`,
    short: `${md(start)}〜${md(end)}、${payM + 1}/${payD}支給`,
  };
}
// その日が属する期間
export function payPeriodFor(dateKey, closingDay = DEFAULT_PAY.closingDay, payDay = DEFAULT_PAY.payDay) {
  const [y, m, d] = dateKey.split("-").map(Number);
  return payPeriodByEnd(y, m - 1 + (isEom(closingDay) || d <= closingDay ? 0 : 1), closingDay, payDay);
}
// ym（{y, m: 0始まり}）を支給月とする期間
export function payPeriodOfMonth(ym, closingDay = DEFAULT_PAY.closingDay, payDay = DEFAULT_PAY.payDay) {
  return payPeriodByEnd(ym.y, ym.m - (isEom(closingDay) || payDay <= closingDay ? 1 : 0), closingDay, payDay);
}
// 前後の期間（n = ±1）
export const shiftPayPeriod = (period, n) => payPeriodByEnd(period.endYm.y, period.endYm.m + n, period.closingDay, period.payDay);
// 期間の日付一覧（monthDays と同じ形 { k, d, w, m }）
export function periodDays(period) {
  const out = [];
  const [y, m, d] = period.start.split("-").map(Number);
  for (let t = new Date(y, m - 1, d); ; t.setDate(t.getDate() + 1)) {
    const k = dkey(t.getFullYear(), t.getMonth(), t.getDate());
    out.push({ k, d: t.getDate(), w: t.getDay(), m: t.getMonth() + 1 });
    if (k >= period.end) break;
  }
  return out;
}
export const toHour = (t) => {
  const [h, mm] = (t || "0:0").split(":").map(Number);
  return h + (mm || 0) / 60;
};
// 時（小数）同士が同じ時刻か（10:20 のような端数は小数で誤差が出るので分で比べる）
const sameMin = (a, b) => Math.round(a * 60) === Math.round(b * 60);
const overlaps = (s, e, [a, b]) => Math.min(e, b) - Math.max(s, a) > 0;

// 希望がどの枠に入るか
export function partsOf(req, windows = DEFAULT_WINDOWS) {
  if (!req || req.type === "off") return []; // 休み希望は枠の人数に数えない
  if (req.type === "office") return officeWorkParts(req); // 事務の部分は数えず、一緒に出勤する枠だけ数える
  if (req.type === "custom") {
    // 時間指定と重なる枠 ＋ 一緒に入れた枠（例: ランチ＋19時〜ディナー終わり）
    const s = toHour(req.start_time), e = toHour(req.end_time), extra = customParts(req);
    return PART_KEYS.filter((p) => extra.includes(p) || overlaps(s, e, windows[p] || DEFAULT_WINDOWS[p]));
  }
  return PART_KEYS.filter((p) => (req.parts || []).includes(p));
}
export const covers = (req, part, windows) => partsOf(req, windows).includes(part);

// 表示用
const ordered = (r) => PART_KEYS.filter((p) => (r.parts || []).includes(p));
// 事務（type "office"）の parts:
//   "office_lunch" / "office_dinner" … 事務をする時間帯
//   "prep" / "lunch" / "dinner"        … 同じ日に同じ店舗で出勤する枠（例: ランチは事務、ディナーは出勤）
//   ※ "office_*" が無い古いデータは、lunch / dinner を事務の時間帯として読む
export const OFFICE_SPANS = [
  { key: "full", label: "通し", short: "通", office: ["lunch", "dinner"] },
  { key: "lunch", label: "ランチ", short: "ラ", office: ["lunch"] },
  { key: "dinner", label: "ディナー", short: "デ", office: ["dinner"] },
];
const hasOfficeMark = (r) => (r?.parts || []).some((p) => p.startsWith("office_"));
const officeTimes = (r) => {
  const ps = r?.parts || [];
  return hasOfficeMark(r) ? ["lunch", "dinner"].filter((p) => ps.includes(`office_${p}`)) : ["lunch", "dinner"].filter((p) => ps.includes(p));
};
export const officeWorkParts = (r) => (hasOfficeMark(r) ? PART_KEYS.filter((p) => (r.parts || []).includes(p)) : []);
export const officeSpan = (r) => {
  const t = officeTimes(r);
  const l = t.includes("lunch"), d = t.includes("dinner");
  return OFFICE_SPANS.find((x) => x.key === (l && d ? "full" : l ? "lunch" : d ? "dinner" : "")) || null;
};
// 保存する parts を作る
export const officeParts = (spanKey, work = []) => [
  ...(OFFICE_SPANS.find((x) => x.key === spanKey)?.office || []).map((p) => `office_${p}`),
  ...PART_KEYS.filter((p) => work.includes(p)),
];
// 店舗名（事務＋出勤の表示で、出勤する店舗を出すのに使う。データを読み込んだときに登録する）
let STORE_NAMES = {};
export const setStoreNames = (stores) => { STORE_NAMES = Object.fromEntries((stores || []).map((s) => [s.id, s.name || ""])); };
const storeLabel = (id) => (STORE_NAMES[id] || "").replace(/店$/, "");
// 事務と出勤を時間の順に並べ、続いているものをまとめる
//   例: 事務ランチ＋千歳ディナー → [{ office, [lunch] }, { work, [dinner] }]
const officeGroups = (r) => {
  const off = officeTimes(r), work = officeWorkParts(r);
  const gs = [];
  for (const p of PART_KEYS) {
    const kind = off.includes(p) ? "office" : work.includes(p) ? "work" : null;
    if (!kind) continue;
    const last = gs[gs.length - 1];
    if (last && last.kind === kind && PART_KEYS.indexOf(last.parts[last.parts.length - 1]) === PART_KEYS.indexOf(p) - 1) last.parts.push(p);
    else gs.push({ kind, parts: [p] });
  }
  return gs;
};
// 例: 事務ランチ＋千歳ディナー ／ 手稲ランチ＋事務ディナー
const officeText = (r) => {
  const gs = officeGroups(r);
  if (!gs.length) return OFFICE.label;
  return gs.map((g) => (g.kind === "office" ? OFFICE.label : storeLabel(r.store_id)) + g.parts.map((p) => PARTS[p].label).join("＋").replace("ランチ＋ディナー", "通し")).join("＋");
};
// slotShort に店舗名が入っているか（事務＋出勤）。他店の表示で先頭に店舗名を付けると重なるので、そのときは付けない
export const shortHasStore = (r) => r?.type === "office" && officeWorkParts(r).length > 0;
// 例: 事ラ＋千デ ／ 手ラ＋事デ
const officeShort = (r) => {
  const gs = officeGroups(r);
  if (!gs.length) return OFFICE.short;
  return gs.map((g) => (g.kind === "office" ? OFFICE.short : storeLabel(r.store_id).slice(0, 1)) + g.parts.map((p) => PARTS[p].short).join("").replace("ラデ", "通")).join("＋");
};
// 時間指定の「仕込み開始から」「ランチ開始から」「ディナー開始から」（parts に "from_prep" などを入れる）
// 始業はその枠の開始時刻。表示は「仕-13」「ラ-18」のようにする
export const FROM_MARK = (p) => `from_${p}`;
export const isFromMark = (x) => typeof x === "string" && x.startsWith("from_");
export const customFrom = (r) => (r?.type === "custom" ? PART_KEYS.find((p) => (r.parts || []).includes(FROM_MARK(p))) || null : null);
// 時間指定と一緒に入れた枠（parts に "lunch" などを入れる。例: ランチ＋19時〜ディナー終わり）
export function customParts(r) { return r?.type === "custom" ? PART_KEYS.filter((p) => (r.parts || []).includes(p)) : []; }
// 時間指定と一緒の枠を、時間の順に前と後ろに分ける
const customSides = (r, windows = DEFAULT_WINDOWS) => {
  const s = toHour(r.start_time), ex = customParts(r);
  const before = ex.filter((p) => (windows[p] || DEFAULT_WINDOWS[p])[0] < s);
  return { before, after: ex.filter((p) => !before.includes(p)) };
};
const customText = (r) => {
  const t = `${customFrom(r) ? `${PARTS[customFrom(r)].label}開始` : hhmm(r.start_time)}〜${hhmm(r.end_time)}`;
  const { before, after } = customSides(r);
  return [...before.map((p) => PARTS[p].label), t, ...after.map((p) => PARTS[p].label)].join("＋");
};
// 短い表示の時刻: "17:00" → "17"、"17:30" → "17半"（30分以外の端数は "17:15" のまま）
const shortTime = (t) => {
  const s = hhmm(t), m = s.slice(3, 5);
  return s.slice(0, 2) + (m === "00" || !m ? "" : m === "30" ? "半" : `:${m}`);
};
const customShort = (r) => {
  const t = `${customFrom(r) ? PARTS[customFrom(r)].short : shortTime(r.start_time)}-${shortTime(r.end_time)}`;
  const { before, after } = customSides(r);
  const sh = (ps) => ps.map((p) => PARTS[p].short).join("");
  return [before.length ? sh(before) : null, t, after.length ? sh(after) : null].filter(Boolean).join("＋");
};
export const slotText = (r) =>
  r.type === "off" ? OFF_WISH.label : r.type === "office" ? officeText(r) : r.type === "custom" ? customText(r) : ordered(r).map((p) => PARTS[p].label).join("＋").replace("ランチ＋ディナー", "通し") || "？";
export const slotShort = (r) =>
  r.type === "off" ? OFF_WISH.short : r.type === "office" ? officeShort(r) : r.type === "custom" ? customShort(r) : ordered(r).map((p) => PARTS[p].short).join("").replace("ラデ", "通") || "？";
export const slotStyle = (r) => {
  if (r.type === "off") return OFF_WISH;
  if (r.type === "office") return OFFICE;
  if (r.type === "custom") return CUSTOM;
  const ps = ordered(r);
  if (ps.length === 1) return PARTS[ps[0]];
  if (ps.includes("lunch") && ps.includes("dinner")) return { bg: "#8FBFA6", fg: "#0F3A24" }; // 通し
  return PARTS[ps[0]] || CUSTOM;
};

const toT = (h) => `${pad(Math.floor(h))}:${pad(Math.round((h % 1) * 60))}`;

// 枠の組み合わせから標準の始業・終業（実働時間の初期値）
export function defaultTimes(req, windows = DEFAULT_WINDOWS) {
  if (req.type === "custom") {
    const f = customFrom(req); // 「○○開始から」は店舗の枠の開始に合わせる
    const w = customParts(req).map((p) => windows[p] || DEFAULT_WINDOWS[p]); // 一緒に入れた枠
    const s = f ? (windows[f] || DEFAULT_WINDOWS[f])[0] : toHour(req.start_time), e = toHour(req.end_time);
    return { start: toT(Math.min(s, ...w.map((x) => x[0]))), end: toT(Math.max(e, ...w.map((x) => x[1]))) };
  }
  const ps = partsOf(req, windows);
  if (!ps.length) return { start: "10:00", end: "15:00" };
  const w = ps.map((p) => windows[p] || DEFAULT_WINDOWS[p]);
  return { start: toT(Math.min(...w.map((x) => x[0]))), end: toT(Math.max(...w.map((x) => x[1]))) };
}

// 通しの休憩はこの時刻まで（休憩開始だけ日ごとに入力する）
export const BREAK_END = "17:00";

// 日ごとに入れるのは各枠の終業と通しの休憩開始だけ（開始は店舗の枠の時間帯で固定）
export const defaultDayHours = (windows = DEFAULT_WINDOWS) => ({
  prep: { start: toT(windows.prep[0]), end: toT(windows.prep[1]) }, // 仕込みは開始も日ごとに入れる
  lunch: { end: toT(windows.lunch[1]) },
  dinner: { end: toT(windows.dinner[1]) },
  break_start: toT(windows.lunch[1]),
});

// その人の始業・終業・休憩を出す
// H: その日の終業（一括入力）、own: 個別に直した始業・終業（あれば優先）
//   own.break_custom が true なら、休憩は own.break_min（個別に決めた休憩）を使う
export function autoWork(req, H, windows = DEFAULT_WINDOWS, own = null) {
  const w = autoWorkBase(req, H, windows, own);
  return w && own?.break_custom ? { ...w, break_min: Math.max(0, Number(own.break_min) || 0) } : w;
}
function autoWorkBase(req, H, windows, own) {
  if (!H && !own) return null;
  const ps = partsOf(req, windows);
  // 開始はその日の入力（仕込みの開始など）があればそれ、なければ店舗の枠の時間帯
  const win = (p) => { const w = windows[p] || DEFAULT_WINDOWS[p]; return H?.[p]?.start ? [toHour(H[p].start), w[1]] : w; };
  const endOf = (p) => H?.[p]?.end || toT(win(p)[1]);
  let start, end;
  // 時間指定に枠を一緒に入れたとき（例: ランチ＋19時〜ディナー終わり）は、間の空いた時間を休憩にする
  const extra = customParts(req);
  if (req.type === "custom" && extra.length) {
    const e = toHour(req.end_time);
    const cs = customFrom(req) ? win(customFrom(req))[0] : toHour(req.start_time);
    const ce = sameMin(e, win("lunch")[1]) ? toHour(endOf("lunch")) : sameMin(e, win("dinner")[1]) ? toHour(endOf("dinner")) : e;
    const segs = [[cs, ce], ...extra.map((p) => [win(p)[0], toHour(endOf(p))])].sort((a, b) => a[0] - b[0]);
    let gap = 0, reach = segs[0][1];
    for (const [a, b] of segs.slice(1)) { if (a > reach) gap += a - reach; reach = Math.max(reach, b); }
    start = own ? hhmm(own.start_time) : toT(segs[0][0]);
    end = own ? hhmm(own.end_time) : toT(reach);
    return { start_time: start, end_time: end, break_min: Math.round(gap * 60) };
  }
  if (own) {
    start = hhmm(own.start_time); end = hhmm(own.end_time);
  } else if (req.type === "custom") {
    // 「ランチ終業」「ディナー終業」で入れた希望は、その日の実際の終業に合わせる
    const e = toHour(req.end_time);
    start = customFrom(req) ? toT(win(customFrom(req))[0]) : hhmm(req.start_time); // 「○○開始から」は枠の開始に合わせる
    end = sameMin(e, win("lunch")[1]) ? endOf("lunch") : sameMin(e, win("dinner")[1]) ? endOf("dinner") : hhmm(req.end_time);
  } else {
    if (!ps.length) return null;
    start = toT(Math.min(...ps.map((p) => win(p)[0])));
    end = ps.map(endOf).reduce((a, b) => (toHour(b) > toHour(a) ? b : a));
  }
  const s = toHour(start), e = toHour(end);
  const inside = (a, b) => Math.max(0, Math.min(e, b) - Math.max(s, a)); // 始業〜終業の中にある長さ
  // 通しは休憩開始〜17時を休憩にする
  const through = ps.includes("lunch") && ps.includes("dinner");
  const bs = toHour(H?.break_start || endOf("lunch"));
  let rest = through ? inside(bs, toHour(BREAK_END)) : 0;
  // 仕込みは別に数える: 仕込みの開始〜仕込み終業、次の枠はその枠の開始から
  //   仕込み終業〜次の枠の開始は数えない（仕込みが次の枠の開始を超えたら、その開始までで数える）
  //   仕込みだけの人は次の枠が無いので、仕込み終業がランチの開始を過ぎてもそのまま仕込み終業まで数える
  if (req.type !== "custom" && ps.includes("prep")) {
    const others = ps.filter((p) => p !== "prep");
    if (others.length) {
      const next = Math.min(...others.map((p) => win(p)[0]));
      rest += inside(Math.min(toHour(endOf("prep")), next), next);
    }
  }
  return { start_time: start, end_time: end, break_min: Math.round(rest * 60) };
}
export const workHours = (log) => (log ? Math.max(0, toHour(log.end_time) - toHour(log.start_time) - (log.break_min || 0) / 60) : 0);
export const fmtHours = (h) => (Math.round(h * 100) / 100).toFixed(2).replace(/\.?0+$/, "");

// 日本の祝日（振替休日・国民の休日を含む）。春分・秋分は 1980〜2099 年の近似式
const holidayCache = {};
function jpHolidays(y) {
  if (holidayCache[y]) return holidayCache[y];
  const h = {};
  const add = (m, d, name) => { h[dkey(y, m - 1, d)] = name; };
  const nthMonday = (m, n) => { const w = new Date(y, m - 1, 1).getDay(); return 1 + ((8 - w) % 7) + (n - 1) * 7; };
  const q = Math.floor((y - 1980) / 4);
  add(1, 1, "元日");
  add(1, nthMonday(1, 2), "成人の日");
  add(2, 11, "建国記念の日");
  add(2, 23, "天皇誕生日");
  add(3, Math.floor(20.8431 + 0.242194 * (y - 1980) - q), "春分の日");
  add(4, 29, "昭和の日");
  add(5, 3, "憲法記念日");
  add(5, 4, "みどりの日");
  add(5, 5, "こどもの日");
  add(7, nthMonday(7, 3), "海の日");
  add(8, 11, "山の日");
  add(9, nthMonday(9, 3), "敬老の日");
  add(9, Math.floor(23.2488 + 0.242194 * (y - 1980) - q), "秋分の日");
  add(10, nthMonday(10, 2), "スポーツの日");
  add(11, 3, "文化の日");
  add(11, 23, "勤労感謝の日");
  const keyOf = (dt) => dkey(dt.getFullYear(), dt.getMonth(), dt.getDate());
  // 国民の休日（祝日に挟まれた平日）
  for (const k of Object.keys(h)) {
    const [yy, mm, dd] = k.split("-").map(Number);
    const mid = new Date(yy, mm - 1, dd + 1), next = new Date(yy, mm - 1, dd + 2);
    if (!h[keyOf(mid)] && h[keyOf(next)] && mid.getDay() !== 0) h[keyOf(mid)] = "国民の休日";
  }
  // 振替休日（日曜の祝日の後の最初の平日）
  for (const k of Object.keys(h)) {
    const [yy, mm, dd] = k.split("-").map(Number);
    if (new Date(yy, mm - 1, dd).getDay() !== 0) continue;
    let dt = new Date(yy, mm - 1, dd + 1);
    while (h[keyOf(dt)]) dt = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + 1);
    h[keyOf(dt)] = "振替休日";
  }
  return (holidayCache[y] = h);
}
export const holidayName = (k) => jpHolidays(Number(k.slice(0, 4)))[k];

export function monthDays(y, m) {
  const n = new Date(y, m + 1, 0).getDate();
  return Array.from({ length: n }, (_, i) => ({ d: i + 1, k: dkey(y, m, i + 1), w: new Date(y, m, i + 1).getDay() }));
}

export const dayColor = (d, hol) => (d.w === 0 || (hol && d.w !== 6) ? RED : d.w === 6 ? "#2C5282" : undefined);
