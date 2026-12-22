// シフトの自動作成（管理者の条件を入れて案を作る。ブラウザの中で計算する）
//   parseRules(text, staff) … 決まった書き方の条件文を読み取る
//   solve(Ds, days, rulesList, today) … 1店舗、または複数店舗をまとめて、表示中の月の案を作る
// 決めるもの（今日以降・定休日以外）:
//   ・「未定」の出勤希望と、決定済みの出勤 → 出勤 or 休み。枠は希望の枠か、そのつながった一部（通し → ランチだけ など）
//     決定済みの出勤はなるべく今のまま。複数店舗をまとめるときは、両方に所属する人をもう一方の店舗に回すこともある
//   ・社員・運営の「出勤予定」（休み希望もどの店舗の予定もない日） → どの店舗で出勤（社員・運営の枠かその一部）or 休み
//     （休み希望として入れる）。運営はなるべく出勤で、人数が多い日だけ休み
// 休み希望・休みにした行・今日より前の日は変えない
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
  const rules = { together: [], apart: [], minOff: {}, maxDays: {}, minDays: {}, maxRun: null, empSlot: null, opSlot: null };
  const lines = [];
  for (const [idx, rawLine] of String(text || "").split(/\r?\n/).entries()) {
    const t = rawLine.trim();
    if (!t || t.startsWith("#") || t.startsWith("//")) continue;
    const s = norm(t).replace(/[。.、,]+$/, "");
    const ok = (desc) => lines.push({ idx, text: t, ok: true, desc });
    const ng = (error) => lines.push({ idx, text: t, ok: false, error });
    let m;
    // 連勤は名前の条件（「○○は月10日まで」）と同じ形なので、先に調べる
    if ((m = s.match(/^(\d+)連勤以上(は)?(なし|禁止|しない|だめ|ダメ|NG)$/))) {
      const n = Number(m[1]);
      if (n < 2) { ng("2連勤以上から書けます"); continue; }
      rules.maxRun = n - 1;
      ok(`連勤は${n - 1}日まで`);
    } else if ((m = s.match(/^(連勤|連続勤務|連続出勤)は(\d+)日(まで|以下|以内)$/)) || (m = s.match(/^()()(\d+)連勤(まで|以下|以内)$/))) {
      const n = Number(m[2] || m[3]);
      if (n < 1) { ng("1日以上で書いてください"); continue; }
      rules.maxRun = n;
      ok(`連勤は${n}日まで`);
    } else if ((m = s.match(/^(.+)は(なるべく|できるだけ|必ず)?(一緒|同じ日)(にする|に入れる)?$/))) {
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
    } else if ((m = s.match(/^(社員|運営)(の枠)?は(.+?)(で(入れる|入る)?)?$/))) {
      const parts = [...new Set(PART_WORDS.filter(([w]) => m[3].includes(w)).flatMap(([, p]) => p))];
      if (!parts.length) { ng("仕込み・ランチ・ディナー・通し から書いてください"); continue; }
      const slot = { type: "parts", parts: PART_KEYS.filter((p) => parts.includes(p)) };
      rules[m[1] === "運営" ? "opSlot" : "empSlot"] = slot;
      ok(`${m[1]}の出勤予定は「${slot.parts.map((p) => PARTS[p].label).join("＋").replace("ランチ＋ディナー", "通し")}」で入れる`);
    } else {
      ng("この書き方は読み取れません（下の例を参考にしてください）");
    }
  }
  return { rules, lines };
}

// ---------- 案を作る ----------
// 点数（小さいほど良い）
// 条件（休み・出勤日数・連勤・必ず一緒／別）を最優先にし、その中で人数をできるだけ満たす
// （条件を守ると足りない日は、募集で埋める前提）
const W = {
  minOff: 100000,  // 休みが下限より1日少ない
  maxDays: 100000, // 出勤が上限より1日多い
  minDays: 100000, // 出勤が下限より1日少ない
  run: 100000,     // 連勤が上限より1日長い
  pairMust: 100000, // 必ず一緒／別（1日ごと）
  short: 1000,     // 基準人数に1人足りない（1枠ごと）
  over: 500,       // 基準人数より1人多い（なるべくちょうどにする。多ければ足りない店舗に回し、それでも多ければ休み）
  opOff: 400,      // 運営の出勤予定を休みにする（多い日だけ）
  change: 300,     // 決定済みの出勤を変える（なるべく今のまま）
  skill: 300,      // デリバリー・厨房・仕込みが1人足りない
  extraOff: 200,   // 社員の休みが設定より1日多い（人数がちょうどなら休みが増えてもよい）
  pair: 40,        // なるべく一緒／別（1日ごと）
  fair: 3,         // アルバイトの出勤日数をならす（日数の2乗）
  grant: 1,        // 希望をかなえる（同じ点なら出勤に）
  trainee: 20,     // 研修中の希望はなるべくかなえる
  move: 5,         // 希望を出した店舗とは別の店舗に回す（同じ点なら希望の店舗に）
  trim: 20,        // 希望の枠を1つ減らす（例: 通し → ランチだけ。多い枠を減らすときだけ）
};
export const DEFAULT_EMP_SLOT = { type: "parts", parts: ["lunch", "dinner"] };

// 複数店舗の条件をまとめる（上限は小さい方、下限は大きい方）
export function mergeRules(list) {
  const r = { together: [], apart: [], minOff: {}, maxDays: {}, minDays: {}, maxRun: null, empSlot: null };
  const keep = (obj, k, v, f) => { obj[k] = obj[k] == null ? v : f(obj[k], v); };
  for (const x of list) {
    r.together.push(...x.together);
    r.apart.push(...x.apart);
    for (const [k, v] of Object.entries(x.minOff)) keep(r.minOff, k, v, Math.max);
    for (const [k, v] of Object.entries(x.maxDays)) keep(r.maxDays, k, v, Math.min);
    for (const [k, v] of Object.entries(x.minDays)) keep(r.minDays, k, v, Math.max);
    if (x.maxRun != null) r.maxRun = r.maxRun == null ? x.maxRun : Math.min(r.maxRun, x.maxRun);
  }
  return r;
}

// Ds = 案を作る店舗のデータ（data.allStores の要素。1つなら1店舗だけ）
// rulesList = 店舗ごとの条件（parseRules の rules。Ds と同じ順）
// 複数店舗のとき、両方の店舗に所属している人は、希望を出していない方の店舗にも回せる（同じ日はどちらか1店舗）
export function solve(Ds, days, rulesList, today) {
  const N = days.length;
  const rules = mergeRules(rulesList);
  const empSlots = Ds.map((_, k) => rulesList[k]?.empSlot || DEFAULT_EMP_SLOT);
  const opSlots = Ds.map((_, k) => rulesList[k]?.opSlot || DEFAULT_EMP_SLOT);
  const D0 = Ds[0];
  const isPT = (s) => (s.position || "part_time") === "part_time";
  const minOffOf = (s) => rules.minOff[s.id] ?? (s.position === "employee" ? D0.employeeDaysOff : null);
  const closed = Ds.map((D) => days.map((d) => D.isClosed(d)));
  const future = days.map((d) => d.k >= today);
  const storeIx = Object.fromEntries(Ds.map((D, k) => [D.store.id, k]));

  // 案に入る人（どれかの店舗の名簿にいる人）と、その人が所属する店舗
  const staffMap = new Map();
  Ds.forEach((D, k) => D.staffInStore.forEach((s) => {
    if (!staffMap.has(s.id)) staffMap.set(s.id, { s, stores: [] });
    staffMap.get(s.id).stores.push(k);
  }));
  // 人ごとの出勤（any = どこかの店舗で出勤 / here[k] = 店舗 k で出勤）
  const P = [...staffMap.values()].map(({ s, stores }) => {
    const any = new Array(N).fill(0), here = Ds.map(() => new Array(N).fill(0));
    days.forEach((d, i) => {
      for (const r of D0.requestsAll[s.id]?.[d.k] || []) {
        if (r.status !== "approved" || r.type === "off") continue;
        any[i] = 1;
        if (storeIx[r.store_id] != null) here[storeIx[r.store_id]][i] = 1;
      }
    });
    return { s, stores, any, here, pairs: [] };
  });
  const pi = Object.fromEntries(P.map((x, i) => [x.s.id, i]));
  // 一緒／別の組み合わせ（together: 一緒 / must: 必ず）
  for (const [list, together] of [[rules.together, true], [rules.apart, false]]) {
    for (const r of list) {
      if (pi[r.a] == null || pi[r.b] == null) continue;
      P[pi[r.a]].pairs.push({ o: pi[r.b], together, must: r.must });
      P[pi[r.b]].pairs.push({ o: pi[r.a], together, must: r.must });
    }
  }

  // 店舗・日・枠ごとの人数（今の出勤から始める）
  const C = Ds.map((D) => days.map((d) => Object.fromEntries(PART_KEYS.map((p) => {
    const c = D.counts[d.k][p];
    return [p, { n: c.n, onlyDelivery: c.onlyDelivery, onlyKitchen: c.onlyKitchen, both: c.both, prepper: c.prepper }];
  }))));
  const rule = Ds.map((D) => days.map((d) => D.ruleFor(d)));
  const partsIn = (k, slot) => PART_KEYS.filter((p) => covers(slot, p, Ds[k].windows));

  // 枠の候補: 枠（仕込み・ランチ・ディナー）の希望は、つながった一部だけにもできる（例: 通し → ランチだけ）
  //   [{ slot, removed: 減らした枠の数 }]（先頭が元の枠のまま）。時間指定・事務はそのまま
  const slotsOf = (r) => {
    if (r.type !== "parts") return [{ slot: r, removed: 0 }];
    const L = PART_KEYS.filter((p) => (r.parts || []).includes(p));
    const out = [{ slot: r, removed: 0 }];
    for (let a = 0; a < L.length; a++) for (let b = a; b < L.length; b++) {
      if (a === 0 && b === L.length - 1) continue;
      out.push({ slot: { type: "parts", parts: L.slice(a, b + 1), start_time: null, end_time: null }, removed: L.length - (b - a + 1) });
    }
    return out;
  };

  // 決めるもの: 人・日ごとに「休み」か「どの店舗で・どの枠で出勤するか」（opts[0] = 休み）
  //   opt = { k: 店舗, slot, parts, r: 元の行, removed: 減らした枠の数, move: 元の行と別の店舗, wish: 希望・出勤の行から }
  //   orig = 決定済みの出勤のときの今の選び方（なるべく変えない）
  const vars = [];
  const fixed = []; // 選ぶ余地のない変更（案の対象外の店舗で出勤が決まっている人の未定の希望 → 休み）
  P.forEach((x, xi) => {
    const s = x.s;
    days.forEach((d, i) => {
      if (!future[i]) return;
      const all = D0.requestsAll[s.id]?.[d.k] || [];
      // 案で決める行: 対象の店舗（所属している店舗）の未定・出勤の行（休み希望・定休日の行は除く）
      const rows = all.filter((r) => {
        const k = storeIx[r.store_id];
        return k != null && x.stores.includes(k) && r.type !== "off" && !closed[k][i] && (r.status === "pending" || r.status === "approved");
      });
      const outside = all.some((r) => r.status === "approved" && r.type !== "off" && !rows.includes(r));
      const hasOff = all.some((r) => r.type === "off");
      if (outside) { // 案の対象外で出勤が決まっている → 未定の希望は休み、決定済みはそのまま
        for (const r of rows) if (r.status === "pending") fixed.push({ kind: "reject", staff: s, day: d, r, store: Ds[storeIx[r.store_id]].store, slot: r });
        return;
      }
      const opts = [{ k: null }];
      if (rows.length) {
        let orig = null;
        for (const r of rows) {
          const k = storeIx[r.store_id];
          for (const { slot, removed } of slotsOf(r)) {
            if (r.status === "approved" && removed === 0) orig = opts.length;
            opts.push({ k, slot, parts: partsIn(k, slot), r, removed, wish: true });
          }
        }
        // 両方の店舗に所属していて、もう一方の店舗にその日の行がなければ、同じ枠（または一部）で回せる
        if (Ds.length > 1 && !hasOff) {
          const r = rows.find((x) => x.status === "approved") || rows[0];
          for (const k of x.stores) {
            if (closed[k][i] || all.some((o) => storeIx[o.store_id] === k)) continue;
            for (const { slot, removed } of slotsOf(r)) opts.push({ k, slot, parts: partsIn(k, slot), r, removed, wish: true, move: true });
          }
        }
        // 決定済みの出勤は、今の状態から始める（人数にはもう数えてある）
        vars.push({ xi, i, d, opts, v: orig ?? 0, orig, rows });
      } else if ((s.position === "employee" || s.position === "operation") && all.length === 0) {
        // 社員・運営の出勤予定: 休みか、所属店舗のどこかで出勤（枠は社員・運営の枠、またはその一部）
        const op = s.position === "operation";
        for (const k of x.stores) {
          if (closed[k][i]) continue;
          for (const { slot, removed } of slotsOf(op ? opSlots[k] : empSlots[k])) opts.push({ k, slot, parts: partsIn(k, slot), removed });
        }
        if (opts.length > 1) vars.push({ xi, i, d, opts, v: op ? 1 : 0, plan: true, op, init: op });
      }
    });
  });
  for (const vr of vars) vr.ks = [...new Set(vr.opts.filter((o) => o.k != null).map((o) => o.k))];

  const apply = (vr, o, sign) => {
    if (o.k == null) return;
    const x = P[vr.xi];
    x.any[vr.i] += sign;
    x.here[o.k][vr.i] += sign;
    if (x.s.position === "trainee") return; // 研修中は人数に数えない
    for (const p of o.parts) {
      const c = C[o.k][vr.i][p];
      c.n += sign;
      if (x.s.can_delivery && x.s.can_kitchen) c.both += sign;
      else if (x.s.can_delivery) c.onlyDelivery += sign;
      else if (x.s.can_kitchen) c.onlyKitchen += sign;
      if (x.s.can_prep) c.prepper += sign;
    }
  };

  // 運営の出勤予定は「出勤（最初の店舗・運営の枠）」から始める（人数に先に数える）
  for (const vr of vars) if (vr.init) apply(vr, vr.opts[vr.v], 1);

  const dayPen = (k, i) => {
    if (closed[k][i]) return 0;
    let pen = 0;
    for (const p of PART_KEYS) {
      const c = C[k][i][p], ru = rule[k][i], need = ru[p] || 0;
      pen += W.short * Math.max(0, need - c.n) + W.over * Math.max(0, c.n - need);
      if (need > 0 || c.n > 0) {
        const sh = skillShortage(c, ru, p);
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
  // 一緒／別: 同じ日に同じ店舗で出勤しているか
  //   必ず一緒 = 片方だけ出勤の日を作らない / なるべく一緒 = 同じ日を増やす / 別 = 同じ日を作らない（減らす）
  const pairPen = (x, i) => {
    let pen = 0;
    for (const { o, together, must } of x.pairs) {
      const same = Ds.some((_, k) => x.here[k][i] > 0 && P[o].here[k][i] > 0);
      if (!together) { if (same) pen += must ? W.pairMust : W.pair; continue; }
      if (!must) { if (same) pen -= W.pair; continue; }
      const xw = Ds.some((_, k) => x.here[k][i] > 0), ow = Ds.some((_, k) => P[o].here[k][i] > 0);
      if ((xw || ow) && !same) pen += W.pairMust;
    }
    return pen;
  };
  const ownPen = (vr) => {
    const o = vr.opts[vr.v];
    let pen = vr.orig != null && vr.v !== vr.orig ? W.change : 0; // 決定済みの出勤を変える
    if (o.k == null) return pen + (vr.op ? W.opOff : 0);
    if (o.wish) pen -= P[vr.xi].s.position === "trainee" ? W.trainee : W.grant;
    if (o.move) pen += W.move;
    return pen + W.trim * (o.removed || 0);
  };
  const local = (vr) => {
    let pen = staffPen(P[vr.xi]) + pairPen(P[vr.xi], vr.i) + ownPen(vr);
    for (const k of vr.ks) pen += dayPen(k, vr.i);
    return pen;
  };
  const set = (vr, v) => { apply(vr, vr.opts[vr.v], -1); vr.v = v; apply(vr, vr.opts[v], 1); };

  // 「必ず一緒」の相手は一緒に動かす（片方だけ入れ替えると条件を破るので、2人同時に出勤・休みにする）
  const varAt = new Map(vars.map((vr) => [`${vr.xi}|${vr.i}`, vr]));
  const moves = (vr, nv) => {
    const out = [[vr, nv]];
    const k = vr.opts[nv].k;
    for (const { o, together, must } of P[vr.xi].pairs) {
      if (!together || !must) continue;
      const pv = varAt.get(`${o}|${vr.i}`);
      if (!pv) continue;
      let pvn = k == null ? 0 : pv.opts.findIndex((op) => op.k === k);
      if (pvn < 0) pvn = 0;
      if (pvn !== pv.v) out.push([pv, pvn]);
    }
    return out;
  };
  // moves を試す: 点数の差を返し、元に戻せるようにする
  const tryMoves = (mv) => {
    const b = mv.reduce((a, [u]) => a + local(u), 0);
    const olds = mv.map(([u]) => [u, u.v]);
    for (const [u, v] of mv) set(u, v);
    const dlt = mv.reduce((a, [u]) => a + local(u), 0) - b;
    return { dlt, undo: () => { for (let j = olds.length - 1; j >= 0; j--) set(olds[j][0], olds[j][1]); } };
  };

  if (vars.length) {
    // 焼きなまし: ランダムに1つ選び直して、良くなれば（悪くなっても時々）採用する。一番良かった案を残す
    // （一番良い案の記録は、選び直すたびではなく一定回数ごとに取る）
    let total = 0, best = 0, bestV = vars.map((vr) => vr.v);
    const iters = Math.min(500000, vars.length * 700);
    const every = Math.max(50, vars.length);
    // 同じ日の2人を同時に入れ替えることもある（例: Aさんを通しにして、ディナーのBさんを休み）
    const byDay = days.map(() => []);
    for (const vr of vars) byDay[vr.i].push(vr);
    const pick = (vr) => { let nv = (Math.random() * (vr.opts.length - 1)) | 0; if (nv >= vr.v) nv++; return nv; };
    for (let it = 0; it < iters; it++) {
      const T = 300 * Math.pow(0.5 / 300, it / iters);
      const vr = vars[(Math.random() * vars.length) | 0];
      let mv = moves(vr, pick(vr));
      const same = byDay[vr.i];
      if (same.length > 1 && Math.random() < 0.3) {
        const v2 = same[(Math.random() * same.length) | 0];
        if (!mv.some(([u]) => u === v2)) mv = mv.concat(moves(v2, pick(v2)).filter(([u]) => !mv.some(([w]) => w === u)));
      }
      const { dlt, undo } = tryMoves(mv);
      if (dlt <= 0 || Math.random() < Math.exp(-dlt / T)) total += dlt;
      else undo();
      if (it % every === 0 && total < best) { best = total; bestV = vars.map((u) => u.v); }
    }
    if (total < best) bestV = vars.map((u) => u.v);
    vars.forEach((vr, j) => { if (vr.v !== bestV[j]) set(vr, bestV[j]); });
    // 仕上げ: 1つずつ一番良い選び方にして、良くなるものがなくなるまで
    for (let improved = true, pass = 0; improved && pass < 20; pass++) {
      improved = false;
      for (const vr of vars) {
        let bestMv = null, bestD = 0;
        for (let v = 0; v < vr.opts.length; v++) {
          if (v === vr.v) continue;
          const mv = moves(vr, v);
          const { dlt, undo } = tryMoves(mv);
          undo();
          if (dlt < bestD) { bestD = dlt; bestMv = mv; }
        }
        if (bestMv) { tryMoves(bestMv); improved = true; }
      }
    }
  }

  // 変更の一覧
  //   approve: 出勤（その店舗で。trim = 枠を一部にした）/ reject: 休み / move: 別の店舗に回して出勤
  //   empWork: 運営・社員の出勤予定を出勤 / empOff: 運営・社員の出勤予定を休み（休み希望として、所属店舗のうち最初の店舗に入れる）
  //   r.status === "approved" の行の approve / move / reject は、決定済みの出勤を変えるもの（今のままなら一覧に出さない）
  const changes = [...fixed];
  for (const vr of vars) {
    const x = P[vr.xi], o = vr.opts[vr.v];
    const base = { staff: x.s, day: vr.d };
    if (vr.plan) {
      changes.push(o.k == null ? { ...base, kind: "empOff", store: Ds[x.stores[0]].store, slot: null }
        : { ...base, kind: "empWork", store: Ds[o.k].store, slot: o.slot, trim: o.removed > 0 });
      continue;
    }
    if (vr.v === vr.orig) { // 決定済みのまま。同じ日の未定の希望だけ休みにする
      for (const r of vr.rows) if (r.status === "pending") changes.push({ ...base, kind: "reject", r, store: Ds[storeIx[r.store_id]].store, slot: r });
      continue;
    }
    for (const r of vr.rows) {
      if (o.r === r) changes.push({ ...base, kind: o.move ? "move" : "approve", r, store: Ds[o.k].store, slot: o.slot, trim: o.removed > 0 });
      else changes.push({ ...base, kind: "reject", r, store: Ds[storeIx[r.store_id]].store, slot: r });
    }
  }
  return { changes, report: report(Ds, days, rules, P, C, rule, closed, future, minOffOf, worked, runsOver), vars: vars.length };
}

// 案の結果（店舗ごとの足りない枠・守れなかった条件・一緒／別の日数・出勤日数）
function report(Ds, days, rules, P, C, rule, closed, future, minOffOf, worked, runsOver) {
  const short = [], over = [], skill = [];
  Ds.forEach((D, k) => days.forEach((d, i) => {
    if (!future[i] || closed[k][i]) return;
    const ru = rule[k][i];
    const lack = PART_KEYS.map((p) => [p, (ru[p] || 0) - C[k][i][p].n]).filter(([, n]) => n > 0);
    if (lack.length) short.push({ store: D.store, d, lack });
    const extra = PART_KEYS.map((p) => [p, C[k][i][p].n - (ru[p] || 0)]).filter(([, n]) => n > 0);
    if (extra.length) over.push({ store: D.store, d, extra });
    const sk = PART_KEYS.filter((p) => ((ru[p] || 0) > 0 || C[k][i][p].n > 0) && skillShortage(C[k][i][p], ru, p).any);
    // delivery = デリバリーが足りない（募集の対象にする）
    const delivery = ["lunch", "dinner"].some((p) => ((ru[p] || 0) > 0 || C[k][i][p].n > 0) && skillShortage(C[k][i][p], ru, p).delivery > 0);
    if (sk.length) skill.push({ store: D.store, d, parts: sk, delivery });
  }));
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
      const same = days.filter((_, i) => Ds.some((_, k) => a.here[k][i] > 0 && b.here[k][i] > 0)).length;
      const label = `${a.s.name}さんと${b.s.name}さん`;
      if (r.must && !r.together && same) broken.push(`${label}：同じ日が${same}日あります（必ず別）`);
      if (r.must && r.together) {
        const alone = days.filter((_, i) => future[i] && Ds.some((_, k) => a.here[k][i] > 0 || b.here[k][i] > 0)
          && !Ds.some((_, k) => a.here[k][i] > 0 && b.here[k][i] > 0)).length;
        if (alone) broken.push(`${label}：片方だけ出勤の日が${alone}日あります（必ず一緒）`);
      }
      return { label, together: r.together, same };
    });
  // 同じ組み合わせが複数の店舗の条件にあるときは1つにする
  const seen = new Set();
  return { short, over, skill, broken, people, pairs: pairs.filter((p) => !seen.has(p.label + p.together) && seen.add(p.label + p.together)) };
}
