/* ROC/MCA + LLP filing tracker — browser UI. State in localStorage; nothing leaves the
   browser. All user text is set via textContent. */
(function () {
  "use strict";
  var M = window.MCA;
  var KEY = "omsme-roc-mca-llp-v1";
  var $ = function (id) { return document.getElementById(id); };
  var DEF_RULES = { companyPerDay: "100", llpPerDay: "100", kycFee: "5000", normalFee: "200", slabs: "1,2,4,6,10,12",
    llpSmall: "1,2,4,6,10,15", llpOther: "1,4,8,12,20,30", llpExtra: "10,20", llpNormal: "50,100,150,200,400,600" };
  var LAW = "2026-12"; // rules update that returning users are told about once

  function thisFyEnd() { var t = M.parseISO(M.todayISO()); return t.m >= 4 ? t.y + 1 : t.y; }
  function defaults() {
    return { entity: "private", name: "", incorporated: "", fyEndYear: thisFyEnd(), extendFirstFy: true,
      agmDate: "", people: 2, small: false, shareCapital: true, hasLoans: true, mseDues: false,
      auditorAppointed: false, asOf: "", newDins: "", kycChanges: "",
      contribution: "", smallTurnover: false, lawSeen: LAW, filed: {}, rules: Object.assign({}, DEF_RULES) };
  }
  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY) || "null");
      if (s && typeof s === "object") {
        var d = defaults();
        Object.keys(d).forEach(function (k) { if (s[k] !== undefined && typeof s[k] === typeof d[k]) d[k] = s[k]; });
        d.rules = Object.assign({}, DEF_RULES, s.rules);
        if (s.lawSeen === undefined) d.lawSeen = "";
        return d;
      }
    } catch (e) { /* corrupt or blocked storage: start fresh */ }
    return defaults();
  }
  var state = load();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* private mode: still works for this visit */ } }

  // ---------- form <-> state ----------
  var checks = ["extendFirstFy", "small", "shareCapital", "hasLoans", "mseDues", "auditorAppointed", "smallTurnover"];
  var texts = ["name", "incorporated", "agmDate", "people", "asOf", "newDins", "kycChanges", "contribution"];
  var ruleIds = { companyPerDay: "r-cpd", llpPerDay: "r-lpd", kycFee: "r-kyc", normalFee: "r-normal", slabs: "r-slabs",
    llpSmall: "r-lsm", llpOther: "r-lot", llpExtra: "r-lex", llpNormal: "r-lnf" };
  var entBtns = document.querySelectorAll("[data-entity]");

  function fillYears() {
    var sel = $("fyEndYear"), now = thisFyEnd(), first = null;
    if (M.isDate(state.incorporated)) first = M.firstFyEndYear(state.entity, state.incorporated, state.extendFirstFy);
    var lo = Math.min(first || now - 3, now - 3), hi = now + 1;
    if (first && first > hi) hi = first;
    sel.textContent = "";
    for (var y = hi; y >= lo; y--) {
      var o = document.createElement("option");
      o.value = String(y);
      o.textContent = "FY " + (y - 1) + "-" + String(y % 100).padStart(2, "0") + (y === first ? " · first FY" : "");
      sel.appendChild(o);
    }
    if (first && state.fyEndYear < first) state.fyEndYear = first;
    sel.value = String(state.fyEndYear);
  }

  function paintForm() {
    for (var i = 0; i < entBtns.length; i++) entBtns[i].setAttribute("aria-pressed", entBtns[i].getAttribute("data-entity") === state.entity ? "true" : "false");
    texts.forEach(function (k) { $(k).value = state[k] === undefined ? "" : String(state[k]); });
    checks.forEach(function (k) { $(k).checked = !!state[k]; });
    Object.keys(ruleIds).forEach(function (k) { $(ruleIds[k]).value = state.rules[k]; });
    fillYears();
    paintVisibility();
  }

  function paintVisibility() {
    var co = state.entity !== "llp", opc = state.entity === "opc";
    document.querySelectorAll("[data-company]").forEach(function (n) { n.hidden = !co; });
    document.querySelectorAll("[data-llp]").forEach(function (n) { n.hidden = co; });
    $("f-agm").hidden = !co || opc;
    $("f-small").hidden = state.entity !== "private"; // small company: private only; OPC files MGT-7A anyway
    $("people-label").textContent = co ? "Directors holding a DIN" : "Designated partners holding a DIN/DPIN";
    $("ext-hint").textContent = co ? "incorporated 1 Jan–31 Mar: first FY may run to the next 31 Mar (s.2(41))"
      : "incorporated after 30 Sep: first FY may run to the next 31 Mar";
  }

  function readForm() {
    texts.forEach(function (k) { state[k] = $(k).value.trim(); });
    state.people = state.people === "" ? 0 : Number(state.people);
    checks.forEach(function (k) { state[k] = $(k).checked; });
    state.fyEndYear = Number($("fyEndYear").value) || state.fyEndYear;
    Object.keys(ruleIds).forEach(function (k) { state.rules[k] = $(ruleIds[k]).value.trim(); });
  }

  function rulesFromState(errs) {
    var r = Object.assign({}, M.DEFAULT_RULES);
    function money(k, field, label) {
      var v = M.parseRupees(state.rules[k]);
      if (v === null) errs.push(label + " must be an amount in rupees."); else r[field] = v;
    }
    money("companyPerDay", "companyPerDayPaise", "Company per-day fee");
    money("llpPerDay", "llpPerDayPaise", "LLP per-day fee before 1 April 2022");
    money("kycFee", "kycLateFeePaise", "KYC late fee");
    money("normalFee", "normalFeePaise", "Normal filing fee");
    var sl = M.parseSlabs(state.rules.slabs);
    if (!sl) errs.push("Slab multipliers must be six whole numbers separated by commas."); else r.slabs = sl;
    function list(k, field, n, times, label) {
      var v = M.parseList(state.rules[k], n);
      if (!v) errs.push(label + " must be " + n + " whole numbers separated by commas."); else r[field] = v.map(function (x) { return x * times; });
    }
    list("llpSmall", "llpSmallTimes", 6, 1, "Small LLP multipliers");
    list("llpOther", "llpOtherTimes", 6, 1, "Other LLP multipliers");
    list("llpExtra", "llpExtraPerDayPaise", 2, 100, "LLP fee per day beyond 360 days");
    list("llpNormal", "llpNormalFeesPaise", 6, 100, "LLP normal fees");
    return r;
  }

  // ---------- render ----------
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }
  var STATUS = { overdue: "Overdue", "due-soon": "Due soon", upcoming: "Upcoming", filed: "Filed on time", "filed-late": "Filed late" };
  var current = null;

  // Three-yearly KYC shows in several years' calendars, so its filing dates are kept once, under "kyc".
  function bucket(id) { return id.indexOf("DIR-3 KYC Web:") === 0 ? "kyc" : String(state.fyEndYear); }
  function filedMap() { return Object.assign({}, state.filed[String(state.fyEndYear)], state.filed.kyc); }

  function paintLaw() {
    var old = state.lawSeen !== LAW;
    $("law").hidden = !old;
    if (!old) return;
    $("law-llp").hidden = state.entity !== "llp";
    $("law-llp-own").textContent = state.rules.llpPerDay === DEF_RULES.llpPerDay ? "" : "Your own saved figure of ₹" + state.rules.llpPerDay + " a day now applies only to forms filed before that date.";
  }

  function render() {
    paintLaw();
    var errs = [], rules = rulesFromState(errs);
    var asOf = state.asOf || M.todayISO();
    var newDins = M.parseDateList(state.newDins), changes = M.parseDateList(state.kycChanges);
    var contribution = state.contribution === "" ? null : M.parseRupees(state.contribution);
    if (!newDins) errs.push("DIN allotment dates must be dates such as 14/08/2026, separated by commas.");
    if (!changes) errs.push("Dates of changed contact details must be dates such as 14/08/2026, separated by commas.");
    if (state.entity === "llp" && state.contribution !== "" && contribution === null) errs.push("LLP contribution must be an amount in rupees.");
    var input = Object.assign({}, state, { asOf: asOf, filed: filedMap(), newDins: newDins, kycChanges: changes, contributionPaise: contribution,
      small: state.small && state.entity === "private" });
    var c = errs.length ? { ok: false, errors: errs, items: [] } : M.buildCalendar(input, rules);
    current = c;
    $("errors").textContent = c.ok || !state.incorporated ? "" : c.errors.join(" ");
    var list = $("items");
    list.textContent = "";
    $("asof-note").textContent = "Status and fees as of " + M.fmtDate(asOf) + (state.asOf ? "" : " (today)") + ".";
    if (!c.ok) {
      list.appendChild(el("p", "empty", state.incorporated ? "Fix the details above to build the calendar." : "Enter the date of incorporation to build the calendar."));
      ["t-overdue", "t-soon", "t-up", "t-filed"].forEach(function (id) { $(id).textContent = "–"; });
      $("fee-main").textContent = "—"; $("fee-sub").textContent = ""; $("fy-line").textContent = "";
      return;
    }
    var t = c.totals;
    $("t-overdue").textContent = t.overdue; $("t-soon").textContent = t.dueSoon;
    $("t-up").textContent = t.upcoming; $("t-filed").textContent = t.filed;
    $("fee-main").textContent = t.feeUnknown ? (t.feeNowPaise ? M.fmtINR(t.feeNowPaise) + " + LLP fees" : "Not known yet") : M.fmtINR(t.feeNowPaise);
    var tomorrow = c.items.reduce(function (s, i) { return s + (i.feeTomorrowPaise !== undefined ? i.feeTomorrowPaise : i.feePaise); }, 0);
    $("fee-sub").textContent = t.feeUnknown ? "Enter the LLP's contribution to work out the late fee on " + t.feeUnknown + (t.feeUnknown === 1 ? " form." : " forms.") : tomorrow > t.feeNowPaise ? "Rises to " + M.fmtINR(tomorrow) + " if nothing is filed by tomorrow." : t.feeNowPaise ? "Not higher tomorrow. Each overdue filing below lists the dates its fee goes up." : t.overdue ? "Overdue items with no additional fee still carry penalties." : "No additional fees running.";
    $("fy-line").textContent = "FY " + M.fmtDate(c.fy.start) + " – " + M.fmtDate(c.fy.end) + (c.fy.isFirst ? " (first financial year)" : "");
    c.items.forEach(function (it) { list.appendChild(renderItem(it)); });
  }

  function renderItem(it) {
    var st = it.status, art = el("article", "item st-" + st);
    var head = el("div", "ihead");
    var date = el("div", "idate");
    date.appendChild(el("b", null, M.fmtDate(it.due)));
    var when = it.status === "filed" || it.status === "filed-late" ? (it.form === "AGM" ? "held " : "filed ") + M.fmtDate(it.filedOn)
      : it.daysLeft < 0 ? -it.daysLeft + " days late" : it.daysLeft === 0 ? "due today" : "in " + it.daysLeft + " days";
    date.appendChild(el("span", null, when));
    head.appendChild(date);
    var mid = el("div", "imid");
    mid.appendChild(el("span", "iform", it.form));
    mid.appendChild(el("span", "ititle", it.title));
    mid.appendChild(el("span", "ilaw", it.law));
    head.appendChild(mid);
    var right = el("div", "iright");
    right.appendChild(el("span", "badge", it.form === "AGM" && st.indexOf("filed") === 0 ? (st === "filed" ? "Held on time" : "Held late") : STATUS[st]));
    if (it.model !== "none") right.appendChild(el("span", "ifee" + (it.feePaise !== 0 ? " bad" : ""), it.feePaise === null ? "late fee: enter contribution" : it.feePaise ? M.fmtINR(it.feePaise) + " late fee" : "₹0 late fee"));
    head.appendChild(right);
    art.appendChild(head);

    var det = el("details", "idet");
    det.appendChild(el("summary", null, "Checklist, penalties and filing date"));
    if (it.note) det.appendChild(el("p", "fine", it.note));
    if (it.keptRecord) det.appendChild(el("p", "warnline", "You recorded a KYC filing on " + M.fmtDate(it.keptRecord) + " in this year's calendar under the old yearly rule. The date is kept. No KYC falls due on 30 September " + state.fyEndYear + ", so no late fee is shown for it any more."));
    if (it.docs.length) {
      det.appendChild(el("h3", null, "Documents to keep ready"));
      var ul = el("ul", "docs");
      it.docs.forEach(function (d) { ul.appendChild(el("li", null, d)); });
      det.appendChild(ul);
    }
    if (it.escalation && it.escalation.length) {
      det.appendChild(el("h3", null, "How the fee escalates if not filed"));
      var tb = el("table", "breakdown esc"), body = el("tbody");
      it.escalation.forEach(function (e) {
        var tr = el("tr");
        tr.appendChild(el("td", null, "Filed on " + M.fmtDate(e.date) + " (" + e.day + (e.day === 1 ? " day" : " days") + " late)"));
        tr.appendChild(el("td", "num", e.feePaise === null ? "enter contribution" : M.fmtINR(e.feePaise)));
        body.appendChild(tr);
      });
      tb.appendChild(body); det.appendChild(tb);
    }
    if (it.penalty) det.appendChild(el("p", "warnline", it.penalty));
    if (it.form !== "AGM") {
      var f = el("div", "filedrow");
      var lab = el("label", null, "Filed on");
      var inp = el("input"); inp.type = "date"; inp.value = it.filedOn || "";
      var id = "filed-" + it.id.replace(/[^A-Za-z0-9]+/g, "-");
      inp.id = id; lab.htmlFor = id;
      inp.addEventListener("change", function () {
        var fy = bucket(it.id), m = state.filed[fy] = state.filed[fy] || {};
        if (inp.value && M.isDate(inp.value)) m[it.id] = inp.value; else delete m[it.id];
        save(); render();
      });
      f.appendChild(lab); f.appendChild(inp);
      det.appendChild(f);
    } else {
      det.appendChild(el("p", "fine", "Enter the AGM date in the form to mark it held; AOC-4 and MGT-7 then run from that date."));
    }
    art.appendChild(det);
    return art;
  }

  // ---------- events ----------
  for (var i = 0; i < entBtns.length; i++) {
    entBtns[i].addEventListener("click", function (ev) {
      readForm();
      state.entity = ev.currentTarget.getAttribute("data-entity");
      paintForm(); save(); render();
    });
  }
  document.querySelectorAll("#entity-form input, #entity-form select").forEach(function (n) {
    n.addEventListener(n.type === "checkbox" || n.tagName === "SELECT" ? "change" : "input", function () {
      readForm();
      if (n.id === "incorporated" || n.id === "extendFirstFy") fillYears();
      save(); render();
    });
  });

  $("ics").addEventListener("click", function () {
    if (!current || !current.ok) return;
    var blob = new Blob([M.toICS(current, state.name || "My company", M.todayISO())], { type: "text/calendar" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "mca-filings-fy" + state.fyEndYear + ".ics";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  });
  $("print").addEventListener("click", function () {
    document.querySelectorAll("details.idet").forEach(function (d) { d.open = true; });
    window.print();
  });
  $("reset").addEventListener("click", function () {
    if (!window.confirm("Clear all entity details and filed dates stored in this browser?")) return;
    state = defaults(); save(); paintForm(); render();
  });
  $("rules-reset").addEventListener("click", function () {
    state.rules = Object.assign({}, DEF_RULES); paintForm(); save(); render();
  });

  $("law-ok").addEventListener("click", function () { state.lawSeen = LAW; save(); render(); });

  paintForm();
  render();
})();
