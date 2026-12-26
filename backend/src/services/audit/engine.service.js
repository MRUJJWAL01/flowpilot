import { crawlWebsite } from './crawler.service.js'
import { buildAuditReport } from './report.service.js'
import { logs } from '../../config/logger.js'

export async function executeWebsiteAudit(url, options) {
  const crawl = await crawlWebsite(url, options)
  const report = buildAuditReport(crawl)
  logs.info({ pages: report.report.totalPages, score: report.overallScore }, 'Website audit report generated')
  return report
}
