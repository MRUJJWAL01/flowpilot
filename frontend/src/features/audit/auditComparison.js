const finite=Number.isFinite
const timestamp=report=>Date.parse(report.report?.auditDate || report.completedAt || report.createdAt)
const before=(reports,current,test)=>reports.filter(report=>timestamp(report)<timestamp(current)).findLast(test)
const delta=(latest,previous)=>finite(latest)&&finite(previous)?Math.round((latest-previous)*1000)/1000:null
const requested=report=>report.performance?.requestedUrl || report.report?.websiteUrl
const sameUrl=(left,right)=>Boolean(requested(left))&&requested(left)===requested(right)
export function auditComparison(values) {
  const reports=values.filter(report=>report?.status==='COMPLETED'&&finite(timestamp(report))).slice().sort((a,b)=>timestamp(a)-timestamp(b))
  const latest=reports.at(-1)
  if(!latest)return {reports:[],health:[],rows:[]}
  const version=latest.report?.scoringVersion
  const sameHealth=report=>Boolean(version)&&report.report?.scoringVersion===version&&Boolean(latest.report?.websiteUrl)&&report.report?.websiteUrl===latest.report.websiteUrl
  const health=version?reports.filter(report=>sameHealth(report)&&finite(report.overallScore)):[]
  const previous=before(reports,latest,report=>sameHealth(report)&&finite(report.overallScore))
  const rows=[{label:'FlowPilot health',unit:'points',current:latest.overallScore,previous:previous?.overallScore,
    currentAt:timestamp(latest),previousAt:previous?timestamp(previous):null,delta:delta(latest.overallScore,previous?.overallScore),higherBetter:true}]
  for(const strategy of ['mobile','desktop']) {
    const device=latest.performance?.[strategy] || {}
    const priorDevice=before(reports,latest,report=>sameUrl(report,latest)&&finite(report.performance?.[strategy]?.scores?.performance))
    const label=strategy==='mobile'?'Mobile':'Desktop'
    if(finite(device.scores?.performance)||priorDevice) {
      const prior=!device.lighthouseVersion?priorDevice:before(reports,latest,report=>sameUrl(report,latest)&&Boolean(device.lighthouseVersion)&&
        report.performance?.[strategy]?.lighthouseVersion===device.lighthouseVersion&&finite(report.performance[strategy].scores?.performance))
      const older=prior?.performance[strategy]
      rows.push({label:label+' Lighthouse performance',unit:'points',current:device.scores?.performance,previous:older?.scores.performance,
        currentAt:device.measuredAt || device.fetchedAt,previousAt:older?.measuredAt || older?.fetchedAt,
        delta:device.lighthouseVersion?delta(device.scores?.performance,older?.scores.performance):null,higherBetter:true,
        reused:Boolean(older&&(device.measuredAt || device.fetchedAt)===(older.measuredAt || older.fetchedAt))})
    }
    const dimensions=new Map()
    for(const report of reports.filter(report=>sameUrl(report,latest)))for(const record of report.performance?.[strategy]?.fieldData || [])for(const metric of record.metrics || []) {
      dimensions.set([record.source,record.scope,record.url,metric.name,metric.unit,metric.percentile].join('|'),{record,metric})
    }
    for(const {record:dimension,metric:kind} of dimensions.values()) {
      const match=report=>sameUrl(report,latest)?report.performance?.[strategy]?.fieldData?.find(item=>item.source===dimension.source&&item.scope===dimension.scope&&item.url===dimension.url&&
        item.metrics.some(value=>value.name===kind.name&&value.unit===kind.unit&&value.percentile===kind.percentile)):undefined
      const record=match(latest)
      const metric=record?.metrics.find(value=>value.name===kind.name)
      const source=dimension.source==='CRUX_API'?'CrUX API':'CrUX via PageSpeed'
      const prior=before(reports,latest,report=>Boolean(match(report)))
      const older=prior?match(prior):null
      const olderMetric=older?.metrics.find(value=>value.name===kind.name)
      rows.push({id:[strategy,dimension.source,dimension.scope,dimension.url,kind.name,kind.unit,kind.percentile].join('|'),label:label+' '+dimension.scope.toLowerCase()+' '+kind.name+' p'+kind.percentile+' ('+source+')',unit:kind.unit,current:metric?.value,
        previous:olderMetric?.value,currentAt:record?.fetchedAt,previousAt:older?.fetchedAt,delta:delta(metric?.value,olderMetric?.value),higherBetter:false,
        window:record?.collectionStart&&record?.collectionEnd?[record.collectionStart,record.collectionEnd]:null,
        previousWindow:older?.collectionStart&&older?.collectionEnd?[older.collectionStart,older.collectionEnd]:null,
        reused:Boolean(record&&older&&record.fetchedAt===older.fetchedAt)})
    }
  }
  return {reports,health,rows}
}
