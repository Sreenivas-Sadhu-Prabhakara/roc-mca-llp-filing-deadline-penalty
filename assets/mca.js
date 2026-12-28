/* ROC/MCA + LLP filing calendar — pure logic, no DOM, no network.
   Dates are "YYYY-MM-DD" strings computed on UTC day numbers so time zones never
   shift a due date. Money is integer paise. Works as a browser global and a
   CommonJS module (node --test). */
(function (root) {
  "use strict";

  var DAY_MS = 86400000;
  var ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
  // Companies (Amendment) Ordinance, 2019 inserted Section 10A from this date.
  var SEC10A_FROM = "2019-11-02";

  // ---------- dates ----------
  function isLeap(y) { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }
  function daysInMonth(y, m) { return [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]; }
  function pad(n, w) { return String(n).padStart(w, "0"); }
  function parseISO(s) {
    var m = ISO_RE.exec(String(s == null ? "" : s).trim());
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    if (y < 1900 || y > 2200 || mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) return null;
    return { y: y, m: mo, d: d };
  }
  function fmtISO(p) { return pad(p.y, 4) + "-" + pad(p.m, 2) + "-" + pad(p.d, 2); }
  function dayNum(p) { return Math.round(Date.UTC(p.y, p.m - 1, p.d) / DAY_MS); }
  function fromDayNum(n) {
    var dt = new Date(n * DAY_MS);
    return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
  }
  function isDate(s) { return parseISO(s) !== null; }
  function addDays(iso, n) {
    var p = parseISO(iso);
    return p ? fmtISO(fromDayNum(dayNum(p) + n)) : null;
  }
  // Calendar months, day clamped to month end (31 Mar + 6 months = 30 Sep).
  function addMonths(iso, n) {
    var p = parseISO(iso);
    if (!p) return null;
    var t = p.y * 12 + (p.m - 1) + n;
    var y = Math.floor(t / 12), m = (t % 12) + 1;
    return fmtISO({ y: y, m: m, d: Math.min(p.d, daysInMonth(y, m)) });
  }
  function daysBetween(a, b) {
    var pa = parseISO(a), pb = parseISO(b);
    return pa && pb ? dayNum(pb) - dayNum(pa) : null;
  }
  function todayISO(date) {
    var d = date || new Date();
    return fmtISO({ y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() });
  }
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function fmtDate(iso) {
    var p = parseISO(iso);
    return p ? p.d + " " + MONTHS[p.m - 1] + " " + p.y : "—";
  }

  // ---------- money (integer paise) ----------
  // "1,250.5" -> 125050. Returns null for anything that is not a non-negative amount.
  function parseRupees(s) {
    var t = String(s == null ? "" : s).replace(/[,\s₹]/g, "");
    var m = /^(\d{1,12})(?:\.(\d{0,2}))?$/.exec(t);
    if (!m) return null;
    return Number(m[1]) * 100 + Number(((m[2] || "") + "00").slice(0, 2));
  }
  // Indian digit grouping: 1234567 paise -> "₹12,345.67"; whole rupees drop the paise.
  function fmtINR(paise) {
    var neg = paise < 0, p = Math.abs(Math.round(paise));
    var r = String(Math.floor(p / 100)), ps = p % 100;
    var head = r.length > 3 ? r.slice(0, -3) : "", tail = r.slice(-3);
    head = head.replace(/\B(?=(\d{2})+(?!\d))/g, ",");
    return (neg ? "−" : "") + "₹" + (head ? head + "," : "") + tail + (ps ? "." + pad(ps, 2) : "");
  }

  // ---------- rules (all user-editable; defaults are "check current rules") ----------
  var DEFAULT_RULES = {
    companyPerDayPaise: 10000,  // AOC-4 / MGT-7 / MGT-7A additional fee per day
    llpPerDayPaise: 10000,      // LLP Form 8 / 11 filed before LLP.slabsFrom: additional fee per day
    // LLP Form 8 / 11 filed from LLP.slabsFrom: times the normal fee on LLP_BOUNDS, small LLP / other LLP
    llpSmallTimes: [1, 2, 4, 6, 10, 15],
    llpOtherTimes: [1, 4, 8, 12, 20, 30],
    llpExtraPerDayPaise: [1000, 2000], // small / other: for each day beyond 360, on top of the last multiple
    llpNormalFeesPaise: [5000, 10000, 15000, 20000, 40000, 60000], // by contribution, on LLP.contributionUpto
    kycLateFeePaise: 500000,    // KYC after the due date, or to reactivate a DIN, per DIN
    normalFeePaise: 20000,      // normal filing fee per form (depends on capital)
    slabs: [                    // additional fee for other company forms = normal fee x times
      { upto: 15, times: 1 }, { upto: 30, times: 2 }, { upto: 60, times: 4 },
      { upto: 90, times: 6 }, { upto: 180, times: 10 }, { upto: null, times: 12 }
    ],
    dueSoonDays: 30
  };
  var SLAB_BOUNDS = [15, 30, 60, 90, 180];

  // LLP (Amendment) Rules, 2022, notified 11 Feb 2022, in force 1 Apr 2022.
  // https://www.indiafilings.com/learn/limited-liability-partnership-amendment-rules-2022
  var LLP = {
    slabsFrom: "2022-04-01",
    bounds: [15, 30, 60, 90, 180, 360],
    contributionUpto: [10000000, 50000000, 100000000, 250000000, 1000000000], // Rs 1, 5, 10, 25 lakh, 1 crore
    smallContribution: 250000000 // small LLP: contribution up to Rs 25 lakh AND turnover up to Rs 40 lakh
  };

  // Director KYC. G.S.R. 943(E), 31 Dec 2025: new Rule 12A in force 31 Mar 2026.
  // https://www.icai.org/post/clcgc-director-kyc-compliance-02012026
  // Fees: G.S.R. 300(E), 21 Apr 2026: https://egazette.gov.in/WriteReadData/2026/271973.pdf
  var KYC = {
    triennialFrom: "2026-03-31",
    // FY 2024-25, the last yearly filing: no fee up to 31 Oct 2025, General Circular 05/2025 of 15 Oct 2025.
    // https://www.caclubindia.com/news/mca-extends-deadline-for-filing-dir-3-kyc-and-dir-3-kyc-web-without-fee-till-october-31-2025-25651.asp
    lastYearlyDue: "2025-10-31",
    firstDueYear: 2028,          // KYC complete at the switch: next by 30 June 2028, then every third year
    newDinFrom: "2025-04-01",    // DINs allotted from here count three years from their own allotment year
    changeDays: 30,
    changeFeePaise: 50000        // for every change filing, on time or not
  };

  // First 30 June KYC year, not earlier than the close of FY `fyEndYear`, for a DIN allotted on `allotted`.
  function kycDueYear(allotted, fyEndYear) {
    var p = parseISO(allotted), y = KYC.firstDueYear;
    if (p && daysBetween(KYC.newDinFrom, allotted) >= 0) y = (p.m >= 4 ? p.y + 1 : p.y) + 3;
    while (y < fyEndYear) y += 3;
    return y;
  }

  // "14/08/2026, 2026-11-02" -> ISO dates; null if any entry is not a date.
  function parseDateList(s) {
    var parts = String(s == null ? "" : s).split(/[,;\s]+/).filter(Boolean), out = [];
    for (var i = 0; i < parts.length; i++) {
      var m = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/.exec(parts[i]);
      var iso = m ? m[3] + "-" + pad(m[2], 2) + "-" + pad(m[1], 2) : parts[i];
      if (!isDate(iso)) return null;
      out.push(iso);
    }
    return out;
  }
  // "1,2,4" -> [1,2,4]; null unless exactly n whole numbers.
  function parseList(s, n) {
    var parts = String(s == null ? "" : s).split(",").map(function (x) { return x.trim(); });
    return parts.length === n && parts.every(function (x) { return /^\d{1,6}$/.test(x); }) ? parts.map(Number) : null;
  }

  // "1,2,4,6,10,12" -> slab table on the fixed day bands; null if malformed.
  function parseSlabs(s) {
    var parts = String(s == null ? "" : s).split(",").map(function (x) { return x.trim(); });
    if (parts.length !== 6) return null;
    var out = [];
    for (var i = 0; i < 6; i++) {
      if (!/^\d{1,3}$/.test(parts[i])) return null;
      out.push({ upto: i < 5 ? SLAB_BOUNDS[i] : null, times: Number(parts[i]) });
    }
    return out;
  }
  function slabTimes(slabs, daysLate) {
    for (var i = 0; i < slabs.length; i++) {
      if (slabs[i].upto === null || daysLate <= slabs[i].upto) return slabs[i].times;
    }
    return slabs[slabs.length - 1].times;
  }

  function isSmallLlp(llp) {
    return llp.contributionPaise !== null && llp.contributionPaise <= LLP.smallContribution && !!llp.smallTurnover;
  }
  function llpNormalFee(contributionPaise, rules) {
    for (var i = 0; i < LLP.contributionUpto.length; i++) {
      if (contributionPaise <= LLP.contributionUpto[i]) return rules.llpNormalFeesPaise[i];
    }
    return rules.llpNormalFeesPaise[5];
  }
  // The date of filing picks the rule: an old form filed today pays by today's table.
  // null = cannot be worked out until the contribution is known.
  function llpLateFee(daysLate, rules, llp) {
    if (daysBetween(LLP.slabsFrom, addDays(llp.due, daysLate)) < 0) return rules.llpPerDayPaise * daysLate;
    if (llp.contributionPaise === null) return null;
    var small = isSmallLlp(llp), times = small ? rules.llpSmallTimes : rules.llpOtherTimes;
    var i = 0;
    while (i < 5 && daysLate > LLP.bounds[i]) i++;
    return llpNormalFee(llp.contributionPaise, rules) * times[i] +
      rules.llpExtraPerDayPaise[small ? 0 : 1] * Math.max(0, daysLate - LLP.bounds[5]);
  }

  // Late fee in paise for an item filed `daysLate` days after its due date.
  // `llp` = { due, contributionPaise, smallTurnover }, needed for model "llp" only.
  function lateFee(model, daysLate, rules, people, llp) {
    if (!(daysLate > 0)) return 0;
    switch (model) {
      case "perDay": return rules.companyPerDayPaise * daysLate;
      case "llp": return llpLateFee(daysLate, rules, llp);
      case "slab": return rules.normalFeePaise * slabTimes(rules.slabs, daysLate);
      case "kyc": return rules.kycLateFeePaise * Math.max(1, people || 1);
      default: return 0;
    }
  }

  // Points where the fee steps up: [{day, date, feePaise}] measured from the due date.
  function escalation(model, due, rules, people, llp) {
    var days;
    if (model === "perDay") days = [1, 30, 90, 180, 365];
    else if (model === "slab") days = [1].concat(rules.slabs.filter(function (s) { return s.upto !== null; })
      .map(function (s) { return s.upto + 1; }));
    else if (model === "llp") days = [1].concat(LLP.bounds.map(function (b) { return b + 1; }), [720]);
    else if (model === "kyc") days = [1];
    else return [];
    return days.map(function (d) {
      return { day: d, date: addDays(due, d), feePaise: lateFee(model, d, rules, people, llp) };
    });
  }

  // ---------- financial year ----------
  // Companies Act s.2(41): FY ends 31 March; a company incorporated on/after 1 January
  // may end its first FY on 31 March of the following year. LLP Act s.2(1)(l): same
  // for an LLP incorporated after 30 September.
  function firstFyEndYear(entity, inc, extend) {
    var p = parseISO(inc);
    if (!p) return null;
    var normal = p.m >= 4 ? p.y + 1 : p.y;
    var eligible = entity === "llp" ? (p.m >= 10 || p.m <= 3) : p.m <= 3;
    return eligible && extend ? normal + 1 : normal;
  }

  // Half-years (Apr–Sep, Oct–Mar) overlapping [start, end], for MSME-1.
  function halfYears(start, end) {
    var out = [], s = parseISO(start), y = s.m >= 4 ? s.y : s.y - 1;
    for (var i = 0; i < 8; i++, y++) {
      var halves = [[y + "-04-01", y + "-09-30", y + "-10-31"], [y + "-10-01", (y + 1) + "-03-31", (y + 1) + "-04-30"]];
      for (var h = 0; h < 2; h++) {
        var hs = halves[h][0], he = halves[h][1];
        if (daysBetween(hs, end) < 0) return out;
        if (daysBetween(start, he) >= 0) out.push({ from: hs, to: he, due: halves[h][2] });
      }
    }
    return out;
  }

  // ---------- document checklists ----------
  var DOCS = {
    "AGM": ["Board meeting to approve financial statements and board's report", "Notice of AGM sent at least 21 clear days before (shorter notice needs member consent)", "Minutes and attendance register"],
    "AOC-4": ["Audited balance sheet, statement of profit and loss and notes", "Cash flow statement (where applicable — OPC/small companies may be exempt)", "Board's report with annexures", "Auditor's report (and CARO report where applicable)", "AOC-4 CFS separately if you have subsidiaries", "DSC of the authorised director and certifying professional"],
    "AOC-4 (OPC)": ["Audited balance sheet, statement of profit and loss and notes", "Board's report with annexures", "Auditor's report", "DSC of the director and certifying professional"],
    "MGT-7": ["List of shareholders/debenture holders as at FY end", "Share transfers during the year", "Details of board and general meetings held", "Directors and KMP with changes during the year", "MGT-8 certificate from a practising CS where your company is in the specified class (check current rules)"],
    "MGT-7A": ["List of shareholders as at FY end", "Share transfers during the year", "Details of meetings held", "Directors and KMP with changes during the year"],
    "DPT-3": ["Particulars of deposits and of receipts not considered deposits (director loans, inter-corporate loans, advances) as at 31 March", "Auditor's certificate where the return covers deposits", "Unaudited figures may need a revised return once audited (check current rules)"],
    "DIR-3 KYC": ["PAN and Aadhaar of each DIN/DPIN holder", "Personal mobile number and e-mail (OTP-verified, must be unique)", "Current address proof", "Passport for foreign nationals", "Director's own DSC; e-form needs professional certification", "Use DIR-3 KYC-WEB if details are unchanged since last KYC"],
    "DIR-3 KYC Web": ["DIN of each person", "Access to the mobile number and e-mail on the DIN record, for the OTPs", "If the mobile, e-mail or home address has changed: file it as a change, with the proof, the person's digital signature and a certificate from a practising CA, CS or cost accountant"],
    "DIR-3 KYC Web (change)": ["The new mobile number, e-mail or residential address, with proof of address", "Access to the mobile and e-mail for the OTPs", "The person's own digital signature (DSC)", "Certificate from a practising CA, CS or cost accountant"],
    "ADT-1": ["Board/member resolution appointing the auditor and term", "Auditor's written consent and eligibility certificate (s.139/141)", "Auditor's firm registration number and PAN"],
    "INC-20A": ["Bank statement showing subscribers' share money received", "Declaration by a director", "Registered office verification (s.12) completed"],
    "MSME-1": ["List of micro and small enterprise suppliers with dues outstanding beyond 45 days", "Amount due, date due and reason for delay for each supplier", "Supplier Udyam registration details"],
    "Form 11": ["List of partners and designated partners with contribution", "Changes in partners during the year", "Details of penalties / compounding, if any", "Certification by a practising professional where your LLP crosses the Rule 25 limits (check current rules)", "DSC of a designated partner"],
    "Form 8": ["Part A: statement of solvency signed by designated partners", "Part B: statement of account and income & expenditure", "Audit where turnover or contribution exceeds the Rule 24 limits (check current rules)", "Charges/secured loans details", "DSC of designated partners and certifying professional"]
  };

  var PENALTY_NOTE = {
    "AGM": "Not a filing, but holding it late is a default under s.99 (penalty on company and officers — check current rules) and pushes AOC-4/MGT-7 later.",
    "AOC-4": "Additional fee runs per day with no cap. Separately, s.137(3) penalty may be adjudicated on the company and directors.",
    "MGT-7": "Additional fee runs per day with no cap. Separately, s.92(5) penalty may be adjudicated on the company and officers.",
    "MGT-7A": "Additional fee runs per day with no cap. Separately, s.92(5) penalty may be adjudicated on the company and officers.",
    "DPT-3": "Additional fee jumps by slab. Non-filing can also attract penalty under the Deposits Rules / s.450.",
    "DIR-3 KYC": "After the due date the DIN is marked 'Deactivated due to non-filing of DIR-3 KYC' until KYC is filed with the late fee.",
    "DIR-3 KYC Web": "If the KYC is missed the DIN is deactivated until the form is filed with the late fee.",
    "ADT-1": "Additional fee jumps by slab.",
    "INC-20A": "Additional fee jumps by slab. s.10A penalty on the company and officers; the ROC may also start strike-off if not filed.",
    "MSME-1": "No additional fee table, but non-filing is punishable under s.405(4) (check current rules).",
    "Form 11": "Additional fee jumps with the delay and has no cap: after 360 days it grows every day. Separately, s.35 LLP Act penalty may be adjudicated.",
    "Form 8": "Additional fee jumps with the delay and has no cap: after 360 days it grows every day. Separately, s.34 LLP Act penalty may be adjudicated."
  };

  // ---------- the calendar ----------
  /* input: { entity: "private"|"public"|"opc"|"llp", small, incorporated, fyEndYear,
       extendFirstFy, agmDate, people, shareCapital, hasLoans, mseDues,
       auditorAppointed, newDins: [dates of allotment], kycChanges: [dates], contributionPaise|null,
       smallTurnover, asOf, filed: { [itemId]: "YYYY-MM-DD" } }
     Returns { ok, errors, fy, items, totals }. */
  function buildCalendar(input, rules) {
    rules = rules || DEFAULT_RULES;
    var errors = [], inp = input || {};
    var entity = inp.entity;
    if (["private", "public", "opc", "llp"].indexOf(entity) < 0) errors.push("Choose the type of entity.");
    if (!isDate(inp.incorporated)) errors.push("Enter a valid date of incorporation.");
    if (!isDate(inp.asOf)) errors.push("Enter a valid 'as of' date.");
    var fyY = Number(inp.fyEndYear);
    if (!(fyY >= 1990 && fyY <= 2200 && Math.floor(fyY) === fyY)) errors.push("Choose the financial year.");
    var people = Math.floor(Number(inp.people));
    if (!(people >= 1 && people <= 500)) errors.push("Number of DIN/DPIN holders must be between 1 and 500.");
    if (inp.agmDate && !isDate(inp.agmDate)) errors.push("AGM date is not a valid date.");
    var newDins = inp.newDins || [], kycChanges = inp.kycChanges || [];
    if (newDins.length > people) errors.push("More DIN allotment dates are entered than people holding a DIN.");
    if (kycChanges.some(function (d) { return daysBetween(KYC.triennialFrom, d) < 0; })) {
      errors.push("Leave out changes of contact details before " + fmtDate(KYC.triennialFrom) + ": the 30-day KYC filing starts on that date.");
    }
    if (errors.length) return { ok: false, errors: errors, items: [] };

    var firstEnd = firstFyEndYear(entity, inp.incorporated, inp.extendFirstFy !== false);
    var fyEnd = fyY + "-03-31";
    if (fyY < firstEnd) {
      return { ok: false, items: [], errors: ["The financial year ending 31 Mar " + fyY + " is before this entity's first financial year, which ends 31 Mar " + firstEnd + "."] };
    }
    var isFirst = fyY === firstEnd;
    var fyStart = isFirst ? inp.incorporated : (fyY - 1) + "-04-01";
    var filed = Object.assign({}, inp.filed);
    var items = [];
    var isCompany = entity !== "llp", isOpc = entity === "opc";
    var llp = { contributionPaise: inp.contributionPaise === undefined ? null : inp.contributionPaise, smallTurnover: inp.smallTurnover };

    function add(id, form, title, law, due, model, extra) {
      var it = { id: id, form: form, title: title, law: law, due: due, model: model,
        docs: DOCS[(extra && extra.docsKey) || form] || [], note: (extra && extra.note) || "",
        penalty: (extra && extra.docsKey === "DIR-3 KYC Web (change)" ? "" : PENALTY_NOTE[form]) || "", people: (extra && extra.people) || people };
      items.push(it);
      return it;
    }

    if (isCompany) {
      if (isFirst && inp.shareCapital && daysBetween(SEC10A_FROM, inp.incorporated) >= 0) {
        add("INC-20A", "INC-20A", "Declaration for commencement of business", "Companies Act s.10A",
          addDays(inp.incorporated, 179), "slab", { note: "Within 180 days of incorporation; counted with the incorporation day as day 1." });
      }
      if (inp.mseDues) {
        halfYears(fyStart, fyEnd).forEach(function (h) {
          add("MSME-1:" + h.to, "MSME-1", "Half-yearly return of dues to micro & small suppliers (" + fmtDate(h.from) + " – " + fmtDate(h.to) + ")",
            "s.405 · Specified Companies (Furnishing of information about payment to micro and small enterprise suppliers) Order, 2019", h.due, "none");
        });
      }
      if (inp.hasLoans) {
        add("DPT-3", "DPT-3", "Return of deposits / outstanding receipts of money as at 31 Mar " + fyY,
          "Companies (Acceptance of Deposits) Rules, 2014, Rule 16", fyY + "-06-30", "slab");
      }
    }
    var who = isCompany ? "director" : "designated partner";
    var persons = function (n) { return n === 1 ? "1 person" : n + " people"; };
    if (daysBetween(KYC.triennialFrom, fyY + "-09-30") < 0) {
      // A DIN allotted after 31 March of the year was not yet part of that yearly filing.
      var heldThen = people - newDins.filter(function (d) { return d > fyY + "-03-31"; }).length;
      if (heldThen > 0) add("DIR-3 KYC", "DIR-3 KYC", "KYC of every " + who + " holding a DIN/DPIN on 31 Mar " + fyY,
        "Companies (Appointment and Qualification of Directors) Rules, 2014, Rule 12A as it stood before " + fmtDate(KYC.triennialFrom), fyY === 2025 ? KYC.lastYearlyDue : fyY + "-09-30", "kyc",
        { people: heldThen, note: "Late fee is per person (" + heldThen + "). This was the yearly rule; KYC is now filed once in three years. " +
          (fyY === 2025 ? "MCA moved the last date from 30 September to 31 October 2025 (General Circular 05/2025)." : "MCA extended the 30 September date in some years: check the circular for yours before paying a late fee.") +
          " If this KYC was never filed, the form to file now, with the late fee, is DIR-3 KYC Web." });
    } else {
      var law12A = "Companies (Appointment and Qualification of Directors) Rules, 2014, Rule 12A (from " + fmtDate(KYC.triennialFrom) + ")";
      var byYear = {};
      for (var k = 0; k < people; k++) {
        var dueY = kycDueYear(newDins[k], fyY);
        var late = newDins[k] && daysBetween(KYC.newDinFrom, newDins[k]) >= 0, ay = late ? kycDueYear(newDins[k], 0) - 3 : 0;
        var why = late ? "DIN allotted in FY " + (ay - 1) + "-" + pad(ay % 100, 2) : "DIN held by 31 Mar 2025";
        var g = byYear[dueY] = byYear[dueY] || { n: 0, why: [], old: false, open: false };
        g.n++;
        if (g.why.indexOf(why) < 0) g.why.push(why);
        if (late) g.open = g.open || newDins[k] > KYC.triennialFrom; else g.old = true;
      }
      Object.keys(byYear).forEach(function (y) {
        var g = byYear[y];
        var kycItem = add("DIR-3 KYC Web:" + y + "-06-30", "DIR-3 KYC Web", "Three-yearly KYC of " + who + "s: " + persons(g.n) + ", " + g.why.join("; "),
          law12A, y + "-06-30", "kyc", { people: g.n,
            note: (Number(y) > fyY ? "Nothing is due for this financial year. " : "") + "KYC is filed once in three financial years, by 30 June; no fee if on time." +
              (g.old ? " This date assumes each person's KYC was complete on " + fmtDate(KYC.triennialFrom) + "." : "") +
              (g.open ? " The sources read do not settle the first date for a DIN allotted from 1 Apr 2026: confirm it on the MCA portal." : "") + " If a DIN has been deactivated or reactivated, check its next date on the MCA portal; reactivation costs " + fmtINR(rules.kycLateFeePaise) + " per DIN." });
        if (filed["DIR-3 KYC"]) kycItem.keptRecord = filed["DIR-3 KYC"];
      });
      kycChanges.filter(function (d, i) { return kycChanges.indexOf(d) === i; }).forEach(function (d) {
        var n = kycChanges.filter(function (x) { return x === d; }).length;
        add("DIR-3 KYC Web:change:" + d, "DIR-3 KYC Web", "Change of mobile, e-mail or home address on " + fmtDate(d) + " (" + persons(n) + ")",
          law12A, addDays(d, KYC.changeDays - 1), "none", { docsKey: "DIR-3 KYC Web (change)",
            note: "Within 30 days of the change, counted with the day of the change as day 1. The filing fee is " + fmtINR(KYC.changeFeePaise) + " for every change filing, on time or late (since 21 Apr 2026). It does not restart the three-year cycle." });
      });
    }

    var fy = { start: fyStart, end: fyEnd, isFirst: isFirst, firstEndYear: firstEnd };
    if (isCompany && !isOpc) {
      var agmDue = addMonths(fyEnd, isFirst ? 9 : 6);
      var agmHeld = inp.agmDate || "";
      if (agmHeld && daysBetween(fyEnd, agmHeld) <= 0) {
        return { ok: false, items: [], errors: ["The AGM date must be after the financial year end (31 Mar " + fyY + ")."] };
      }
      var agm = add("AGM", "AGM", (isFirst ? "First annual general meeting" : "Annual general meeting") + " — last permissible date",
        "Companies Act s.96", agmDue, "none",
        { note: (isFirst ? "First AGM: within 9 months of the end of the first FY." : "Within 6 months of FY end and not more than 15 months after the previous AGM.") + " The ROC can extend a non-first AGM by up to 3 months on application." });
      if (agmHeld) filed.AGM = filed.AGM || agmHeld;
      // s.137/s.92: time runs from the AGM as held; if not held, from the last date it should have been.
      var base = agmHeld || agmDue;
      fy.agmBase = base;
      fy.agmHeld = agmHeld;
      agm.base = base;
      add("AOC-4", "AOC-4", "Financial statements for FY " + (fyY - 1) + "-" + pad(fyY % 100, 2), "Companies Act s.137",
        addDays(base, 29), "perDay", { note: "Within 30 days of the AGM (" + fmtDate(base) + (agmHeld ? ", as held" : ", last permissible date") + ")." });
      var annual = inp.small ? "MGT-7A" : "MGT-7";
      add(annual, annual, "Annual return for FY " + (fyY - 1) + "-" + pad(fyY % 100, 2), "Companies Act s.92(4)",
        addDays(base, 59), "perDay", { note: "Within 60 days of the AGM (" + fmtDate(base) + ")." + (inp.small ? " MGT-7A is the abridged return for small companies." : "") });
      if (inp.auditorAppointed) {
        add("ADT-1", "ADT-1", "Notice of auditor appointment at the AGM", "Companies Act s.139(1)",
          addDays(base, 14), "slab", { note: "Within 15 days of the meeting at which the auditor is appointed." });
      }
    }
    if (isOpc) {
      var deemed = addMonths(fyEnd, 6);
      fy.agmBase = deemed;
      add("AOC-4", "AOC-4", "Financial statements for FY " + (fyY - 1) + "-" + pad(fyY % 100, 2), "Companies Act s.137(1) proviso (OPC)",
        addDays(fyEnd, 180), "perDay", { docsKey: "AOC-4 (OPC)", note: "An OPC files within 180 days of the close of the FY." });
      add("MGT-7A", "MGT-7A", "Annual return for FY " + (fyY - 1) + "-" + pad(fyY % 100, 2), "Companies Act s.92(4)",
        addDays(deemed, 59), "perDay", { note: "An OPC holds no AGM (s.96); counted from the date an AGM would have been due (" + fmtDate(deemed) + ")." });
      if (inp.auditorAppointed) {
        add("ADT-1", "ADT-1", "Notice of auditor appointment", "Companies Act s.139(1)", addDays(deemed, 14), "slab",
          { note: "Within 15 days of the appointment; dated here from the deemed AGM date — use your actual resolution date." });
      }
    }
    if (entity === "llp") {
      add("Form 11", "Form 11", "Annual return of the LLP for FY " + (fyY - 1) + "-" + pad(fyY % 100, 2),
        "LLP Act, 2008 s.35 · LLP Rules, 2009 Rule 25", addDays(fyEnd, 60), "llp",
        { note: "Within 60 days of the close of the FY." });
      add("Form 8", "Form 8", "Statement of account & solvency for FY " + (fyY - 1) + "-" + pad(fyY % 100, 2),
        "LLP Act, 2008 s.34 · LLP Rules, 2009 Rule 24", addDays(addMonths(fyEnd, 6), 30), "llp",
        { note: "Within 30 days from the end of six months of the FY." });
    }

    // feeUnknown = late LLP forms whose fee waits for the contribution: never shown as zero.
    var totals = { overdue: 0, dueSoon: 0, filed: 0, upcoming: 0, feeNowPaise: 0, feeUnknown: 0 };
    items.forEach(function (it) {
      var ctx = Object.assign({ due: it.due }, llp);
      var f = filed[it.id];
      // Say which rule priced it: the filing date (or the as-of date) picks it, as in llpLateFee.
      if (it.model === "llp" && daysBetween(LLP.slabsFrom, f && isDate(f) ? f : inp.asOf) < 0) {
        it.note += " Late fee for a filing before " + fmtDate(LLP.slabsFrom) + ": " + fmtINR(rules.llpPerDayPaise) + " a day, the rule then.";
      } else if (it.model === "llp" && llp.contributionPaise !== null) {
        it.note += " Late fee worked out for " + (isSmallLlp(llp) ? "a small LLP" : "an LLP that is not small") + "; the normal fee of " +
          fmtINR(llpNormalFee(llp.contributionPaise, rules)) + " for the form is paid on top.";
      }
      if (f && isDate(f)) {
        it.filedOn = f;
        it.daysLate = Math.max(0, daysBetween(it.due, f));
        it.status = it.daysLate > 0 ? "filed-late" : "filed";
        it.feePaise = lateFee(it.model, it.daysLate, rules, it.people, ctx);
        totals.filed++;
      } else {
        var left = daysBetween(inp.asOf, it.due);
        it.daysLeft = left;
        it.daysLate = left < 0 ? -left : 0;
        it.status = left < 0 ? "overdue" : left <= rules.dueSoonDays ? "due-soon" : "upcoming";
        it.feePaise = lateFee(it.model, it.daysLate, rules, it.people, ctx);
        it.feeTomorrowPaise = lateFee(it.model, Math.max(0, 1 - left), rules, it.people, ctx);
        it.escalation = escalation(it.model, it.due, rules, it.people, ctx);
        totals[it.status === "due-soon" ? "dueSoon" : it.status]++;
      }
      if (it.feePaise === null) totals.feeUnknown++;
      totals.feeNowPaise += it.feePaise;
    });
    items.sort(function (a, b) { return daysBetween(b.due, a.due) || (a.id < b.id ? -1 : 1); });
    return { ok: true, errors: [], fy: fy, items: items, totals: totals };
  }

  // ---------- iCalendar export (RFC 5545), all-day events ----------
  function icsEscape(s) {
    return String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  }
  // Fold at 73 code units; the text is kept ASCII ("Rs.") so units = octets.
  function icsFold(line) {
    var out = [];
    while (line.length > 73) { out.push(line.slice(0, 73)); line = " " + line.slice(73); }
    out.push(line);
    return out.join("\r\n");
  }
  function toAscii(s) { return String(s).replace(/₹/g, "Rs.").replace(/[–—]/g, "-").replace(/[·]/g, "|").replace(/[^\x20-\x7E\n]/g, ""); }
  function toICS(cal, entityName, stampISO) {
    var stamp = (stampISO || "2026-01-01").replace(/-/g, "") + "T000000Z";
    var slugName = toAscii(entityName || "entity").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "entity";
    var lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Open MSME//ROC MCA LLP filing tracker//EN", "CALSCALE:GREGORIAN"];
    cal.items.forEach(function (it) {
      if (it.status === "filed" || it.status === "filed-late") return;
      var d = it.due.replace(/-/g, ""), next = addDays(it.due, 1).replace(/-/g, "");
      var desc = toAscii(it.title + "\n" + it.law + "\n" + (it.note || "") + "\nDocuments:\n- " + it.docs.join("\n- "));
      lines.push("BEGIN:VEVENT",
        "UID:" + toAscii(it.id).replace(/[^A-Za-z0-9]+/g, "-") + "-" + d + "-" + slugName + "@openmsme",
        "DTSTAMP:" + stamp, "DTSTART;VALUE=DATE:" + d, "DTEND;VALUE=DATE:" + next,
        icsFold("SUMMARY:" + icsEscape(toAscii(it.form + " due - " + (entityName || "")).trim())),
        icsFold("DESCRIPTION:" + icsEscape(desc)),
        "BEGIN:VALARM", "TRIGGER:-P7D", "ACTION:DISPLAY", "DESCRIPTION:" + icsEscape(toAscii(it.form + " due in 7 days")), "END:VALARM",
        "END:VEVENT");
    });
    lines.push("END:VCALENDAR");
    return lines.join("\r\n") + "\r\n";
  }

  var api = {
    parseISO: parseISO, isDate: isDate, addDays: addDays, addMonths: addMonths, daysBetween: daysBetween,
    todayISO: todayISO, fmtDate: fmtDate, parseRupees: parseRupees, fmtINR: fmtINR,
    DEFAULT_RULES: DEFAULT_RULES, parseSlabs: parseSlabs, slabTimes: slabTimes, lateFee: lateFee,
    escalation: escalation, firstFyEndYear: firstFyEndYear, halfYears: halfYears,
    kycDueYear: kycDueYear, parseDateList: parseDateList, parseList: parseList, KYC: KYC, LLP: LLP,
    buildCalendar: buildCalendar, toICS: toICS, DOCS: DOCS
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MCA = api;
})(typeof self !== "undefined" ? self : this);
