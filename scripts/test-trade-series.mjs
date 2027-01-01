// Focused regression checks for partial monthly releases and source boundaries.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import ts from 'typescript';
const read=name=>JSON.parse(readFileSync(new URL(`../data/${name}.json`,import.meta.url),'utf8'));
// 아래 시험은 2026-11까지의 숫자를 적어 둔 것이라, 그 뒤에 들어온 달은 잘라 내고 돌린다(새 달이 오면 시험이 깨져 배포가 멈추던 것).
const full=read('trade'),CUT=full.meta.months.indexOf('202611')+1,LEN=full.meta.months.length;
const cut=o=>Array.isArray(o)?(o.length===LEN?o.slice(0,CUT):o):o&&typeof o==='object'?Object.fromEntries(Object.entries(o).map(([k,v])=>[k,cut(v)])):o;
const trade=cut(full);
const compiled=ts.transpileModule(readFileSync(new URL('../lib/beauty.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
const exports={};runInNewContext(compiled,{exports,require:path=>{const n=path.split('/').at(-1).replace('.json','');return n==='trade'?trade:read(n);}});
const {months,addSeries,completeSum,rolling,regionSeries,nationalSeries,latestIndex,completeCountryQuarter,toRows}=exports;
const sept=months.indexOf('202609');assert.ok(sept>=0);const oct=months.indexOf('202610'),nov=months.indexOf('202611');assert.equal(nov,months.length-1);
assert.equal(completeSum([1,null,2]),null);assert.equal(completeSum([1,0,2]),3);
assert.equal(addSeries([[1],[null]])[0],null);assert.equal(rolling([1,null,3],3)[2],null);
assert.equal(nationalSeries('exp')[sept],1213010);
assert.equal(months[latestIndex(nationalSeries('imp'))],'202611');
assert.equal(months[completeCountryQuarter('exp')-1],'202606');
assert.equal(months[completeCountryQuarter('imp')-1],'202606');
const regional=regionSeries('exp');
for(const region of trade.meta.regions){assert.equal(regional[region][sept],trade.regional.exp[region][sept]);assert.ok(regional[region][sept]>0);}

assert.equal(nationalSeries('exp')[oct],1182000);
assert.equal(trade.regional.exp['유럽'][oct],281000);assert.equal(trade.regional.exp['아시아'][oct],286000);
assert.equal(trade.grouped.exp['기타'][oct],230000);assert.equal(trade.national.cat['기초'][oct],588000);
assert.equal(nationalSeries('imp')[oct],100037.317);
assert.equal(trade.national.hs['3304991000'][oct],587394);
assert.equal(trade.meta.officialImportCheck.month,'202611');
const quarterly=toRows(regional,'분기');assert.equal(quarterly.at(-1).x,'3Q26');
for(const region of trade.meta.regions)assert.equal(quarterly.at(-1)[region],completeSum(regional[region].slice(sept-2,sept+1))/1000);
const total=nationalSeries('exp');
const growth=toRows({...regional,전체:total},'월','전체',true,trade.meta.regionalBasisStart);
for(const name of ['북미','전체']){assert.equal(growth.find(r=>r.x==='24년 10월')[name],null);assert.equal(growth.find(r=>r.x==='25년 9월')[name],null);assert.notEqual(growth.find(r=>r.x==='25년 10월')[name],null);}
const quarterGrowth=toRows({...regional,전체:total},'분기','전체',true,trade.meta.regionalBasisStart);assert.equal(quarterGrowth.find(r=>r.x==='3Q25').전체,null);assert.notEqual(quarterGrowth.find(r=>r.x==='4Q25').전체,null);
assert.equal(toRows({수입:nationalSeries('imp')},'월').findLast(r=>r.수입!=null).x,'26년 11월');
for(const group of trade.meta.g2){const values=trade.grouped.exp[group];assert.equal(values.length,months.length);assert.ok(values[sept]>0);assert.notEqual(rolling(values,3)[sept],null);}
assert.ok(Math.abs(completeSum(Object.values(trade.grouped.exp).map(a=>a[sept]))-total[sept])<=4000);
assert.equal(addSeries(trade.countries.map(c=>c.exp))[sept],null);
// November 2026: customs HS3304 ledger (national, HS, categories, 172 countries, regions from country mapping).
const N=trade.national.exp[nov];assert.equal(N,1169418.993);assert.equal(months[latestIndex(nationalSeries('exp'))],'202611');
assert.equal(nationalSeries('imp')[nov],95306.281);assert.equal(trade.national.hs['3304991000'][nov],627822.257);
assert.ok(Math.abs(completeSum(Object.values(trade.national.cat).map(a=>a[nov]))-N)<0.01);
for(const group of [trade.regional.exp,trade.grouped.exp]){for(const v of Object.values(group))assert.ok(v[nov]>0);assert.ok(Math.abs(completeSum(Object.values(group).map(a=>a[nov]))-N)<0.01);}
assert.equal(trade.countries.find(c=>c.code==='US').exp[nov],252519.492);assert.ok(trade.countries.every(c=>c.exp[nov]!=null&&c.imp[nov]!=null));
for(const c of trade.countries)assert.ok(Math.abs(completeSum(Object.values(c.cat).map(a=>a[nov]))-c.exp[nov])<0.01,c.code);
assert.equal(toRows(regional,'월').at(-1).x,'26년 11월');
// Source switch at 2026-11: only same-ledger pairs (customs 2025-11 vs 2026-11); no customs-vs-Samsung YoY.
const bases=exports.yoyBases;assert.equal(JSON.stringify(bases),'["202410","202611"]');
const bridged=toRows({...regional,전체:total},'월','전체',true,bases,exports.legacyYoySeries('regional'));
assert.equal(Math.round(bridged.at(-1).전체*10)/10,52.9);
// 2025-11 regions re-summed from the customs ledger with the same country map, so every November region has a same-ledger YoY.
for(const r of trade.meta.regions)assert.notEqual(bridged.at(-1)[r],null,r);
assert.equal(Math.round(bridged.at(-1).북미*10)/10,94.1);assert.equal(Math.round(bridged.at(-1).유럽*10)/10,99.5);
// The archive's 2026-11 regions must equal the live ledger values (same sums), so later months can read the current month live.
const cy=read('trade-yoy-customs');for(const r of trade.meta.regions)assert.equal(cy.regional[r][cy.months.indexOf('202611')],trade.regional.exp[r][nov],r);
for(const m of ['202510','202511','202512','202601','202602','202603','202604','202605','202606','202607','202608','202609','202610'])for(const r of [...trade.meta.regions,'전체'])assert.notEqual(cy.regional[r][cy.months.indexOf(m)],undefined,`${r} ${m}`);
assert.notEqual(bridged.find(r=>r.x==='26년 10월').북미,null);
const catBridged=toRows({...trade.national.cat,전체:total},'월','전체',true,bases,exports.legacyYoySeries('categories'));
for(const k of ['기초','색조','기타'])assert.notEqual(catBridged.at(-1)[k],null);
assert.equal(Math.round(catBridged.at(-1).기초*10)/10,Math.round((627822.257/390952.741-1)*1000)/10);
console.log('Trade regressions passed: November customs ledger, October Samsung export/regions and official customs HS/import, September 3Q26 and source boundary.');
// Archived pairs restore the gap without comparing revised and legacy amounts.
const legacy=read('trade-yoy-legacy');
for(const group of ['regional','categories']){
 const archived=Object.fromEntries(Object.entries(legacy[group]).map(([k,a])=>[k,months.map(m=>a[legacy.months.indexOf(m)]??null)]));
 const current=group==='regional'?{...regional,전체:total}:{...trade.national.cat,전체:total};
 for(const period of ['월','분기']){
  const restored=toRows(current,period,'전체',true,trade.meta.regionalBasisStart,archived);
  const old=toRows(archived,period,'전체',true);
  const labels=period==='월'?months.filter(m=>m>='202410'&&m<='202509').map(exports.monthLabel):['4Q24','1Q25','2Q25','3Q25'];
  for(const label of labels)for(const key of Object.keys(current)){
   const expected=old.find(r=>r.x===label)[key];assert.notEqual(expected,null);
   assert.equal(restored.find(r=>r.x===label)[key],expected,`${group} ${period} ${label} ${key}: use both archived amounts`);
  }
  assert.equal(restored.at(-1).전체,toRows(current,period,'전체',true,trade.meta.regionalBasisStart).at(-1).전체);
 }
}
console.log('YoY continuity passed: 12 months and four quarters, archived comparison pairs, current September unchanged.');

// 1일 잠정치: 원장보다 뒤 달일 때만 쓰고, 전체·주요국이 한 달 더 이어진다.
const flash=read('trade-flash').months,fm=exports.flashMonth;
if(fm){assert.ok(fm>months.at(-1));const r=exports.majorRows('전체','월');assert.equal(r.rows.at(-1).x,exports.monthLabel(fm));assert.equal(r.rows.at(-1).전체,flash[fm].total/1000);assert.notEqual(r.growth.at(-1).전체,null);}
for(const k of ['전체','주요국'])for(const p of ['월','분기'])assert.ok(exports.majorRows(k,p).rows.length>20);
console.log('Flash month passed:',fm??'none');
