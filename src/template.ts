export const DEFAULT_TEMPLATE = "YYYY/YYYY-MM/{{Title}}";

export interface TemplateInput {
  template: string;
  title: string;
  now?: Date;
}

export function buildDocPath({ template, title, now = new Date() }: TemplateInput): string {
  const cleanTemplate = template.trim();
  const cleanTitle = title.trim();

  if (!cleanTemplate) {
    throw new Error("templateRequired");
  }

  if (!cleanTitle) {
    throw new Error("titleRequired");
  }

  if (/[\\/]/.test(cleanTitle)) {
    throw new Error("titleCannotContainPathSeparator");
  }

  if (!cleanTemplate.includes("{{Title}}")) {
    throw new Error("templateNeedsTitle");
  }

  const yyyy = String(now.getFullYear());
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  const isoWeek = getIsoWeekInfo(now);

  const rendered = renderTemplate(cleanTemplate, [
    ["GGGG-[W]WW", `${isoWeek.year}-W${isoWeek.weekPadded}`],
    ["GGGG-WW", `${isoWeek.year}-${isoWeek.weekPadded}`],
    ["YYYY-WW", `${yyyy}-${isoWeek.weekPadded}`],
    ["YYYY-MM", `${yyyy}-${mm}`],
    ["{{WeekStart}}", isoWeek.weekStart],
    ["{{WeekEnd}}", isoWeek.weekEnd],
    ["{{Title}}", cleanTitle],
    ["GGGG", isoWeek.year],
    ["YYYY", yyyy],
    ["WW", isoWeek.weekPadded],
    ["W", String(isoWeek.week)],
    ["MM", mm],
    ["DD", dd],
  ]);

  return normalizeDocPath(rendered);
}

export function normalizeDocPath(path: string): string {
  const normalized = path
    .replace(/\\/g, "/")
    .replace(/\/+/g, "/")
    .replace(/\/$/g, "")
    .trim();

  return normalized.startsWith("/") ? normalized : `/${normalized}`;
}

function renderTemplate(template: string, replacements: Array<[string, string]>) {
  let rendered = template;
  const placeholders = replacements.map((_, index) => `\u0000${index}\u0000`);

  replacements.forEach(([token], index) => {
    rendered = rendered.replaceAll(token, placeholders[index]);
  });

  replacements.forEach(([, value], index) => {
    rendered = rendered.replaceAll(placeholders[index], value);
  });

  return rendered;
}

export function getIsoWeekInfo(date: Date) {
  const utcDate = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const current = new Date(utcDate);
  const day = current.getUTCDay() || 7;

  const monday = new Date(current);
  monday.setUTCDate(current.getUTCDate() - day + 1);

  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);

  const thursday = new Date(current);
  thursday.setUTCDate(current.getUTCDate() + 4 - day);

  const yearStart = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((thursday.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);

  return {
    year: String(thursday.getUTCFullYear()),
    week,
    weekPadded: String(week).padStart(2, "0"),
    weekStart: formatDate(monday),
    weekEnd: formatDate(sunday),
  };
}

function formatDate(date: Date) {
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(date.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}
