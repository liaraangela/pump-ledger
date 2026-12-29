const PRODUCTS = [
  { id:'regularGas', name:'Regular Gas', kind:'fuel', color:'#e03131' },
  { id:'diesel', name:'Diesel', kind:'fuel', color:'#f59f00' },
  { id:'lubricants', name:'Lubricants / Oil', kind:'items', color:'#2fb344' },
  { id:'frozenFoods', name:'Frozen Foods', kind:'items', color:'#339af0' },
  { id:'ice', name:'Ice', kind:'items', color:'#22b8cf' },
  { id:'payments', name:'Payments / Others', kind:'payments', color:'#f76707' }
];
const DENOMINATIONS = [1000,500,200,100,50,20,10,5,1,0.25];
const STORE_KEY = 'pump-ledger-v3';
const blankState = { prices:{regularGas:0,diesel:0}, currency:'₱', lubricantCatalog:[{name:'2T Powerburn (200mL)',price:''},{name:'2T (1L)',price:''},{name:'Sprint (1L)',price:''},{name:'Rev-X (1L)',price:''}], reports:{} };
const el = id => document.getElementById(id);
let state = loadState(), activeFuelPrices={...state.prices}, entrySerial = 0, lessSerial = 0;
function loadState(){
  try{
    const current=localStorage.getItem(STORE_KEY);if(current)return{...blankState,...JSON.parse(current)};
    const previous=JSON.parse(localStorage.getItem('pump-ledger-v2')||'null');if(!previous)return structuredClone(blankState);
    const prices={regularGas:previous.prices?.regularGas??previous.prices?.unleaded??0,diesel:previous.prices?.diesel??0},reports={};
    for(const [date,old] of Object.entries(previous.reports||{})){
      const prior=old.products||{},legacyFuels=old.fuels||{};
      const fuel=(key,legacyKey)=>prior[key]||{yesterday:legacyFuels[legacyKey]?.yesterday??'',today:legacyFuels[legacyKey]?.today??'',price:legacyFuels[legacyKey]?.price??prices[key]};
      const oldLine=(key)=>{const value=prior[key]||{};return value.entries||[{name:'',quantity:value.quantity??0,price:value.price??0}]};
      reports[date]={date,products:{regularGas:fuel('regularGas','unleaded'),diesel:fuel('diesel','diesel'),lubricants:{entries:oldLine('lubricants')},frozenFoods:{entries:oldLine('frozenFoods')},ice:{entries:oldLine('ice')},payments:{entries:(prior.payments?.entries||[{name:'',amount:round2((prior.payments?.quantity||0)*(prior.payments?.price||0))}])}},deductions:old.deductions||[],cashFloat:old.cashFloat||0,cashCounts:old.cashCounts||{},cashier:old.cashier||'',checkedBy:old.checkedBy||'',gross:old.gross||0,less:old.less||0,net:old.net||0,overall:old.overall||old.totalSales||0,cash:old.cash||0,variance:old.variance||0};
    }
    return{...blankState,prices,currency:previous.currency??'₱',reports};
  }catch{return structuredClone(blankState)}
}
function persist(){localStorage.setItem(STORE_KEY,JSON.stringify(state))}
function localDate(date=new Date()){return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,10)}
function round2(n){return Math.round((Number(n)+Number.EPSILON)*100)/100}
function numeric(input){const value=Number(input?.value);return Number.isFinite(value)?value:0}
function money(value){const number=Number(value||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2});return state.currency?`${state.currency} ${number}`:number}
function escapeHtml(value){return String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]))}
function fuelPriceChanges(productId){return [...el(`${productId}-price-changes`).querySelectorAll('.price-change-row')].map(row=>({meterInput:row.querySelector('[data-price-meter]'),priceInput:row.querySelector('[data-price-value]'),meter:numeric(row.querySelector('[data-price-meter]')),price:numeric(row.querySelector('[data-price-value]'))}))}
function calculateFuel(yesterday,today,calibrate,basePrice,changes=[]){
  const meterDifference=round2(today-yesterday),normalized=changes.map(change=>({meter:Number(change.meter)||0,price:Number(change.price)||0}));
  const boundaries=[yesterday,...normalized.map(change=>change.meter),today],prices=[basePrice,...normalized.map(change=>change.price)];
  const segments=[];
  for(let index=0;index<prices.length;index++)segments.push({start:boundaries[index],end:boundaries[index+1],price:prices[index],rawLiters:round2(boundaries[index+1]-boundaries[index])});
  let calibrationLeft=Math.max(0,round2(calibrate));
  for(let index=segments.length-1;index>=0&&calibrationLeft>0;index--){const removed=Math.min(segments[index].rawLiters,calibrationLeft);segments[index].liters=round2(segments[index].rawLiters-removed);calibrationLeft=round2(calibrationLeft-removed)}
  segments.forEach(segment=>{segment.liters??=segment.rawLiters;segment.amount=round2(segment.liters*segment.price)});
  return{meterDifference,segments,liters:round2(segments.reduce((sum,segment)=>sum+segment.liters,0)),amount:round2(segments.reduce((sum,segment)=>sum+segment.amount,0))};
}
function updateFuelPriceDisplay(productId){const changes=fuelPriceChanges(productId).filter(change=>change.meterInput.value!==''&&change.priceInput.value!=='');const latest=changes.at(-1)?.price??activeFuelPrices[productId]??0;el(`${productId}-price-display`).textContent=`${money(latest)} / L${changes.length?` · ${changes.length+1} prices today`:''}`}
function addFuelPriceChange(productId,values={}){
  const container=el(`${productId}-price-changes`),index=container.querySelectorAll('.price-change-row').length+1;
  container.insertAdjacentHTML('beforeend',`<div class="price-change-row"><span class="price-change-title">Price change ${index}</span><label><span>Meter at change</span><input data-price-meter type="number" inputmode="decimal" min="0" step="0.01" placeholder="Meter reading" value="${values.meter??''}"></label><label><span>New price / L</span><input data-price-value type="number" inputmode="decimal" min="0" step="0.01" placeholder="0.00" value="${values.price??''}"></label><button class="remove-button" type="button" aria-label="Remove price change" title="Remove price change">×</button></div>`);
  const row=container.lastElementChild;
  row.querySelectorAll('input').forEach(input=>input.addEventListener('input',calculate));
  row.querySelector('.remove-button').addEventListener('click',()=>{row.remove();[...container.querySelectorAll('.price-change-row')].forEach((item,i)=>item.querySelector('.price-change-title').textContent=`Price change ${i+1}`);calculate()});
  calculate();row.querySelector('[data-price-meter]').focus();
}
function entryMarkup(product,values={}){
  const serial=entrySerial++;
  const isPayment=product.kind==='payments';
  const isLubricant=product.id==='lubricants';
  const selectedLubricant=state.lubricantCatalog.find(item=>item.name===values.name)||state.lubricantCatalog[0];
  const nameField=isLubricant?`<label class="entry-field"><span>Product name</span><select data-field="name">${state.lubricantCatalog.map((item,index)=>`<option value="${escapeHtml(item.name)}" data-price="${item.price??''}" ${values.name===item.name||(!values.name&&index===0)?'selected':''}>${escapeHtml(item.name)}</option>`).join('')}</select></label>`:`<label class="entry-field"><span>${isPayment?'Name / payee':'Product name'}</span><input data-field="name" type="text" maxlength="60" placeholder="${isPayment?'Who or what was paid':'Enter item name'}" value="${escapeHtml(values.name||'')}"></label>`;
  return `<div class="entry-row ${isPayment?'payment-entry':'item-entry'}" data-entry-id="${serial}">
    ${nameField}
    ${isPayment?`<label class="entry-field"><span>Amount</span><input data-field="amount" type="number" inputmode="decimal" min="0" step="0.01" placeholder="0.00" value="${values.amount??''}"></label>`:`<label class="entry-field"><span>Quantity</span><input data-field="quantity" type="number" inputmode="decimal" min="0" step="0.01" placeholder="0.00" value="${values.quantity??''}"></label><label class="entry-field"><span>Price</span><input data-field="price" type="number" inputmode="decimal" min="0" step="0.01" placeholder="0.00" value="${isLubricant?(values.price??selectedLubricant?.price??''):(values.price??'')}"></label>`}
    ${isPayment?'':`<div class="entry-sum"><span>Line total</span><strong data-line-total>${money(0)}</strong></div>`}
    <button class="remove-button" type="button" aria-label="Remove ${isPayment?'payment':'product'} row" title="Remove row">×</button>
  </div>`;
}
function wireEntryRow(product, container, row){
  row.querySelectorAll('input').forEach(input=>input.addEventListener('input',calculate));
  row.querySelector('select')?.addEventListener('change',event=>{row.querySelector('[data-field="price"]').value=event.target.selectedOptions[0].dataset.price;calculate()});
  row.querySelector('.remove-button').addEventListener('click',()=>{row.remove();if(!container.children.length)addSalesEntry(product);calculate()});
}
function addSalesEntry(product,values={}){
  const container=el(`${product.id}-entries`);container.insertAdjacentHTML('beforeend',entryMarkup(product,values));
  wireEntryRow(product,container,container.lastElementChild);
  calculate();
}
function createSalesRows(){
  el('salesTable').innerHTML=PRODUCTS.map(product=>{
    if(product.kind==='fuel')return `<article class="sales-row" data-product="${product.id}"><div class="product-name"><span class="fuel-dot" style="background:${product.color}"></span><strong>${product.name}</strong><span class="fuel-price-inline" id="${product.id}-price-display">${money(state.prices[product.id])} / L</span><button class="change-price-button" type="button" data-change-price>Change price</button><button class="add-price-change-button" type="button" data-add-price-change>+ Add price change</button></div><div class="price-changes" id="${product.id}-price-changes"></div><div class="price-breakdown" id="${product.id}-price-breakdown" aria-live="polite"></div><div class="fuel-readings"><label for="${product.id}-yesterday">Yesterday meter</label><input id="${product.id}-yesterday" type="number" inputmode="decimal" min="0" step="0.01" placeholder="0.00"><label for="${product.id}-today">Today meter</label><input id="${product.id}-today" type="number" inputmode="decimal" min="0" step="0.01" placeholder="0.00"><label for="${product.id}-calibrate">Calibrate liters</label><input id="${product.id}-calibrate" type="number" inputmode="decimal" min="0" step="0.01" placeholder="0.00" aria-label="${product.name} liters put back for calibration"><span class="readings-result"><span>Liters sold after calibration</span><strong id="${product.id}-liters">0.00 L</strong></span></div><div class="row-total"><span>Sales value</span><strong id="${product.id}-total">${money(0)}</strong></div></article>`;
    return `<article class="sales-row dynamic-product" data-product="${product.id}"><div class="product-name"><span class="fuel-dot" style="background:${product.color}"></span><strong>${product.name}</strong><button class="add-icon" type="button" aria-label="Add ${product.name} item" title="Add item">+</button></div><div class="entries-list" id="${product.id}-entries"></div>${product.id==='lubricants'?'<button class="catalog-add" id="addLubricantProduct" type="button">+ Add product and price</button>':''}<div class="row-total"><span>${product.kind==='payments'?'Payments / others total':'Category total'}</span><strong id="${product.id}-total">${money(0)}</strong></div></article>`;
  }).join('');
  for(const product of PRODUCTS){
    if(product.kind==='fuel'){el(`${product.id}-yesterday`).addEventListener('input',calculate);el(`${product.id}-today`).addEventListener('input',calculate);el(`${product.id}-calibrate`).addEventListener('input',calculate);el('salesTable').querySelector(`[data-product="${product.id}"] [data-change-price]`).addEventListener('click',openSettings);el('salesTable').querySelector(`[data-product="${product.id}"] [data-add-price-change]`).addEventListener('click',()=>addFuelPriceChange(product.id))}
    else{const container=el(`${product.id}-entries`);container.innerHTML=entryMarkup(product);wireEntryRow(product,container,container.firstElementChild);el('salesTable').querySelector(`[data-product="${product.id}"] .add-icon`).addEventListener('click',()=>addSalesEntry(product))}
  }
}
function addLess(values={}){
  const id=lessSerial++;
  el('lessList').insertAdjacentHTML('beforeend',`<div class="less-row" data-less-id="${id}"><input data-less-name type="text" maxlength="50" placeholder="Deduction or cash out" aria-label="Deduction name" value="${escapeHtml(values.name||'')}"><input data-less-amount type="number" inputmode="decimal" min="0" step="0.01" placeholder="0.00" aria-label="Deduction amount" value="${values.amount??''}"><button class="remove-button" type="button" aria-label="Remove deduction" title="Remove deduction">×</button></div>`);
  const row=el('lessList').lastElementChild;row.querySelector('[data-less-amount]').addEventListener('input',calculate);row.querySelector('.remove-button').addEventListener('click',()=>{row.remove();calculate()});
}
function createCashRows(){el('cashGrid').innerHTML=DENOMINATIONS.map((denom,index)=>`<label class="cash-row"><span class="denomination">${money(denom)}</span><span class="times">×</span><input id="cash-count-${index}" type="number" inputmode="numeric" min="0" step="1" placeholder="0" aria-label="Count of ${money(denom)} notes or coins"><strong id="cash-subtotal-${index}">${money(0)}</strong></label>`).join('');DENOMINATIONS.forEach((_,index)=>el(`cash-count-${index}`).addEventListener('input',calculate))}
function calculate(){
  let gross=0,valid=true,invalidField;
  for(const product of PRODUCTS){let line=0;
    if(product.kind==='fuel'){
      const yesterday=numeric(el(`${product.id}-yesterday`)),today=numeric(el(`${product.id}-today`)),calibrate=numeric(el(`${product.id}-calibrate`)),todayField=el(`${product.id}-today`),calibrateField=el(`${product.id}-calibrate`),meterLiters=round2(today-yesterday),changes=fuelPriceChanges(product.id);let previousMeter=yesterday,changeInvalid=false;
      todayField.setCustomValidity(meterLiters<0?'Today’s meter must be equal to or higher than yesterday’s.':'');
      for(const change of changes){const hasMeter=change.meterInput.value!=='',hasPrice=change.priceInput.value!=='';let meterError='';if(!hasMeter)meterError='Enter the meter reading for this price change.';else if(change.meter<=previousMeter)meterError='Each price change meter must be higher than the previous meter.';else if(hasPrice&&change.meter>today)meterError='The price change meter cannot be higher than today’s meter.';change.meterInput.setCustomValidity(meterError);change.priceInput.setCustomValidity(hasPrice?'':'Enter the new price per liter.');change.meterInput.setAttribute('aria-invalid',String(Boolean(meterError)));change.priceInput.setAttribute('aria-invalid',String(!hasPrice));if(meterError||!hasPrice){changeInvalid=true;invalidField ||= meterError?change.meterInput:change.priceInput}if(hasMeter&&hasPrice)previousMeter=change.meter}
      const bad=meterLiters<0||calibrate>meterLiters||changeInvalid;calibrateField.setCustomValidity(meterLiters>=0&&calibrate>meterLiters?'Calibration liters cannot exceed the meter difference.':'');calibrateField.setAttribute('aria-invalid',String(meterLiters>=0&&calibrate>meterLiters));if(meterLiters<0||calibrate>meterLiters){valid=false;invalidField ||= meterLiters<0?todayField:calibrateField}if(changeInvalid)valid=false;
      const completeChanges=changes.filter(change=>change.meterInput.value!==''&&change.priceInput.value!=='').map(change=>({meter:change.meter,price:change.price}));const result=calculateFuel(yesterday,today,calibrate,Number(activeFuelPrices[product.id]||0),completeChanges);line=bad?0:result.amount;el(`${product.id}-liters`).textContent=`${(bad?0:result.liters).toFixed(2)} L`;updateFuelPriceDisplay(product.id);
      el(`${product.id}-price-breakdown`).innerHTML=completeChanges.length&&!bad?result.segments.map((segment,index)=>`<div class="price-breakdown-row"><span><strong>${money(segment.price)} / L</strong><small>Meter ${segment.start.toFixed(2)} → ${segment.end.toFixed(2)}</small></span><b>${segment.liters.toFixed(2)} L · ${money(segment.amount)}</b></div>`).join('')+(calibrate?'<p class="calibration-note">Calibration liters are deducted from the latest price period first.</p>':''):'';
    }else{
      el(`${product.id}-entries`).querySelectorAll('.entry-row').forEach(row=>{let amount;if(product.kind==='payments')amount=numeric(row.querySelector('[data-field="amount"]'));else amount=round2(numeric(row.querySelector('[data-field="quantity"]'))*numeric(row.querySelector('[data-field="price"]')));line+=amount;const lineTotal=row.querySelector('[data-line-total]');if(lineTotal)lineTotal.textContent=money(amount)});line=round2(line);
    }
    gross+=line;el(`${product.id}-total`).textContent=money(line);
  }
  gross=round2(gross);let less=0;el('lessList').querySelectorAll('.less-row').forEach(row=>less+=numeric(row.querySelector('[data-less-amount]')));less=round2(less);
  const net=round2(gross-less),cashFloat=numeric(el('cashFloat')),overall=round2(net+cashFloat);let cash=0;
  DENOMINATIONS.forEach((denom,index)=>{const count=Math.max(0,Math.floor(numeric(el(`cash-count-${index}`)))),subtotal=round2(denom*count);cash+=subtotal;el(`cash-subtotal-${index}`).textContent=money(subtotal)});cash=round2(cash);const variance=round2(cash-overall);
  el('grossTotal').textContent=money(gross);el('lessTotal').textContent=money(less);el('netSales').textContent=money(net);el('overallTotal').textContent=money(overall);el('overallTotalRow').textContent=money(overall);el('cashOnHand').textContent=money(cash);el('cashBreakdownTotal').textContent=money(cash);el('shortOver').textContent=money(Math.abs(variance));el('shortOverLabel').textContent=variance<0?'Short':variance>0?'Over':'Balanced';el('shortOver').classList.toggle('variance-alert',variance!==0);
  return{gross,less,net,cashFloat,overall,cash,variance,valid,invalidField};
}
function readReport(){
  const report={date:el('saleDate').value,products:{},deductions:[],cashFloat:numeric(el('cashFloat')),cashCounts:{},cashier:el('cashierName').value.trim(),checkedBy:el('checkedBy').value.trim()};
  for(const product of PRODUCTS){if(product.kind==='fuel')report.products[product.id]={yesterday:el(`${product.id}-yesterday`).value===''?'':numeric(el(`${product.id}-yesterday`)),today:el(`${product.id}-today`).value===''?'':numeric(el(`${product.id}-today`)),calibrate:numeric(el(`${product.id}-calibrate`)),price:Number(activeFuelPrices[product.id]||0),priceChanges:fuelPriceChanges(product.id).map(change=>({meter:change.meter,price:change.price}))};else report.products[product.id]={entries:[...el(`${product.id}-entries`).querySelectorAll('.entry-row')].map(row=>product.kind==='payments'?{name:row.querySelector('[data-field="name"]').value.trim(),amount:numeric(row.querySelector('[data-field="amount"]'))}:{name:row.querySelector('[data-field="name"]').value.trim(),quantity:numeric(row.querySelector('[data-field="quantity"]')),price:numeric(row.querySelector('[data-field="price"]'))})}}
  report.deductions=[...el('lessList').querySelectorAll('.less-row')].map(row=>({name:row.querySelector('[data-less-name]').value.trim(),amount:numeric(row.querySelector('[data-less-amount]'))}));DENOMINATIONS.forEach((d,i)=>report.cashCounts[d]=Math.max(0,Math.floor(numeric(el(`cash-count-${i}`)))));
  const totals=calculate();for(const key of ['gross','less','net','overall','cash','variance'])report[key]=totals[key];return report;
}
function loadReport(report){
  for(const product of PRODUCTS){const values=report?.products?.[product.id]||{};if(product.kind==='fuel'){activeFuelPrices[product.id]=Number(values.price??state.prices[product.id]??0);el(`${product.id}-yesterday`).value=values.yesterday??'';el(`${product.id}-today`).value=values.today??'';el(`${product.id}-calibrate`).value=values.calibrate??0;el(`${product.id}-price-changes`).innerHTML='';(values.priceChanges||[]).forEach(change=>addFuelPriceChange(product.id,change))}else{const container=el(`${product.id}-entries`);container.innerHTML='';const entries=values.entries?.length?values.entries:[{}];for(const value of entries){container.insertAdjacentHTML('beforeend',entryMarkup(product,value));wireEntryRow(product,container,container.lastElementChild)}}}
  el('lessList').innerHTML='';lessSerial=0;(report?.deductions?.length?report.deductions:[{}]).forEach(addLess);el('cashFloat').value=report?.cashFloat??'';DENOMINATIONS.forEach((d,i)=>el(`cash-count-${i}`).value=report?.cashCounts?.[d]??'');el('cashierName').value=report?.cashier??'';el('checkedBy').value=report?.checkedBy??'';calculate();
}
function hydrateDate(){const report=state.reports[el('saleDate').value];loadReport(report);el('saveStatus').textContent=report?'Saved report loaded for this date':''}
function renderHistory(){const reports=Object.values(state.reports).sort((a,b)=>b.date.localeCompare(a.date));el('historyCount').textContent=`${reports.length} saved`;el('historyList').innerHTML=reports.length?reports.slice(0,10).map(report=>`<div class="history-row"><div class="history-date"><strong>${new Date(`${report.date}T12:00:00`).toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric',year:'numeric'})}</strong><span>${report.cashier?`Cashier: ${escapeHtml(report.cashier)}`:'Daily closeout'}</span></div><strong class="history-amount">${money(report.overall||0)}</strong><button class="history-load" type="button" data-date="${report.date}">Open</button></div>`).join(''):'<p class="empty-state">Your saved reports will show here.</p>';el('historyList').querySelectorAll('.history-load').forEach(button=>button.addEventListener('click',()=>openReport(button.dataset.date)))}
function reportDocument(report){
  const productRows=PRODUCTS.flatMap(product=>{const value=report.products?.[product.id]||{};if(product.kind==='fuel'){const calibration=Number(value.calibrate)||0;const price=Number(value.price??state.prices[product.id])||0;const result=calculateFuel(Number(value.yesterday)||0,Number(value.today)||0,calibration,price,value.priceChanges||[]);const rows=result.segments.map((segment,index)=>`<tr><td>${escapeHtml(product.name)}${result.segments.length>1?` — price ${index+1}`:''}</td><td>${segment.liters.toFixed(2)} L</td><td>${money(segment.price)} / L</td><td>${money(segment.amount)}</td></tr>`);rows.push(`<tr class="detail"><td colspan="4">Meter: ${escapeHtml(value.yesterday??0)} → ${escapeHtml(value.today??0)} · Calibration: ${calibration.toFixed(2)} L${result.segments.length>1?' · each price applies between its meter reading and the next':''}</td></tr>`);return rows}return(value.entries||[]).filter(item=>item.name||item.quantity||item.amount).map(item=>{const amount=product.kind==='payments'?Number(item.amount)||0:(Number(item.quantity)||0)*(Number(item.price)||0);return`<tr><td>${escapeHtml(product.name)} — ${escapeHtml(item.name||'')}</td><td>${product.kind==='payments'?'—':escapeHtml(item.quantity||0)}</td><td>${product.kind==='payments'?'—':money(item.price||0)}</td><td>${money(amount)}</td></tr>`})});
  const deductions=(report.deductions||[]).filter(item=>item.name||item.amount).map(item=>`<tr><td>${escapeHtml(item.name||'Less')}</td><td>${money(item.amount||0)}</td></tr>`).join('');
  const cashRows=DENOMINATIONS.map(denomination=>{const count=Number(report.cashCounts?.[denomination])||0;return count?`<tr><td>${money(denomination)}</td><td>${count}</td><td>${money(denomination*count)}</td></tr>`:''}).filter(Boolean).join('');
  const dateLabel=new Date(`${report.date}T12:00:00`).toLocaleDateString(undefined,{weekday:'long',year:'numeric',month:'long',day:'numeric'});
  return `<article class="print-report"><h1>Cashier’s Daily Report</h1><p class="print-date">${escapeHtml(dateLabel)}</p><table><thead><tr><th>Product</th><th>Quantity</th><th>Price</th><th>Total</th></tr></thead><tbody>${productRows.join('')}<tr class="grand"><td colspan="3">Total sales</td><td>${money(report.gross||0)}</td></tr></tbody></table><h2>Less</h2><table><tbody>${deductions||'<tr><td>No deductions</td><td>0.00</td></tr>'}<tr class="grand"><td>Total less</td><td>${money(report.less||0)}</td></tr></tbody></table><table class="summary-table"><tbody><tr><th>Net sales</th><td>${money(report.net||0)}</td></tr><tr><th>Cash fund / cash float</th><td>${money(report.cashFloat||0)}</td></tr><tr class="grand"><th>Overall total</th><td>${money(report.overall||0)}</td></tr><tr><th>Cash on hand</th><td>${money(report.cash||0)}</td></tr><tr><th>${Number(report.variance)<0?'Short':Number(report.variance)>0?'Over':'Balanced'}</th><td>${money(Math.abs(Number(report.variance)||0))}</td></tr></tbody></table><h2>Cash breakdown</h2><table><thead><tr><th>Denomination</th><th>Count</th><th>Subtotal</th></tr></thead><tbody>${cashRows||'<tr><td colspan="3">No cash counted</td></tr>'}</tbody></table><div class="print-signatures"><span>Cashier: ${escapeHtml(report.cashier||'________________')}</span><span>Checked by: ${escapeHtml(report.checkedBy||'________________')}</span></div></article>`;
}
let activePreviewReport=null;
function openReport(date){activePreviewReport=state.reports[date];if(!activePreviewReport)return;el('previewTitle').textContent=new Date(`${date}T12:00:00`).toLocaleDateString(undefined,{year:'numeric',month:'long',day:'numeric'});el('reportPreview').innerHTML=reportDocument(activePreviewReport);el('reportDialog').showModal()}
function downloadReport(){if(!activePreviewReport)return;const html=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Daily report ${escapeHtml(activePreviewReport.date)}</title><style>body{font:14px Arial,sans-serif;color:#17232d;max-width:760px;margin:36px auto;padding:0 18px}h1{font-size:24px}h2{font-size:17px;margin:24px 0 8px}.print-date,.detail{color:#64727b}table{border-collapse:collapse;width:100%;margin:12px 0 20px}th,td{padding:9px;border:1px solid #d8e0dc;text-align:left}th{background:#eff4f1}.grand{font-weight:bold;background:#f3f7f5}.summary-table{max-width:470px;margin-left:auto}.print-signatures{display:flex;justify-content:space-between;margin-top:40px}.detail td{font-size:12px;border-top:0}@media print{body{margin:0 auto}}</style>${reportDocument(activePreviewReport)}</html>`;const blob=new Blob([html],{type:'text/html;charset=utf-8'});const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=`daily-report-${activePreviewReport.date}.html`;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000)}
function saveReportPicture(){
  if(!activePreviewReport)return;
  const report=activePreviewReport,scale=2,width=900,pad=36,left=pad,right=width-pad;
  const rows=[];
  for(const product of PRODUCTS){const value=report.products?.[product.id]||{};if(product.kind==='fuel'){const price=Number(value.price??state.prices[product.id])||0;const result=calculateFuel(Number(value.yesterday)||0,Number(value.today)||0,Number(value.calibrate)||0,price,value.priceChanges||[]);result.segments.forEach((segment,index)=>rows.push({name:`${product.name}${result.segments.length>1?` · Price ${index+1}`:''}`,qty:`${segment.liters.toFixed(2)} L`,price:`${money(segment.price)} / L`,total:money(segment.amount),note:`Meter ${segment.start} → ${segment.end}${index===result.segments.length-1?` · calibration ${Number(value.calibrate||0).toFixed(2)} L`:''}`,color:product.color}))}else for(const item of value.entries||[]){if(!item.name&&!item.amount&&!item.quantity)continue;const payment=product.kind==='payments',amount=payment?Number(item.amount)||0:(Number(item.quantity)||0)*(Number(item.price)||0);rows.push({name:`${product.name}${item.name?` · ${item.name}`:''}`,qty:payment?'—':String(item.quantity||0),price:payment?'—':money(item.price||0),total:money(amount),color:product.color})}}
  const deductions=(report.deductions||[]).filter(item=>item.name||item.amount),cashRows=DENOMINATIONS.map(denom=>({denom,count:Number(report.cashCounts?.[denom])||0}));
  const height=1320+rows.reduce((sum,row)=>sum+(row.note?76:48),0)+Math.max(0,deductions.length-1)*42;
  const canvas=document.createElement('canvas');canvas.width=width*scale;canvas.height=height*scale;const ctx=canvas.getContext('2d');ctx.scale(scale,scale);
  ctx.fillStyle='#f0f4f7';ctx.fillRect(0,0,width,height);ctx.fillStyle='#e03131';ctx.fillRect(0,0,width,10);ctx.fillStyle='#f59f00';ctx.fillRect(0,10,width,5);ctx.fillStyle='#101923';ctx.fillRect(0,15,width,140);
  // Simple pump mark in the header.
  ctx.strokeStyle='#f3f7fb';ctx.lineWidth=5;ctx.lineJoin='round';ctx.strokeRect(44,56,31,51);ctx.strokeRect(50,64,19,14);ctx.beginPath();ctx.moveTo(75,67);ctx.lineTo(86,77);ctx.lineTo(86,103);ctx.quadraticCurveTo(91,111,96,103);ctx.lineTo(96,81);ctx.stroke();ctx.fillStyle='#f59f00';ctx.fillRect(50,86,19,21);
  ctx.textAlign='left';ctx.fillStyle='#fff';ctx.font='700 26px Arial';ctx.fillText('CASHIER’S DAILY REPORT',116,83);ctx.fillStyle='#b6c3ce';ctx.font='16px Arial';ctx.fillText(new Date(`${report.date}T12:00:00`).toLocaleDateString(undefined,{weekday:'long',year:'numeric',month:'long',day:'numeric'}),116,112);
  let y=188;function section(title){ctx.font='700 15px Arial';const w=ctx.measureText(title).width+38;ctx.fillStyle='#fff';ctx.strokeStyle='#d7e0e5';ctx.lineWidth=1;ctx.beginPath();ctx.roundRect(left,y-20,w,34,17);ctx.fill();ctx.stroke();ctx.fillStyle='#e03131';ctx.fillRect(left,y-11,4,17);ctx.fillStyle='#182531';ctx.textAlign='left';ctx.fillText(title,left+16,y+2);y+=34;ctx.strokeStyle='#cbd5dc';ctx.beginPath();ctx.moveTo(left+w+8,y-15);ctx.lineTo(right,y-15);ctx.stroke()}
  function header(){ctx.fillStyle='#e8eef2';ctx.fillRect(left,y,width-pad*2,34);ctx.fillStyle='#273746';ctx.font='700 12px Arial';ctx.textAlign='left';ctx.fillText('Product',left+12,y+22);ctx.textAlign='right';ctx.fillText('Quantity',right-295,y+22);ctx.fillText('Price',right-145,y+22);ctx.fillText('Total',right-12,y+22);y+=34}
  function productRow(row){const h=row.note?76:48;ctx.fillStyle=row.color;ctx.beginPath();ctx.arc(left+13,y+17,5,0,Math.PI*2);ctx.fill();ctx.fillStyle='#16232d';ctx.font='14px Arial';ctx.textAlign='left';ctx.fillText(row.name.slice(0,50),left+25,y+22);ctx.textAlign='right';ctx.fillText(row.qty,right-295,y+22);ctx.fillText(row.price,right-145,y+22);ctx.font='700 14px Arial';ctx.fillText(row.total,right-12,y+22);if(row.note){ctx.fillStyle='#66747d';ctx.font='11px Arial';ctx.textAlign='left';ctx.fillText(row.note,left+25,y+43)}ctx.strokeStyle='#d8e0e5';ctx.beginPath();ctx.moveTo(left,y+h);ctx.lineTo(right,y+h);ctx.stroke();y+=h}
  function amountRow(label,value,strong=false){ctx.fillStyle=strong?'#e5edf2':'#f7f9fa';ctx.fillRect(left,y,right-left,42);ctx.fillStyle=strong?'#162738':'#26343f';ctx.font=`${strong?'700':'400'} 14px Arial`;ctx.textAlign='left';ctx.fillText(label,left+12,y+26);ctx.textAlign='right';ctx.fillText(money(value),right-12,y+26);ctx.strokeStyle='#d6dfe5';ctx.strokeRect(left,y,right-left,42);y+=42}
  section('Product sales');header();rows.forEach(productRow);amountRow('TOTAL SALES',report.gross||0,true);y+=18;
  section('Less');if(deductions.length)deductions.forEach(item=>amountRow(item.name||'Less',item.amount||0));else amountRow('No deductions',0);amountRow('TOTAL LESS',report.less||0,true);y+=18;
  section('Shift reconciliation');amountRow('Net sales',report.net||0);amountRow('Cash fund / cash float',report.cashFloat||0);amountRow('Overall total',report.overall||0,true);amountRow('Cash on hand',report.cash||0);amountRow(Number(report.variance)<0?'Short':Number(report.variance)>0?'Over':'Balanced',Math.abs(Number(report.variance)||0));y+=18;
  section('Cash breakdown');ctx.fillStyle='#e8eef2';ctx.fillRect(left,y,width-pad*2,34);ctx.fillStyle='#273746';ctx.font='700 12px Arial';ctx.textAlign='left';ctx.fillText('Denomination',left+12,y+22);ctx.textAlign='right';ctx.fillText('Count',right-230,y+22);ctx.fillText('Subtotal',right-12,y+22);y+=34;cashRows.forEach(item=>{ctx.fillStyle='#16232d';ctx.font='14px Arial';ctx.textAlign='left';ctx.fillText(money(item.denom),left+12,y+22);ctx.textAlign='right';ctx.fillText(String(item.count),right-230,y+22);ctx.font='700 14px Arial';ctx.fillText(money(item.denom*item.count),right-12,y+22);ctx.strokeStyle='#d8e0e5';ctx.beginPath();ctx.moveTo(left,y+34);ctx.lineTo(right,y+34);ctx.stroke();y+=38});amountRow('CASH TOTAL',report.cash||0,true);y+=18;
  ctx.strokeStyle='#bac7ce';ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(right,y);ctx.stroke();y+=28;ctx.fillStyle='#52616b';ctx.font='12px Arial';ctx.textAlign='left';ctx.fillText(`Cashier: ${report.cashier||'________________'}`,left,y);ctx.textAlign='right';ctx.fillText(`Checked by: ${report.checkedBy||'________________'}`,right,y);
  canvas.toBlob(blob=>{if(!blob)return;const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=`daily-report-${report.date}.png`;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000)},'image/png');
}
function csvCell(value){return`"${String(value??'').replaceAll('"','""')}"`}
function exportReports(){const reports=Object.values(state.reports).sort((a,b)=>a.date.localeCompare(b.date));if(!reports.length){el('saveStatus').textContent='Save a daily report before exporting.';return}const rows=[['Date','Product','Name / payee','Quantity sold (L)','Price','Amount','Yesterday meter','Today meter','Calibrate liters','Deduction','Cash float','Cash on hand','Overall total','Short / over','Cashier','Checked by',...DENOMINATIONS.map(d=>`${d} count`)]];for(const report of reports){for(const product of PRODUCTS){const values=report.products?.[product.id]||{};if(product.kind==='fuel'){const calibrate=Number(values.calibrate)||0;const result=calculateFuel(Number(values.yesterday)||0,Number(values.today)||0,calibrate,Number(values.price)||0,values.priceChanges||[]);for(const segment of result.segments)rows.push([report.date,product.name,'',segment.liters,segment.price,segment.amount,segment.start,segment.end,calibrate,'',report.cashFloat,report.cash,report.overall,report.variance,report.cashier,report.checkedBy,...DENOMINATIONS.map(d=>report.cashCounts?.[d]||0)])}else for(const item of values.entries||[]){const quantity=product.kind==='payments'?'':item.quantity??'';const price=product.kind==='payments'?'':item.price??'';const amount=product.kind==='payments'?item.amount||0:round2((item.quantity||0)*(item.price||0));rows.push([report.date,product.name,item.name||'',quantity,price,amount,'','','','',report.cashFloat,report.cash,report.overall,report.variance,report.cashier,report.checkedBy,...DENOMINATIONS.map(d=>report.cashCounts?.[d]||0)])}}for(const deduction of report.deductions||[])if(deduction.name||deduction.amount)rows.push([report.date,'Less',deduction.name,'','','','','','',deduction.amount,report.cashFloat,report.cash,report.overall,report.variance,report.cashier,report.checkedBy,...DENOMINATIONS.map(d=>report.cashCounts?.[d]||0)])}const blob=new Blob([rows.map(row=>row.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download='pump-ledger-reports.csv';link.click();URL.revokeObjectURL(link.href)}
function openSettings(){el('priceFields').innerHTML=PRODUCTS.filter(product=>product.kind==='fuel').map(product=>`<label class="price-field"><span class="fuel-dot" style="background:${product.color}"></span><span>${product.name}</span><input class="price-input" id="price-${product.id}" type="number" min="0" step="0.01" inputmode="decimal" value="${activeFuelPrices[product.id]||''}" placeholder="0.00"></label>`).join('');el('currencyLabel').value=state.currency||'';el('settingsDialog').showModal()}
createSalesRows();createCashRows();addLess();el('saleDate').value=localDate();el('saleDate').addEventListener('change',hydrateDate);el('cashFloat').addEventListener('input',calculate);el('addLess').addEventListener('click',()=>{addLess();calculate()});
el('addLubricantProduct').addEventListener('click',()=>{const name=prompt('Product name');if(!name?.trim())return;const raw=prompt(`Price for ${name.trim()}`);if(raw===null||!Number.isFinite(Number(raw))||Number(raw)<0)return;state.lubricantCatalog.push({name:name.trim(),price:Number(raw)});persist();hydrateDate()});
el('savePrices').addEventListener('click',()=>{for(const product of PRODUCTS.filter(product=>product.kind==='fuel')){state.prices[product.id]=Math.max(0,numeric(el(`price-${product.id}`)));activeFuelPrices[product.id]=state.prices[product.id]}state.currency=el('currencyLabel').value.trim();persist();el('settingsDialog').close();calculate();renderHistory()});
el('closeReport').addEventListener('click',()=>el('reportDialog').close());el('downloadReport').addEventListener('click',downloadReport);el('savePicture').addEventListener('click',saveReportPicture);el('printReport').addEventListener('click',()=>{if(!activePreviewReport)return;const page=window.open('','_blank');if(!page)return;page.document.write(`<!doctype html><html><head><title>Daily report ${escapeHtml(activePreviewReport.date)}</title><style>body{font:14px Arial,sans-serif;color:#17232d;max-width:760px;margin:30px auto}h1{font-size:24px}h2{font-size:17px;margin:24px 0 8px}table{border-collapse:collapse;width:100%;margin:12px 0 20px}th,td{padding:9px;border:1px solid #d8e0dc;text-align:left}th{background:#eff4f1}.grand{font-weight:bold;background:#f3f7f5}.detail{color:#64727b;font-size:12px}.summary-table{max-width:470px;margin-left:auto}.print-signatures{display:flex;justify-content:space-between;margin-top:40px}@media print{body{margin:0 auto}}</style></head><body>${reportDocument(activePreviewReport)}</body></html>`);page.document.close();page.focus();page.print()});
el('saveButton').addEventListener('click',()=>{const totals=calculate();if(!totals.valid){totals.invalidField?.reportValidity();return}const report=readReport();state.reports[report.date]=report;persist();renderHistory();el('saveStatus').textContent='Daily report saved on this device.'});
el('exportButton').addEventListener('click',exportReports);hydrateDate();renderHistory();
if('serviceWorker'in navigator&&location.protocol.startsWith('http'))navigator.serviceWorker.register('./sw.js').catch(()=>{});

let deferredInstallPrompt=null;
const installButton=el('installButton');
const installButtonLabel=el('installButtonLabel');
const installHelpDialog=el('installHelpDialog');
function isInstalled(){return window.matchMedia?.('(display-mode: standalone)').matches||window.navigator.standalone===true}
function showInstalledState(){installButtonLabel.textContent='App installed';installButton.setAttribute('aria-label','Pump Ledger is installed');installButton.disabled=true}
function openInstallHelp(){
  const title=el('installHelpTitle'),copy=el('installHelpCopy'),steps=el('installSteps');
  const isApple=/iPhone|iPad|iPod/i.test(navigator.userAgent);
  const isAndroid=/Android/i.test(navigator.userAgent);
  if(isApple){
    title.textContent='Add Pump Ledger to your home screen';
    copy.textContent='Use your browser’s share menu to install Pump Ledger on your iPhone or iPad.';
    steps.innerHTML='<li>Tap the <strong>Share</strong> button in your browser.</li><li>Choose <strong>Add to Home Screen</strong>.</li><li>Tap <strong>Add</strong> to finish.</li>';
  }else if(isAndroid){
    title.textContent='Install Pump Ledger';
    copy.textContent='Your browser can add Pump Ledger to your phone for quick access.';
    steps.innerHTML='<li>Open the browser menu <strong>⋮</strong>.</li><li>Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li><li>Confirm the prompt to finish.</li>';
  }else{
    title.textContent='Install Pump Ledger';
    copy.textContent='Add Pump Ledger to your device for quick access.';
    steps.innerHTML='<li>Look for the <strong>Install</strong> icon beside your browser’s address bar.</li><li>If it is not there, open the browser menu and choose <strong>Install Pump Ledger</strong>.</li>';
  }
  installHelpDialog.showModal();
}
if(isInstalled())showInstalledState();
window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();
  deferredInstallPrompt=event;
});
window.addEventListener('appinstalled',()=>{
  deferredInstallPrompt=null;
  showInstalledState();
});
installButton.addEventListener('click',async()=>{
  if(isInstalled()){showInstalledState();return}
  if(!deferredInstallPrompt){openInstallHelp();return}
  deferredInstallPrompt.prompt();
  const choice=await deferredInstallPrompt.userChoice;
  deferredInstallPrompt=null;
  if(choice?.outcome==='accepted')showInstalledState();
});
