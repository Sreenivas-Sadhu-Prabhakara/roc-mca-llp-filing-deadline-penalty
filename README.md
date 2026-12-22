# ROC/MCA + LLP filing deadline & penalty tracker

A free, single-page tool that turns **entity type + date of incorporation + financial year**
into a dated calendar of every recurring MCA filing — AOC-4, MGT-7/MGT-7A, director KYC,
DPT-3, ADT-1, INC-20A, MSME-1 for companies, and Form 8 / Form 11 for LLPs — with a
document checklist for each and a warning of how the late fee escalates day by day.
Part of **Open MSME**, open-source tools for micro and small businesses in India and the
Philippines: <https://sreenivas-sadhu-prabhakara.github.io/openmsme/>.

Live: <https://sreenivas-sadhu-prabhakara.github.io/roc-mca-llp-filing-deadline-penalty/>

## What it does

- Works out the financial year, including the longer first year a new company or LLP may take.
- Dates the AGM (6 months, or 9 months for the first AGM) and runs AOC-4 / MGT-7 from the
  AGM you actually held — or from the last permissible AGM date if it has not been held.
- Handles OPCs (no AGM; AOC-4 within 180 days; MGT-7A) and small companies (MGT-7A).
- Shows status (overdue / due within 30 days / upcoming / filed) as of today or any date.
- Computes the **additional fee** run up so far and what it becomes tomorrow, with an
  escalation table (1, 30, 90, 180, 365 days late; or each slab jump) per filing.
- Takes the DIN allotment dates and contact changes that set each director's KYC date, and the
  LLP's contribution and turnover size that set its late fee.
- Record the date you filed each form; a late filing shows the fee it attracted.
- Exports the pending deadlines as an `.ics` calendar file (7-day reminders) and prints.
- All fee rates are editable. Data stays in your browser (localStorage); no network calls.

## Who it's for

Directors of small private companies and OPCs, designated partners of LLPs, and the
accountants or company secretaries who keep their filings on time.

## Rules it implements

| Filing | Due | Source |
|---|---|---|
| AGM | 6 months from FY end (first AGM: 9 months) | Companies Act, 2013 s.96 |
| AOC-4 | 30 days from AGM; OPC: 180 days from FY end | Companies Act, 2013 s.137 |
| MGT-7 / MGT-7A | 60 days from AGM (or from the date it should have been held) | Companies Act, 2013 s.92(4) |
| ADT-1 | 15 days from appointment of the auditor | Companies Act, 2013 s.139(1) |
| INC-20A | 180 days from incorporation (companies with share capital, incorporated on/after 2 Nov 2019) | Companies Act, 2013 s.10A |
| DPT-3 | 30 June, position as at 31 March | Companies (Acceptance of Deposits) Rules, 2014, Rule 16 |
| Director KYC (DIR-3 KYC Web), from 31 March 2026 | Once in three financial years, by 30 June: 30 June 2028 if complete at the switch; 30 June 2029 for a DIN allotted in 2025-26. Change of mobile, e-mail or home address: 30 days | Companies (Appointment and Qualification of Directors) Rules, 2014, Rule 12A as replaced by G.S.R. 943(E), 31 Dec 2025. [ICAI, 2 Jan 2026](https://www.icai.org/post/clcgc-director-kyc-compliance-02012026); [TaxGuru, 2026](https://taxguru.in/company-law/din-kyc-directors-due-dates-march-2026.html) |
| Director KYC, financial years up to 2024-25 | 30 September each year (DIR-3 KYC); 31 October 2025 for FY 2024-25 | The same Rule 12A as it stood before 31 March 2026; General Circular 05/2025, 15 Oct 2025, [CAclubindia](https://www.caclubindia.com/news/mca-extends-deadline-for-filing-dir-3-kyc-and-dir-3-kyc-web-without-fee-till-october-31-2025-25651.asp) |
| Director KYC fees | Nil on time; ₹5,000 late or to reactivate a DIN; ₹500 for every change filing | G.S.R. 300(E), 21 Apr 2026, [Gazette](https://egazette.gov.in/WriteReadData/2026/271973.pdf) |
| MSME-1 | 31 Oct (Apr–Sep) and 30 Apr (Oct–Mar) | Specified Companies (Furnishing of information about payment to micro and small enterprise suppliers) Order, 2019 under s.405 |
| LLP Form 11 | 60 days from FY end (30 May) | LLP Act, 2008 s.35; LLP Rules, 2009 Rule 25 |
| LLP Form 8 | 30 days from end of six months of FY (30 Oct) | LLP Act, 2008 s.34; LLP Rules, 2009 Rule 24 |
| LLP Form 8 / 11 late fee, filed from 1 April 2022 | Multiple of the normal fee (₹50 to ₹600 by contribution). Late up to 15, 30, 60, 90, 180, 360 days: small LLP 1, 2, 4, 6, 10, 15 times; other LLP 1, 4, 8, 12, 20, 30 times. Beyond 360 days add ₹10 (small) or ₹20 (other) a day | LLP (Amendment) Rules, 2022, notified 11 Feb 2022: [fee tables](https://www.indiafilings.com/learn/limited-liability-partnership-amendment-rules-2022) (read 22 Dec 2026) |
| LLP Form 8 / 11 late fee, filed before 1 April 2022 | ₹100 a day | LLP Rules, 2009 before that amendment |
| Small LLP | Contribution up to ₹25 lakh and turnover of the preceding year up to ₹40 lakh | LLP Act, 2008 s.2(1)(ta) |
| Financial year | 1 Apr – 31 Mar; longer first year allowed | Companies Act s.2(41); LLP Act s.2(1)(l) |

Default late fees (all editable, labelled "check current rules"): ₹100 per day for AOC-4 and
MGT-7/7A; the LLP and KYC fees in the table above; for other company forms
a multiple of the normal fee by delay band (1×, 2×, 4×, 6×, 10×, 12× for ≤15, ≤30, ≤60,
≤90, ≤180, >180 days) under the Companies (Registration Offices and Fees) Rules, 2014.

## Install and run

Static page — no build, no dependencies.

```sh
python3 -m http.server 8137      # then open http://localhost:8137/
npm test                         # or: node --test   (core logic tests)
```

The date, fee and calendar logic lives in `assets/mca.js` (pure functions, no DOM); the UI
is `assets/app.js`.

## Scope and accuracy

A planning aid, not legal advice. What it does **not** do:

- **Due-date extensions.** MCA often extends deadlines or waives additional fees by
  general circular; the tool uses the statutory dates only, except the
  FY 2024-25 director KYC, which was free of late fee up to 31 October 2025. Enter a later "as of" date or
  edit the fees to model a waiver.
- **Adjudication penalties** (s.92(5), s.137(3), s.99, s.10A, LLP Act s.34/s.35, s.405(4))
  are described, not calculated — the Registrar decides them and amounts have been amended.
- **Day counting.** Periods from the FY end start the next day (Form 11 = 30 May, OPC
  AOC-4 = 27 Sep). Periods from an event (AGM, incorporation, appointment) count the event
  day as day 1 — the conservative reading (AOC-4 29 Oct, MGT-7 28 Nov for a 30 Sep AGM).
- **The 15-month gap between AGMs** (s.96) is not checked — only the 6-month rule.
- **Small company status** is your call (tick the box); thresholds under s.2(85) are
  revised from time to time, so they are not hard-coded.
- **Director KYC** assumes each person's KYC was complete on 31 March 2026. The next date for a
  DIN that was deactivated or reactivated, and for a DIN allotted from 1 April 2026, is not
  settled in the sources read: confirm it on the MCA portal.
- **LLP late fee** is not shown until you enter the contribution. The date you file picks the
  rule, so an old form filed today pays by today's table.
- **Saved details** from before the December 2026 rules update stay as they were. A KYC filing
  date recorded under the yearly rule is still shown, without a late fee.
- **ADT-1 for the first auditor** (appointed by the board under s.139(6)) is not listed;
  tick "auditor appointed" only for an AGM appointment. For an OPC the ADT-1 date is
  counted from the deemed AGM date — use your actual resolution date.
- **Event-based forms** (DIR-12, MGT-14, INC-22, SH-7, CHG-1, LLP Form 3/4, BEN-2, …),
  CSR-2, AOC-4 CFS, XBRL, and listed-company filings are out of scope.
- The normal filing fee depends on authorised capital; enter yours (default ₹200).

## Rules update, 22 December 2026

Director KYC changed from yearly (30 September) to three-yearly (30 June) from 31 March 2026, and
the ₹100 a day for LLP Forms 8 and 11 now applies only to forms filed before 1 April 2022.
If you added this tool's KYC reminder for 30 September 2026 to a diary, delete it.

MIT licensed.
