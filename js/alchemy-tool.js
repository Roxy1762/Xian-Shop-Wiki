"use strict";
// 炼丹配伍模拟器的界面。算法在 alchemy-sim.js，数据在 data/alchemy-data.js。
(function () {
  const D = window.ALCHEMY_DATA, S = window.AlchemySim;
  const esc = v => String(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const PROCS = ["", "晒干", "阴干", "酒浸", "清蒸", "九蒸九晒", "灵泉浸", "炒", "冰镇", "霜制", "蜜炙", "醋淬", "水飞", "研末"];
  const NATURE = { "-3": "大寒", "-2": "寒", "-1": "微寒", "0": "平", "1": "微温", "2": "温", "3": "大热" };
  const ELEMENT_COLOR = { 木: "#4b8a4b", 火: "#c4502f", 土: "#a2763a", 金: "#8c8f98", 水: "#3d79b5" };
  const CELL_ROLE = ["隅", "正", "隅", "正", "中宫", "正", "隅", "正", "隅"];
  const KIND_TEXT = { 生: "相生，顺流", 同: "同属，比和", 泄: "泄气", 克: "相克，冲突", 侮: "反侮，压弱外格" };
  const names = Object.keys(D.herbs);

  const state = { furnace: "zi_tong", grade: 0, affinity: false, cells: new Array(9).fill(null), sel: 4, filter: "" };

  function newCell(name) { return { name, qty: 1, q: 50, fresh: 1.0, age: 0, proc: [], traits: [] }; }
  const fmt = (n, d = 1) => (Math.round(n * 10 ** d) / 10 ** d).toString();

  function mount(box) {
    box.innerHTML = `
    <div class="alc">
      <div class="alc-bar">
        <label>丹炉 <select id="alc-furnace">${Object.entries(S.FURNACES).map(([k, f]) => `<option value="${k}">${f.name}</option>`).join("")}</select></label>
        <label>丹师品级 <select id="alc-grade">${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(g => `<option value="${g}">${g}</option>`).join("")}</select></label>
        <label><input type="checkbox" id="alc-aff"> 丹道天赋</label>
        <button type="button" id="alc-clear">清空九宫</button>
      </div>
      <div class="alc-main">
        <div class="alc-left">
          <div class="alc-grid" id="alc-grid" role="group" aria-label="九宫"></div>
          <div class="alc-cell" id="alc-cell"></div>
        </div>
        <div class="alc-pick">
          <input type="search" id="alc-filter" placeholder="搜药材名、药效、五行" autocomplete="off">
          <ul id="alc-list"></ul>
        </div>
      </div>
      <div id="alc-result" class="alc-result" aria-live="polite"></div>
    </div>`;
    const $ = id => box.querySelector(id);
    $("#alc-furnace").value = state.furnace;
    $("#alc-grade").value = state.grade;
    $("#alc-aff").checked = state.affinity;
    $("#alc-furnace").onchange = e => { state.furnace = e.target.value; render(); };
    $("#alc-grade").onchange = e => { state.grade = +e.target.value; render(); };
    $("#alc-aff").onchange = e => { state.affinity = e.target.checked; render(); };
    $("#alc-clear").onclick = () => { state.cells.fill(null); render(); };
    $("#alc-filter").oninput = e => { state.filter = e.target.value.trim(); renderList(); };
    $("#alc-grid").onclick = e => {
      const b = e.target.closest("button[data-i]");
      if (b) { state.sel = +b.dataset.i; render(); }
    };
    $("#alc-list").onclick = e => {
      const b = e.target.closest("button[data-n]");
      if (!b) return;
      const open = S.FURNACES[state.furnace].open;
      if (!open.includes(state.sel)) return;
      state.cells[state.sel] = newCell(b.dataset.n);
      render();
    };
    $("#alc-cell").onchange = e => {
      const c = state.cells[state.sel];
      if (!c) return;
      const k = e.target.dataset.k;
      if (k === "qty") c.qty = +e.target.value;
      else if (k === "q") c.q = Math.min(100, Math.max(0, +e.target.value || 0));
      else if (k === "fresh") c.fresh = +e.target.value;
      else if (k === "age") c.age = Math.max(0, +e.target.value || 0);
      else if (k === "proc") c.proc = e.target.value ? [e.target.value] : [];
      else if (k === "twin") c.traits = e.target.checked ? ["并蒂"] : [];
      render();
    };
    $("#alc-cell").onclick = e => {
      if (e.target.dataset.k === "remove") { state.cells[state.sel] = null; render(); }
    };

    function renderList() {
      const f = state.filter;
      const rows = names.filter(n => {
        if (!f) return true;
        const h = D.herbs[n];
        return n.includes(f) || h.element === f || Object.keys(h.effects || {}).some(k => k.includes(f));
      }).slice(0, 80);
      $("#alc-list").innerHTML = rows.map(n => {
        const h = D.herbs[n];
        const eff = Object.keys(h.effects || {}).join("、");
        return `<li><button type="button" data-n="${esc(n)}"><b>${esc(n)}</b><small>${h.tier}品 ${esc(h.element)}${h.element2 ? "/" + esc(h.element2) : ""} · ${NATURE[h.nature]} · ${esc(eff)}${h.src === "材料" ? " · 材料" : ""}</small></button></li>`;
      }).join("") || "<li>没有符合的药材</li>";
    }

    function run() {
      return S.evaluate({ furnace: state.furnace, grade: state.grade, affinity: state.affinity, cells: state.cells }, D);
    }

    function render() {
      const furnace = S.FURNACES[state.furnace];
      const ev = run();
      $("#alc-grid").innerHTML = state.cells.map((c, i) => {
        const open = furnace.open.includes(i);
        const h = c && D.herbs[c.name];
        const col = h ? ELEMENT_COLOR[S.relationElement(h.element)] || "#777" : "";
        const pw = ev.valid || ev.cells[i] ? fmt(ev.cells[i]) : "";
        return `<button type="button" data-i="${i}" class="${i === state.sel ? "sel" : ""}${open ? "" : " shut"}${ev.main_cell === i ? " main" : ""}" ${open ? "" : "disabled"} style="${h ? `border-color:${col}` : ""}">
          <em>${CELL_ROLE[i]}</em>${c ? `<b>${esc(c.name)}</b><span>×${c.qty} · ${esc(h.element)}</span>${pw !== "" ? `<small>药力 ${pw}</small>` : ""}` : (open ? "<span>空</span>" : "<span>未开放</span>")}
        </button>`;
      }).join("");
      renderCell();
      renderResult(ev);
    }

    function renderCell() {
      const c = state.cells[state.sel];
      const open = S.FURNACES[state.furnace].open.includes(state.sel);
      if (!open) { $("#alc-cell").innerHTML = `<p>第 ${state.sel + 1} 格在这个丹炉里没开放。</p>`; return; }
      if (!c) { $("#alc-cell").innerHTML = `<p>已选第 ${state.sel + 1} 格（${CELL_ROLE[state.sel]}）。在右边点一味药放进来。</p>`; return; }
      const h = D.herbs[c.name];
      $("#alc-cell").innerHTML = `
        <p><a href="#/herb/${encodeURIComponent(c.name)}">${esc(c.name)}</a> · ${h.tier} 品 · 药性${NATURE[h.nature]} · 毒 ${h.toxicity} · 基础药力 ${h.potency}</p>
        <label>份量 <select data-k="qty">${[1, 2, 3].map(n => `<option ${c.qty === n ? "selected" : ""}>${n}</option>`).join("")}</select></label>
        <label>炮制 <select data-k="proc">${PROCS.map(p => `<option value="${p}" ${(c.proc[0] || "") === p ? "selected" : ""}>${p || "无"}</option>`).join("")}</select></label>
        <label>品质 <input type="number" data-k="q" min="0" max="100" value="${c.q}"></label>
        <label>鲜度 <select data-k="fresh">${[[1, "新鲜"], [0.8, "稍陈"], [0.5, "陈旧"]].map(([v, t]) => `<option value="${v}" ${c.fresh === v ? "selected" : ""}>${t}</option>`).join("")}</select></label>
        <label>年份 <input type="number" data-k="age" min="0" value="${c.age}"></label>
        ${state.sel === 4 ? `<label><input type="checkbox" data-k="twin" ${c.traits.includes("并蒂") ? "checked" : ""}> 并蒂性状</label>` : ""}
        <button type="button" data-k="remove">取下这味药</button>`;
    }

    function renderResult(ev) {
      const R = $("#alc-result");
      if (!ev.valid) { R.innerHTML = `<p class="alc-warn">${esc(ev.reason)}</p>`; return; }
      const pot = state.furnace === "yao_guan";
      const named = ev.recipe ? D.recipes.find(r => r.id === ev.recipe) : null;
      const flowRows = ev.flows.filter(f => f.kind).map(f => `<li class="k-${f.kind}"><b>${f.from + 1}→${f.to + 1}</b> ${KIND_TEXT[f.kind]}（${f.amount >= 0 ? "+" : ""}${fmt(f.amount, 2)}）</li>`).join("") || "<li>没有流转：外圈没有药，或相邻药无五行关系。</li>";
      const lowStable = ev.stability < 40;
      const affixes = ev.affixes.map(a => `<li>${esc(a.name)} ${"ⅠⅡⅢⅣⅤ"[a.tier - 1]}${a.desc ? `<small> ${esc(a.desc)}</small>` : ""}</li>`).join("") || "<li>无</li>";
      const near = (ev.near || []).map(n => `<li><a href="#/recipe/${encodeURIComponent(n.name)}">${esc(n.name)}</a>：${n.missing.map(esc).join("；")}</li>`).join("");
      R.innerHTML = `
        <h3>结果：${named ? `<a href="#/recipe/${encodeURIComponent(named.name)}">${esc(named.name)}</a>（命名丹方）` : esc(ev.pill_name)}</h3>
        ${ev.disorder ? `<p class="alc-warn">君臣失序：最强的药不在中宫，丹种按第 ${ev.main_cell + 1} 格的药效走，配伍分扣 20。</p>` : ""}
        <div class="alc-stats">
          <div><span>配伍评分</span><strong>${fmt(ev.compat)}</strong></div>
          <div><span>主药效</span><strong>${esc(ev.main_effect || "无")}</strong></div>
          <div><span>主药力 M</span><strong>${fmt(ev.M)}</strong></div>
          <div><span>有效品阶</span><strong>${pot ? "—" : fmt(ev.eff_tier, 2)}</strong></div>
          <div><span>寒热偏性</span><strong>${ev.bias}</strong><small>该丹要 ${ev.ideal[0]}…${ev.ideal[1]}</small></div>
          <div><span>冲突</span><strong>${fmt(ev.conflict, 2)}</strong></div>
          <div><span>丹毒</span><strong>${fmt(ev.toxin, 2)}</strong></div>
          <div><span>稳定度</span><strong class="${lowStable ? "bad" : ""}">${fmt(ev.stability)}</strong></div>
          <div><span>预估成丹</span><strong>${ev.yield_est} 颗</strong></div>
          <div><span>丹纹上限</span><strong>${ev.line_cap}</strong></div>
        </div>
        <div class="alc-cols">
          <div><h4>五行流转</h4><ul class="alc-flows">${flowRows}</ul></div>
          <div><h4>词条</h4><ul>${affixes}</ul>
            <h4>阵型</h4><ul>${ev.patterns.length ? ev.patterns.map(p => `<li>${p}</li>`).join("") : "<li>无</li>"}</ul>
            ${ev.excess ? `<p class="alc-warn">同五行格数 ≥ 4，偏盛 ${ev.excess} 处，稳定度 -${ev.excess * 10}。</p>` : ""}</div>
        </div>
        ${pot ? "<p>药罐只煎汤药，不对丹方。</p>" : named ? `<p>满足丹方：${esc(named.riddle || "")}</p>` : (near ? `<h4>差一点的丹方（主药效相同）</h4><ul>${near}</ul>` : "<p>没有满足的命名丹方，炼出的是通用丹。</p>")}`;
    }

    renderList();
    render();
  }

  window.AlchemyTool = { mount };
})();
