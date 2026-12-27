import { z } from "zod";
import { performanceSchema } from "./performance.schema.js";
import { apiClient, ApiClientError } from "../../api/apiClient.js";
import { logs } from "../../utils/logs.js";

const score = z.number().min(0).max(100);
const categories = z.object({
  seo: score,
  performance: score,
  accessibility: score,
  bestPractices: score,
});
const summary = z.object({
  id: z.string(),
  websiteId: z.string(),
  status: z.enum(["QUEUED", "RUNNING", "COMPLETED", "FAILED"]),
  trigger: z.enum(["MANUAL", "SCHEDULED"]),
  startedAt: z.iso.datetime().nullable(),
  completedAt: z.iso.datetime().nullable(),
  durationMs: z.number().nonnegative().nullable(),
  overallScore: score.nullable(),
  categoryScores: categories.nullable(),
  createdAt: z.iso.datetime().nullable().optional(),
  attemptCount: z.number().int().nonnegative().optional(),
  nextRetryAt: z.iso.datetime().nullable().optional(),
  errorMessage: z.string().nullable(),
  failureCode: z.string().nullable(),
  retryable: z.boolean(),
});
const issue = z.object({
  code: z.string(),
  category: z.enum(["SEO", "PERFORMANCE", "ACCESSIBILITY", "BEST_PRACTICES"]),
  severity: z.enum(["HIGH", "MEDIUM", "LOW"]),
  title: z.string(),
  description: z.string(),
  affectedPage: z.string(),
  evidence: z.string().optional(),
  recommendation: z.string(),
});
const metrics = z.object({
  httpStatus: z.number().optional(),
  https: z.boolean().optional(),
  responseTimeMs: z.number().optional(),
  htmlBytes: z.number().optional(),
  downloadedBytes: z.number().optional(),
  redirectCount: z.number().optional(),
  scriptCount: z.number().optional(),
  stylesheetCount: z.number().optional(),
  imageCount: z.number().optional(),
  compression: z.string().optional(),
});
const report = summary.extend({
  performance: performanceSchema.nullable().optional(),
  report: z
    .object({
      websiteUrl: z.string(),
      auditDate: z.iso.datetime(),
      totalPages: z.number().int(),
      successfulPages: z.number().int(),
      failedPages: z.number().int(),
      limitations: z.array(z.string()),
      scoringVersion: z.string(),
    })
    .nullable(),
  crawledPages: z.array(
    z.object({
      url: z.string(),
      success: z.boolean(),
      metrics: metrics.optional(),
      errorMessage: z.string().optional(),
      failureCode: z.string().optional(),
    }),
  ),
  issues: z.array(issue),
});
function parse(response, schema) {
  const result = schema.safeParse(response.data);
  if (response.data?.success !== true || !result.success) {
    logs.error("Unexpected audit response", { status: response.status });
    throw new ApiClientError("Unable to load this audit. Please try again.", {
      code: "INVALID_RESPONSE",
      status: response.status,
    });
  }
  return result.data;
}
const auditResponse = z.object({
  success: z.literal(true),
  data: z.object({ audit: report.nullable() }),
});
export const auditApi = {
  run: async (websiteId, key) => {
    const result = parse(
      await apiClient.post(
        "/websites/" + websiteId + "/audits/run",
        {},
        {
          headers: { "Idempotency-Key": key },
          authRetrySafe: true,
        },
      ),
      z.object({
        success: z.literal(true),
        data: z.object({ auditId: z.string(), status: z.literal("QUEUED") }),
      }),
    );
    logs.info("Audit queue receipt received");
    return result.data;
  },
  latest: async (websiteId, signal) =>
    parse(
      await apiClient.get("/websites/" + websiteId + "/audits/latest", {
        signal,
      }),
      auditResponse,
    ).data.audit,
  details: async (websiteId, auditId, signal) =>
    parse(
      await apiClient.get("/websites/" + websiteId + "/audits/" + auditId, {
        signal,
      }),
      auditResponse,
    ).data.audit,
  history: async (websiteId, page, signal) => {
    const result = parse(
      await apiClient.get("/websites/" + websiteId + "/audits", {
        params: { page, limit: 20 },
        signal,
      }),
      z.object({
        success: z.literal(true),
        data: z.object({ audits: z.array(summary) }),
        meta: z.object({
          page: z.number().int(),
          limit: z.number().int(),
          total: z.number().int(),
          totalPages: z.number().int(),
        }),
      }),
    );
    return { audits: result.data.audits, meta: result.meta };
  },
};
