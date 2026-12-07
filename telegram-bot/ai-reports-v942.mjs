import { ScreenScan, QUOTAS, TRACKS } from '../ai-screen-v942-model.mjs';

const SITE = 'https://isu9922004a.github.io/VIP-6-SEARCH-Delay/';
export const aiPage = SITE + 'ai-screen-v942.html';
const marketPage = SITE + 'market-outlook.html';
export const marketReportButtons = [
  {text:'大盤波浪圖',url:marketPage+'#waveMarketCleanButton'},
  {text:'20 日未來 K 棒圖',url:marketPage+'#futureMarketCleanButton'},
];
export const marketReportsText = 'V9.42｜大盤圖片報告\n可從下方按鈕開啟網站產圖，也可選下載浮水印版。\n20 日未來 K 棒是模型情境，不是實際走勢。';
const number = n => Number(n).toLocaleString('zh-TW',{maximumFractionDigits:2});

export async function aiScreenText(read, expectedDate) {
  const [calendar, data] = await Promise.all([
    read('data/market/research-calendar.json'),
    read('data/ai-screen/latest.json'),
  ]);
  if(calendar?.schema!=='TW_RESEARCH_SESSIONS_V1'||calendar.verified!==true||
     !expectedDate||calendar.sourceSnapshotDate!==expectedDate||calendar.dates?.at(-1)!==expectedDate||
     !/^[a-f0-9]{64}$/.test(calendar.sourceSnapshotHash||'')||
     data?.date!==expectedDate||data.snapshotHash!==calendar.sourceSnapshotHash) return null;
  const scan=new ScreenScan(data);
  while(!scan.next()) {}
  const result=scan.result();
  const missing=result.reasons.trade+result.reasons.ohlcv+result.reasons.chips;
  const lines=[
    '🤖 AI 篩選｜'+result.date+' 盤後｜'+QUOTAS[result.signal].name,
    '全市場 → 通過均額 → 完成核對 → 入選',
    result.funnel.map(number).join(' → '),
    '蓄勢 '+result.counts.base+' 檔｜強勢初動 '+result.counts.early+' 檔',
  ];
  if(missing)lines.push('資料未齊 '+number(missing)+' 檔，未納入排行。');
  for(const row of result.candidates){
    const name=row.name.replace(/[\p{Cc}\p{Cf}]/gu,'').trim().slice(0,36);
    lines.push(row.rank+'. '+row.code+' '+name+'｜'+TRACKS[row.track]+'｜'+row.score+' 分｜'+number(row.close)+' 元',
      SITE+'?stock='+row.code);
  }
  if(result.signal==='unknown')lines.push('大盤燈號尚未核驗，候選名單暫不發布。');
  else if(!result.candidates.length)lines.push('本次無符合條件的觀察標的。');
  lines.push('研究觀察名單，非買賣建議。');
  return lines.join('\n');
}
export const aiNotReady = 'AI 篩選：最新完成交易日資料尚未核驗，不使用舊榜單。';
