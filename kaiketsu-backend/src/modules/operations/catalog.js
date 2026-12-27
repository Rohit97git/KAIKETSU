// Public field descriptors drive the Angular editor and the API validator.
const field = (key, label, type = "text", required = false, options = []) => ({ key, label, type, required, options });
const choice = (key, label, ...options) => field(key, label, "choice", true, options);
const date = (key, label) => field(key, label, "date", true);
const money = (key, label) => field(key, label, "money", true);
const number = (key, label) => field(key, label, "number", true);
const contact = [field("email", "Contact email", "email", true), field("phone", "Phone")];
const priority = choice("priority", "Priority", "Normal", "High", "Urgent", "Low");
const period = [date("start", "Start date"), date("end", "End date")];
const severity = choice("severity", "Severity", "Minor", "Major", "Critical", "Blocker");
const approval = ["Draft", "In review", "Approved", "Rejected"];
const lifecycle = ["Planned", "Active", "Completed"];
const entries = [];
function add(area, key, label, code, states, fields = [], links = [], access = "restricted") {
  entries.push({ area, key, label, code, states, fields, links, access, approval: states === approval });
}
const hr = "People";
add(
  hr,
  "designations",
  "Designations",
  "DES",
  ["Active", "Retired"],
  [field("grade", "Grade"), field("track", "Career track")],
);
add(
  hr,
  "employees",
  "Employee profiles",
  "PRO",
  ["Probation", "Confirmed", "Notice", "Exited"],
  [
    date("joined", "Joining date"),
    choice("contract", "Employment type", "Permanent", "Contract", "Intern", "Part time"),
    field("skills", "Skills"),
    field("location", "Location"),
    field("qualification", "Qualification"),
    field("emergency", "Emergency contact"),
  ],
  ["designations"],
);
add(
  hr,
  "changes",
  "Employee changes",
  "CHG",
  approval,
  [
    choice("change", "Change", "Promotion", "Transfer", "Probation review", "Resignation"),
    date("effective", "Effective date"),
  ],
  ["employees"],
);
add(
  hr,
  "onboarding",
  "Onboarding & exits",
  "ONB",
  ["Planned", "In progress", "Cleared"],
  [choice("process", "Process", "Onboarding", "Offboarding"), date("due", "Target date")],
  ["employees", "candidates"],
);
add(
  hr,
  "shifts",
  "Shift plans",
  "SFT",
  lifecycle,
  [
    ...period,
    field("opens", "Start time", "time", true),
    field("closes", "End time", "time", true),
    number("break", "Break (minutes)"),
  ],
  ["employees"],
);
add(
  hr,
  "policies",
  "Leave policies",
  "POL",
  ["Draft", "Active", "Retired"],
  [
    field("category", "Leave type", "text", true),
    number("allowance", "Annual days"),
    number("carry", "Carry-forward ceiling"),
    date("effective", "Effective date"),
  ],
);
add(
  hr,
  "adjustments",
  "Attendance requests",
  "ATT",
  approval,
  [
    choice("reason", "Request", "Correction", "Overtime", "Remote work", "Compensatory leave"),
    date("day", "Work date"),
    number("hours", "Hours"),
  ],
  [],
  "personal",
);
add(
  hr,
  "reviews",
  "Performance reviews",
  "REV",
  ["Scheduled", "In review", "Completed"],
  [...period, field("goals", "Goals"), choice("rating", "Rating", "Unrated", "1", "2", "3", "4", "5")],
  ["employees"],
);
add(
  hr,
  "jobs",
  "Job openings",
  "JOB",
  ["Draft", "Open", "Filled", "Closed"],
  [field("location", "Location"), number("positions", "Open positions")],
  ["designations"],
);
add(
  hr,
  "candidates",
  "Recruitment",
  "CAN",
  ["Applied", "Screening", "Interview", "Offered", "Hired", "Rejected"],
  [...contact, field("interview", "Interview date", "date"), field("skills", "Skills")],
  ["jobs"],
);
const delivery = "Delivery";
add(
  delivery,
  "projects",
  "Projects",
  "PRJ",
  ["Planning", "Active", "On hold", "Delivered", "Closed"],
  [...period, priority, field("reference", "Client reference")],
  ["clients"],
  "shared",
);
add(
  delivery,
  "milestones",
  "Milestones",
  "MIL",
  ["Planned", "In progress", "Delivered"],
  [date("due", "Target date")],
  ["projects"],
  "shared",
);
add(
  delivery,
  "sprints",
  "Sprints",
  "SPR",
  lifecycle,
  [...period, number("capacity", "Capacity in points")],
  ["projects"],
  "shared",
);
add(
  delivery,
  "stories",
  "Backlog",
  "STY",
  ["Backlog", "Ready", "In progress", "Review", "Done"],
  [
    priority,
    choice("type", "Type", "Story", "Epic", "Task", "Subtask"),
    number("points", "Story points"),
    field("acceptance", "Acceptance criteria"),
  ],
  ["sprints", "projects", "milestones"],
  "shared",
);
add(
  delivery,
  "bugs",
  "Bug tracker",
  "BUG",
  [
    "New",
    "Assigned",
    "In progress",
    "Resolved",
    "Ready for testing",
    "Retesting",
    "Verified",
    "Closed",
    "Reopened",
    "Deferred",
    "Rejected",
    "Duplicate",
  ],
  [
    severity,
    priority,
    field("environment", "Environment"),
    field("steps", "Steps to reproduce", "long", true),
    field("expected", "Expected result", "long", true),
    field("actual", "Actual result", "long", true),
    field("resolution", "Resolution", "long"),
  ],
  ["projects", "sprints", "stories"],
  "shared",
);
add(
  delivery,
  "timesheets",
  "Timesheets",
  "TIM",
  approval,
  [date("day", "Work date"), number("hours", "Hours"), choice("billable", "Billable", "Yes", "No")],
  ["projects", "stories"],
  "personal",
);
add(
  delivery,
  "risks",
  "Project risks",
  "RSK",
  ["Open", "Mitigating", "Resolved"],
  [severity, field("mitigation", "Mitigation plan", "long")],
  ["projects"],
  "shared",
);
const sales = "Sales";
add(
  sales,
  "leads",
  "Sales pipeline",
  "LED",
  ["New", "Qualified", "Proposal", "Negotiation", "Won", "Lost"],
  [...contact, money("amount", "Potential value"), date("followUp", "Next follow-up")],
);
add(
  sales,
  "clients",
  "Clients",
  "CLI",
  ["Prospect", "Active", "Inactive"],
  [...contact, field("contact", "Contact name"), field("address", "Address")],
  ["leads"],
);
add(
  sales,
  "meetings",
  "Meetings & follow-ups",
  "MTG",
  ["Scheduled", "Completed", "Cancelled"],
  [date("day", "Meeting date"), field("time", "Time", "time", true), field("outcome", "Outcome", "long")],
  ["clients", "leads"],
);
add(
  sales,
  "quotes",
  "Quotations",
  "QTE",
  approval,
  [money("amount", "Quoted amount"), date("expires", "Valid until")],
  ["clients", "leads"],
);
add(
  sales,
  "contracts",
  "Contracts",
  "CON",
  ["Draft", "Signed", "Expired", "Terminated"],
  [...period, money("amount", "Contract value")],
  ["clients"],
);
const finance = "Finance";
add(
  finance,
  "invoices",
  "Invoices",
  "INV",
  ["Draft", "Issued", "Paid", "Voided"],
  [
    money("amount", "Subtotal"),
    money("tax", "Tax amount"),
    date("due", "Due date"),
    field("reference", "Client reference", "text", true),
  ],
  ["clients", "contracts"],
);
add(
  finance,
  "expenses",
  "Expense claims",
  "EXP",
  approval,
  [
    money("amount", "Amount"),
    choice("category", "Category", "Travel", "Equipment", "Food", "Other"),
    date("day", "Expense date"),
  ],
  [],
  "personal",
);
add(finance, "vendors", "Vendors", "VEN", ["Active", "Inactive"], contact);
add(
  finance,
  "orders",
  "Purchase orders",
  "PO",
  approval,
  [money("amount", "Order amount"), date("due", "Delivery date")],
  ["vendors"],
);
add(finance, "budgets", "Budgets", "BGT", approval, [...period, money("amount", "Budget limit")], ["projects"]);
add(
  finance,
  "payments",
  "Payments",
  "PAY",
  ["Recorded", "Reconciled", "Voided"],
  [
    money("amount", "Amount"),
    date("day", "Payment date"),
    choice("flow", "Direction", "Incoming", "Outgoing"),
    field("reference", "Transaction reference", "text", true),
  ],
  ["invoices", "orders", "expenses"],
);
add(finance, "salaries", "Salary structures", "SAL", approval, [
  money("base", "Base pay"),
  money("allowance", "Allowances"),
  money("deduction", "Deductions"),
  date("effective", "Effective date"),
]);
add(
  finance,
  "payroll",
  "Payroll statements",
  "PSL",
  approval,
  [
    ...period,
    money("base", "Base pay"),
    money("allowance", "Allowances and bonus"),
    money("deduction", "Total deductions"),
  ],
  ["salaries"],
);
const service = "Service";
add(
  service,
  "assets",
  "Assets & licenses",
  "AST",
  ["Available", "Assigned", "Repair", "Returned", "Retired"],
  [
    choice("category", "Category", "Laptop", "Phone", "Software", "Equipment"),
    field("serial", "Serial or license reference", "text", true),
    field("expiry", "Warranty or renewal", "date"),
  ],
);
add(
  service,
  "tickets",
  "Help desk",
  "TKT",
  ["Open", "Assigned", "In progress", "Resolved", "Closed", "Reopened"],
  [priority, choice("category", "Category", "Access", "Hardware", "Software", "Other")],
  [],
  "personal",
);
add(
  service,
  "articles",
  "Knowledge base",
  "KB",
  ["Draft", "Published", "Archived"],
  [field("body", "Article", "long", true), field("tags", "Tags")],
  [],
  "published",
);
add(
  service,
  "documents",
  "Documents",
  "DOC",
  ["Draft", "Published", "Archived"],
  [field("category", "Category"), field("expiry", "Review date", "date")],
  [],
  "published",
);
add(
  service,
  "announcements",
  "Announcements",
  "NEWS",
  ["Draft", "Published", "Archived"],
  [field("body", "Announcement", "long", true)],
  [],
  "published",
);

export const catalog = new Map(entries.map((e) => [e.key, e]));
export const areas = [...new Set(entries.map((e) => e.area))];
export const reviewRoles = ["ADMIN", "HR", "FINANCE", "MANAGER"];
export const defaultRoute = {
  People: ["HR"],
  Finance: ["FINANCE"],
  Delivery: ["MANAGER"],
  Sales: ["MANAGER"],
  Service: ["ADMIN"],
};
export const transitions = {
  bugs: {
    New: ["Assigned", "Duplicate", "Rejected", "Deferred"],
    Assigned: ["In progress", "Deferred"],
    "In progress": ["Resolved", "Deferred"],
    Resolved: ["Ready for testing", "Reopened"],
    "Ready for testing": ["Retesting"],
    Retesting: ["Verified", "Reopened"],
    Verified: ["Closed", "Reopened"],
    Closed: ["Reopened"],
    Reopened: ["Assigned", "In progress"],
    Deferred: ["Assigned"],
    Duplicate: ["Reopened"],
    Rejected: ["Reopened"],
  },
  invoices: { Draft: ["Issued", "Voided"], Issued: ["Paid", "Voided"], Paid: [], Voided: [] },
  leads: {
    New: ["Qualified", "Lost"],
    Qualified: ["Proposal", "Lost"],
    Proposal: ["Negotiation", "Won", "Lost"],
    Negotiation: ["Won", "Lost"],
    Won: [],
    Lost: ["New"],
  },
  assets: {
    Available: ["Assigned", "Repair", "Retired"],
    Assigned: ["Returned", "Repair"],
    Returned: ["Available", "Repair", "Retired"],
    Repair: ["Available", "Retired"],
    Retired: [],
  },
  candidates: {
    Applied: ["Screening", "Rejected"],
    Screening: ["Interview", "Rejected"],
    Interview: ["Offered", "Rejected"],
    Offered: ["Hired", "Rejected"],
    Hired: [],
    Rejected: ["Applied"],
  },
};
