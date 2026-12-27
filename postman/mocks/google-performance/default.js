const http = require('node:http')
const logs = { info: (details) => console.info(JSON.stringify(details)), error: () => console.error('Controlled Google mock failed') }
const server = http.createServer((req,res) => {
  const path = new URL(req.url,'http://127.0.0.1').pathname
  logs.info({method:req.method,path})
  const status = path === '/pagespeedonline/v5/runPagespeed' ? 429 : path === '/v1/records:queryRecord' ? 404 : 501
  res.writeHead(status,{'Content-Type':'application/json',...(status===429?{'Retry-After':'60'}:{})})
  res.end(JSON.stringify({error:{code:status,message:'Controlled provider fixture; no live measurement.'}}))
})
server.on('error',logs.error)
server.listen(Number(process.env.PORT), '127.0.0.1', () => logs.info({event:'listening'}))
