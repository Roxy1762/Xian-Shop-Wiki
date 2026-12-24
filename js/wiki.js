"use strict";

const data = window.WIKI_DATA;
const main = document.querySelector("#main");
const sidebar = document.querySelector("#sidebar");
const nav = document.querySelector("#nav");
const menu = document.querySelector("#menu-toggle");
const search = document.querySelector("#search");
const searchInput = document.querySelector("#search-input");
const searchResults = document.querySelector("#search-results");
const searchLinks = document.querySelector("#search-links");
const searchStatus = document.querySelector("#search-status");
const narrow = window.matchMedia("(max-width: 760px)");
const collator = new Intl.Collator("zh-Hans", { numeric: true });
const catalogState = new Map();
const pageById = new Map(data.pages.map(page => [page.id, page]));
const pageSize = 24;

function escapeHTML(value = "") {
  const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return String(value).replace(/[&<>"']/g, character => entities[character]);
}

function route(kind, id) {
  return id === undefined ? "#/home" : `#/${kind}/${encodeURIComponent(id)}`;
}

function link(href, label) {
  return `<a href="${escapeHTML(href)}">${escapeHTML(label)}</a>`;
}

function listLink(kind) {
  return link(route("list", kind), data.catalogs[kind].name + "图鉴");
}

function normalize(value) {
  return String(value).normalize("NFKC").toLowerCase().trim();
}

function fuzzyName(query, text) {
  let next = 0;
  for (const character of query) {
    next = text.indexOf(character, next);
    if (next < 0) return false;
    next += character.length;
  }
  return true;
}

function rank(tokens, names, description) {
  let score = 0;
  for (const token of tokens) {
    const scores = names.map(name => {
      if (name === token) return 12;
      if (name.startsWith(token)) return 8;
      if (name.includes(token)) return 6;
      if (token.length > 1 && fuzzyName(token, name)) return 4;
      return 0;
    });
    const best = Math.max(...scores, description.includes(token) ? 2 : 0);
    if (!best) return 0;
    score += best;
  }
  return score;
}

function tokensOf(query) {
  return normalize(query).split(/\s+/).filter(Boolean);
}

function entryLabels(entry) {
  return [entry.name, ...entry.alias].map(normalize);
}

function entryTerms(entry) {
  return normalize([entry.desc, ...Object.values(entry.cols).flat(), ...entry.fields.flat()].join(" "));
}

const searchIndex = [
  ...data.pages.map(page => ({
    href: route("page", page.id), name: page.name, group: page.group,
    names: entryLabels(page),
    description: normalize(new DOMParser().parseFromString(page.body, "text/html").body.textContent),
  })),
  ...Object.entries(data.catalogs).map(([kind, catalog]) => ({
    href: route("list", kind), name: catalog.name + "图鉴", group: "图鉴",
    names: [catalog.name, catalog.name + "图鉴"], description: "",
  })),
  ...Object.entries(data.entries).flatMap(([kind, entries]) => Object.values(entries).map(entry => ({
    href: route(kind, entry.id), name: entry.name, group: data.catalogs[kind].name,
    names: entryLabels(entry), description: entryTerms(entry),
  }))),
];

function showSearch() {
  const tokens = tokensOf(searchInput.value);
  if (!tokens.length) {
    searchResults.hidden = true;
    return;
  }
  const matches = searchIndex.map(item => ({ ...item, score: rank(tokens, item.names, item.description) }))
    .filter(item => item.score)
    .sort((a, b) => b.score - a.score || collator.compare(a.name, b.name));
  searchStatus.textContent = matches.length ? `找到 ${matches.length} 项` : "没有找到结果。试试较短的名称或别名。";
  searchLinks.innerHTML = matches.map(item =>
    `<li><a href="${escapeHTML(item.href)}"><span>${escapeHTML(item.name)}</span><small>${escapeHTML(item.group)}</small></a></li>`
  ).join("");
  searchResults.hidden = false;
}

function clearSearch() {
  searchInput.value = "";
  searchResults.hidden = true;
}

searchInput.addEventListener("input", showSearch);
searchInput.addEventListener("focus", showSearch);
search.addEventListener("focusout", event => {
  if (!search.contains(event.relatedTarget)) searchResults.hidden = true;
});
search.addEventListener("keydown", event => {
  if (event.isComposing) return;
  if (event.key === "Escape") {
    event.preventDefault();
    searchInput.focus();
    searchResults.hidden = true;
    return;
  }
  if (searchResults.hidden) return;
  const results = [...searchLinks.querySelectorAll("a")];
  const index = results.indexOf(document.activeElement);
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    const step = event.key === "ArrowDown" ? 1 : -1;
    (results[index + step] || searchInput).focus();
  }
  if (event.key === "Enter" && event.target === searchInput && results.length) {
    event.preventDefault();
    results[0].click();
  }
});
searchLinks.addEventListener("click", event => {
  const target = event.target.closest("a");
  if (target) {
    clearSearch();
    if (target.hash === location.hash) main.focus();
  }
});
document.addEventListener("keydown", event => {
  if (event.key === "/" && !event.altKey && !event.ctrlKey && !event.metaKey &&
      !event.target.closest("input, select, textarea, [contenteditable]")) {
    event.preventDefault();
    searchInput.focus();
  }
});

function closeMenu() {
  menu.setAttribute("aria-expanded", "false");
  sidebar.classList.remove("is-open");
}

menu.addEventListener("click", () => {
  const open = sidebar.classList.toggle("is-open");
  menu.setAttribute("aria-expanded", String(open));
  if (open) sidebar.querySelector("a").focus();
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && sidebar.classList.contains("is-open")) {
    closeMenu();
    menu.focus();
  }
});
narrow.addEventListener("change", closeMenu);

const groups = new Map();
for (const page of data.pages) {
  if (!groups.has(page.group)) groups.set(page.group, []);
  groups.get(page.group).push(link(route("page", page.id), page.name));
}
const about = groups.get("关于 Wiki");
groups.delete("关于 Wiki");
groups.set("图鉴", Object.keys(data.catalogs).map(listLink));
if (about) groups.set("关于 Wiki", about);

nav.innerHTML = `<div class="nav-home">${link("#/home", "首页")}</div>` +
  [...groups].map(([name, links]) =>
    `<details open><summary>${escapeHTML(name)}</summary><ul>${links.map(item => `<li>${item}</li>`).join("")}</ul></details>`
  ).join("");
nav.addEventListener("click", event => {
  if (event.target.closest("a") && narrow.matches) {
    closeMenu();
    main.focus();
  }
});

function icon(entry, size = 22) {
  const [url, x, y, w, h, width, height] = entry.icon;
  const scale = size / Math.max(w, h);
  return `<span class="pixel" aria-hidden="true" style="width:${w * scale}px;height:${h * scale}px;background-image:url('${escapeHTML(url)}');background-size:${width * scale}px ${height * scale}px;background-position:${-x * scale}px ${-y * scale}px"></span>`;
}

function brewClue(group) {
  return group.startsWith("配伍候选") || group.startsWith("候选丹方");
}

function format(value, key) {
  if (value === undefined || value === null || value === "") return "—";
  if (key === "tier") return value === 0 ? "凡品" : `${value} 阶`;
  if (key === "rent") return `×${value}`;
  return Array.isArray(value) ? value.join("、") || "—" : String(value);
}

function breadcrumb(parent, title) {
  return `<nav aria-label="面包屑" class="breadcrumb">${link("#/home", "首页")}${parent ? `<span aria-hidden="true">/</span>${parent}` : ""}<span aria-hidden="true">/</span><span aria-current="page">${escapeHTML(title)}</span></nav>`;
}

function home() {
  const picks = { herb: "黄芪", seed: "黄芪种子", material: "灰狼牙", pill: "聚气丹",
    recipe: "聚露丸", beast: "灰狼", region: "中州", faction: "官府" };
  main.innerHTML = `
    <section class="hero">
      <div class="hero-copy">
        <h1>修仙开店<br>模拟器 Wiki</h1>
        <p>从凡人或练气起步，练功法、学术法神通、斗法、闯险地、破境，一路能修到元婴。开店、行商、入宗门，是路上的几种活法。</p>
        <div class="hero-links">${Object.entries(data.home.actions).map(([href, label]) => link(href, label)).join("")}</div>
      </div>
      <div class="hero-art" aria-hidden="true">
        <img class="pagoda" src="img/cloud_pagoda.png" alt="">
        <img class="array" src="img/grand_array.png" alt="">
        <img class="gate" src="img/grand_city_gate.png" alt="">
      </div>
    </section>
    <div class="home-index">
      <section>
        <h2>常用攻略</h2>
        <ul class="quick-list">${Object.entries(data.home.guides).map(([href, summary]) => `
          <li><a href="${escapeHTML(href)}"><strong>${escapeHTML(pageById.get(decodeURIComponent(href.split("/")[2]))?.name || href)}</strong><span>${escapeHTML(summary)}</span></a></li>`).join("")}
        </ul>
      </section>
      <section>
        <h2>图鉴</h2>
        <ul class="catalog-links">${Object.entries(data.catalogs).map(([kind, catalog]) => {
          const entries = data.entries[kind];
          const sample = entries[picks[kind]] || Object.values(entries)[0];
          return `<li><a href="${route("list", kind)}"><span class="catalog-pixel">${sample ? icon(sample, 29) : ""}</span><span><strong>${escapeHTML(catalog.name)}</strong><small>${Object.keys(entries).length} 条</small></span></a></li>`;
        }).join("")}</ul>
      </section>
    </div>`;
}

function article(page) {
  main.innerHTML = `${breadcrumb(escapeHTML(page.group), page.name)}
    <article class="prose"><h1>${escapeHTML(page.name)}</h1>${page.id === "alchemy-sim" ? '<div id="alchemy-tool"></div>' : ""}${page.body}</article>`;
  if (page.id === "alchemy-sim" && window.AlchemyTool) window.AlchemyTool.mount(main.querySelector("#alchemy-tool"));
}

function detail(kind, entry) {
  const title = data.catalogs[kind].name;
  const facts = Object.entries(data.catalogs[kind].columns).map(([key, label]) => [label, format(entry.cols[key], key)])
    .filter(([, value]) => value !== "—").concat(entry.fields);
  const groups = Object.entries(entry.links).map(([group, related]) => `
    <details class="related" ${related.length <= 12 ? "open" : ""}>
      <summary>${escapeHTML(group)} <span>${related.length} 项</span></summary>
      ${brewClue(group) ? "<p>仅按药效列出候选。九宫位置、有效品阶、五行、词条、寒热与丹毒共同决定成丹。</p>" : ""}
      <ul>${related.map(item => `<li>${item.to ? link(item.to, item.name) : escapeHTML(item.name)}
        ${item.note ? `<small>${escapeHTML(item.note)}</small>` : ""}</li>`).join("")}</ul>
    </details>`).join("");
  main.innerHTML = `${breadcrumb(listLink(kind), entry.name)}
    <article class="entry-card">
      <header class="entry-header">
        <div class="entry-icon">${icon(entry, 68)}</div>
        <div><h1>${escapeHTML(entry.name)}</h1>
        ${entry.alias.length ? `<p class="aliases">别名或关联名称 · ${escapeHTML(entry.alias.join("、"))}</p>` : ""}</div>
      </header>
      ${entry.desc ? `<p class="entry-desc">${escapeHTML(entry.desc)}</p>` : ""}
      <dl class="facts">${facts.map(([label, value]) => `<div><dt>${escapeHTML(label)}</dt><dd>${escapeHTML(value)}</dd></div>`).join("")}</dl>
      ${groups}
      <p class="entry-back">${link(route("list", kind), "返回" + title + "图鉴")}</p>
    </article>`;
}

function catalog(kind) {
  const { name, columns } = data.catalogs[kind];
  const entries = Object.values(data.entries[kind]);
  const bindings = entries.map(entry => ({ entry, names: entryLabels(entry), description: entryTerms(entry) }));
  const colEntries = Object.entries(columns);
  const state = catalogState.get(kind) || { query: "", filters: {}, sort: colEntries[0][0], direction: 1, page: 1 };
  catalogState.set(kind, state);
  const values = (entry, key) => [entry.cols[key]].flat()
    .filter(value => value !== undefined && value !== null && value !== "");
  const filters = colEntries.filter(([key]) => !["likes", "dislikes", "capital", "hp", "price", "days"].includes(key))
    .map(([key, label]) => {
      const options = [...new Set(entries.flatMap(entry => values(entry, key)))].sort(collator.compare);
      if (!options.length) return "";
      return `<label>${escapeHTML(label)}<select data-filter="${key}">
        <option value="">全部</option>${options.map(value => `<option value="${escapeHTML(value)}"${String(value) === state.filters[key] ? " selected" : ""}>${escapeHTML(format(value, key))}</option>`).join("")}
      </select></label>`;
    }).join("");
  main.innerHTML = `${breadcrumb("", name + "图鉴")}
    <section class="catalog-view">
      <h1>${escapeHTML(name)}图鉴</h1>
      <div class="filters">
        <label class="catalog-query">筛选条目<input id="catalog-query" type="search" placeholder="按名称、别名或属性查找" value="${escapeHTML(state.query)}"></label>
        ${filters}
        <button id="filter-reset" class="quiet-button" type="button">重置筛选</button>
      </div>
      <p id="catalog-count" class="catalog-count" role="status"></p>
      <div class="table-scroll catalog-table" tabindex="0" role="region" aria-label="${escapeHTML(name)}图鉴列表">
        <table>
          <thead><tr>${[["name", "名称"], ...colEntries].map(([key, label]) => `
            <th scope="col"><button type="button" data-sort="${key}">${escapeHTML(label)}<span aria-hidden="true"></span></button></th>`).join("")}</tr></thead>
          <tbody id="catalog-rows"></tbody>
        </table>
      </div>
      <div class="pagination" id="pagination">
        <button type="button" data-page="-1">上一页</button>
        <span id="page-count"></span>
        <button type="button" data-page="1">下一页</button>
      </div>
    </section>`;
  const query = main.querySelector("#catalog-query");
  const selects = [...main.querySelectorAll("[data-filter]")];
  const sortButtons = [...main.querySelectorAll("[data-sort]")];
  const rows = main.querySelector("#catalog-rows");
  const count = main.querySelector("#catalog-count");
  const pagination = main.querySelector("#pagination");
  const pageCount = main.querySelector("#page-count");
  const [prev, next] = pagination.querySelectorAll("button");

  function refresh() {
    const tokens = tokensOf(state.query);
    const matched = bindings.filter(({ entry, names, description }) =>
      (!tokens.length || rank(tokens, names, description)) &&
      Object.entries(state.filters).every(([key, value]) => !value || values(entry, key).map(String).includes(value))
    ).map(binding => binding.entry);
    matched.sort((a, b) => {
      if (state.sort === "name") return collator.compare(a.name, b.name) * state.direction;
      const left = a.cols[state.sort], right = b.cols[state.sort];
      if (left == null && right != null) return 1;
      if (right == null && left != null) return -1;
      return state.direction * (typeof left === "number" && typeof right === "number"
        ? left - right : collator.compare(format(left), format(right))) || collator.compare(a.name, b.name);
    });
    const totalPages = Math.max(1, Math.ceil(matched.length / pageSize));
    state.page = Math.max(1, Math.min(state.page, totalPages));
    count.textContent = `共 ${entries.length} 条 · 匹配 ${matched.length} 条`;
    rows.innerHTML = matched.length ? matched.slice((state.page - 1) * pageSize, state.page * pageSize).map(entry => `
      <tr><th scope="row"><a class="item-name" href="${route(kind, entry.id)}">${icon(entry)}<span>${escapeHTML(entry.name)}</span></a></th>
        ${colEntries.map(([key]) => `<td>${escapeHTML(format(entry.cols[key], key))}</td>`).join("")}</tr>`
    ).join("") : `<tr><td colspan="${colEntries.length + 1}" class="empty">没有符合条件的条目。可以清除部分筛选条件。</td></tr>`;
    pagination.hidden = totalPages <= 1;
    pageCount.textContent = `第 ${state.page} / ${totalPages} 页`;
    prev.disabled = state.page === 1;
    next.disabled = state.page === totalPages;
    sortButtons.forEach(button => {
      const current = button.dataset.sort === state.sort;
      button.parentElement.setAttribute("aria-sort", current ? (state.direction === 1 ? "ascending" : "descending") : "none");
      button.lastElementChild.textContent = current ? (state.direction === 1 ? "↑" : "↓") : "";
    });
  }
  query.addEventListener("input", () => {
    state.query = query.value;
    state.page = 1;
    refresh();
  });
  selects.forEach(select => select.addEventListener("change", () => {
    state.filters[select.dataset.filter] = select.value;
    state.page = 1;
    refresh();
  }));
  sortButtons.forEach(button => button.addEventListener("click", () => {
    const key = button.dataset.sort;
    state.direction = state.sort === key ? -state.direction : 1;
    state.sort = key;
    state.page = 1;
    refresh();
  }));
  main.querySelector("#filter-reset").addEventListener("click", () => {
    query.value = state.query = "";
    state.filters = {};
    selects.forEach(select => { select.value = ""; });
    state.page = 1;
    refresh();
  });
  [prev, next].forEach(button => button.addEventListener("click", () => {
    state.page += Number(button.dataset.page);
    refresh();
    if (button.disabled) (button === prev ? next : prev).focus({ preventScroll: true });
  }));
  refresh();
}

function render({ focus = false } = {}) {
  const hash = location.hash || "#/home";
  const [, kind, encodedId, extra] = hash.split("/");
  let id = "";
  try { id = decodeURIComponent(encodedId || ""); } catch { /* Malformed route falls through. */ }
  let title = "";
  let active = hash;
  if (hash === "#/home") {
    home();
  } else if (!extra && kind === "page" && pageById.has(id)) {
    title = pageById.get(id).name;
    active = route(kind, id);
    article(pageById.get(id));
  } else if (!extra && kind === "list" && Object.hasOwn(data.catalogs, id)) {
    title = data.catalogs[id].name + "图鉴";
    active = route(kind, id);
    catalog(id);
  } else if (!extra && Object.hasOwn(data.entries, kind) && Object.hasOwn(data.entries[kind], id)) {
    title = id;
    active = route("list", kind);
    detail(kind, data.entries[kind][id]);
  } else {
    title = "页面未找到";
    main.innerHTML = `<h1>${title}</h1><p>请从目录或全站搜索查找，或${link("#/home", "返回首页")}。</p>`;
  }
  document.title = title ? `${title} · 修仙开店模拟器 Wiki` : "修仙开店模拟器 · Wiki";
  nav.querySelectorAll("a").forEach(anchor => {
    if (anchor.hash === active) {
      anchor.setAttribute("aria-current", "page");
      const group = anchor.closest("details");
      if (group) group.open = true;
    } else {
      anchor.removeAttribute("aria-current");
    }
  });
  closeMenu();
  if (focus) {
    window.scrollTo(0, 0);
    main.focus({ preventScroll: true });
  }
}

document.querySelector(".skip").addEventListener("click", event => {
  event.preventDefault();
  main.focus();
});
window.addEventListener("hashchange", () => render({ focus: true }));
render();
