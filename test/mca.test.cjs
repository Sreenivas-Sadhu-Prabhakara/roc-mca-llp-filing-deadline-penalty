"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../assets/mca.js");

const base = { incorporated: "2018-05-10", fyEndYear: 2026, people: 2, asOf: "2026-04-01" };
const cal = (over) => M.buildCalendar(Object.assign({}, base, over));
const byId = (c, id) => c.items.find((i) => i.id === id);

test("dates: month-end clamping and day arithmetic", () => {
  assert.equal(M.addMonths("2026-03-31", 6), "2026-09-30");
  assert.equal(M.addMonths("2026-03-31", 9), "2026-12-31");
  assert.equal(M.addDays("2026-03-31", 180), "2026-09-27");
  assert.equal(M.addDays("2026-03-31", 60), "2026-05-30");
  assert.equal(M.daysBetween("2024-02-28", "2024-03-01"), 2);
  assert.equal(M.parseISO("2025-02-29"), null);
});

test("money: rupees parse to integer paise and format Indian style", () => {
  assert.equal(M.parseRupees("1,250.5"), 125050);
  assert.equal(M.parseRupees("100"), 10000);
  assert.equal(M.parseRupees("0.07"), 7);
  assert.equal(M.parseRupees("-5"), null);
  assert.equal(M.parseRupees("1e3"), null);
  assert.equal(M.fmtINR(12345678900), "₹12,34,56,789");
  assert.equal(M.fmtINR(10050), "₹100.50");
  assert.equal(M.fmtINR(0), "₹0");
});

test("private company, regular year: standard due dates", () => {
  const c = cal({ entity: "private", hasLoans: true, auditorAppointed: true });
  assert.ok(c.ok, c.errors.join());
  assert.equal(byId(c, "DPT-3").due, "2026-06-30");
  assert.equal(byId(c, "DIR-3 KYC"), undefined, "no yearly KYC on 30 September 2026");
  assert.equal(byId(c, "AGM").due, "2026-09-30");
  assert.equal(byId(c, "AOC-4").due, "2026-10-29");
  assert.equal(byId(c, "MGT-7").due, "2026-11-28");
  assert.equal(byId(c, "ADT-1").due, "2026-10-14");
  assert.equal(byId(c, "INC-20A"), undefined, "INC-20A only in the first FY");
  // sorted by due date
  const dues = c.items.map((i) => i.due);
  assert.deepEqual(dues, dues.slice().sort());
});

test("AGM actually held moves AOC-4 and MGT-7", () => {
  const c = cal({ entity: "private", agmDate: "2026-09-15" });
  assert.equal(byId(c, "AOC-4").due, "2026-10-14");
  assert.equal(byId(c, "MGT-7").due, "2026-11-13");
  assert.equal(byId(c, "AGM").status, "filed");
  const late = cal({ entity: "private", agmDate: "2026-10-10" });
  assert.equal(byId(late, "AGM").status, "filed-late");
  assert.equal(byId(late, "AGM").daysLate, 10);
  assert.equal(byId(late, "AOC-4").due, "2026-11-08");
  assert.equal(cal({ entity: "private", agmDate: "2026-03-01" }).ok, false);
});

test("small company files MGT-7A instead of MGT-7", () => {
  const c = cal({ entity: "private", small: true });
  assert.ok(byId(c, "MGT-7A"));
  assert.equal(byId(c, "MGT-7"), undefined);
  assert.match(byId(c, "MGT-7A").penalty, /s\.92\(5\)/);
});

test("OPC: AOC-4 within 180 days, MGT-7A from deemed AGM, no AGM item", () => {
  const c = cal({ entity: "opc" });
  assert.equal(byId(c, "AOC-4").due, "2026-09-27");
  assert.equal(byId(c, "MGT-7A").due, "2026-11-28");
  assert.equal(byId(c, "AGM"), undefined);
});

test("LLP: Form 11 on 30 May, Form 8 on 30 Oct, no company forms", () => {
  const c = cal({ entity: "llp", hasLoans: true, mseDues: true });
  assert.equal(byId(c, "Form 11").due, "2026-05-30");
  assert.equal(byId(c, "Form 8").due, "2026-10-30");
  assert.equal(byId(c, "DIR-3 KYC Web:2028-06-30").due, "2028-06-30");
  assert.match(byId(c, "DIR-3 KYC Web:2028-06-30").title, /designated partner/);
  assert.equal(c.items.length, 3);
});

test("first financial year: extension, first AGM within 9 months, INC-20A", () => {
  // Company incorporated 15 Jan 2025: first FY may run to 31 Mar 2026.
  assert.equal(M.firstFyEndYear("private", "2025-01-15", true), 2026);
  assert.equal(M.firstFyEndYear("private", "2025-01-15", false), 2025);
  assert.equal(M.firstFyEndYear("private", "2025-06-15", true), 2026);
  // LLP incorporated after 30 September qualifies; one in August does not.
  assert.equal(M.firstFyEndYear("llp", "2025-10-05", true), 2027);
  assert.equal(M.firstFyEndYear("llp", "2025-08-05", true), 2026);

  const c = cal({ entity: "private", incorporated: "2025-01-15", shareCapital: true });
  assert.ok(c.fy.isFirst);
  assert.equal(c.fy.start, "2025-01-15");
  assert.equal(byId(c, "AGM").due, "2026-12-31");
  assert.equal(byId(c, "AOC-4").due, "2027-01-29");
  assert.equal(byId(c, "INC-20A").due, "2025-07-13");

  const early = cal({ entity: "private", incorporated: "2025-01-15", fyEndYear: 2025 });
  assert.equal(early.ok, false);
  assert.match(early.errors[0], /first financial year/);

  const pre10A = cal({ entity: "private", incorporated: "2019-06-01", fyEndYear: 2020, shareCapital: true });
  assert.equal(byId(pre10A, "INC-20A"), undefined);
});

test("MSME-1 half-years follow the FY, including a long first FY", () => {
  const h = M.halfYears("2025-04-01", "2026-03-31");
  assert.deepEqual(h.map((x) => x.due), ["2025-10-31", "2026-04-30"]);
  const long = M.halfYears("2025-01-15", "2026-03-31");
  assert.deepEqual(long.map((x) => x.due), ["2025-04-30", "2025-10-31", "2026-04-30"]);
  const c = cal({ entity: "private", mseDues: true });
  assert.equal(c.items.filter((i) => i.form === "MSME-1").length, 2);
});

test("late fees: per-day, slab and per-person KYC", () => {
  const R = M.DEFAULT_RULES;
  assert.equal(M.lateFee("perDay", 0, R, 1), 0);
  assert.equal(M.lateFee("perDay", 45, R, 1), 450000);
  assert.equal(M.lateFee("slab", 15, R), 20000);
  assert.equal(M.lateFee("slab", 16, R), 40000);
  assert.equal(M.lateFee("slab", 61, R), 120000);
  assert.equal(M.lateFee("slab", 181, R), 240000);
  assert.equal(M.lateFee("kyc", 1, R, 3), 1500000);
  assert.equal(M.lateFee("none", 99, R, 1), 0);
});

test("status, fee to date and escalation from the as-of date", () => {
  const c = cal({ entity: "private", hasLoans: true, asOf: "2026-11-15", filed: { "DPT-3": "2026-07-20" } });
  const aoc = byId(c, "AOC-4");
  assert.equal(aoc.status, "overdue");
  assert.equal(aoc.daysLate, 17);
  assert.equal(aoc.feePaise, 170000);
  assert.equal(aoc.feeTomorrowPaise, 180000);
  assert.deepEqual(aoc.escalation.map((e) => e.day), [1, 30, 90, 180, 365]);
  assert.equal(aoc.escalation[1].date, "2026-11-28");
  const dpt = byId(c, "DPT-3");
  assert.equal(dpt.status, "filed-late");
  assert.equal(dpt.feePaise, 40000);
  assert.equal(dpt.escalation, undefined);
  assert.equal(byId(c, "DIR-3 KYC Web:2028-06-30").feePaise, 0);
  assert.equal(byId(c, "MGT-7").status, "due-soon");
  assert.equal(byId(c, "MGT-7").feeTomorrowPaise, 0, "not late tomorrow when due in 13 days");
  const dueToday = cal({ entity: "private", asOf: "2026-10-29" });
  assert.equal(byId(dueToday, "AOC-4").feeTomorrowPaise, 10000);
  assert.equal(c.totals.feeNowPaise, 170000 + 40000);
  const slab = M.escalation("slab", "2026-06-30", M.DEFAULT_RULES);
  assert.deepEqual(slab.map((e) => e.day), [1, 16, 31, 61, 91, 181]);
});

test("KYC: FY 2024-25 keeps 30 September, FY 2025-26 moves to the three-yearly rule", () => {
  const old = byId(cal({ entity: "private", fyEndYear: 2025, asOf: "2025-11-01" }), "DIR-3 KYC");
  assert.equal(old.due, "2025-10-31", "General Circular 05/2025");
  assert.match(old.note, /DIR-3 KYC Web/, "an old KYC filed today goes on the new form");
  assert.equal(old.feePaise, 1000000, "two people, Rs 5,000 each");
  assert.equal(byId(cal({ entity: "private", fyEndYear: 2025, asOf: "2025-10-31" }), "DIR-3 KYC").feePaise, 0);
  const oct = byId(cal({ entity: "private", fyEndYear: 2025, filed: { "DIR-3 KYC": "2025-10-10" } }), "DIR-3 KYC");
  assert.deepEqual([oct.status, oct.feePaise], ["filed", 0]);
  assert.equal(byId(cal({ entity: "private", fyEndYear: 2024 }), "DIR-3 KYC").due, "2024-09-30");

  const c = cal({ entity: "private", asOf: "2026-12-22" });
  assert.deepEqual(c.items.filter((i) => /KYC/.test(i.form)).map((i) => [i.due, i.status, i.feePaise]), [["2028-06-30", "upcoming", 0]]);
  const y28 = (asOf) => byId(cal({ entity: "private", fyEndYear: 2028, asOf }), "DIR-3 KYC Web:2028-06-30");
  assert.equal(y28("2028-06-30").feePaise, 0);
  assert.equal(y28("2028-07-01").feePaise, 1000000);
  assert.ok(byId(cal({ entity: "private", fyEndYear: 2029 }), "DIR-3 KYC Web:2031-06-30"));
});

test("KYC: the year a DIN was allotted sets its first due date", () => {
  assert.equal(M.kycDueYear(undefined, 2026), 2028);
  assert.equal(M.kycDueYear("2025-03-31", 2026), 2028);
  assert.equal(M.kycDueYear("2025-04-01", 2026), 2029);
  assert.equal(M.kycDueYear("2026-03-31", 2026), 2029);
  assert.equal(M.kycDueYear("2026-04-01", 2026), 2030);
  const c = cal({ entity: "private", people: 3, newDins: ["2025-08-01"] });
  assert.equal(byId(c, "DIR-3 KYC Web:2028-06-30").people, 2);
  assert.equal(byId(c, "DIR-3 KYC Web:2029-06-30").people, 1);
  // Each row says whose date it is, and only the rows it is true for carry the caveat.
  const rows = cal({ entity: "private", people: 3, newDins: ["2026-03-31", "2026-04-01"] }).items.filter((i) => i.form === "DIR-3 KYC Web");
  assert.deepEqual(rows.map((i) => [i.due, i.title.split(": ")[1]]), [
    ["2028-06-30", "1 person, DIN held by 31 Mar 2025"], ["2029-06-30", "1 person, DIN allotted in FY 2025-26"], ["2030-06-30", "1 person, DIN allotted in FY 2026-27"]]);
  assert.deepEqual(rows.map((i) => [/was complete on/.test(i.note), /do not settle/.test(i.note)]), [[true, false], [false, false], [false, true]]);
  assert.match(byId(cal({ entity: "private", fyEndYear: 2031, newDins: ["2027-05-01"] }), "DIR-3 KYC Web:2031-06-30").title, /2 people, DIN allotted in FY 2027-28; DIN held by 31 Mar 2025/);
  assert.equal(cal({ entity: "private", people: 1, newDins: ["2025-08-01", "2025-08-02"] }).ok, false);
  // FY 2024-25, under the old yearly rule: only a DIN held on 31 March 2025 counts.
  assert.equal(byId(cal({ entity: "private", fyEndYear: 2025, people: 3, newDins: ["2025-04-01"] }), "DIR-3 KYC").people, 2);
  assert.equal(byId(cal({ entity: "private", fyEndYear: 2025, people: 3, newDins: ["2025-03-31"] }), "DIR-3 KYC").people, 3);
});

test("KYC: a change of contact details is due in 30 days, from 31 March 2026", () => {
  const c = cal({ entity: "private", kycChanges: ["2026-11-02", "2026-11-02"] });
  const ch = byId(c, "DIR-3 KYC Web:change:2026-11-02");
  assert.equal(ch.due, "2026-12-01");
  assert.match(ch.title, /2 people/);
  assert.match(ch.note, /₹500/);
  assert.equal(cal({ entity: "private", kycChanges: ["2026-03-30"] }).ok, false);
  assert.equal(cal({ entity: "private", kycChanges: ["2026-03-31"] }).ok, true);
  assert.deepEqual(M.parseDateList("14/8/2026, 2026-11-02"), ["2026-08-14", "2026-11-02"]);
  assert.equal(M.parseDateList("31/02/2026"), null);
});

test("KYC: a filing date saved under the yearly rule is kept and costs nothing", () => {
  const k = byId(cal({ entity: "private", asOf: "2026-12-22", filed: { "DIR-3 KYC": "2026-10-20" } }), "DIR-3 KYC Web:2028-06-30");
  assert.equal(k.keptRecord, "2026-10-20");
  assert.equal(k.status, "upcoming");
});

test("LLP late fee: every band, small and other", () => {
  const R = M.DEFAULT_RULES, LAKH = 10000000;
  const fee = (d, contributionPaise, smallTurnover) => M.lateFee("llp", d, R, 1, { due: "2025-05-30", contributionPaise, smallTurnover }) / 100;
  const days = [0, 1, 15, 16, 30, 31, 60, 61, 90, 91, 180, 181, 360, 361];
  assert.deepEqual(days.map((d) => fee(d, LAKH, true)), [0, 50, 50, 100, 100, 200, 200, 300, 300, 500, 500, 750, 750, 760]);
  assert.deepEqual(days.map((d) => fee(d, LAKH, false)), [0, 50, 50, 200, 200, 400, 400, 600, 600, 1000, 1000, 1500, 1500, 1520]);
  assert.equal(fee(365, LAKH, true), 800);
  // normal fee steps up just above each limit
  assert.deepEqual([1, 5, 10, 25, 100].map((l) => [fee(1, l * LAKH), fee(1, l * LAKH + 1)]), [[50, 100], [100, 150], [150, 200], [200, 400], [400, 600]]);
  // small needs both limits
  assert.equal(fee(90, 25 * LAKH, true), 1200);
  assert.equal(fee(90, 25 * LAKH + 1, true), 4800);
});

test("LLP late fee: the filing date picks the rule on 1 April 2022", () => {
  const llp = { due: "2021-10-30", contributionPaise: 10000000, smallTurnover: true };
  assert.equal(M.addDays("2021-10-30", 152), "2022-03-31");
  assert.equal(M.lateFee("llp", 152, M.DEFAULT_RULES, 1, llp), 1520000);
  assert.equal(M.lateFee("llp", 153, M.DEFAULT_RULES, 1, llp), 50000);
});

test("LLP note names the rule its late fee used: per day before 1 April 2022, the table after", () => {
  const c = cal({ entity: "llp", fyEndYear: 2021, incorporated: "2015-06-10", asOf: "2026-12-28", contributionPaise: 10000000, smallTurnover: true,
    filed: { "Form 11": "2022-03-15", "Form 8": "2022-04-01" } });
  const f11 = byId(c, "Form 11"), f8 = byId(c, "Form 8");
  assert.equal(f11.feePaise, 2890000);
  assert.match(f11.note, /₹100 a day/);
  assert.doesNotMatch(f11.note, /small LLP/);
  assert.equal(f8.feePaise, 50000);
  assert.match(f8.note, /small LLP/);
  assert.doesNotMatch(f8.note, /a day/);
});

test("LLP late fee without the contribution is unknown, never zero", () => {
  const c = cal({ entity: "llp", asOf: "2026-08-28" });
  assert.equal(byId(c, "Form 11").feePaise, null);
  assert.equal(c.totals.feeUnknown, 1);
  const known = cal({ entity: "llp", asOf: "2026-08-28", contributionPaise: 10000000, smallTurnover: true });
  assert.equal(byId(known, "Form 11").daysLate, 90);
  assert.equal(known.totals.feeNowPaise, 30000);
  assert.equal(known.totals.feeUnknown, 0);
  assert.match(byId(known, "Form 11").note, /small LLP.*₹50 /);
});

test("custom rules are honoured", () => {
  const rules = Object.assign({}, M.DEFAULT_RULES, { companyPerDayPaise: 5000, slabs: M.parseSlabs("2,3,4,5,6,7") });
  assert.equal(M.lateFee("perDay", 10, rules), 50000);
  assert.equal(M.lateFee("slab", 10, rules), 40000);
  assert.equal(M.parseSlabs("1,2,3"), null);
  assert.equal(M.parseSlabs("1,2,x,4,5,6"), null);
});

test("validation at the boundary", () => {
  assert.equal(M.buildCalendar({}).ok, false);
  assert.equal(cal({ entity: "trust" }).ok, false);
  assert.equal(cal({ entity: "private", people: 0 }).ok, false);
  assert.equal(cal({ entity: "private", incorporated: "2026-02-30" }).ok, false);
  // input object is not mutated
  const filed = {};
  cal({ entity: "private", agmDate: "2026-09-20", filed });
  assert.deepEqual(filed, {});
});

test("ICS export: valid structure, pending items only, ASCII, folded", () => {
  const c = cal({ entity: "llp", filed: { "Form 11": "2026-05-20" } });
  const ics = M.toICS(c, "Acme Traders LLP — Pune", "2026-04-01");
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /END:VCALENDAR\r\n$/);
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 2);
  assert.match(ics, /DTSTART;VALUE=DATE:20261030\r\nDTEND;VALUE=DATE:20261031/);
  assert.ok(!/Form 11 due/.test(ics));
  assert.ok(/^[\x00-\x7F]*$/.test(ics));
  ics.split("\r\n").forEach((l) => assert.ok(l.length <= 75, l));
});
