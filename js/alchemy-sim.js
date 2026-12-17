"use strict";
// 炼丹配伍的纯算法，逐行对应 game/src/craft/alchemy_logic.gd 的 evaluate / compat_score / recipe_missing。
// 改游戏的配伍规则后，要同步这里，并重跑 tools/wiki/alchemy_compare.html 比对。
(function (root) {
  const CENTER = 4;
  const POT_CELLS = [3, 4, 5];
  const CROSS_CELLS = [1, 3, 4, 5, 7];
  const ALL_CELLS = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  const SIDES = [1, 3, 5, 7];
  const CLOCKWISE = [1, 5, 7, 3];
  const CORNERS = [[0, [1, 3]], [2, [1, 5]], [6, [3, 7]], [8, [5, 7]]];
  const GENERATES = { 木: "火", 火: "土", 土: "金", 金: "水", 水: "木" };
  const OVERCOMES = { 木: "土", 土: "水", 水: "火", 火: "金", 金: "木" };
  const VARIANT = { 雷: "木", 风: "木", 冰: "水", 阴: "水", 阳: "火" };
  const ELEMENT_AFFIXES = { 雷: "雷息", 冰: "冰息", 风: "风息", 阴: "阴息", 阳: "阳息" };
  const HARMONIZERS = ["固本", "静心", "解毒"];
  const THRESHOLDS = [0.15, 0.30, 0.50, 0.75, 1.0];
  const TRAIT_POTENCY = { 紫纹: 1.3, 金线: 1.8, 并蒂: 1.0, 早熟: 1.0, 耐寒: 1.0, 耐旱: 1.0, 灵根: 1.1 };
  const PROC_POTENCY = { 晒干: 0.9, 阴干: 0.9, 酒浸: 1.1, 清蒸: 0.95, 九蒸九晒: 1.5, 灵泉浸: 1.15 };
  const FURNACES = {
    yao_guan: { name: "药罐", tier: 0, open: POT_CELLS, stability: 0, max_yield: 3, affix_slots: 0, line_cap: 0, element_bonus: "" },
    qing_tong: { name: "青铜丹炉", tier: 1, open: CROSS_CELLS, stability: 40, max_yield: 3, affix_slots: 1, line_cap: 3, element_bonus: "" },
    zi_tong: { name: "紫铜丹炉", tier: 2, open: ALL_CELLS, stability: 50, max_yield: 4, affix_slots: 2, line_cap: 4, element_bonus: "" },
    xuan_tie: { name: "玄铁丹炉", tier: 4, open: ALL_CELLS, stability: 60, max_yield: 6, affix_slots: 3, line_cap: 5, element_bonus: "" },
    chi_yang: { name: "赤阳炉", tier: 6, open: ALL_CELLS, stability: 70, max_yield: 8, affix_slots: 4, line_cap: 7, element_bonus: "火" },
    jiu_zhuan: { name: "九转鼎", tier: 7, open: ALL_CELLS, stability: 85, max_yield: 12, affix_slots: 4, line_cap: 9, element_bonus: "" },
  };

  const relationElement = e => (Object.hasOwn(VARIANT, e) ? VARIANT[e] : e);

  function relation(o, i) {
    const outer = relationElement(o), inner = relationElement(i);
    if (outer === inner) return "同";
    if (GENERATES[outer] === inner) return "生";
    if (GENERATES[inner] === outer) return "泄";
    if (OVERCOMES[outer] === inner) return "克";
    if (OVERCOMES[inner] === outer) return "侮";
    return "";
  }

  function herbPotency(herb, st) {
    const age = st.age ?? 0;
    let ageMult = 1.0;
    if (age >= 10) ageMult += Math.log(age / 10.0) / Math.log(10.0);
    const quality = Math.min(Math.max((st.q ?? 50) / 100.0, 0.0), 1.0);
    const fresh = Math.min(Math.max(st.fresh ?? 1.0, 0.0), 1.0);
    let p = herb.potency * 1.0 * ageMult * (0.6 + 0.8 * quality) * (0.5 + 0.5 * fresh);
    if (herb.is_beast_blood || herb.part === "血") {
      if (st.clotted) return 0.0;
      if (fresh >= 0.75) p *= 1.2;
    }
    for (const pr of st.proc ?? []) p *= PROC_POTENCY[pr] ?? 1.0;
    for (const t of st.traits ?? []) {
      p *= TRAIT_POTENCY[t] ?? ((t.endsWith("纹") || t.endsWith("心")) ? 1.15 : 1.0);
    }
    return p;
  }

  function herbNature(herb, st) {
    let n = herb.nature;
    for (const pr of st.proc ?? []) {
      if (pr === "酒浸" || pr === "炒" || pr === "煅烧") n = Math.min(n + 1, 3);
      else if (pr === "冰镇" || pr === "霜制") n = Math.max(n - 1, -3);
      else if (pr === "蜜炙" && n < 1) n += 1;
    }
    return n;
  }

  function herbToxicity(herb, st) {
    let t = herb.toxicity;
    for (const pr of st.proc ?? []) {
      if (pr === "蜜炙" || pr === "醋淬" || pr === "水飞") t -= 2.0;
      else if (pr === "清蒸") t -= 3.0;
    }
    if ((st.traits ?? []).includes("无毒")) return 0.0;
    return Math.max(t, 0.0);
  }

  const biasDistance = (bias, ideal) => Math.max(ideal[0] - bias, Math.max(bias - ideal[1], 0.0));

  function skillAffixCap(g) { return g >= 7 ? 4 : g >= 5 ? 3 : g >= 2 ? 2 : 1; }

  function applyFlow(from, to, source, elements, power, flows) {
    if (elements[from] === "" || elements[to] === "") return;
    const kind = relation(elements[from], elements[to]);
    let amount = 0.0;
    if (kind === "生") amount = source * 0.30;
    else if (kind === "同") amount = source * 0.10;
    else if (kind === "泄") amount = power[to] * -0.10;
    else if (kind === "克") amount = -source * 0.25;
    else if (kind === "侮") amount = power[from] * -0.40;
    if (kind === "侮") power[from] = Math.max(0.0, power[from] + amount);
    else power[to] = Math.max(0.0, power[to] + amount);
    flows.push({ from, to, kind, amount });
  }

  function addAffix(affixes, effect, defaultName, strength, names, element) {
    let tier = 0;
    for (const th of THRESHOLDS) if (strength >= th) tier += 1;
    if (tier === 0) return;
    const info = names[effect] ?? {};
    affixes.push({ effect, name: info.name ?? defaultName, desc: info.desc ?? "", strength, tier, element });
  }

  function affixBefore(l, r) {
    if (l.strength !== r.strength) return l.strength > r.strength;
    if (l.effect === "圆满" || r.effect === "圆满") return l.effect === "圆满" && r.effect !== "圆满";
    return l.effect < r.effect;
  }

  function hasCompleteCycle(el, counts) {
    if (Object.keys(counts).length !== 5) return false;
    const axis = [el[CENTER]];
    for (const s of CLOCKWISE) {
      if (el[s] === "" || axis.includes(el[s])) return false;
      axis.push(el[s]);
    }
    const center = el[CENTER];
    for (let i = 0; i < 4; i++) {
      const current = el[CLOCKWISE[i]];
      const next = el[CLOCKWISE[(i + 1) % 4]];
      let generated = GENERATES[current];
      if (generated === center) generated = GENERATES[center];
      if (generated !== next) return false;
    }
    return true;
  }

  function hasAllSupport(el) {
    for (let i = 0; i < el.length; i++) if (i !== CENTER && relation(el[i], el[CENTER]) !== "生") return false;
    return true;
  }

  function genericName(effect, tier, generic) {
    for (const e of generic[effect] ?? []) if (tier >= e.min && tier <= e.max) return e.name;
    return effect === "" ? "无名丹" : effect + "丹";
  }

  function recipeMissing(ev, recipe) {
    let mainOk = ev.main_effect === (recipe.main ?? ev.main_effect);
    mainOk = mainOk && ev.eff_tier >= (recipe.main_tier_min ?? 0);
    const affixEffects = ev.affixes.map(a => a.effect);
    const all = (values, need) => (need ?? []).every(x => values.includes(x));
    const nature = recipe.nature ?? [ev.bias, ev.bias];
    const natureOk = biasDistance(ev.bias, nature) === 0.0;
    const toxinOk = ev.toxin <= (recipe.max_toxin ?? Infinity);
    const unmet = [!mainOk, !all(affixEffects, recipe.need_affix), !all(ev.elements, recipe.need_element), !(natureOk && toxinOk)];
    const defaults = ["主药效或品阶不足", "缺少所需词条", "缺少所需五行", "寒热或丹毒不符"];
    const frags = recipe.fragments ?? [];
    const out = [];
    unmet.forEach((u, i) => { if (u) out.push(i < frags.length ? frags[i] : defaults[i]); });
    return out;
  }

  function compatScore(ev) {
    if (!ev.valid) return 0.0;
    const d = biasDistance(ev.bias, ev.ideal);
    return Math.max(0.0, 100.0 - d * 10.0 - ev.conflict * 8.0 - 20.0 * (ev.disorder ? 1 : 0));
  }

  // input: {furnace, grade, affinity, cells:[9 个 null 或 {name, qty, q, fresh, age, proc, traits}]}
  // D: {herbs, recipes, pills:{ideal_bias, affixes, generic}, remedies}
  function evaluate(input, D) {
    const power = new Array(9).fill(0.0);
    const flows = [], affixes = [], patterns = [], elements = [];
    const ev = {
      valid: false, reason: "", cells: power, flows, main_effect: "", main_cell: -1, disorder: false, M: 0.0,
      eff_tier: 0.0, affixes, bias: 0, ideal: [-1, 1], conflict: 0.0, toxin: 0.0, stability: 0.0, patterns,
      recipe: "", pill_name: "", units: 0, yield_est: 0, elements, excess: 0, line_cap: 0, herbs: 0, main_element: "",
      missing: [],
    };
    const furnace = FURNACES[input.furnace];
    const pot = input.furnace === "yao_guan";
    const grid = input.cells;
    if (grid.length !== 9) { ev.reason = "丹阵需要九个格位"; ev.compat = 0; return ev; }
    if (grid[CENTER] == null) { ev.reason = "中宫缺少主药"; ev.compat = 0; return ev; }
    for (let i = 0; i < 9; i++) {
      if (grid[i] != null && !furnace.open.includes(i)) { ev.reason = `第${i + 1}格未开放`; ev.compat = 0; return ev; }
    }
    const cellEl = new Array(9).fill(""), effects = new Array(9).fill("");
    const counts = {};
    const herbOf = new Array(9).fill(null);
    let occupied = 0, tierSum = 0, units = 0, bias = 0, cold = false, hot = false, toxin = 0.0;
    for (let i = 0; i < 9; i++) {
      const c = grid[i];
      if (c == null) continue;
      const herb = D.herbs[c.name];
      herbOf[i] = herb;
      const nature = herbNature(herb, c);
      const primary = herb.element;
      const phase = relationElement(primary);
      occupied += 1; tierSum += herb.tier; units += c.qty; bias += nature * c.qty;
      cold = cold || nature === -3; hot = hot || nature === 3;
      toxin += herbToxicity(herb, c) * c.qty;
      power[i] = herbPotency(herb, c) * c.qty;
      cellEl[i] = phase;
      const keys = Object.keys(herb.effects ?? {});
      effects[i] = keys.length ? keys[0] : "";
      counts[phase] = (counts[phase] ?? 0) + 1;
      for (const element of [primary, herb.element2]) {
        if (element != null && element !== "") {
          for (const ph of [element, relationElement(element)]) if (!elements.includes(ph)) elements.push(ph);
        }
      }
    }
    for (const [corner, sides] of CORNERS) {
      const source = power[corner];
      for (const side of sides) applyFlow(corner, side, source, cellEl, power, flows);
    }
    for (const side of SIDES) applyFlow(side, CENTER, power[side], cellEl, power, flows);

    let conflict = 0.0;
    for (const f of flows) {
      if (f.kind === "克") { conflict += 1.0; toxin += -f.amount / 0.25 * 0.05; }
      else if (f.kind === "侮") conflict += 0.5;
    }
    let harmony = 0.0;
    for (const [corner] of CORNERS) if (HARMONIZERS.includes(effects[corner])) harmony += power[corner];
    toxin = Math.max(0.0, toxin - harmony * 0.1);
    conflict = Math.max(0.0, conflict - harmony * 0.02);

    let mainCell = CENTER;
    for (let i = 0; i < 9; i++) if (power[i] > power[mainCell]) mainCell = i;
    const mainEffect = effects[mainCell];
    const mainHerb = herbOf[mainCell];
    const effTier = Math.min(mainHerb.tier, tierSum / occupied + 1.0);
    let mainPower = power[mainCell];
    for (const s of SIDES) {
      if (s !== mainCell && mainEffect !== "" && effects[s] === mainEffect) mainPower += power[s] * 0.5;
    }
    const idealMap = D.pills.ideal_bias;
    const ideal = (idealMap[mainEffect] ?? [-1, 1]).slice();
    let excess = 0;
    for (const n of Object.values(counts)) if (n >= 4) excess += 1;
    const grade = Math.min(Math.max(Math.trunc(input.grade ?? 0), 0), 9);
    const affinity = !!input.affinity;
    let stability = furnace.stability - conflict * 8.0 - biasDistance(bias, ideal) * 6.0;
    stability += grade * 3.0 - excess * 10.0;

    if (mainPower > 0.0) {
      for (const s of SIDES) {
        if (effects[s] !== "" && effects[s] !== effects[mainCell]) {
          addAffix(affixes, effects[s], effects[s], power[s] / mainPower, D.pills.affixes, cellEl[s]);
        }
      }
      for (const [corner] of CORNERS) {
        if (grid[corner] == null) continue;
        const herb = herbOf[corner];
        const second = herb.element2 ?? null;
        for (const element of [herb.element, second !== herb.element ? second : null]) {
          if (element != null && Object.hasOwn(ELEMENT_AFFIXES, element)) {
            addAffix(affixes, element, ELEMENT_AFFIXES[element], power[corner] / mainPower, D.pills.affixes, relationElement(element));
          }
        }
      }
    }
    if (hasCompleteCycle(cellEl, counts)) {
      patterns.push("五行圆满");
      mainPower *= 1.5;
      affixes.unshift({ effect: "圆满", name: "圆满", desc: "", strength: 1.0, tier: 5, bonus: 0.2, element: "" });
    }
    if (bias === 0 && cold && hot) { patterns.push("阴阳调和"); stability += 20.0; toxin *= 0.5; }
    if (occupied === 9 && Object.keys(counts).length === 1) { patterns.push("同气连枝"); mainPower *= 1.8; stability -= 40.0; }
    if (hasAllSupport(cellEl)) patterns.push("众星拱月");
    if ((grid[CENTER].traits ?? []).includes("并蒂")) { patterns.push("双君"); mainPower *= 2.0; }
    if (furnace.element_bonus !== "" && relationElement(furnace.element_bonus) === cellEl[mainCell]) mainPower *= 1.2;

    affixes.sort((a, b) => (affixBefore(a, b) ? -1 : affixBefore(b, a) ? 1 : 0));
    affixes.length = Math.min(affixes.length, Math.min(furnace.affix_slots, skillAffixCap(grade)));
    const lineCap = furnace.line_cap + (patterns.includes("众星拱月") ? 1 : 0);
    const base = Math.min(Math.max(Math.floor(units * 1.0 / 3.0), 1), furnace.max_yield);
    const yieldEst = Math.min(base + 2 * (patterns.includes("双君") ? 1 : 0), furnace.max_yield);
    Object.assign(ev, {
      valid: true, main_effect: mainEffect, main_cell: mainCell, disorder: mainCell !== CENTER, M: mainPower,
      eff_tier: effTier, bias, ideal, conflict, toxin, stability: Math.min(Math.max(stability, 0.0), 100.0),
      units, excess, herbs: occupied, main_element: cellEl[mainCell], line_cap: lineCap, yield_est: yieldEst,
      grade, affinity,
    });
    let named = false;
    if (!pot) {
      for (const r of D.recipes) {
        if (recipeMissing(ev, r).length === 0) { ev.recipe = r.id; ev.pill_name = r.name; named = true; break; }
      }
      if (!named) {
        // 没成的丹方里，缺得最少的前几张，给界面做提示
        const near = D.recipes.map(r => [r, recipeMissing(ev, r)]).filter(x => x[1].length > 0 && x[0].main === mainEffect);
        near.sort((a, b) => a[1].length - b[1].length);
        ev.near = near.slice(0, 3).map(x => ({ id: x[0].id, name: x[0].name, missing: x[1] }));
      }
    }
    if (!named) ev.pill_name = pot ? (D.remedies[mainEffect] ?? "杂汤") : genericName(mainEffect, Math.floor(effTier), D.pills.generic);
    if (pot) { ev.eff_tier = 0.0; ev.line_cap = 0; }
    ev.compat = compatScore(ev);
    return ev;
  }

  root.AlchemySim = { evaluate, relation, FURNACES, compatScore, herbPotency, herbNature, herbToxicity, relationElement };
})(typeof window !== "undefined" ? window : globalThis);
