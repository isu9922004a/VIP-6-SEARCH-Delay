// Use the official market snapshot's industry name or code. Only presentation changes.
const industryNames = Object.freeze({
 '01':'水泥工業','02':'食品工業','03':'塑膠工業','04':'紡織纖維','05':'電機機械',
 '06':'電器電纜','08':'玻璃陶瓷','09':'造紙工業','10':'鋼鐵工業','11':'橡膠工業',
 '12':'汽車工業','14':'建材營造','15':'航運業','16':'觀光餐旅','17':'金融保險',
 '18':'貿易百貨','20':'其他','21':'化學工業','22':'生技醫療','23':'油電燃氣',
 '24':'半導體業','25':'電腦及週邊設備業','26':'光電業','27':'通信網路業','28':'電子零組件業',
 '29':'電子通路業','30':'資訊服務業','31':'其他電子業','32':'文化創意業','33':'農業科技業',
 '34':'電子商務','35':'綠能環保','36':'數位雲端','37':'運動休閒','38':'居家生活'
});
const industryCodes = new Map(Object.entries(industryNames).map(([code,name])=>[name,code]));
const electronics = new Map([
 ['24','半導體'],['25','電腦及週邊設備'],['26','光電'],['27','通信網路'],
 ['28','零組件'],['29','通路'],['30','資訊服務'],['31','其他']
]);
export function industryLabel(industry){
 const value=typeof industry==='string'?industry.trim():Number.isSafeInteger(industry)?String(industry):'';
 const code=/^\d{1,2}$/.test(value)?value.padStart(2,'0'):industryCodes.get(value);
 if(!Object.hasOwn(industryNames,code))return '（產業未核驗）';
 return '（'+(electronics.has(code)?'電子-'+electronics.get(code):industryNames[code])+'）';
}
