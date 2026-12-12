/* Dashboard behaviour. Data comes from data.js and india.js (written by src/build_web.py). */
(() => {
  "use strict";

  const D = window.DATA;
  const C = { panel: "#27364a", line: "#3a4b63", text: "#f1f4f8", muted: "#a9bad1", ink: "#0f1b2b",
    teal: "#27b3a0", grey: "#66788f", dim: "#5c7a9e", off: "#3f6470", female: "#e8706b", male: "#3fa7d6" };
  const RAMP = ["#3d5a7a", "#2c7080", "#1f8a82", "#2aab8f", "#6fcfa6", "#c6f0d8"];       // low to high
  const MARITAL = ["Married", "Never married", "Widowed", "Separated", "Divorced"];
  const MARITAL_COLORS = ["#1faf9c", "#c98a12", "#5b9be8", "#e26fa0", "#9887ef"];
  const SHORT = { "Matriculate / secondary": "Secondary", "Higher secondary / intermediate / pre-university": "Higher secondary",
    "Post-graduate and above": "Post-graduate", "Vehicles and trains": "Vehicles, trains" };
  const VAGUE = new Set(["Cause not known", "Other causes"]);
  const JOINED = "Dadra and Nagar Haveli and Daman and Diu";   // one outline on the map, two places then
  const SMALL = ["Chandigarh", "Dadra & Nagar Haveli", "Daman & Diu", "Lakshadweep", "Puducherry", "Delhi", "Goa"];
  const LAST = D.years.length - 1;
  const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const START = { from: 0, to: LAST, gender: -1, age: -1, region: "", state: -1 };

  const F = { ...START };
  const view = { page: "overview", trend: "count", map: "rate" };
  const charts = {};
  const tables = {};

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const el = (tag, props = {}, ...children) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  };
  const num = (v) => Math.round(v).toLocaleString("en-US");
  const pct = (v, whole, digits = 1) => (whole ? (100 * v / whole).toFixed(digits) + "%" : "–");
  const rate = (v) => v.toFixed(1);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const narrow = () => innerWidth <= 760;
  const years = () => D.years.slice(F.from, F.to + 1);
  const yearsText = () => (F.from === F.to ? String(D.years[F.from]) : `${D.years[F.from]}–${D.years[F.to]}`);
  const ratesPossible = () => F.gender < 0 && F.age < 0;      // there are only total populations

  // ------------------------------------------------------------------ counting
  const statePasses = (s) => (F.state < 0 || s === F.state) && (!F.region || D.regions[s] === F.region);

  /** Sums a table under the current filters. `skip` names filters a chart ignores so it can still
   *  show the other choices (and highlight the chosen one). Returns a list indexed by `by`. */
  function tally(name, by, size, skip = []) {
    const rows = D.tables[name].rows;
    const out = new Array(size).fill(0);
    const off = new Set(skip);
    for (let i = 0; i < rows.length; i += 6) {
      const item = rows[i], state = rows[i + 1], year = rows[i + 2], gender = rows[i + 3], age = rows[i + 4];
      if (!off.has("year") && (year < F.from || year > F.to)) continue;
      if (!off.has("gender") && F.gender >= 0 && gender !== F.gender) continue;
      if (!off.has("age") && F.age >= 0 && age < 5 && age !== F.age) continue;   // 5 = table has no age split
      if (!off.has("state") && !statePasses(state)) continue;
      out[by === "item" ? item : by === "state" ? state : by === "year" ? year : by === "gender" ? gender : by === "age" ? age : 0] += rows[i + 5];
    }
    return out;
  }

  const total = () => tally("overall", "all", 1)[0];
  const population = (states, from = F.from, to = F.to) => sum(states.map((s) => sum(D.population[s].slice(from, to + 1))));
  const selectedStates = () => D.states.map((_, i) => i).filter(statePasses);
  const ranked = (name) => {
    const items = D.tables[name].items;
    return tally(name, "item", items.length).map((value, i) => ({ name: items[i], value })).filter((d) => d.value > 0).sort((a, b) => b.value - a.value);
  };

  /** Cases and annual rate for each state, ignoring the state and region filters. */
  function byState() {
    const cases = tally("overall", "state", D.states.length, ["state"]);
    return D.states.map((name, i) => ({ i, name, cases: cases[i], rate: 1e5 * cases[i] / population([i]) }));
  }

  // ------------------------------------------------------------------ filters
  function setFilter(changes) {
    Object.assign(F, changes);
    if (F.from > F.to) { if ("from" in changes) F.to = F.from; else F.from = F.to; }
    if (changes.region !== undefined && F.state >= 0 && F.region && D.regions[F.state] !== F.region) F.state = -1;
    render();
  }
  const toggle = (key, value) => setFilter({ [key]: F[key] === value ? START[key] : value });
  const toggleYear = (y) => setFilter(F.from === y && F.to === y ? { from: 0, to: LAST } : { from: y, to: y });
  const toggleState = (s) => setFilter(F.state === s ? { state: -1 } : { state: s, region: "" });

  function buildControls() {
    const option = (value, label) => el("option", { value, textContent: label });
    for (const id of ["f-from", "f-to"]) $("#" + id).append(...D.years.map((y, i) => option(i, y)));
    $("#f-age").append(option(-1, "All ages"), ...D.ages.slice(0, 5).map((a, i) => option(i, a.replace("-", "–"))));
    $("#f-region").append(option("", "All regions"), ...[...new Set(D.regions)].sort().map((r) => option(r, r)));
    $("#f-from").onchange = (e) => setFilter({ from: +e.target.value });
    $("#f-to").onchange = (e) => setFilter({ to: +e.target.value });
    $("#f-age").onchange = (e) => setFilter({ age: +e.target.value });
    $("#f-region").onchange = (e) => setFilter({ region: e.target.value });
    $("#f-state").onchange = (e) => setFilter({ state: +e.target.value });
    $$("#f-gender button").forEach((b) => { b.onclick = () => setFilter({ gender: +b.dataset.v }); });
    $("#reset").onclick = () => setFilter(START);
    $(".filtertoggle").onclick = (e) => e.currentTarget.setAttribute("aria-expanded", $("#filterbar").classList.toggle("open"));
    for (const key of ["trend", "map"]) {
      $$(`#${key}-measure button`).forEach((b) => { b.onclick = () => { view[key] = b.dataset.v; render(); }; });
    }
    $$(".rail button").forEach((b) => { b.onclick = () => showPage(b.dataset.page); });
    $$("[data-goto]").forEach((b) => { b.onclick = () => showPage(b.dataset.goto); });
  }

  function syncControls() {
    $("#f-from").value = F.from;
    $("#f-to").value = F.to;
    $("#f-age").value = F.age;
    $("#f-region").value = F.region;
    const list = $("#f-state");
    const shown = D.states.map((name, i) => ({ name, i })).filter((s) => !F.region || D.regions[s.i] === F.region);
    list.replaceChildren(el("option", { value: -1, textContent: F.region ? `All in ${F.region}` : "All states" }),
      ...shown.map((s) => el("option", { value: s.i, textContent: s.name })));
    list.value = F.state;
    $$("#f-gender button").forEach((b) => b.setAttribute("aria-pressed", +b.dataset.v === F.gender));

    const chips = [];
    const chip = (label, clear) => chips.push(el("button", { type: "button", textContent: label, title: "Remove this filter", onclick: () => setFilter(clear) }));
    if (F.from !== 0 || F.to !== LAST) chip(yearsText(), { from: 0, to: LAST });
    if (F.gender >= 0) chip(D.genders[F.gender], { gender: -1 });
    if (F.age >= 0) chip("Age " + D.ages[F.age].replace("-", "–"), { age: -1 });
    if (F.region) chip(F.region + " region", { region: "" });
    if (F.state >= 0) chip(D.states[F.state], { state: -1 });
    $("#chips").replaceChildren(...(chips.length ? [el("span", { textContent: "Filtered to" }), ...chips]
      : [el("span", { textContent: "Showing everything: all years, both genders, all ages, all states." })]));
    $("#reset").disabled = !chips.length;
    $(".filtertoggle").textContent = chips.length ? `Filters (${chips.length} on)` : "Filters";
  }

  // ------------------------------------------------------------------ key figures
  function tween(node, value, format) {
    const start = +node.dataset.value || 0;
    node.dataset.value = value;
    if (REDUCED) { node.textContent = format(value); return; }
    const began = performance.now();
    const step = (now) => {
      if (+node.dataset.value !== value) return;          // a newer filter took over
      const t = Math.min(1, (now - began) / 450);
      node.textContent = format(start + (value - start) * (1 - (1 - t) ** 3));
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function kpis() {
    const all = total();
    const gender = tally("overall", "gender", 2, ["gender"]);
    const age = tally("overall", "age", 5, ["age"]);
    const top = age.indexOf(Math.max(...age));
    const byYear = tally("overall", "year", D.years.length);
    const peak = byYear.indexOf(Math.max(...byYear));
    const cards = [
      ["total", "Recorded suicides", all, num,
        !all ? "nothing recorded" : ratesPossible() ? `${rate(1e5 * all / population(selectedStates()))} per 100,000 people a year` : "no rate: needs all genders and ages"],
      ["female", "Female share", sum(gender) ? 100 * gender[0] / sum(gender) : null, (v) => v.toFixed(1) + "%", `${num(gender[0])} female · ${num(gender[1])} male`],   // both genders, even when one is picked
      ["ratio", "Male to female", gender[0] ? gender[1] / gender[0] : null, (v) => v.toFixed(2) + " : 1", F.gender < 0 ? "recorded cases" : "compares both genders"],
      ["age", "Largest age group", sum(age) ? D.ages[top].replace("-", "–") : null, null, `${pct(age[top], sum(age))} of cases`],
      ["peak", F.from === F.to ? "Year" : "Peak year", byYear[peak] ? String(D.years[peak]) : null, null, `${num(byYear[peak])} recorded cases`],
    ];
    const box = $("#kpis");
    if (!box.children.length) {
      box.append(...cards.map(([id]) => el("article", { className: "kpi" + (id === "female" ? " female" : "") },
        el("h3"), el("strong", { id: "kpi-" + id }), el("p", { id: "kpi-" + id + "-note" }))));
    }
    cards.forEach(([id, label, value, format, note], i) => {
      $("h3", box.children[i]).textContent = label;
      const node = $("#kpi-" + id);
      if (value === null) { node.dataset.value = ""; node.textContent = "–"; }
      else if (format) tween(node, value, format);
      else { node.dataset.value = value; node.textContent = value; }
      $(`#kpi-${id}-note`).textContent = note;
    });
  }

  // ------------------------------------------------------------------ observations
  function insights() {
    const out = [];
    const all = total();
    if (all) {
      const byYear = tally("overall", "year", D.years.length);
      if (F.from !== F.to && byYear[F.from]) {
        const change = byYear[F.to] / byYear[F.from] - 1;
        let text = `Recorded cases ${change >= 0 ? "rose" : "fell"} ${Math.abs(100 * change).toFixed(1)}% from ${D.years[F.from]} to ${D.years[F.to]}`;
        if (ratesPossible()) {
          const s = selectedStates();
          text += `; the rate per 100,000 went from ${rate(1e5 * byYear[F.from] / population(s, F.from, F.from))} to ${rate(1e5 * byYear[F.to] / population(s, F.to, F.to))}.`;
        } else text += " (population growth is not removed).";
        out.push(text);
      }
      const gender = tally("overall", "gender", 2);
      if (F.gender < 0 && gender[0] && gender[1]) out.push(`Males are ${pct(gender[1], all, 0)} of recorded cases: ${(gender[1] / gender[0]).toFixed(2)} for every female.`);
      if (F.age < 0) {
        const age = tally("overall", "age", 5);
        const top = age.indexOf(Math.max(...age));
        out.push(`Ages ${D.ages[top].replace("-", "–")} have the most recorded cases (${pct(age[top], all, 0)}).`);
      }
      const causes = ranked("causes");
      const known = sum(causes.map((d) => d.value));
      if (known) {
        const named = causes.find((d) => !VAGUE.has(d.name));
        const vague = sum(causes.filter((d) => VAGUE.has(d.name)).map((d) => d.value));
        if (named) out.push(`Most recorded named cause: ${named.name} (${pct(named.value, known, 0)}). ${pct(vague, known, 0)} are “not known” or “other”.`);
      }
      const states = byState();
      if (F.state >= 0 && ratesPossible()) {
        const everywhere = sum(states.map((s) => s.cases));
        const india = 1e5 * everywhere / population(D.states.map((_, i) => i));
        const mine = states[F.state].rate;
        out.push(`${D.states[F.state]} recorded ${rate(mine)} per 100,000 a year, ${mine >= india ? "above" : "below"} the all-India ${rate(india)}.`);
      } else if (F.state < 0) {
        const pool = states.filter((s) => statePasses(s.i));
        const most = [...pool].sort((a, b) => b.cases - a.cases)[0];
        const highest = [...pool].sort((a, b) => b.rate - a.rate)[0];
        if (ratesPossible()) out.push(`Most cases: ${most.name} (${num(most.cases)}). Highest rate: ${highest.name} (${rate(highest.rate)} per 100,000).`);
        else out.push(`Most cases: ${most.name} (${num(most.cases)}), a count, not a rate.`);
      }
    }
    if (!out.length) out.push("The source has no records for this selection.");
    $("#insights").replaceChildren(...out.map((text) => el("li", { textContent: text })));
  }

  // ------------------------------------------------------------------ charts
  const base = () => ({
    animationDuration: REDUCED ? 0 : 500,
    animationDurationUpdate: REDUCED ? 0 : 450,
    animationEasingUpdate: "cubicOut",
    textStyle: { fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif', color: C.text },
    tooltip: { confine: true, backgroundColor: "#111c2e", borderColor: C.line, padding: [6, 10], textStyle: { color: C.text, fontSize: 13 } },
  });
  const axisText = { color: C.muted, fontSize: 12 };
  const gridline = { lineStyle: { color: C.line } };
  const short = (v) => (v >= 1000 ? Math.round(v / 100) / 10 + "k" : v);
  const tip = (title, ...lines) => `<b>${esc(title)}</b><br>${lines.join("<br>")}`;

  /** A chart, its table view, its empty message and its footnote. */
  function card(name) {
    if (charts[name]) return charts[name];
    const root = $(`[data-chart="${name}"]`);
    const plot = $(".plot", root);
    const wrap = el("div", { className: "plotwrap" });
    plot.before(wrap);
    const empty = el("div", { className: "empty", hidden: true, textContent: "The source has no records for this selection." });
    const table = el("div", { className: "table", hidden: true, tabIndex: 0 });
    wrap.append(plot, empty, table);
    const note = el("p", { className: "cardnote", hidden: true });
    wrap.after(note);
    const button = el("button", { type: "button", className: "tablebtn", textContent: "Table" });
    button.setAttribute("aria-pressed", "false");
    button.onclick = () => {
      table.hidden = !table.hidden;
      button.setAttribute("aria-pressed", !table.hidden);
    };
    const head = $(".head", root);
    const tools = el("div", { className: "tools" });
    const seg = $(".seg", head);
    if (seg) tools.append(seg);
    tools.append(button);
    head.append(tools);
    const chart = echarts.init(plot, null, { renderer: "canvas" });
    new ResizeObserver(() => { if (plot.clientWidth) chart.resize(); }).observe(plot);
    return (charts[name] = { chart, plot, empty, table, note });
  }

  function fill(name, columns, rows, note = "") {
    const c = card(name);
    c.table.replaceChildren(el("table", {},
      el("thead", {}, el("tr", {}, ...columns.map((t) => el("th", { textContent: t })))),
      el("tbody", {}, ...rows.map((r) => el("tr", {}, ...r.map((t) => el("td", { textContent: t })))))));
    c.note.textContent = note;
    c.note.hidden = !note;
    tables[name] = rows;
  }

  function draw(name, option, hasData) {
    const c = card(name);
    c.empty.hidden = hasData;
    c.chart.setOption({ ...base(), ...option, tooltip: { ...base().tooltip, ...option.tooltip } }, { replaceMerge: ["series"] });
  }

  /** Notes about holes in the source that touch the current selection. */
  function caveat(kind) {
    const notes = [];
    const bengal = D.states.indexOf("West Bengal");
    if ((kind === "causes" || kind === "profession") && F.to === LAST && statePasses(bengal)) notes.push("West Bengal 2012 is missing from the source.");
    if (kind === "profession") notes.push("Profession totals in the source do not always match its other tables.");
    if ((kind === "education" || kind === "social") && F.age >= 0) notes.push("The age filter does not apply: the source has no age split here.");
    return notes.join(" ");
  }

  function trend() {
    const rates = view.trend === "rate" && ratesPossible();
    $$("#trend-measure button").forEach((b) => {
      b.setAttribute("aria-pressed", (b.dataset.v === "rate") === rates);
      b.disabled = b.dataset.v === "rate" && !ratesPossible();
      b.title = b.disabled ? "Rates need all genders and all ages: only total populations are available" : "";
    });
    const cases = tally("overall", "year", D.years.length, ["year"]);
    const states = selectedStates();
    const values = rates ? cases.map((v, y) => +(1e5 * v / population(states, y, y)).toFixed(2)) : cases;
    const filtered = F.from !== 0 || F.to !== LAST;
    draw("trend", {
      grid: { left: 8, right: 18, top: 28, bottom: 6, containLabel: true },
      tooltip: { trigger: "axis", axisPointer: { type: "line", lineStyle: { color: C.muted } },
        formatter: (p) => tip(p[0].name, rates ? `${p[0].value.toFixed(1)} per 100,000` : `${num(p[0].value)} recorded cases`) },
      xAxis: { type: "category", data: D.years.map(String), boundaryGap: true, axisLabel: axisText, axisLine: gridline, axisTick: { show: false } },
      yAxis: { type: "value", axisLabel: { ...axisText, formatter: short }, splitLine: gridline },
      series: [{
        id: "trend", type: "line", data: values, smooth: 0.25, symbol: "circle",
        symbolSize: (_, p) => (filtered && p.dataIndex >= F.from && p.dataIndex <= F.to ? 12 : 8),
        itemStyle: { color: C.teal, borderColor: C.panel, borderWidth: 2 },
        lineStyle: { width: 2.5, color: C.teal },
        areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: "rgba(39,179,160,.45)" }, { offset: 1, color: "rgba(39,179,160,.03)" }]) },
        label: { show: !narrow(), position: "top", color: C.muted, fontSize: 11, formatter: (p) => (rates ? p.value.toFixed(1) : short(p.value)) },
        markArea: { silent: true, itemStyle: { color: "rgba(98,182,203,.14)" },
          data: filtered && F.from !== F.to ? [[{ xAxis: String(D.years[F.from]) }, { xAxis: String(D.years[F.to]) }]] : [] },
      }],
    }, cases.some((v) => v));
    fill("trend", ["Year", "Cases", "Per 100,000"], D.years.map((y, i) => [y, num(cases[i]), ratesPossible() ? rate(1e5 * cases[i] / population(states, i, i)) : "–"]));
  }

  function donut(name, data, centre, caption, selected) {
    draw(name, {
      tooltip: { trigger: "item", formatter: (p) => tip(p.name, `${num(p.value)} cases`, `${p.percent}%`) },
      legend: { bottom: 0, icon: "circle", itemWidth: 9, itemHeight: 9, textStyle: { color: C.muted, fontSize: 12 } },
      title: { text: centre, subtext: caption, left: "center", top: "36%", itemGap: 2,
        textStyle: { color: C.text, fontSize: 21, fontWeight: 700 }, subtextStyle: { color: C.muted, fontSize: 12 } },
      series: [{
        id: name, type: "pie", radius: ["55%", "76%"], center: ["50%", "44%"], avoidLabelOverlap: true,
        itemStyle: { borderColor: C.panel, borderWidth: 2, borderRadius: 4 },
        label: { show: true, position: "inside", color: C.ink, fontSize: 11, fontWeight: 700, formatter: (p) => (p.percent >= 8 ? p.percent.toFixed(0) + "%" : "") },
        labelLine: { show: false },
        data: data.map((d) => ({ name: d.name, value: d.value, itemStyle: { color: d.color, opacity: selected && selected !== d.name ? 0.28 : 1 },
          ...(selected && selected !== d.name ? { label: { show: false } } : {}) })),
      }],
    }, data.some((d) => d.value));
  }

  function gender() {
    const g = tally("overall", "gender", 2, ["gender"]);
    const data = D.genders.map((name, i) => ({ name, value: g[i], color: i ? C.male : C.female }));
    donut("gender", data, num(F.gender < 0 ? sum(g) : g[F.gender]), F.gender < 0 ? "cases" : D.genders[F.gender].toLowerCase(), F.gender < 0 ? null : D.genders[F.gender]);
    fill("gender", ["Gender", "Cases", "Share"], data.map((d) => [d.name, num(d.value), pct(d.value, sum(g))]));
  }

  function ages() {
    const a = tally("overall", "age", 5, ["age"]);
    const max = Math.max(...a);
    const names = D.ages.slice(0, 5).map((n) => n.replace("-", "–"));
    draw("age", {
      grid: { left: 8, right: 8, top: 24, bottom: 6, containLabel: true },
      tooltip: { trigger: "item", formatter: (p) => tip("Age " + p.name, `${num(p.value)} cases`, pct(p.value, sum(a))) },
      xAxis: { type: "category", data: names, axisLabel: axisText, axisLine: gridline, axisTick: { show: false } },
      yAxis: { type: "value", axisLabel: { ...axisText, formatter: short }, splitLine: gridline },
      series: [{
        id: "age", type: "bar", barMaxWidth: 58,
        label: { show: true, position: "top", color: C.muted, fontSize: 12, formatter: (p) => short(p.value) },
        data: a.map((value, i) => ({ value, itemStyle: { borderRadius: [4, 4, 0, 0], color: F.age >= 0 && F.age !== i ? C.off : value === max || F.age === i ? C.teal : C.dim } })),
      }],
    }, max > 0);
    fill("age", ["Age group", "Cases", "Share"], names.map((n, i) => [n, num(a[i]), pct(a[i], sum(a))]));
  }

  function causes() {
    const all = ranked("causes");
    const whole = sum(all.map((d) => d.value));
    const top = all.slice(0, 10);
    const width = narrow() ? 120 : 190;
    draw("causes", {
      grid: { left: 4, right: 48, top: 4, bottom: 4, containLabel: true },
      tooltip: { trigger: "item", formatter: (p) => tip(p.name, `${num(p.value)} cases`, `${pct(p.value, whole)} of recorded causes`) },
      xAxis: { type: "value", show: false },
      yAxis: { type: "category", inverse: true, data: top.map((d) => d.name), axisLine: { show: false }, axisTick: { show: false },
        axisLabel: { ...axisText, width, overflow: "break", lineHeight: 14, interval: 0 } },
      series: [{
        id: "causes", type: "bar", barWidth: 18,
        label: { show: true, position: "right", color: C.muted, fontSize: 12, formatter: (p) => pct(p.value, whole, 0) },
        data: top.map((d) => ({ name: d.name, value: d.value, itemStyle: { borderRadius: [0, 4, 4, 0], color: VAGUE.has(d.name) ? C.grey : C.teal } })),
      }],
    }, whole > 0);
    fill("causes", ["Cause", "Cases", "Share"], all.map((d) => [d.name, num(d.value), pct(d.value, whole)]), caveat("causes"));
  }

  function treemap(name, label) {
    const data = ranked(name);
    const whole = sum(data.map((d) => d.value));
    draw(name, {
      tooltip: { trigger: "item", formatter: (p) => tip(p.name, `${num(p.value)} cases`, pct(p.value, whole)) },
      series: [{
        id: name, type: "treemap", roam: false, nodeClick: false, breadcrumb: { show: false },
        left: 0, right: 0, top: 0, bottom: 0, sort: "desc", visibleMin: 1,
        itemStyle: { gapWidth: 2, borderColor: C.panel },
        label: { show: true, fontSize: 12, lineHeight: 16, overflow: "break", formatter: (p) => `${SHORT[p.name] || p.name}\n${pct(p.value, whole, 0)}` },
        data: data.map((d, i) => {
          const step = Math.max(0, RAMP.length - 1 - i);      // darker as tiles get smaller
          return { name: d.name, value: d.value, itemStyle: { color: RAMP[step] },
            label: { show: d.value / whole >= (narrow() ? 0.055 : 0.035), color: step >= 3 ? C.ink : C.text } };   // no room on slivers
        }),
      }],
    }, whole > 0);
    fill(name, [label, "Cases", "Share"], data.map((d) => [d.name, num(d.value), pct(d.value, whole)]), caveat(name));
  }

  function social() {
    const items = D.tables.social.items;
    const t = tally("social", "item", items.length);
    const data = MARITAL.map((name, i) => ({ name, value: t[items.indexOf(name)] || 0, color: MARITAL_COLORS[i] }));
    const whole = sum(t);
    donut("social", data, num(whole), "cases", null);
    fill("social", ["Status", "Cases", "Share"], data.map((d) => [d.name, num(d.value), pct(d.value, whole)]), caveat("social"));
  }

  function profession() {
    const data = ranked("profession");
    const whole = sum(data.map((d) => d.value));
    const values = data.map((d) => ({ name: d.name, value: d.value }));
    draw("profession", {
      grid: { left: 4, right: 66, top: 4, bottom: 4, containLabel: true },
      tooltip: { trigger: "item", formatter: (p) => tip(p.name, `${num(p.value)} cases`, pct(p.value, whole)) },
      xAxis: { type: "value", show: false },
      yAxis: { type: "category", inverse: true, data: data.map((d) => d.name), axisLine: { show: false }, axisTick: { show: false },
        axisLabel: { ...axisText, width: narrow() ? 110 : 220, overflow: "break", lineHeight: 14, interval: 0 } },
      series: [
        { id: "stick", type: "bar", barWidth: 3, itemStyle: { color: C.dim }, data: values },
        { id: "head", type: "scatter", symbolSize: 14, itemStyle: { color: C.teal, borderColor: C.panel, borderWidth: 2, opacity: 1 }, z: 3,
          label: { show: true, position: "right", color: C.muted, fontSize: 12, formatter: (p) => num(data[p.dataIndex].value) },
          data: values },
      ],
    }, whole > 0);
    fill("profession", ["Profession", "Cases", "Share"], data.map((d) => [d.name, num(d.value), pct(d.value, whole)]), caveat("profession"));
  }

  /** Up to six classes with round-number edges that hold about the same number of states each. */
  function classes(values, isRate) {
    if (isRate) return [0, 5, 10, 15, 20, 30];
    const sorted = values.filter((v) => v > 0).sort((a, b) => a - b);
    const round = (v) => { const p = 10 ** Math.max(0, Math.floor(Math.log10(v)) - 1); return Math.round(v / p) * p; };
    return [...new Set([0, ...[1, 2, 3, 4, 5].map((k) => round(sorted[Math.floor(sorted.length * k / 6)] || 0))])];
  }

  function placeValues() {
    const isRate = view.map === "rate" && ratesPossible();
    $$("#map-measure button").forEach((b) => {
      b.setAttribute("aria-pressed", (b.dataset.v === "rate") === isRate);
      b.disabled = b.dataset.v === "rate" && !ratesPossible();
      b.title = b.disabled ? "Rates need all genders and all ages: only total populations are available" : "";
    });
    const states = byState();
    const value = (s) => (isRate ? +s.rate.toFixed(2) : s.cases);
    const edges = classes(states.map(value), isRate);
    const colour = (v) => {
      let k = 0;
      while (k < edges.length - 1 && v >= edges[k + 1]) k++;
      return RAMP[edges.length === 1 ? 0 : Math.round(k * (RAMP.length - 1) / (edges.length - 1))];
    };
    return { isRate, states, value, edges, colour };
  }

  function map() {
    const { isRate, states, value, edges, colour } = placeValues();
    const filtered = F.state >= 0 || !!F.region;
    const region = (name, v, parts) => ({
      name, value: v,
      itemStyle: { areaColor: colour(v), opacity: !filtered || parts.some(statePasses) ? 1 : 0.45,
        borderColor: F.state >= 0 && parts.includes(F.state) ? "#ffffff" : C.panel, borderWidth: F.state >= 0 && parts.includes(F.state) ? 2.5 : 0.8 },
      emphasis: { itemStyle: { areaColor: colour(v), borderColor: "#ffffff", borderWidth: 2 } },
      select: { disabled: true },
    });
    const pair = ["Dadra & Nagar Haveli", "Daman & Diu"].map((n) => D.states.indexOf(n));
    const pairCases = sum(pair.map((i) => states[i].cases));
    const data = states.filter((s) => !pair.includes(s.i)).map((s) => region(s.name, value(s), [s.i]));
    data.push(region(JOINED, isRate ? +(1e5 * pairCases / population(pair)).toFixed(2) : pairCases, pair));
    const format = (v) => (isRate ? `${v.toFixed(1)} per 100,000 a year` : `${num(v)} recorded cases`);
    draw("map", {
      tooltip: { trigger: "item", formatter: (p) => {
        if (p.name === JOINED) return tip("Dadra & Nagar Haveli and Daman & Diu", format(p.value), "Shown together on the map");
        const s = states[D.states.indexOf(p.name)];
        if (!s) return "";
        const lines = [`${num(s.cases)} recorded cases`];
        if (ratesPossible()) lines.push(`${rate(s.rate)} per 100,000 a year`);
        return tip(s.name, ...lines);
      } },
      series: [{ id: "map", type: "map", map: "india", aspectScale: 0.92, layoutCenter: ["50%", "50%"], layoutSize: narrow() ? "112%" : "104%",
        roam: false, label: { show: false }, emphasis: { label: { show: false } }, data }],
    }, states.some((s) => s.cases));

    $("#map-legend").replaceChildren(el("span", { textContent: isRate ? "Per 100,000 a year" : "Recorded cases" }),
      ...edges.map((edge, k) => {
        const item = el("span", {}, el("i"), k === edges.length - 1 ? `${short(edge)} and over` : `${short(edge)} to ${short(edges[k + 1])}`);
        $("i", item).style.background = colour(edge);
        return item;
      }));

    $("#small-places").replaceChildren(el("span", { textContent: "Small on the map:" }), ...SMALL.map((name) => {
      const s = states[D.states.indexOf(name)];
      const button = el("button", { type: "button", onclick: () => toggleState(s.i) },
        el("i"), `${name} ${isRate ? rate(s.rate) : num(s.cases)}`);
      $("i", button).style.background = colour(value(s));
      button.setAttribute("aria-pressed", F.state === s.i);
      return button;
    }));
    fill("map", ["State or union territory", "Cases", "Per 100,000"],
      [...states].sort((a, b) => value(b) - value(a)).map((s) => [s.name, num(s.cases), ratesPossible() ? rate(s.rate) : "–"]));
  }

  function ranking() {
    const { isRate, states, value } = placeValues();
    const pool = states.filter((s) => !F.region || D.regions[s.i] === F.region);
    const all = [...pool].sort((a, b) => value(b) - value(a));
    const top = all.slice(0, 12);
    $("#ranking-title").textContent = isRate ? "Highest rates" : "Most cases";
    draw("ranking", {
      grid: { left: 4, right: 52, top: 4, bottom: 4, containLabel: true },
      tooltip: { trigger: "item", formatter: (p) => tip(p.name, isRate ? `${p.value.toFixed(1)} per 100,000` : `${num(p.value)} cases`) },
      xAxis: { type: "value", show: false },
      yAxis: { type: "category", inverse: true, data: top.map((s) => s.name), axisLine: { show: false }, axisTick: { show: false },
        axisLabel: { ...axisText, width: 120, overflow: "break", lineHeight: 14, interval: 0 } },
      series: [{
        id: "ranking", type: "bar", barWidth: 18,
        label: { show: true, position: "right", color: C.muted, fontSize: 12, formatter: (p) => (isRate ? p.value.toFixed(1) : short(p.value)) },
        data: top.map((s) => ({ name: s.name, value: value(s), itemStyle: { borderRadius: [0, 4, 4, 0], color: F.state >= 0 && F.state !== s.i ? C.off : C.teal } })),
      }],
    }, all.some((s) => s.cases));
    fill("ranking", ["State or union territory", isRate ? "Per 100,000" : "Cases"], all.map((s) => [s.name, isRate ? rate(s.rate) : num(s.cases)]));
  }

  /** Cross-filtering: clicks on a chart set the same filters as the controls. */
  const clicks = {
    gender: (c) => c.on("click", (p) => toggle("gender", D.genders.indexOf(p.name))),
    age: (c) => c.on("click", (p) => toggle("age", p.dataIndex)),
    map: (c) => c.on("click", (p) => { const s = D.states.indexOf(p.name); if (s >= 0) toggleState(s); }),
    ranking: (c) => c.on("click", (p) => toggleState(D.states.indexOf(p.name))),
    trend: (c) => c.getZr().on("click", (e) => {      // anywhere in the plot, not only on the dot
      const point = [e.offsetX, e.offsetY];
      if (c.containPixel("grid", point)) toggleYear(Math.round(c.convertFromPixel({ xAxisIndex: 0 }, point[0])));
    }),
  };

  const pages = {
    overview: { trend, gender, age: ages },
    people: { causes, means: () => treemap("means", "Means"), education: () => treemap("education", "Education"), social, profession },
    map: { map, ranking },
    about: {},
  };

  function render() {
    syncControls();
    kpis();
    if (view.page === "overview") insights();
    for (const [name, paint] of Object.entries(pages[view.page])) {
      const fresh = !charts[name];
      paint();
      if (fresh && clicks[name]) clicks[name](charts[name].chart);
    }
  }

  function showPage(page) {
    view.page = pages[page] ? page : "overview";
    $$(".page").forEach((s) => { s.hidden = s.dataset.page !== view.page; });
    $$(".rail button").forEach((b) => b.toggleAttribute("aria-current", b.dataset.page === view.page));
    $("#filterbar").hidden = $("#kpis").hidden = view.page === "about";
    history.replaceState(null, "", "#" + view.page);
    render();
    scrollTo({ top: 0 });
  }

  echarts.registerMap("india", window.INDIA);
  buildControls();
  showPage(location.hash.slice(1));
  let wasNarrow = narrow();
  addEventListener("resize", () => { if (narrow() !== wasNarrow) { wasNarrow = narrow(); render(); } });

  // used by src/verify_web.py
  window.dashboard = { filters: F, charts, tables, view };
})();
