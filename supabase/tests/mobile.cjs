const {chromium,devices}=require('playwright-core');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:4533/unhyu-manager/';
const A={id:'d47f1fe8-ac82-465d-81db-64cba22026b4',email:'one@example.test',aud:'authenticated'};
const B={id:'371f09b2-1c31-443b-ba72-8e3e36f6db66',email:'two@example.test',aud:'authenticated'};
const accounts=[A,B], rows=[];
const day='2026-12-22', rk='unhyu-manager-records', sk='unhyu-manager-settings';
const settings={isSetupCompleted:true,currentUnhyu:5,carryOverUnhyu:0,firstHalfAnnual:2,secondHalfAnnual:3,specialVacation:1,birthdayMonth:4,birthdayDay:1,birthdayCalendarType:'solar',birthdayLeapMonth:false,annualVacationByYear:{}};
const record={id:'synthetic',date:day,productWork:'day',carWork:'day',productPoint:1,carPoint:1,difference:0,absence:false,vacationType:'none',memo:'가짜 근무 기록',createdAt:'',updatedAt:''};
const token=u=>'test.'+Buffer.from(JSON.stringify({sub:u.id,role:'authenticated'})).toString('base64url')+'.test';
const owner=req=>accounts.find(u=>'Bearer '+token(u)===req.headers().authorization);
async function mock(route){
 const req=route.request(), url=new URL(req.url());
 const json=(body,status=200)=>route.fulfill({status,json:body,headers:{'access-control-allow-origin':'*'}});
 if(url.pathname==='/auth/v1/otp') return json({});
 if(url.pathname==='/auth/v1/verify'){
  const user=accounts.find(u=>u.email===req.postDataJSON()?.email);
  return user?json({access_token:token(user),token_type:'bearer',refresh_token:'synthetic-refresh',expires_in:3600,user}):json({message:'Unknown'},400);
 }
 if(!url.pathname.endsWith('/work_backups')) return json({});
 const user=owner(req);
 if(!user) return json({message:'Unauthenticated'},401);
 if(req.method()==='POST'){
   const row=req.postDataJSON();
   if(row.owner_id!==user.id) return json({message:'Owner denied'},403);
   if(!rows.some(r=>r.id===row.id)) rows.unshift({...row,created_at:new Date(Date.now()+rows.length*1000).toISOString()});
   return route.fulfill({status:201,headers:{'access-control-allow-origin':'*'}});
 }
 const selected=rows.filter(r=>r.owner_id===user.id && (!url.searchParams.has('id')||'eq.'+r.id===url.searchParams.get('id'))).map(r=>Object.fromEntries((url.searchParams.get('select')||'id').split(',').map(k=>[k,r[k]])));
 return json((req.headers().accept||'').includes('object+json')?selected[0]:selected);
}
const button=(p,name)=>p.getByRole('button',{name,exact:true});
const login=async(p,u)=>{
 await p.getByLabel('이메일',{exact:true}).fill(u.email);
 await button(p,'인증 코드 받기').click();
 await p.getByLabel('인증 코드',{exact:true}).fill('123456');
 await button(p,'로그인').click();
 await p.getByText('계정: '+u.email).waitFor();
};
const goto=(p,path)=>p.goto(base+'#/'+path);
const read=(p,k)=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),k);
const waitRows=async count=>{for(let i=0;i<80;i++){if(rows.length===count)return;await new Promise(r=>setTimeout(r,150));}throw Error('Wrong snapshot count: '+rows.length);};
(async()=>{
 const bin=(await import('@sparticuz/chromium')).default;
 const browser=await chromium.launch({headless:true,args:bin.args,executablePath:await bin.executablePath()});
 async function device(name,seed=false){
  const ctx=await browser.newContext({...devices[name],timezoneId:'Asia/Seoul',serviceWorkers:'block'});
  await ctx.route('https://unhyu-cloud-test.invalid/**',mock);
  if(seed)await ctx.addInitScript(({settings,record,rk,sk})=>{
   if(!localStorage.getItem(sk)){localStorage.setItem(sk,JSON.stringify(settings));localStorage.setItem(rk,JSON.stringify([record]));}
  },{settings,record,rk,sk});
  const page=await ctx.newPage();page.setDefaultTimeout(12000);
  return {ctx,page};
 }
 async function restoreFresh(name, expectedMemo, snapshotCount){
  const {ctx,page}=await device(name);
  try{
   await goto(page,'cloud-backup');
   assert.equal(await read(page,rk),null,'new browser must start without records');
   await login(page,A);
   await button(page,'내 백업 조회').click();
   await button(page,'이 백업 복원').first().waitFor();
   assert.equal(await button(page,'이 백업 복원').count(),snapshotCount);
   assert.equal(await read(page,rk),null,'login and listing must not restore automatically');
   page.once('dialog',dialog=>dialog.accept());
   await button(page,'이 백업 복원').first().click();
   await page.locator('.home-vacation-grid').waitFor();
   const records=await read(page,rk), restored=await read(page,sk);
   assert.equal(records.length,1);
   assert.equal(records[0].date,day);
   assert.equal(records[0].memo,expectedMemo);
   for(const key of ['firstHalfAnnual','secondHalfAnnual','birthdayMonth','birthdayDay']) assert.equal(restored[key],settings[key],key);
   assert.equal(rows.length,snapshotCount,'restoring must not create a new backup');
  }finally{await ctx.close();}
 }
 try{
 const iphone=await device('iPhone 13',true), p=iphone.page;
 await goto(p,'cloud-backup'); await login(p,A);
 assert.equal(rows.length,0,'login must not imply consent');
 p.once('dialog',d=>d.accept());
 await button(p,'이 기기의 자동백업 켜기').click();
 await waitRows(1);
 await p.getByText('현재 기록의 백업 완료',{exact:true}).waitFor();
 assert.equal(rows[0].payload.records[0].memo,record.memo);

 await goto(p,'input?date='+day);await p.getByRole('textbox',{name:'메모'}).fill('오프라인 수정');
 await iphone.ctx.setOffline(true);
 await button(p,'저장').click(); await p.getByText('저장되었습니다.',{exact:true}).waitFor();
 await p.getByRole('link',{name:/백업 대기 중/}).waitFor();
 assert.equal(rows.length,1);
 await iphone.ctx.setOffline(false);
 await waitRows(2);
 assert.equal(rows[0].payload.records[0].memo,'오프라인 수정');
 console.log('PASS: opt-in initial upload, offline local save, reconnect uploads latest snapshot');

 await restoreFresh('iPhone 13','오프라인 수정',2);
 console.log('PASS: iPhone -> fresh iPhone, latest records and settings restored');

 const android=await device('Pixel 7'), d=android.page;
 await goto(d,'cloud-backup');await login(d,A);
 await button(d,'내 백업 조회').click();
 await d.getByText(/근무 기록 1건/).first().waitFor();
 assert.equal(await button(d,'이 백업 복원').count(),2);
 assert.equal(rows.length,2,'fresh login must not upload empty data');
 d.once('dialog',dialog=>dialog.accept());
 await button(d,'이 백업 복원').first().click();
 await d.locator('.home-vacation-grid').waitFor();
 assert.equal((await read(d,rk))[0].memo,'오프라인 수정');
 await goto(d,'cloud-backup');
 d.once('dialog',dialog=>dialog.accept());
 await button(d,'이 기기의 자동백업 켜기').click();
 await waitRows(3);
 await goto(d,'input?date='+day);
 await d.getByRole('textbox',{name:'메모'}).fill('안드로이드 수정');
 await button(d,'저장').click();
 await waitRows(4);

 await restoreFresh('Pixel 7','안드로이드 수정',4);
 console.log('PASS: Android -> fresh Android, latest records and settings restored');

 const fresh=await device('iPhone 13'), n=fresh.page;
 await goto(n,'cloud-backup');await login(n,A);await button(n,'내 백업 조회').click();
 await button(n,'이 백업 복원').first().waitFor();
 n.once('dialog',dialog=>dialog.accept());
 await button(n,'이 백업 복원').first().click();
 await n.locator('.home-vacation-grid').waitFor();
 assert.equal((await read(n,rk))[0].memo,'안드로이드 수정');
 assert.equal(rows.length,4);
 console.log('PASS: iPhone browser profile -> Android -> fresh iPhone, explicit restore only');

 await goto(d,'cloud-backup'); await button(d,'로그아웃').click(); await login(d,B);
 await button(d,'이 기기의 자동백업 켜기').click();
 await d.getByText(/다른 백업 계정에 연결돼/).waitFor();
 assert.equal(rows.length,4,'switching accounts on one device cannot copy the previous account data');
 const other=await device('Pixel 7'), o=other.page;
 await goto(o,'cloud-backup');await login(o,B);await button(o,'내 백업 조회').click();
 await o.getByText('이 계정에 저장된 백업이 없습니다.',{exact:true}).waitFor();
 assert.equal(await button(o,'이 백업 복원').count(),0);
 console.log('PASS: second account cannot see first account snapshots');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
