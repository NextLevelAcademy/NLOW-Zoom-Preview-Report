import * as XLSX from "xlsx";
import type { ReportData } from "../../../shared/schema";

const MONTHS_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

function formatSessionDateLong(s: string, yearOffset = 0): string {
  if (!s) return "";
  const compact = s.replace(/\D/g, "");
  if (compact.length !== 6) return s;
  const dd = parseInt(compact.slice(0, 2), 10);
  const mm = parseInt(compact.slice(2, 4), 10);
  const yy = parseInt(compact.slice(4, 6), 10);
  if (mm < 1 || mm > 12) return s;
  return `${dd}-${MONTHS_SHORT[mm - 1]}-${2000 + yy + yearOffset}`;
}

function formatDDMMYY(s: string): string {
  if (!s) return "";
  return s.replace(/\D/g, "").padEnd(6, "").slice(0, 6);
}

// Best-effort split for the GHL import template, which wants First/Last
// name in separate columns — our own data usually only has one combined
// name string. Splits on the first space; a single-word name (e.g. just
// "Madonna") keeps it all in First Name and leaves Last Name blank.
function splitName(fullName: string): { first: string; last: string } {
  const trimmed = (fullName || "").trim();
  if (!trimmed) return { first: "", last: "" };
  const spaceIdx = trimmed.indexOf(" ");
  if (spaceIdx === -1) return { first: trimmed, last: "" };
  return { first: trimmed.slice(0, spaceIdx), last: trimmed.slice(spaceIdx + 1).trim() };
}

export function downloadExcelReport(report: ReportData): void {
  const wb = XLSX.utils.book_new();
  const session = report.sessionDetails;
  const m = report.metrics;
  const sessionLong = formatSessionDateLong(session.sessionDate);

  // ============ Sheet 1: Report ============
  // Mirror the reference layout exactly (cell-addressed).
  const rep: any[][] = [];
  // Helper to ensure rows/cols exist
  const setCell = (row: number, col: number, value: any) => {
    // row, col are 0-indexed
    while (rep.length <= row) rep.push([]);
    while (rep[row].length <= col) rep[row].push("");
    rep[row][col] = value;
  };

  // Col indices: 0=A, 1=B, 2=C, 3=D, 4=E, 5=F, 6=G
  setCell(0, 1, "NLOW Zoom Live"); // B1
  setCell(1, 1, "Speaker:"); // B2
  setCell(1, 2, session.speaker || "Bjorn Ng"); // C2
  setCell(2, 1, "Opt in");
  setCell(2, 2, m.optInCount);
  setCell(3, 1, "Opt in (without Invalid)");
  setCell(3, 2, m.optInWithoutInvalidCount);
  setCell(4, 1, "Show up");
  setCell(4, 2, m.showUpCount);
  setCell(4, 3, `${m.showUpPct.toFixed(1)}%`);
  setCell(5, 1, "Attendance at pitch");
  setCell(5, 2, m.attendanceAtPitch);
  setCell(5, 3, `${m.attendanceAtPitchPct.toFixed(1)}%`);
  setCell(6, 1, "Sign up");
  setCell(6, 2, m.signUpCount);
  setCell(6, 3, `${m.signUpPct.toFixed(1)}%`);

  setCell(11, 1, "Rev Generated"); // B12
  setCell(12, 1, "Program Price S$");
  setCell(12, 2, session.programPrice);
  setCell(13, 1, "Total Amount Revenue Generated");
  setCell(13, 2, m.revenueTotal);
  // Per-VW-date Total Signups rows (one per VW date entry)
  let vwRow = 14;
  for (const [label, count] of Object.entries(m.signUpsByIntakeForVW)) {
    setCell(vwRow, 1, `Total Signups [${label}] for VW`);
    setCell(vwRow, 2, count);
    vwRow++;
  }

  // Country tables in cols F (5) and G (6)
  const buckets = ["SG", "MY", "USA", "HK", "OTHERS", "INVALID", "NA"] as const;
  // Opt In table — F1: "Opt In", F2: "Country" G2: "No.", F3..F9 buckets, F10 "Grand Total"
  setCell(0, 5, "Opt In");
  setCell(1, 5, "Country");
  setCell(1, 6, "No.");
  let total = 0;
  for (let i = 0; i < buckets.length; i++) {
    const v = (report.optInByCountry as any)[buckets[i]] || 0;
    setCell(2 + i, 5, buckets[i]);
    setCell(2 + i, 6, v);
    total += v;
  }
  setCell(2 + buckets.length, 5, "Grand Total");
  setCell(2 + buckets.length, 6, total);

  // Show Up table — F12 "Show Up" then F13 "Country" G13 "Count", F14..F20 buckets, F21 GT
  setCell(11, 5, "Show Up");
  setCell(12, 5, "Country");
  setCell(12, 6, "Count");
  total = 0;
  for (let i = 0; i < buckets.length; i++) {
    const v = (report.showUpByCountry as any)[buckets[i]] || 0;
    setCell(13 + i, 5, buckets[i]);
    setCell(13 + i, 6, v);
    total += v;
  }
  setCell(13 + buckets.length, 5, "Grand Total");
  setCell(13 + buckets.length, 6, total);

  // Sign Up table — F24 "Sign Up", F25 "Country", G25 "Count"
  // Reference has 5 buckets (drops INVALID/NA which are 0). We include all 7 for completeness.
  setCell(23, 5, "Sign Up");
  setCell(24, 5, "Country");
  setCell(24, 6, "Count");
  total = 0;
  for (let i = 0; i < buckets.length; i++) {
    const v = (report.signUpByCountry as any)[buckets[i]] || 0;
    setCell(25 + i, 5, buckets[i]);
    setCell(25 + i, 6, v);
    total += v;
  }
  setCell(25 + buckets.length, 5, "Grand Total");
  setCell(25 + buckets.length, 6, total);

  const reportSheet = XLSX.utils.aoa_to_sheet(rep);
  reportSheet["!cols"] = [
    { wch: 3 }, { wch: 32 }, { wch: 14 }, { wch: 12 }, { wch: 3 },
    { wch: 16 }, { wch: 8 },
  ];
  XLSX.utils.book_append_sheet(wb, reportSheet, "Report");

  // ============ Sheet 2: Opt in ============
  // Columns: Name, Email Address, Phone Number, Country, Show up, Sign up
  const optInData: any[][] = [
    ["Name", "Email Address", "Phone Number", "Country", "Show up", "Sign up"],
    ...report.optIns.map((r) => [
      r.fullName,
      r.email,
      r.fullPhone,
      r.country,
      r.showedUp ? r.email : "",
      r.signedUp ? r.email : "",
    ]),
  ];
  const optInSheet = XLSX.utils.aoa_to_sheet(optInData);
  optInSheet["!cols"] = [
    { wch: 18 }, { wch: 32 }, { wch: 14 }, { wch: 10 }, { wch: 28 }, { wch: 28 },
  ];
  XLSX.utils.book_append_sheet(wb, optInSheet, "Opt in");

  // ============ Sheet 3: Show up Merge ============
  // Columns: Name, Email, Phone Number, Country, Duration (min), Source, Sign up
  const showUpMergeData: any[][] = [
    ["Name", "Email", "Phone Number", "Country", "Duration (min)", "Source", "Sign up"],
    ...report.showUpMerge.map((r) => [
      r.fullName,
      r.email,
      r.fullPhone,
      r.country,
      r.durationMinutes,
      r.source,
      r.signedUpEmail,
    ]),
  ];
  const showUpMergeSheet = XLSX.utils.aoa_to_sheet(showUpMergeData);
  showUpMergeSheet["!cols"] = [
    { wch: 22 }, { wch: 32 }, { wch: 14 }, { wch: 10 }, { wch: 14 }, { wch: 12 }, { wch: 28 },
  ];
  XLSX.utils.book_append_sheet(wb, showUpMergeSheet, "Show up Merge");

  // ============ Sheet 4: Show up REG ============
  // Columns: First Name, Last Name, Email, Phone Number, Country, Showed Up, Sign up
  const showUpRegData: any[][] = [
    ["First Name", "Last Name", "Email", "Phone Number", "Country", "Showed Up", "Sign up"],
    ...report.showUpReg.map((r) => [
      r.firstName,
      r.lastName,
      r.email,
      r.fullPhone,
      r.country,
      r.showedUp ? "Yes" : null,
      r.signedUp ? r.email : null,
    ]),
  ];
  const showUpRegSheet = XLSX.utils.aoa_to_sheet(showUpRegData);
  showUpRegSheet["!cols"] = [
    { wch: 16 }, { wch: 16 }, { wch: 32 }, { wch: 14 }, { wch: 10 }, { wch: 10 }, { wch: 28 },
  ];
  XLSX.utils.book_append_sheet(wb, showUpRegSheet, "Show up REG");

  // ============ Sheet 5: Sign up ============
  // Columns: Name, Email, Phone Number, Country, Sign Up Date, Source, Show up
  const signUpData: any[][] = [
    ["Name", "Email", "Phone Number", "Country", "Sign Up Date", "Source", "Show up"],
    ...report.signUps.map((s) => [
      s.fullName,
      s.email,
      s.fullPhone,
      s.country,
      s.intake
        ? s.intake.charAt(0).toUpperCase() + s.intake.slice(1).toLowerCase()
        : "",
      s.source === "BT"
        ? "Bank Transfer – PayNow"
        : s.source === "PayPal"
        ? "ThriveCart – PayPal"
        : "ThriveCart – Stripe",
      s.showedUp ? s.email : "",
    ]),
  ];
  const signUpSheet = XLSX.utils.aoa_to_sheet(signUpData);
  signUpSheet["!cols"] = [
    { wch: 22 }, { wch: 32 }, { wch: 14 }, { wch: 10 }, { wch: 12 }, { wch: 14 }, { wch: 28 },
  ];
  XLSX.utils.book_append_sheet(wb, signUpSheet, "Sign up");

  // ============ Sheet 6: Keap Working ============
  // Tag rules (NLOA — updated from the old NLOW prefix). The "not in opt-in"
  // tag pair is deliberately unhyphenated (NLOA2,NLOADDMMYY) — NLOA3/NLOA4
  // keep the hyphenated -DDMMYY suffix.
  //   Show-up + in opt-in + NOT signed up         → NLOA3,NLOA3-DDMMYY
  //   Show-up + in opt-in + signed up             → NLOA3,NLOA3-DDMMYY,NLOA4,NLOA4-DDMMYY
  //   Show-up NOT in opt-in + NOT signed up       → NLOA3,NLOA3-DDMMYY,NLOA2,NLOADDMMYY
  //   Show-up NOT in opt-in + signed up           → NLOA3,NLOA3-DDMMYY,NLOA4,NLOA4-DDMMYY,NLOA2,NLOADDMMYY
  //   Sign-up only (no show-up) + in opt-in       → NLOA4,NLOA4-DDMMYY
  //   Sign-up only (no show-up) + NOT in opt-in   → NLOA4,NLOA4-DDMMYY,NLOA2,NLOADDMMYY
  const ddmmyy = formatDDMMYY(session.sessionDate);
  const hasDate = ddmmyy.length === 6;
  const g3 = hasDate ? `NLOA3,NLOA3-${ddmmyy}` : "NLOA3";
  const g4 = hasDate ? `NLOA4,NLOA4-${ddmmyy}` : "NLOA4";
  const g2 = hasDate ? `NLOA2,NLOA${ddmmyy}` : "NLOA2";

  const handledEmails = new Set<string>();
  type WorkingRow = { first: string; email: string; phone: string; tags: string };
  const workings: WorkingRow[] = [];
  const signedUpEmails = new Set(
    report.signUps.map((s) => (s.email || "").toLowerCase()).filter(Boolean)
  );

  // Pass 1: All show-ups (from Merge), in deterministic order.
  // First emit show-ups who signed up + were in opt-in (matches reference),
  // then the remaining show-ups.
  const signedShowups = report.showUpMerge.filter(
    (r) => r.signedUp && r.source === "Keap"
  );
  const nonSignedShowups = report.showUpMerge.filter(
    (r) => !(r.signedUp && r.source === "Keap")
  );

  for (const su of signedShowups) {
    workings.push({
      first: su.fullName,
      email: su.email,
      phone: su.fullPhone,
      tags: `${g3},${g4}`,
    });
    handledEmails.add(su.email.toLowerCase());
  }
  for (const su of nonSignedShowups) {
    const lc = su.email.toLowerCase();
    if (handledEmails.has(lc)) continue;
    const inOptIn = su.source === "Keap";
    const signed = signedUpEmails.has(lc);
    let tags: string;
    if (inOptIn && signed) tags = `${g3},${g4}`;
    else if (inOptIn && !signed) tags = g3;
    else if (!inOptIn && signed) tags = `${g3},${g4},${g2}`;
    else tags = `${g3},${g2}`;
    workings.push({
      first: su.fullName,
      email: su.email,
      phone: su.fullPhone,
      tags,
    });
    handledEmails.add(lc);
  }

  // Pass 2: Sign-ups who did NOT show up.
  for (const s of report.signUps) {
    const lc = (s.email || "").toLowerCase();
    if (!lc || handledEmails.has(lc)) continue;
    const inOptIn = s.inOptIn;
    const tags = inOptIn ? g4 : `${g4},${g2}`;
    workings.push({
      first: s.fullName,
      email: s.email,
      phone: s.fullPhone,
      tags,
    });
    handledEmails.add(lc);
  }

  const keapWorkingData = [
    ["First Name", "Email", "Phone 1", "Tags"],
    ...workings.map((w) => [w.first, w.email, w.phone, w.tags]),
  ];
  const keapWorkingSheet = XLSX.utils.aoa_to_sheet(keapWorkingData);
  keapWorkingSheet["!cols"] = [
    { wch: 18 }, { wch: 32 }, { wch: 14 }, { wch: 50 },
  ];
  XLSX.utils.book_append_sheet(wb, keapWorkingSheet, "Keap Working");

  // ============ Sheet 7: GHL Import ============
  // Same contacts and tags as the Keap Working sheet above, reshaped into
  // GoHighLevel's import template (First Name, Last Name, Phone, Email,
  // Tags, Contact Type). Contact Type: registered/showed up only (tags 2/3)
  // → Lead; bought (tag 4) → Customer. No data source yet for L3 Mentorship
  // (VIP), so that tier isn't assignable from this report.
  const ghlData: any[][] = [
    ["First Name", "Last Name", "Phone", "Email", "Tags", "Contact Type"],
    ...workings.map((w) => {
      const { first, last } = splitName(w.first);
      const contactType = w.tags.includes("NLOA4") ? "Customer" : "Lead";
      return [first, last, w.phone, w.email, w.tags, contactType];
    }),
  ];
  const ghlSheet = XLSX.utils.aoa_to_sheet(ghlData);
  ghlSheet["!cols"] = [
    { wch: 16 }, { wch: 16 }, { wch: 14 }, { wch: 32 }, { wch: 50 }, { wch: 12 },
  ];
  XLSX.utils.book_append_sheet(wb, ghlSheet, "GHL Import");

  // ============ Sheet 8: NLOW4 Old Students ============
  // Everyone matched against the optional Tag 4 List (NLOW4) upload — i.e.
  // contacts who already bought in a past session. They're already pulled
  // out of Opt-In / Show-Up Merge / Sign-Up (report.nlow4OldStudents is
  // computed before that exclusion), so this sheet is their only record.
  const nlow4Data: any[][] = [
    ["Name", "Email", "Phone Number", "Country", "Opt In", "Show Up", "Sign Up"],
    ...(report.nlow4OldStudents ?? []).map((m) => [
      m.fullName,
      m.email,
      m.fullPhone,
      m.country,
      m.optIn ? "Yes" : "",
      m.showUp ? "Yes" : "",
      m.signUp ? "Yes" : "",
    ]),
  ];
  const nlow4Sheet = XLSX.utils.aoa_to_sheet(nlow4Data);
  nlow4Sheet["!cols"] = [
    { wch: 22 }, { wch: 32 }, { wch: 14 }, { wch: 10 }, { wch: 8 }, { wch: 8 }, { wch: 8 },
  ];
  XLSX.utils.book_append_sheet(wb, nlow4Sheet, "NLOW4 Old Students");

  // ============ Sheet 9: Student List ============
  const studentHeader = [
    "Package Sold",
    "Name",
    "Email Address",
    "Mobile",
    "Mobile Country Code",
    "Welcome Msg WATI",
    "Added them into new thrivecart (Credit Card Logged in)",
    "Forex.com Port over",
    "1 mth WATI",
    "3 mth WATI",
    "6 Mths WATI",
    "Coaching Call Booked",
    "Expiration Date",
    "Months to Expire",
    "Telegram Username",
    "Preview Date",
    "Speaker",
    "TM",
    "Affiliate ID",
    "Enrolment Date",
    "Currency",
    "Course Fee w GST",
    "Amount Paid",
    "Payment Gateway (e.g PayPal, Stripe, Bank Transfer)",
  ];
  const studentData: any[][] = [
    studentHeader,
    ...report.studentList.map((s) => [
      s.packageSold,
      s.name,
      s.email,
      s.mobile,
      s.mobileCountryCode,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      s.expirationDate,
      s.monthsToExpire,
      null,
      s.previewDate,
      s.speaker,
      null,
      s.affiliateId,
      s.enrolmentDate,
      s.currency,
      s.courseFeeWGst,
      s.amountPaid,
      s.paymentGateway,
    ]),
  ];
  const studentSheet = XLSX.utils.aoa_to_sheet(studentData);
  studentSheet["!cols"] = studentHeader.map(() => ({ wch: 16 }));
  XLSX.utils.book_append_sheet(wb, studentSheet, "Student List");

  // Filename
  const safeDate = ddmmyy || new Date().toISOString().split("T")[0].replace(/-/g, "");
  const filename = `NLOW-Zoom-Preview-Report-${safeDate}.xlsx`;
  XLSX.writeFile(wb, filename);
}
