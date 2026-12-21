// Display-only beginner explanations. No scoring or data changes.
import {escapeHtml} from './transport-v930.mjs';
export const snrHelp='\n\n📘 SNR／TNR 新手說明（最近 14 個交易日）\n・SNR：看 K 線走得順不順。0.70 以上較順；0.40～未達 0.70 有推進但仍有震盪；低於 0.40 來回震盪較多。\n・TNR：看收盤價是否朝同一方向前進，越接近 1 越一致。\n・兩者介於 0～1。下跌也可能很順，數值高不代表買進訊號或勝率。\n・歷史除權息尚未核對時，只列未還原價格試算，不判斷趨勢品質。';
const stockNote='※ SNR：看 K 線走得順不順。\n※ TNR：看收盤價方向是否一致。\n※ 越接近 1 越順暢，上漲、下跌皆可能，不是買進訊號。';
export function addSNRFooter955(reply){
 if(typeof reply!=='string'||!reply.includes('SNR ')||reply.includes('※ SNR：看 K 線'))return reply;
 const anchor=/^📝 備註：[^\n]*$/m;
 for(const note of [stockNote,'※ SNR／TNR 看走勢是否順暢、方向是否一致；高分亦可能向下，非買點。詳見 /help。','※ SNR／TNR 說明請見 /help。']){
  const out=anchor.test(reply)?reply.replace(anchor,line=>line+'\n'+note):reply+'\n'+note;
  if(escapeHtml(out).length<4096)return out;
 }
 return reply;
}
