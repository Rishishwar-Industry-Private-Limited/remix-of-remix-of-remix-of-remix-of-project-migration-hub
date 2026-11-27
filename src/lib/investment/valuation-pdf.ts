// Browser-only financial reports share the official Letter Gard A4 letterhead.
import type { BalanceSheetInput, BalanceSheetSummary, ValuationInput, ValuationSummary, VerifierSignature } from './valuation-engine';
import { escapeLetter as esc, wrapLetter } from '@/lib/letter-gard/document';
import { downloadLetterBlob, letterPdf } from '@/lib/letter-gard/pdf-browser';
import { safeSignature } from '@/lib/letter-gard/signatories';
const inr = (n:number) => `INR ${Math.round(n).toLocaleString('en-IN')}`;
const row = (label:string,value:string|number) => `<tr><td>${esc(label)}</td><td>${esc(typeof value==='number'?inr(value):value)}</td></tr>`;
const table = (title:string,rows:[string,string|number][]) => `<h2>${esc(title)}</h2><table>${rows.map(([label,value])=>row(label,value)).join('')}</table>`;
export async function downloadBalanceSheetPdf(companyName:string,entityKind:string,category:string,input:BalanceSheetInput,bs:BalanceSheetSummary) {
 const body=`<h1>${esc(companyName)} — Provisional Balance Sheet</h1><p>As of: ${esc(bs.asOfDate)} · ${esc(entityKind)} · ${esc(category)}</p>`+
 table('Assets', [['Cash & bank',input.cashAndBank],['Receivables',input.accountsReceivable],['Inventory & prepaid expenses',input.inventoryAndPrepaid],['Current assets',bs.currentAssets],['Fixed assets (net)',input.fixedAssetsNet],['Intangible assets / IP',input.intangibleAndIpAssets],['Total assets',bs.totalAssets]])+
 table('Equity & liabilities', [['Paid-up capital',bs.paidUpCapital],['Reserves & surplus',bs.reservesAndSurplus],['Total equity / NAV',bs.totalEquity],['Long-term borrowings',bs.nonCurrentLiabilities],['Payables / statutory dues',input.accountsPayableAndDues],['Short-term debt',input.shortTermDebt],['Total liabilities',bs.totalLiabilities],['Total equity & liabilities',bs.totalLiabilities+bs.totalEquity]])+
 table('Annual P&L', [['Revenue',input.annualRevenue],['COGS',input.annualCogs],['Gross profit',bs.grossProfit],['Operating expenses',input.annualOpex],['EBITDA',bs.ebitda],['Gross margin',`${bs.grossMarginPct.toFixed(1)}%`],['EBITDA margin',`${bs.ebitdaMarginPct.toFixed(1)}%`]])+
 `<p>Current ratio: ${bs.currentRatio??'N/A'} · Debt-to-equity: ${bs.debtToEquity??'N/A'} · Cash runway: ${bs.runwayMonths??'N/A'} months</p><p>Self-declared provisional financial statement, not an audited balance sheet. Statutory financial statements require a practising Chartered Accountant's certification.</p>`;
 downloadLetterBlob(await letterPdf(wrapLetter(body,companyName,'draft')),`${companyName}-balance-sheet`);
}
export async function downloadValuationSheetPdf(opts:{reportCode:string;status:string;verifiedValuation?:number|null;input:ValuationInput;summary:ValuationSummary;signatures:VerifierSignature[]}) {
 const {input,summary,status,signatures,reportCode}=opts;
 const verified=status==='verified'&&signatures.some(s=>s.decision==='verified');
 const last=verified?signatures.filter(s=>s.decision==='verified').at(-1):null;
 let body=`<h1>${esc(input.companyName)} — Valuation Sheet</h1><p>${esc(input.entityKind)} · ${esc(input.category)} · ${esc(input.sector)}</p>`+
 table('Valuation summary', [['Recommended valuation',verified?opts.verifiedValuation??summary.recommendedValuation:summary.recommendedValuation],['Indicative range',`${inr(summary.rangeMin)} – ${inr(summary.rangeMax)}`],['Confidence',summary.confidence],['Funding ask',input.fundingAsk],['Implied dilution',`${summary.impliedDilutionPct??'N/A'}%`],['Balance sheet NAV',summary.balanceSheet.netAssetValue]]);
 body+='<h2>Methodology</h2>'+summary.methods.map(m=>`<h3>${esc(m.name)} · ${m.weight}% · ${inr(m.value)}</h3><p>${esc(m.formula)}</p><p>${esc(m.rationale)}</p>`).join('');
 body+=table('Financial summary', [['Annual revenue',input.annualRevenue],['EBITDA',summary.balanceSheet.ebitda],['Total assets',summary.balanceSheet.totalAssets],['Total liabilities',summary.balanceSheet.totalLiabilities]]);
 body+='<h2>Assumptions & limitations</h2>'+[...summary.assumptions,...summary.limitations].map(s=>`<p>${esc(s)}</p>`).join('');
 body+='<h2>Review history & authorised signatures</h2>';
 body+=signatures.length?signatures.map(s=>{const image=s.decision==='verified'?safeSignature(s.signature_image):null;const stamp=s.decision==='verified'?safeSignature(s.stamp_image):null;return `<section class="signature"><h3>${esc(s.signer_name)} · ${esc(s.role.toUpperCase())}</h3><p>${esc(s.designation)} · ${esc(s.decision)} · ${inr(s.verified_valuation)}</p>${s.decision==='verified'?(image?`<img src="${image}" alt="Signature" width="180" height="58">`:`<p>${esc(s.signature_text)}</p>`):''}${stamp?`<img src="${stamp}" alt="Stamp" width="80" height="80">`:''}<p>Signed: ${esc(s.signed_at)} · Seal: ${esc(s.verification_hash)}</p><p>${esc(s.remarks)}</p></section>`;}).join(''):'<p>Awaiting RM / Jury / Admin verification.</p>';
 const html=wrapLetter(body,input.companyName,verified?'approved':'draft',reportCode,reportCode,{watermark:verified?null:'UNVERIFIED',...(last?{contact:{name:last.signer_name,designation:last.designation,email:last.email??'',phone:last.phone??''}}:{})});
 downloadLetterBlob(await letterPdf(html),`${input.companyName}-${reportCode}`);
}
