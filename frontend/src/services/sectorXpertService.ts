import axios from "axios";
import { env } from "@/config/env";
import { authHeader } from "@/lib/api/authToken";

const client = axios.create({ baseURL: env.fastapiUrl, timeout: 30_000 });

// FastAPI denies by default, so every request carries the session token.
client.interceptors.request.use(async (config) => {
  Object.assign(config.headers, await authHeader());
  return config;
});

export type McapBucket = "Large" | "Mid" | "Small" | "Micro" | "Unknown";

export interface SectorStock {
  name: string;
  symbol: string;
  sector: string;
  mcap_bucket: McapBucket;
  mcap_cr: number | null;
  /** Trailing returns as fractions (0.05 = +5%), keyed "1M", "3M", "1Y"… */
  returns: Record<string, number | null>;
}

export interface SectorOverview {
  data_as_of: string | null;
  periods: string[];
  stocks: SectorStock[];
}

export interface SeriesPoint {
  /** ISO date (YYYY-MM-DD) */
  d: string;
  /** Cap-weighted sector index level */
  v: number;
}

export interface SectorRefreshStatus {
  status: "idle" | "running" | "done" | "failed";
  step?: string | null;
  started_at?: string;
  finished_at?: string;
  error?: string | null;
  result?: {
    data_as_of: string;
    previous_as_of: string | null;
    sectors: number;
    stocks_with_returns: number;
    series_from: string;
    seconds: number;
  };
}

// ── Static dataset ───────────────────────────────────────────────────────────
// The Sector Xpert data is published as plain files under /public/sector-xpert
// (served by Vercel). The page reads them directly, so it never depends on the
// FastAPI backend. "Refresh sector data" (admin, local) rewrites these files.

const DATA_BASE = "/sector-xpert";
const TRAILING = /^(\d+)[MY] Return$/;

/** Minimal RFC 4180 CSV reader: quoted fields, escaped quotes, CRLF. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field !== "" || row.length) {
    row.push(field);
    if (row.length > 1 || row[0] !== "") rows.push(row);
  }
  return rows;
}

function toNum(v: string | undefined): number | null {
  if (v === undefined || v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** "Automobile & Auto Components" -> "Automobile_Auto_Components" (matches the refresh job). */
function slug(name: string): string {
  return name.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

async function fetchText(path: string): Promise<string> {
  // "no-cache" = revalidate every time, so a fresh push shows up without a hard reload.
  const res = await fetch(`${DATA_BASE}/${path}`, { cache: "no-cache" });
  if (!res.ok) throw new Error(`Sector data not available (${path}: ${res.status})`);
  return res.text();
}

export const sectorXpertService = {
  async getRefreshStatus(): Promise<SectorRefreshStatus> {
    const { data } = await client.get<SectorRefreshStatus>("/api/v2/sector-xpert/refresh-status");
    return data;
  },

  async startRefresh(): Promise<void> {
    await client.post("/api/v2/sector-xpert/refresh");
  },

  async getSeries(sector: string): Promise<SeriesPoint[]> {
    const rows = parseCsv(await fetchText(`sector_series/${slug(sector)}.csv`));
    const head = rows[0] ?? [];
    const di = head.indexOf("date");
    const li = head.indexOf("level");
    if (di < 0 || li < 0) throw new Error("Unexpected sector series format");
    const points: SeriesPoint[] = [];
    for (const r of rows.slice(1)) {
      const v = toNum(r[li]);
      if (r[di] && v !== null) points.push({ d: r[di], v: Math.round(v * 1e4) / 1e4 });
    }
    return points;
  },

  async getOverview(): Promise<SectorOverview> {
    const [csv, manifestText] = await Promise.all([
      fetchText("master.csv"),
      fetchText("data_manifest.json").catch(() => ""),
    ]);
    const rows = parseCsv(csv);
    const head = rows[0] ?? [];
    const col = (name: string) => head.indexOf(name);
    const iName = col("Stock Name");
    const iSym = col("NSE Symbol");
    const iSector = col("Sector");
    const iBucket = col("Market Cap");
    const iCap = col("Market Cap (INR Cr)");
    const iDate = col("Data Date");
    if (iName < 0 || iSym < 0 || iSector < 0) throw new Error("Unexpected sector data format");

    // "1M Return" -> "1M"; keeps the order they appear in the file.
    const returnCols = head
      .map((h, i) => ({ h, i }))
      .filter(({ h }) => TRAILING.test(h))
      .map(({ h, i }) => ({ key: h.replace(" Return", ""), i }));

    let dataAsOf: string | null = null;
    const stocks: SectorStock[] = rows.slice(1).map((r) => {
      const d = iDate >= 0 ? r[iDate] : "";
      if (d && (dataAsOf === null || d > dataAsOf)) dataAsOf = d;
      const returns: Record<string, number | null> = {};
      for (const { key, i } of returnCols) returns[key] = toNum(r[i]);
      return {
        name: r[iName],
        symbol: r[iSym],
        sector: r[iSector],
        mcap_bucket: ((iBucket >= 0 && r[iBucket]) || "Unknown") as McapBucket,
        mcap_cr: iCap >= 0 ? toNum(r[iCap]) : null,
        returns,
      };
    });

    if (manifestText) {
      try {
        dataAsOf = JSON.parse(manifestText).data_as_of ?? dataAsOf;
      } catch {
        /* keep the date taken from master.csv */
      }
    }
    return { data_as_of: dataAsOf, periods: returnCols.map((c) => c.key), stocks };
  },
};
