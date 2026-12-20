'use strict';
// Same ordinary-share filter as the browser official scanner. Never infer an industry.
const {ordinary}=require('../restaurant-filter-v1.js');
function missingOfficialIndustries(rows){
 if(!Array.isArray(rows)||!rows.length)return null;
 return rows.filter(q=>ordinary(q?.code,q)&&(!/^\d{2}$/.test(String(q.industryCode||''))||typeof q.industryName!=='string'||!q.industryName.trim()))
  .map(q=>({market:q.market,code:q.code}));
}
function assertOfficialIndustryCoverage(rows){
 const missing=missingOfficialIndustries(rows);
 if(!missing?.length && missing!==null)return;
 const error=new Error('OFFICIAL_INDUSTRY_PENDING: '+(missing?.map(q=>q.market+'/'+q.code).join(', ')||'no quote rows'));
 error.code='OFFICIAL_INDUSTRY_PENDING';
 error.missing=missing;
 throw error;
}
module.exports={missingOfficialIndustries,assertOfficialIndustryCoverage,ordinary};
