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

export const sectorXpertService = {
  async getRefreshStatus(): Promise<SectorRefreshStatus> {
    const { data } = await client.get<SectorRefreshStatus>("/api/v2/sector-xpert/refresh-status");
    return data;
  },

  async startRefresh(): Promise<void> {
    await client.post("/api/v2/sector-xpert/refresh");
  },

  async getSeries(sector: string): Promise<SeriesPoint[]> {
    const { data } = await client.get<{ points: SeriesPoint[] }>("/api/v2/sector-xpert/series", {
      params: { sector },
    });
    return data.points;
  },

  async getOverview(): Promise<SectorOverview> {
    const { data } = await client.get<SectorOverview>("/api/v2/sector-xpert/overview");
    return data;
  },
};
