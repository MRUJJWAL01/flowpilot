import { ApiResponse } from '../utils/ApiResponse.js'
import * as websites from '../services/websites/website.service.js'
export async function list(req, res) {
  const { meta, ...data } = await websites.listWebsites(req.auth.userId, req.validated.query)
  res.json(new ApiResponse(data, 'Websites retrieved', meta))
}
export async function create(req, res) { res.status(202).json(new ApiResponse(await websites.createWebsite(req.auth.userId, req.validated.body, req.websiteKey), 'Website accepted')) }
export async function details(req, res) { res.json(new ApiResponse(await websites.getWebsite(req.auth.userId, req.validated.params.websiteId), 'Website retrieved')) }
export async function update(req, res) { res.json(new ApiResponse(await websites.updateWebsite(req.auth.userId, req.validated.params.websiteId, req.validated.body), 'Website updated')) }
export async function status(req, res) { res.json(new ApiResponse(await websites.changeWebsiteStatus(req.auth.userId, req.validated.params.websiteId, req.validated.body.status), 'Monitoring updated')) }
export async function archive(req, res) { res.json(new ApiResponse(await websites.changeWebsiteStatus(req.auth.userId, req.validated.params.websiteId, 'DELETED'), 'Website archived')) }
