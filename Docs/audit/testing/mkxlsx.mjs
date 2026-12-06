import ExcelJS from 'exceljs'
import fs from 'node:fs'
const T=[]
let n=0
const add=(role,module,test,expected,actual,status,evidence,defect='')=>T.push({id:'T-'+String(++n).padStart(3,'0'),role,module,test,expected,actual,status,evidence,defect})
const P='Pass',F='Fail',B='Blocked'
// Auth / session
add('8 demo roles','Auth','Demo login via API for buyer, seller, field, executive, auction, finance, sub, ceo','200 + tokens','200 + tokens for all 8',P,'rbac.mjs')
add('anon','Auth','Break-glass credential from bundle (super@gmail.com)','Rejected on live API','401 invalid_credentials',P,'rbac.mjs')
add('anon','Auth','Wrong password / unknown user','401 generic message','401 invalid_credentials (same text)',P,'t9.mjs')
add('anon','Auth','Empty identifier','400','400 User ID is required',P,'t9.mjs')
add('anon','Auth','SQL-style identifier','401, no error leak','401',P,'t9.mjs')
add('buyer','Auth','Refresh token rotation','New pair issued','200 new pair',P,'t9.mjs')
add('buyer','Auth','Reuse of old refresh token','Rejected','401 session_expired',P,'t9.mjs')
add('buyer','Auth','Refresh after logout','Rejected','401',P,'t9.mjs')
add('buyer','Auth','Access token after logout','401 immediately','200 until 15 min expiry',F,'t9.mjs','FB-018')
add('anon','Auth','JWT alg=none','401','401',P,'t9.mjs')
add('anon','Auth','JWT payload tampered (role super_admin)','401','401',P,'t9.mjs')
add('anon','Auth','Shared dev password not present in public bundle','Absent','<DEMO_PASSWORD> x2, <BREAK_GLASS_PASSWORD>, super@gmail.com present in index-Fk345i6O.js',F,'curl grep','FB-006')
add('anon','Auth','Public page offers one-click login to every role','Not offered in production','Quick demo access grid present',F,'auth3.png','FB-006')
add('guest','Auth','Self registration creates a server account','POST register, row created','No API call; any OTP accepted; no account (login 401)',F,'p13.mjs','FB-007')
add('guest','Auth','Forgot password / password reset by email','Reset email flow','Not tested (no mail provider visible; /api/auth/reset is admin-only)',B,'','')
// RBAC matrix (API)
const eps=['/api/home','/api/buyer/<own>','/api/buyer/<other role>','/api/seller/<own>','/api/seller/<other>','/api/field/<own>','/api/field/<other>','/api/exec','/api/auction','/api/finance','/api/sub','/api/admin','/api/ceo','/api/auth/me','/api/uploads (no params)','/api/cms/blocks','/api/cms/changes','/api/cms/sections']
for(const e of eps) add('9 principals (anon + 8 roles)','RBAC (API)',`GET ${e} per role`,'Only intended roles get 200','Matches intended access for all 9 principals',P,'rbac.mjs (171 probes)')
add('anon','Disclosure','GET /api/home exposes only public data','No personal data','users[] with 122 names/firms/cities/bidderIds',F,'e2.mjs','FB-011')
add('super_admin','RBAC (API)','/api/admin as super_admin','200','No working super_admin credential on live API',B,'rbac.mjs','')
// Bidding
add('buyer','Bidding','First valid bid at start rate (funded buyer)','Accepted','Accepted (buyer had NO EMD) ',F,'t4.mjs','FB-001')
add('seller','Bidding','Seller bids on own lot','Refused','200 accepted',F,'t4.mjs','FB-001')
add('finance_admin','Bidding','Staff role bids','Refused','200 accepted',F,'t4.mjs','FB-001')
add('ceo','Bidding','Staff role bids','Refused','200 accepted',F,'t4.mjs','FB-001')
add('field_exec','Bidding','Staff role bids','Refused','200 accepted',F,'t4.mjs','FB-001')
add('buyer','Bidding','Bid by buyer with no EMD on the lot','Refused (EMD required)','Accepted; later won lot and delivery order created',F,'t4.mjs, t8b.mjs','FB-001')
add('buyer','Bidding','Bid below minimum','409','409 Minimum next bid is 1300',P,'t4.mjs')
add('buyer','Bidding','Non-numeric rate "1400abc"','400','400',P,'t4.mjs')
add('buyer','Bidding','Negative rate','Validation error','409 minimum message',P,'t4.mjs')
add('buyer','Bidding','Null rate','400 validation','409 minimum message (null coerced to 0)',F,'t4.mjs','FB-014')
add('buyer','Bidding','Rate 1e15','4xx validation','500 ER_WARN_DATA_OUT_OF_RANGE',F,'t4.mjs','FB-014')
add('buyer','Bidding','Off-increment rate 1301 (step 50)','Per business rule (decision)','Accepted',F,'t5.mjs','FB-015')
add('buyer','Bidding','Fractional rate 1351.555','Rejected or rounded','Accepted as 1351.555',F,'t5.mjs','FB-015')
add('buyer','Bidding','Nonexistent lot id','404','404',P,'t4.mjs')
add('buyer','Bidding','SQL-style lot id','404','404',P,'t4.mjs')
add('buyer','Bidding','5 identical parallel bids','One accepted','One accepted, four 409',P,'t5.mjs')
add('3 roles','Bidding','3 users bid same rate in parallel','One accepted','One accepted, two 409',P,'t5.mjs')
add('buyer','Bidding','Anti-snipe extension','Close extended','endsAt moved +2 min, extensions=1',P,'t5.mjs')
add('buyer','Bidding','Bid after close','Refused','409 Lot is not live',P,'t8b.mjs')
add('system','Auction engine','Scheduler closes due lot','Lot becomes sold/unsold/sta','Lot status sold, H1 5000',P,'t8b.mjs')
add('system','Auction engine','Reserve comparison at close','sold only if H1 >= reserve','Sold (5000 >= 1500). Below-reserve path not exercised',P,'t8b.mjs')
add('system','Auction engine','Delivery order created for winner','Order with value, GST, TCS','materialValue 50000, GST 9000, TCS 500',P,'t8b.mjs')
add('buyer','Notifications','Winner notified','Notification row','"You won QA-LOT-2"',P,'t8b.mjs')
add('seller','Notifications','Seller notified on sale','Notification','Not checked',B,'','')
add('buyer','Disclosure','Other bidders pseudonymised in buyer feed','Pseudonym','rival-<hash>',P,'t5.mjs')
add('seller','Lot control','Edit own live lot reserve/increment/start/end','403','200; values changed (endsAt 2031)',F,'t6.mjs','FB-002')
add('buyer','EMD','Set emd_funded via /api/selections without paying','Ignored','Stored emd_funded=1, wallet unchanged',F,'t6.mjs','FB-003')
add('buyer','Wallet','POST /api/wallet/credit as buyer','403','403',P,'t6.mjs')
add('buyer','Scheduler','POST /api/jobs/tick as buyer','403','403',P,'t6.mjs')
add('buyer','Settings','POST /api/settings/* as buyer','403','403',P,'t6.mjs')
add('seller','Lots','Create lot via /api/mutate (customer insert)','Lot created pending_inspection','500 ER_NO_DEFAULT_FOR_FIELD',F,'t2.mjs','FB-005')
add('auction_manager','Lots','Staff creates catalogue + lots via /api/mutate','200','200 rowsAffected 3',P,'t3.mjs')
// Uploads
add('seller','Uploads','Upload valid PNG to own lot','200','200',P,'t10.mjs')
add('seller','Uploads','Upload photo onto another seller\'s lot','403','200, visible publicly',F,'t10.mjs','FB-012')
add('seller','Uploads','HTML body with .png name','415','415',P,'t10.mjs')
add('seller','Uploads','Traversal filename','Sanitised','".etcpasswd.pdf"',P,'t10.mjs')
// headers
add('anon','Headers','API security headers','nosniff, frame deny, CSP','Present',P,'curl')
add('anon','Headers','CORS with foreign origin','No ACAO header','No ACAO header',P,'curl')
add('anon','Headers','HTML host HSTS + CSP','Present','Absent',F,'curl','FB-013')
add('anon','Headers','Source map / dotfiles reachable','404 / not served','200 text/html SPA fallback (no leak)',F,'curl','FB-013')
// UI
add('guest','UI','Public catalogue detail renders (4 real ids + QA)','Page renders','White screen, TypeError reading length',F,'p3.mjs','FB-008')
add('guest','UI','Unknown catalogue id','Not-found page','Not-found page',P,'p3.mjs')
add('guest','UI','Marketplace, auth page render','Renders','Renders',P,'p1.mjs')
add('seller','UI','Unverified seller blocked from submitting a lot','Submit disabled','Disabled with banner',P,'p5.mjs')
add('seller','UI','KYC: GSTIN "123" / PAN "ABC"','Validation error','Accepted',F,'p7.mjs','FB-009')
add('seller','UI','KYC: PAN mismatching GSTIN','Rejected','Accepted',F,'p7.mjs','FB-009')
add('seller','UI','KYC: document attach','File chooser + upload','Toggle to attached with no upload',F,'p9.mjs','FB-009')
add('seller','UI','KYC: bank account non-numeric','Rejected','Rejected (submit disabled)',P,'p10.mjs')
add('seller','UI','KYC submit persists','kycStatus submitted','UI says under review; 403; me.kycStatus none',F,'p10.mjs','FB-004')
add('buyer','UI','Deposit claim persists','Claim visible to Finance','UI shows Under review; 403; nothing stored',F,'p15.mjs','FB-004')
add('guest','UI','Sign-in page content claims','Accurate','Unsubstantiated certification/KYC/escrow claims',F,'auth3.png','FB-010')
// route probes summarised
const d=JSON.parse(fs.readFileSync('crawl.json','utf8'))
let probes=0,rend=0,red=0,blank=0
for(const rows of Object.values(d)) for(const r of rows.filter(x=>x.route!=='LOGIN')){probes++;const f=(r.final||'').split('?')[0];if(r.len<80)blank++;else if(f&&f!==r.route.split('?')[0])red++;else rend++}
const wb=new ExcelJS.Workbook()
const ws=wb.addWorksheet('Test cases')
ws.columns=[{header:'Test ID',key:'id',width:9},{header:'Role',key:'role',width:20},{header:'Module',key:'module',width:16},{header:'Test',key:'test',width:55},{header:'Expected',key:'expected',width:34},{header:'Actual',key:'actual',width:48},{header:'Status',key:'status',width:9},{header:'Evidence',key:'evidence',width:22},{header:'Defect',key:'defect',width:9}]
T.forEach(t=>ws.addRow(t));ws.getRow(1).font={bold:true};ws.views=[{state:'frozen',ySplit:1}];ws.autoFilter='A1:I1'
ws.eachRow((r,i)=>{if(i>1){const s=r.getCell('status').value;r.getCell('status').fill={type:'pattern',pattern:'solid',fgColor:{argb:s==='Pass'?'FFC6EFCE':s==='Fail'?'FFFFC7CE':'FFFFEB9C'}}}})
const sum=wb.addWorksheet('Coverage summary')
const cnt=s=>T.filter(t=>t.status===s).length
sum.addRows([['Functional / security test cases recorded',T.length],['Passed',cnt(P)],['Failed',cnt(F)],['Blocked / not executed',cnt(B)],[],['UI route probes (121 routes x 9 personas)',probes],['  rendered at requested route',rend],['  redirected (denied or role home)',red],['  blank (19 /home/* guest pages per persona after app crash FB-008, 171 total)',blank],[],['Note','Route probes are access/render observations, not pass/fail functional tests. The 171 blank results are a cascade from FB-008 and are not independent findings.'],['Note','No readiness percentage is claimed. See 10 - Audit Progress for what is untested.']])
sum.getColumn(1).width=70;sum.getColumn(2).width=12
const nt=wb.addWorksheet('Not tested')
nt.columns=[{header:'Area',key:'a',width:42},{header:'Reason',key:'r',width:80}]
const nots=[['UI workflows C-G end to end (watchlist, UI bidding, completion, payment verification, invoices, refunds, disputes, withdrawals)','Cross-user UI chains blocked/guarded by FB-004 (customer writes fail) and not reached in session 1'],['Exec lot approval, catalogue builder, publish by UI','Not reached; staff created catalogue by API instead'],['Finance deposit verification, commission, invoices, reconciliation','Needs a persisted deposit claim (FB-004); not reached'],['Sub-Admin seller verification approve/reject/suspend states','Needs a persisted KYC submission (FB-004)'],['CEO approvals / delegation, Super Admin screens','No working super_admin credential on live API; CEO UI not exercised beyond route access'],['Responsive layouts, accessibility (WCAG), keyboard navigation','Not executed'],['Load / concurrency beyond 5 parallel bids','No approval for load testing; only 5-10 parallel requests used'],['XSS via stored fields (firm name payload)','Not submitted because KYC persistence fails; re-test after FB-004'],['Forged audit rows, role self-escalation, wallet overwrite, finance credit without maker-checker','Intrusive scope was cut off in the instructions; held back pending confirmation'],['Notification channels (email/SMS/WhatsApp), real payment gateway, webhooks','No integration visible; wallet is manual UTR claims'],['Backups, restore, monitoring, CI/CD, DB indexes','No infrastructure access'],['Kannada language, Karnataka districts master data','Content review only; see doc 05']]
nots.forEach(x=>nt.addRow({a:x[0],r:x[1]}))
await wb.xlsx.writeFile('S:/FamySys/MetalBid/Docs/audit/03 — Test Cases and Results.xlsx')
console.log({total:T.length,pass:cnt(P),fail:cnt(F),blocked:cnt(B),probes,rend,red,blank})
