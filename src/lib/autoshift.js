// シフトの自動作成（管理者の条件を入れて案を作る。ブラウザの中で計算する）
//   parseRules(text, staff) … 決まった書き方の条件文を読み取る
//   solve(D, days, rules, today) … 表示中の店舗・月の案を作る
// 決めるもの:
//   ・この店舗の「未定」の出勤希望 → 出勤 or 休み（希望の枠のまま）
//   ・社員の「出勤予定」（休み希望も他店の予定もない日） → 出勤（社員の枠）or 休み（休み希望として入れる）
// 決定済みの出勤・休み、休み希望、運営の出勤予定、今日より前の日、定休日は変えない
import { covers, PART_KEYS, PARTS, skillShortage } from "./util.js";

// ---------- 条件文の読み取り ----------
export const RULE_EXAMPLES = [
  "AさんとBさんはなるべく一緒",
  "CさんとDさんはなるべく別",
  "社員の休みは月8日以上",
  "Eさんは月10日まで",
  "Fさんは月5日以上",
  "5連勤以上はなし",
  "社員は通しで入れる",
];

const norm = (s) => String(s || "").normalize("NFKC").replace(/\s+/g, "");
const bare = (s) => norm(s).replace(/(さん|くん|君|ちゃん|様)$/, "");
const GROUPS = {
  社員: (s) => s.position === "employee",
  アルバイト: (s) => (s.position || "part_time") === "part_time" || s.position === "trainee",
  全員: () => true,
};
const PART_WORDS = [["仕込み", ["prep"]], ["仕込", ["prep"]], ["ランチ", ["lunch"]], ["ディナー", ["dinner"]], ["通し", ["lunch", "dinner"]]];

// 名前（または「社員」「アルバイト」「全員」）→ { ids, label } / { error }
function findWho(raw, staff, allowGroup) {
  const n = bare(raw);
  if (!n) return { error: "名前がありません" };
  if (GROUPS[n]) {
    if (!allowGroup) return { error: `「${n}」ではなく名前を書いてください` };
    return { ids: staff.filter(GROUPS[n]).map((s) => s.id), label: n, group: n };
  }
  const exact = staff.filter((s) => bare(s.name) === n);
  const hit = exact.length ? exact : staff.filter((s) => norm(s.name).includes(n));
  if (hit.length === 1) return { ids: [hit[0].id], label: `${hit[0].name}さん` };
  if (hit.length > 1) return { error: `「${raw}」に当てはまる人が複数います（${hit.map((s) => s.name).join("・")}）` };
  return { error: `「${raw}」がこの店舗の名簿にいません` };
}

// 「AさんとBさん」→ 2人（名前に「と」が入っていても、名簿と合う区切りを探す）
function findPair(raw, staff) {
  let err = null;
  for (let i = raw.indexOf("と"); i > 0; i = raw.indexOf("と", i + 1)) {
    const a = findWho(raw.slice(0, i), staff), b = findWho(raw.slice(i + 1), staff);
    if (a.ids && b.ids) {
      if (a.ids[0] === b.ids[0]) return { error: "同じ人が2回書かれています" };
      return { a: a.ids[0], b: b.ids[0], label: `${a.label}と${b.label}` };
    }
    err ||= a.error || b.error;
  }
  return { error: err || "「AさんとBさん」の形で書いてください" };
}

// 戻り値: { rules, lines: [{ text, ok, desc | error }] }
export function parseRules(text, staff) {
  const rules = { together: [], apart: [], minOff: {}, maxDays: {}, minDays: {}, maxRun: null, empSlot: null };
  const lines = [];
  for (const [idx, rawLine] of String(text || "").split(/\r?\n/).entries()) {
    const t = rawLine.trim();
    if (!t || t.startsWith("#") || t.startsWith("//")) continue;
    const s = norm(t).replace(/[。.、,]+$/, "");
    const ok = (desc) => lines.push({ idx, text: t, ok: true, desc });
    const ng = (error) => lines.push({ idx, text: t, ok: false, error });
    let m;
    if ((m = s.match(/^(.+)は(なるべく|できるだけ|必ず)?(一緒|同じ日)(にする|に入れる)?$/))) {
      const p = findPair(m[1], staff);
      if (p.error) { ng(p.error); continue; }
      const must = m[2] === "必ず";
      rules.together.push({ a: p.a, b: p.b, must });
      ok(`${p.label}：${must ? "必ず" : "なるべく"}同じ日`);
    } else if ((m = s.match(/^(.+)は(なるべく|できるだけ|必ず)?(別々|別の日|別)(にする)?$/))) {
      const p = findPair(m[1], staff);
      if (p.error) { ng(p.error); continue; }
      const must = m[2] === "必ず";
      rules.apart.push({ a: p.a, b: p.b, must });
      ok(`${p.label}：${must ? "必ず" : "なるべく"}別の日`);
    } else if ((m = s.match(/^(.+)の休みは月?(\d+)日以上$/))) {
      const w = findWho(m[1], staff, true);
      if (w.error) { ng(w.error); continue; }
      for (const id of w.ids) rules.minOff[id] = Number(m[2]);
      ok(`${w.label}：休み 月${m[2]}日以上${w.group ? `（${w.ids.length}人）` : ""}`);
    } else if ((m = s.match(/^(.+)は月?(\d+)日(まで|以下|以内)$/))) {
      const w = findWho(m[1], staff, true);
      if (w.error) { ng(w.error); continue; }
      for (const id of w.ids) rules.maxDays[id] = Number(m[2]);
      ok(`${w.label}：出勤 月${m[2]}日まで${w.group ? `（${w.ids.length}人）` : ""}`);
    } else if ((m = s.match(/^(.+)は月?(\d+)日以上(出勤)?$/))) {
      const w = findWho(m[1], staff, true);
      if (w.error) { ng(w.error); continue; }
      for (const id of w.ids) rules.minDays[id] = Number(m[2]);
      ok(`${w.label}：出勤 月${m[2]}日以上${w.group ? `（${w.ids.length}人）` : ""}`);
    } else if ((m = s.match(/^(\d+)連勤以上(は)?(なし|禁止|しない|だめ|ダメ|NG)$/))) {
      const n = Number(m[1]);
      if (n < 2) { ng("2連勤以上から書けます"); continue; }
      rules.maxRun = n - 1;
      ok(`連勤は${n - 1}日まで`);
    } else if ((m = s.match(/^連勤は(\d+)日(まで|以下|以内)$/))) {
      rules.maxRun = Number(m[1]);
      ok(`連勤は${m[1]}日まで`);
    } else if ((m = s.match(/^社員(の枠)?は(.+?)(で(入れる|入る)?)?$/))) {
      const parts = [...new Set(PART_WORDS.filter(([w]) => m[2].includes(w)).flatMap(([, p]) => p))];
      if (!parts.length) { ng("仕込み・ランチ・ディナー・通し から書いてください"); continue; }
      rules.empSlot = { type: "parts", parts: PART_KEYS.filter((p) => parts.includes(p)) };
      ok(`社員の出勤予定は「${rules.empSlot.parts.map((p) => PARTS[p].label).join("＋").replace("ランチ＋ディナー", "通し")}」で入れる`);
    } else {
      ng("この書き方は読み取れません（下の例を参考にしてください）");
    }
  }
  return { rules, lines };
}

// ---------- 案を作る ----------
// 点数（小さいほど良い）
const W = {
  short: 1000,     // 基準人数に1人足りない（1枠ごと）
  over: 50,        // 基準人数より1人多い
  skill: 300,      // デリバリー・厨房・仕込みが1人足りない
  minOff: 2000,    // 休みが下限より1日少ない
  extraOff: 200,   // 社員の休みが設定より1日多い（なるべく出勤にする）
  maxDays: 2000,   // 出勤が上限より1日多い
  minDays: 500,    // 出勤が下限より1日少ない
  run: 1500,       // 連勤が上限より1日長い
  pair: 40,        // なるべく一緒／別（1日ごと）
  pairMust: 3000,  // 必ず一緒／別
  fair: 3,         // アルバイトの出勤日数をならす（日数の2乗）
  grant: 1,        // 希望をかなえる（同じ点なら出勤に）
  trainee: 20,     // 研修中の希望はなるべくかなえる
  conflict: 5000,  // 同じ日に他店で出勤が決まっている
};
export const DEFAULT_EMP_SLOT = { type: "parts", parts: ["lunch", "dinner"] };

export function solve(D, days, rules, today) {
  const N = days.length;
  const staff = D.staffInStore;
  const empSlot = rules.empSlot || DEFAULT_EMP_SLOT;
  const isPT = (s) => (s.position || "part_time") === "part_time";
  const minOffOf = (s) => rules.minOff[s.id] ?? (s.position === "employee" ? D.employeeDaysOff : null);
  const closed = days.map((d) => D.isClosed(d));
  const target = days.map((d) => d.k >= today && !D.isClosed(d));

  // 人ごとの出勤（any = どこかの店舗で出勤 / here = この店舗で出勤）
  const P = staff.map((s) => {
    const any = new Array(N).fill(0), here = new Array(N).fill(0);
    days.forEach((d, i) => {
      if ((D.requestsAll[s.id]?.[d.k] || []).some((r) => r.status === "approved" && r.type !== "off")) any[i] = 1;
      const r = D.requests[s.id]?.[d.k];
      if (r && r.status === "approved" && r.type !== "off") here[i] = 1;
    });
    return { s, any, here, pairs: [] };
  });
  const pi = Object.fromEntries(P.map((x, i) => [x.s.id, i]));
  for (const [list, sign] of [[rules.together, -1], [rules.apart, 1]]) {
    for (const r of list) {
      if (pi[r.a] == null || pi[r.b] == null) continue;
      const w = sign * (r.must ? W.pairMust : W.pair);
      P[pi[r.a]].pairs.push({ o: pi[r.b], w });
      P[pi[r.b]].pairs.push({ o: pi[r.a], w });
    }
  }

  // 日ごと・枠ごとの人数（今の出勤から始める）
  const C = days.map((d) => Object.fromEntries(PART_KEYS.map((p) => {
    const c = D.counts[d.k][p];
    return [p, { n: c.n, onlyDelivery: c.onlyDelivery, onlyKitchen: c.onlyKitchen, both: c.both, prepper: c.prepper }];
  })));

  // 決めるもの
  const vars = [];
  P.forEach((x, si) => {
    const s = x.s;
    days.forEach((d, i) => {
      if (!target[i]) return;
      const r = D.requests[s.id]?.[d.k];
      if (r && r.status === "pending" && r.type !== "off") {
        const conflict = (D.requestsAll[s.id]?.[d.k] || []).some((o) => o.store_id !== D.store.id && o.status === "approved" && o.type !== "off");
        vars.push({ kind: "req", si, i, r, parts: PART_KEYS.filter((p) => covers(r, p, D.windows)), conflict, on: false });
      } else if (!r && s.position === "employee" && !D.sharedOf(s.id, d.k)) {
        vars.push({ kind: "emp", si, i, slot: empSlot, parts: PART_KEYS.filter((p) => covers(empSlot, p, D.windows)), conflict: false, on: false });
      }
    });
  });

  const apply = (v, sign) => {
    const x = P[v.si];
    x.any[v.i] += sign;
    x.here[v.i] += sign;
    if (x.s.position === "trainee") return; // 研修中は人数に数えない
    for (const p of v.parts) {
      const c = C[v.i][p];
      c.n += sign;
      if (x.s.can_delivery && x.s.can_kitchen) c.both += sign;
      else if (x.s.can_delivery) c.onlyDelivery += sign;
      else if (x.s.can_kitchen) c.onlyKitchen += sign;
      if (x.s.can_prep) c.prepper += sign;
    }
  };

  const rule = days.map((d) => D.ruleFor(d));
  const dayPen = (i) => {
    if (closed[i]) return 0;
    let pen = 0;
    for (const p of PART_KEYS) {
      const c = C[i][p], need = rule[i][p] || 0;
      pen += W.short * Math.max(0, need - c.n) + W.over * Math.max(0, c.n - need);
      if (need > 0 || c.n > 0) {
        const sh = skillShortage(c, rule[i], p);
        pen += W.skill * (sh.delivery + sh.kitchen + sh.either + sh.prepper);
      }
    }
    return pen;
  };
  const worked = (x) => x.any.reduce((a, v) => a + (v > 0 ? 1 : 0), 0);
  const runsOver = (x) => {
    if (!rules.maxRun) return 0;
    let over = 0, run = 0;
    for (let i = 0; i < N; i++) {
      run = x.any[i] > 0 ? run + 1 : 0;
      if (run > rules.maxRun) over++;
    }
    return over;
  };
  const staffPen = (x) => {
    const s = x.s, n = worked(x), off = N - n;
    let pen = 0;
    if (rules.maxDays[s.id] != null) pen += W.maxDays * Math.max(0, n - rules.maxDays[s.id]);
    if (rules.minDays[s.id] != null) pen += W.minDays * Math.max(0, rules.minDays[s.id] - n);
    const mo = minOffOf(s);
    if (mo != null) {
      pen += W.minOff * Math.max(0, mo - off);
      if (s.position === "employee") pen += W.extraOff * Math.max(0, off - mo);
    }
    pen += W.run * runsOver(x);
    if (isPT(s)) pen += W.fair * n * n;
    return pen;
  };
  const pairPen = (x, i) => {
    if (!(x.here[i] > 0)) return 0;
    let pen = 0;
    for (const { o, w } of x.pairs) if (P[o].here[i] > 0) pen += w;
    return pen;
  };
  const ownPen = (v) => {
    if (!v.on) return 0;
    let pen = -(P[v.si].s.position === "trainee" ? W.trainee : W.grant);
    if (v.conflict) pen += W.conflict;
    return pen;
  };
  const local = (v) => dayPen(v.i) + staffPen(P[v.si]) + pairPen(P[v.si], v.i) + ownPen(v);
  const flip = (v) => { v.on = !v.on; apply(v, v.on ? 1 : -1); };

  const metrics = () => report(D, days, rules, P, C, target, minOffOf, worked, runsOver);
  if (!vars.length) return { changes: [], report: metrics(), vars: 0 };

  // 焼きなまし: ランダムに1つ入れ替えて、良くなれば（悪くなっても時々）採用する。一番良かった案を残す
  // （一番良い案の記録は、入れ替えのたびではなく一定回数ごとに取る）
  let total = 0, best = 0, bestOn = vars.map((v) => v.on);
  const iters = Math.min(400000, vars.length * 600);
  const every = Math.max(50, vars.length);
  for (let it = 0; it < iters; it++) {
    const T = 300 * Math.pow(0.5 / 300, it / iters);
    const v = vars[(Math.random() * vars.length) | 0];
    const b = local(v);
    flip(v);
    const d = local(v) - b;
    if (d <= 0 || Math.random() < Math.exp(-d / T)) total += d;
    else flip(v);
    if (it % every === 0 && total < best) { best = total; bestOn = vars.map((u) => u.on); }
  }
  if (total < best) bestOn = vars.map((u) => u.on);
  vars.forEach((v, k) => { if (v.on !== bestOn[k]) flip(v); });
  // 仕上げ: 1つずつ入れ替えて良くなるものがなくなるまで
  for (let improved = true, pass = 0; improved && pass < 20; pass++) {
    improved = false;
    for (const v of vars) {
      const b = local(v);
      flip(v);
      if (local(v) < b) improved = true; else flip(v);
    }
  }

  const changes = vars.map((v) => ({ kind: v.kind, on: v.on, staff: P[v.si].s, day: days[v.i], r: v.r, slot: v.slot }));
  return { changes, report: metrics(), vars: vars.length };
}

// 案の結果（足りない枠・社員の休み・条件を守れなかったところ）
function report(D, days, rules, P, C, target, minOffOf, worked, runsOver) {
  const short = [], skill = [];
  days.forEach((d, i) => {
    if (!target[i]) return;
    const rule = D.ruleFor(d);
    const lack = PART_KEYS.map((p) => [p, (rule[p] || 0) - C[i][p].n]).filter(([, n]) => n > 0);
    if (lack.length) short.push({ d, lack });
    const sk = PART_KEYS.filter((p) => ((rule[p] || 0) > 0 || C[i][p].n > 0) && skillShortage(C[i][p], rule, p).any);
    if (sk.length) skill.push({ d, parts: sk });
  });
  const byId = Object.fromEntries(P.map((x) => [x.s.id, x]));
  const broken = [];
  const people = P.map((x) => ({ s: x.s, days: worked(x), off: days.length - worked(x) }));
  for (const x of P) {
    const s = x.s, n = worked(x), off = days.length - n;
    if (rules.maxDays[s.id] != null && n > rules.maxDays[s.id]) broken.push(`${s.name}さん：出勤 ${n}日（上限 ${rules.maxDays[s.id]}日）`);
    if (rules.minDays[s.id] != null && n < rules.minDays[s.id]) broken.push(`${s.name}さん：出勤 ${n}日（下限 ${rules.minDays[s.id]}日。希望が足りない可能性があります）`);
    const mo = minOffOf(s);
    if (mo != null && off < mo) broken.push(`${s.name}さん：休み ${off}日（${mo}日以上）`);
    const ro = runsOver(x);
    if (ro) broken.push(`${s.name}さん：連勤が${rules.maxRun}日を超える日が${ro}日あります`);
  }
  const pairs = [...rules.together.map((r) => ({ ...r, together: true })), ...rules.apart.map((r) => ({ ...r, together: false }))]
    .filter((r) => byId[r.a] && byId[r.b])
    .map((r) => {
      const a = byId[r.a], b = byId[r.b];
      const same = days.filter((_, i) => a.here[i] > 0 && b.here[i] > 0).length;
      const label = `${a.s.name}さんと${b.s.name}さん`;
      if (r.must && !r.together && same) broken.push(`${label}：同じ日が${same}日あります（必ず別）`);
      return { label, together: r.together, same };
    });
  return { short, skill, broken, pairs, people };
}
