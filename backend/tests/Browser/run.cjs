/* Browser acceptance tests use only a temporary SQLite database and an isolated Chrome profile. */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');
const WebSocket = require('../../../frontend/node_modules/ws');
const root = path.resolve(__dirname, '../..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'hanaply-browser-'));
const testStorage = path.join(temp, 'storage');
for (const directory of ['app/private', 'app/public', 'framework/cache/data', 'framework/cache/locks', 'framework/sessions', 'framework/views', 'logs']) fs.mkdirSync(path.join(testStorage, directory), {recursive:true});
const password = crypto.randomBytes(20).toString('hex');
const database = path.join(temp, 'database.sqlite');
const payoutMode = process.argv.includes('--payouts-only');
const xenditCheckoutMode = process.argv.includes('--xendit-checkout-only');
const mobileBookingsMode = process.argv.includes('--mobile-bookings-only');
const mobileMessagingMode = process.argv.includes('--mobile-messaging-only');
const mobileOnboardingMode = process.argv.includes('--mobile-onboarding-only');
const mobilePaymentsMode = process.argv.includes('--mobile-payments-only');
const mobileSettingsMode = process.argv.includes('--mobile-settings-only');
const mobileMode = process.argv.includes('--mobile-only') || mobileBookingsMode || mobileMessagingMode || mobileOnboardingMode || mobilePaymentsMode || mobileSettingsMode;
const frontendOrigin = mobileMode ? 'http://localhost:8081' : 'http://localhost:3000';
const mobileEnv = path.resolve(root, '../mobile/.env');
const apiOrigin = mobileMode ? new URL(process.env.EXPO_PUBLIC_API_URL || (fs.existsSync(mobileEnv) ? fs.readFileSync(mobileEnv, 'utf8').match(/^EXPO_PUBLIC_API_URL\s*=\s*["']?([^\r\n"']+)/m)?.[1]?.trim() : null) || 'http://10.0.2.2:8000').origin : 'http://localhost:8000';
const apiOrigins = [...new Set([apiOrigin, ...(mobileOnboardingMode || mobilePaymentsMode || mobileSettingsMode ? ['http://localhost:8000'] : [])])];
const backendPort = 18000 + crypto.randomInt(20000);
const testApiUrl = url => { const origin = apiOrigins.find(origin => url.startsWith(origin + '/')); if (!origin) throw new Error('Unexpected API origin'); return url.replace(origin, 'http://localhost:' + backendPort); };
fs.writeFileSync(database, '');
const documentFile = path.join(temp, 'identity.pdf');
const photoFile = path.join(temp, 'avatar.png');
fs.writeFileSync(photoFile, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'));
const pdfText='BT /F1 16 Tf 25 120 Td (Hanaply test document) Tj ET';
const pdfObjects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 180] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',`<< /Length ${pdfText.length} >>\nstream\n${pdfText}\nendstream`];
let pdf='%PDF-1.4\n';const offsets=[0];for(let i=0;i<pdfObjects.length;i++){offsets.push(Buffer.byteLength(pdf));pdf+=`${i+1} 0 obj\n${pdfObjects[i]}\nendobj\n`;}
const xref=Buffer.byteLength(pdf);pdf+='xref\n0 6\n0000000000 65535 f \n'+offsets.slice(1).map(offset=>String(offset).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
fs.writeFileSync(documentFile,pdf);
const env = { ...process.env, HANAPLY_BROWSER_TEST: '1', HANAPLY_BROWSER_PASSWORD: password, HANAPLY_BROWSER_PAYOUTS:payoutMode?'1':'0', HANAPLY_BROWSER_PAGINATION:process.argv.includes('--verification-only')?'1':'0', APP_ENV: 'local', APP_DEBUG: 'false', DB_CONNECTION: 'sqlite', DB_DATABASE: database, DB_URL: '', LARAVEL_STORAGE_PATH:testStorage, JWT_SECRET:crypto.randomBytes(64).toString('hex'), SESSION_DRIVER: 'file', SESSION_DOMAIN: 'localhost', SESSION_SECURE_COOKIE: 'false', CACHE_STORE: 'file', XENDIT_SECRET_KEY:'', XENDIT_WEBHOOK_TOKEN:'', XENDIT_LIVEMODE:'false', XENDIT_PAYOUTS_ENABLED:'false' };
if (process.argv.includes('--documentation-only')) env.SANCTUM_STATEFUL_DOMAINS = 'localhost:3000,localhost:8000,localhost:' + backendPort;
if(xenditCheckoutMode){env.HANAPLY_BROWSER_CHECKOUT='1';env.HANAPLY_BROWSER_SESSION=process.argv.find(arg=>arg.startsWith('--session-id='))?.slice(13)||'';delete env.XENDIT_SECRET_KEY;delete env.XENDIT_WEBHOOK_TOKEN;}
const phpFlags = ['-d', 'variables_order=EGPCS'];
if (mobileMode) env.HANAPLY_BROWSER_MOBILE = '1';
if (mobileBookingsMode) env.HANAPLY_BROWSER_MOBILE_BOOKINGS = '1';
if (mobileMessagingMode) env.HANAPLY_BROWSER_MOBILE_MESSAGING = '1';
if (mobileOnboardingMode) env.HANAPLY_BROWSER_MOBILE_ONBOARDING = '1';
if (mobilePaymentsMode) env.HANAPLY_BROWSER_MOBILE_PAYMENTS = '1';
if (mobileSettingsMode) env.HANAPLY_BROWSER_MOBILE_SETTINGS = '1';
const fixture = spawnSync('php', [...phpFlags, 'tests/Browser/fixtures.php'], { cwd: root, env, encoding: 'utf8', windowsHide: true });
if (fixture.status !== 0) throw new Error('Browser fixture setup failed: ' + fixture.stderr + fixture.stdout);
let backendRouter=path.join(root,'vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php');
if(payoutMode){
  backendRouter=path.join(temp,'payout-test-router.php');
  fs.writeFileSync(backendRouter,`<?php
require ${JSON.stringify(path.join(root,'vendor/autoload.php').replaceAll('\\','/'))};
$app=require ${JSON.stringify(path.join(root,'bootstrap/app.php').replaceAll('\\','/'))};
$app->booted(function(){
  if(getenv('HANAPLY_BROWSER_TEST')!=='1'||config('database.default')!=='sqlite'||!str_contains(config('database.connections.sqlite.database'),'hanaply-browser-'))throw new RuntimeException('Isolated payout fixtures required');
  config(['xendit.secret_key'=>'xnd_development_browser','xendit.livemode'=>false,'xendit.payouts.enabled'=>true]);
  Illuminate\\Support\\Facades\\Http::preventStrayRequests();
  Illuminate\\Support\\Facades\\Http::fake(function($request){
    $attempt=Illuminate\\Support\\Facades\\DB::table('worker_payout_attempts')->latest('id')->first();
    if(!$attempt)throw new RuntimeException('No isolated payout attempt');
    $payout=Illuminate\\Support\\Facades\\DB::table('worker_payouts')->find($attempt->payout_id);
    $transfer=['payout_id'=>'po-11111111-1111-4111-8111-111111111111','business_id'=>'browser_business',
      'recipient'=>json_decode(Illuminate\\Support\\Facades\\Crypt::decryptString($attempt->recipient_snapshot),true),
      'source_currency'=>'PHP','destination_currency'=>'PHP','destination_amount'=>(int)$attempt->amount_centavos,
      'reference_id'=>$attempt->reference_number,'processor_reference'=>'TESTTRANSFER'.$attempt->id,'status'=>$request->method()==='POST'?'REQUESTED':'SUCCEEDED'];
    if($request->url()==='https://api.xendit.co/v3/payouts'&&$request->method()==='POST')return Illuminate\\Support\\Facades\\Http::response($transfer,201);
    if(str_starts_with($request->url(),'https://api.xendit.co/v3/payouts/')&&$request->method()==='GET')return Illuminate\\Support\\Facades\\Http::response($transfer);
    throw new RuntimeException('Unexpected provider request in isolated browser test');
  });
});
$app->handleRequest(Illuminate\\Http\\Request::capture());
`);
}
if (mobilePaymentsMode) {
  backendRouter = path.join(temp, 'mobile-payment-test-router.php');
  fs.writeFileSync(backendRouter, `<?php
require ${JSON.stringify(path.join(root, 'vendor/autoload.php').replaceAll('\\', '/'))};
$app=require ${JSON.stringify(path.join(root, 'bootstrap/app.php').replaceAll('\\', '/'))};
$app->booted(function(){
  if(getenv('HANAPLY_BROWSER_MOBILE_PAYMENTS')!=='1'||config('database.default')!=='sqlite'||!str_contains(config('database.connections.sqlite.database'),'hanaply-browser-'))throw new RuntimeException('Isolated mobile payment fixtures required');
  config(['xendit.secret_key'=>'xnd_development_browser','xendit.livemode'=>false,'xendit.payouts.enabled'=>true]);
  Illuminate\\Support\\Facades\\Http::preventStrayRequests();
  Illuminate\\Support\\Facades\\Http::fake(function($request){
    $database=Illuminate\\Support\\Facades\\DB::class;
    if(str_contains($request->url(),'/v3/payouts')){
      $attempt=$database::table('worker_payout_attempts')->latest('id')->first();
      if(!$attempt)throw new RuntimeException('No isolated transfer attempt');
      return Illuminate\\Support\\Facades\\Http::response(['payout_id'=>'po-11111111-1111-4111-8111-111111111111','business_id'=>'browser_business',
        'recipient'=>json_decode(Illuminate\\Support\\Facades\\Crypt::decryptString($attempt->recipient_snapshot),true),
        'source_currency'=>'PHP','destination_currency'=>'PHP','destination_amount'=>(int)$attempt->amount_centavos,
        'reference_id'=>$attempt->reference_number,'processor_reference'=>'SandboxTransferProof',
        'status'=>$request->method()==='GET'&&file_exists(${JSON.stringify(path.join(temp, 'payout-succeeded').replaceAll('\\', '/'))})?'SUCCEEDED':'REQUESTED'],$request->method()==='POST'?201:200);
    }
    $checkout=$database::table('payment_checkouts')->where('provider','Xendit')->latest('id')->first();
    if(!$checkout)throw new RuntimeException('No isolated checkout');
    $payment=$database::table('payments')->where('payment_id',$checkout->payment_id)->first();
    if(str_contains($request->url(),'/v3/payments/'))return Illuminate\\Support\\Facades\\Http::response([
      'payment_id'=>'py-11111111-1111-4111-8111-111111111111','business_id'=>'browser_business','type'=>'PAY','payment_request_id'=>'pr-browser-original',
      'currency'=>'PHP','country'=>'PH','status'=>'SUCCEEDED','request_amount'=>(float)$payment->amount,
      'captures'=>[['capture_id'=>'cap-browser-original','capture_amount'=>(float)$payment->amount,'capture_timestamp'=>now()->toIso8601String()]]]);
    if(str_starts_with($request->url(),'https://api.xendit.co/sessions')){
      $paid=$request->method()==='GET'&&file_exists(${JSON.stringify(path.join(temp, 'provider-paid').replaceAll('\\', '/'))});
      return Illuminate\\Support\\Facades\\Http::response(['payment_session_id'=>'ps-11111111-1111-4111-8111-111111111111',
        'reference_id'=>$checkout->reference_number,'business_id'=>'browser_business','session_type'=>'PAY','mode'=>'PAYMENT_LINK',
        'currency'=>'PHP','country'=>'PH','amount'=>(float)$payment->amount,'status'=>$paid?'COMPLETED':'ACTIVE',
        'payment_link_url'=>'https://checkout-staging.xendit.co/sessions/ps-11111111-1111-4111-8111-111111111111',
        'payment_id'=>$paid?'py-11111111-1111-4111-8111-111111111111':null,'payment_request_id'=>'pr-browser-original'],$request->method()==='POST'?201:200);
    }
    throw new RuntimeException('Unexpected external request in isolated payment test');
  });
});
$app->handleRequest(Illuminate\\Http\\Request::capture());
`);
}
const server = spawn('php', [...phpFlags, '-S', '127.0.0.1:' + backendPort, backendRouter], { cwd: path.join(root, 'public'), env, windowsHide: true, stdio: 'ignore' });
const chromePath = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const profile = path.join(temp, 'chrome');
const chrome = spawn(chromePath, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
let socket, seq = 0;
const pending = new Map();
const apiRequests = new Map();
const apiFailures = [];
const skeletonHoldPaths = new Set(), skeletonHeld = new Map();
const portalCatalogPaths = new Set();
const observedApiOrigins = new Set();
const mobileNetwork = { holdNextSend: false, dropNextSendResponse: false, held: [], mutations: [],
  async release() { for (const request of this.held.splice(0)) await command('Fetch.continueRequest', { requestId: request.requestId, url: testApiUrl(request.request.url) }); } };
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(action, message) { for (let i = 0; i < (mobileMode ? 200 : 100); i++) { try { if (await action()) return; } catch {} await sleep(150); } throw new Error(message); }
function command(method, params = {}, timeout = 20000, sessionId) { return new Promise((resolve, reject) => { const id = ++seq; const timer = setTimeout(() => { pending.delete(id); reject(new Error('CDP timeout: ' + method)); }, timeout); pending.set(id, { resolve: value => { clearTimeout(timer); resolve(value); }, reject }); socket.send(JSON.stringify({ id, method, params, ...(sessionId ? {sessionId} : {}) })); }); }
async function evaluate(expression, timeout = 20000) { const value = await command('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, timeout); if (value.exceptionDetails) throw new Error(value.exceptionDetails.exception?.description || 'Browser evaluation failed'); return value.result.value; }
async function text(value) { await until(() => evaluate(`document.body.innerText.includes(${JSON.stringify(value)})`), 'Missing browser text: ' + value); }
async function click(name) { await until(() => evaluate(`(()=>{const button=Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()===${JSON.stringify(name)}&&!b.disabled);if(!button)return false;button.click();return true;})()`), 'Missing button: ' + name); }
async function label(name, value) { await until(() => evaluate(`(()=>{const label=Array.from(document.querySelectorAll('label')).find(l=>l.textContent.includes(${JSON.stringify(name)}));const element=label?.querySelector('input,textarea,select');if(!element)return false;Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element),'value').set.call(element,${JSON.stringify(value)});element.dispatchEvent(new Event('input',{bubbles:true}));element.dispatchEvent(new Event('change',{bubbles:true}));return true;})()`), 'Missing field: ' + name); }
async function chooseMapPoint(touch=false){
  await until(()=>evaluate(`Boolean(document.querySelector('.ho-location-map.leaflet-container'))`),'Location map did not initialize');await sleep(200);
  const position=await evaluate(`(()=>{const r=document.querySelector('.ho-location-map').getBoundingClientRect();return {x:r.left+r.width/2+30,y:r.top+r.height/2-15};})()`);
  if(touch){await command('Emulation.setTouchEmulationEnabled',{enabled:true});await command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:position.x,y:position.y,radiusX:1,radiusY:1,force:1}]});await command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
  else{await command('Input.dispatchMouseEvent',{type:'mousePressed',...position,button:'left',clickCount:1});await command('Input.dispatchMouseEvent',{type:'mouseReleased',...position,button:'left',clickCount:1});}
  await until(()=>evaluate(`document.querySelector('output[aria-label="Selected map coordinates"]').textContent.includes(',')`),'Map selection did not update coordinates');
  return evaluate(`document.querySelector('output[aria-label="Selected map coordinates"]').textContent.split(',').map(Number)`);
}
async function navigate(route) {
  const clicked = await evaluate(`(()=>{const link=Array.from(document.querySelectorAll('a')).find(link=>link.origin===${JSON.stringify(frontendOrigin)}&&link.pathname===${JSON.stringify(route)});if(!link)return false;link.click();return true;})()`);
  if (!clicked) await command('Page.navigate', { url: frontendOrigin + route });
  await until(() => evaluate('document.readyState === "complete"'), 'Page did not load');
}
async function login(role) {
  await navigate('/login');
  let response;
  for(let attempt=0;attempt<2;attempt++){
    response = await evaluate(`(async()=>{await fetch('http://localhost:8000/sanctum/csrf-cookie',{credentials:'include'});const cookie=document.cookie.split('; ').find(c=>c.startsWith('XSRF-TOKEN='));const response=await fetch('http://localhost:8000/login',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json','Accept':'application/json','X-XSRF-TOKEN':cookie?decodeURIComponent(cookie.slice(11)):''},body:JSON.stringify({email:${JSON.stringify(role+'@browser.example.test')},password:${JSON.stringify(password)}})});return {status:response.status,retryAfter:Number(response.headers.get('Retry-After'))};})()`);
    if(response.status!==429||attempt===1)break;
    const retryAfter=response.retryAfter||60;
    if(!Number.isFinite(retryAfter)||retryAfter<1||retryAfter>60)throw new Error('Unexpected login retry interval');
    console.log('WAIT Login rate limit; retrying in '+retryAfter+' seconds');
    await sleep(retryAfter*1000);
  }
  if (response.status !== 200) throw new Error('Browser login failed for ' + role + ': ' + response.status);
  await navigate('/' + role + '/dashboard'); await text('portal');
}
function pass(message) { console.log('PASS ' + message); }
async function checkJwt() {
  await navigate('/login');
  const result = await evaluate(`(async()=>{
    const call=(method,path,token,body)=>fetch('http://localhost:8000'+path,{method,credentials:'omit',cache:'no-store',headers:{Accept:'application/json','Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});
    const login=await call('POST','/api/v1/auth/login',null,{email:'client@browser.example.test',password:${JSON.stringify(password)}});
    if(login.status!==200)return {login:login.status};
    const original=(await login.json()).data.access_token;
    const tokenAbilities=token=>JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).abilities;
    const me=await call('GET','/api/v1/auth/me',original);
    const catalog=await call('GET','/api/v1/skill-categories',original);
    const category=(await catalog.json()).data?.[0];
    if(!category)return {catalog:catalog.status,category:false};
    const workers=await call('GET','/api/v1/worker-profiles',original);
    const summary=(await workers.json()).data?.[0];
    if(!summary)return {workerProfiles:workers.status,summary:false};
    const details=await call('GET','/api/v1/worker-profiles/'+summary.worker_id+'?include=user,skills',original);
    const detail=(await details.json()).data;
    const ownProfile=await call('GET','/api/v1/auth/me?include=worker_profile',original);
    const own=(await ownProfile.json()).data;
    const invalidInclude=await call('GET','/api/v1/worker-profiles?include=documents',original);
    const filtered=await call('GET','/api/v1/worker-profiles?name=Browser*&verification_status=Pending&is_available=0&include=user&sort=-base_rate,name',original);
    const filteredData=(await filtered.json()).data;
    const nested=await call('GET','/api/v1/skill-categories/'+category.category_id+'/worker-profiles?name=Browser*&verification_status=Pending&include=user,skills&sort=-createdAt',original);
    const nestedData=(await nested.json()).data;
    const invalidFilter=await call('GET','/api/v1/worker-profiles?createdAt=2026-02-30',original);
    const filters={filtered:filtered.status,matchedWorker:filteredData.length===1&&filteredData[0].user.full_name==='Browser Worker',nested:nested.status,categoryScoped:nestedData.length===0,invalidFilter:invalidFilter.status};
    const profiles={list:workers.status,compact:!('bio' in summary)&&!('user' in summary)&&!('skills' in summary),detail:details.status,
      biography:'bio' in detail,publicUser:JSON.stringify(Object.keys(detail.user).sort())===JSON.stringify(['full_name','user_id']),
      skills:Array.isArray(detail.skills),privateDocuments:!('documents' in detail),ownProfile:ownProfile.status,noClientWorker:own.worker_profile===null,invalidInclude:invalidInclude.status};
    const payload={data:{type:'skill-categories',attributes:{category_name:'Browser API Category',description:'Created by an isolated browser test',is_active:false},meta:{reason:'Verify the versioned creation endpoint'}}};
    const forbidden=await call('POST','/api/v1/skill-categories',original,payload);
    const adminLogin=await call('POST','/api/v1/auth/login',null,{email:'admin@browser.example.test',password:${JSON.stringify(password)}});
    if(adminLogin.status!==200)return {adminLogin:adminLogin.status};
    const adminToken=(await adminLogin.json()).data.access_token;
    const created=await call('POST','/api/v1/skill-categories',adminToken,payload);
    if(created.status!==201)return {categoryCreation:created.status};
    const createdCategory=(await created.json()).data;
    const saved=await call('GET','/api/v1/skill-categories/'+createdCategory.category_id,adminToken);
    const duplicate=await call('POST','/api/v1/skill-categories',adminToken,payload);
    const hidden=await call('GET','/api/v1/skill-categories/'+createdCategory.category_id,original);
    const writePath='/api/v1/skill-categories/'+createdCategory.category_id;
    const patchPayload={data:{attributes:{description:'Only this description changed'},meta:{reason:'Verify partial category update'}}};
    const deniedPatch=await call('PATCH',writePath,original,patchPayload);
    const patched=await call('PATCH',writePath,adminToken,patchPayload);
    const patchedData=(await patched.json()).data;
    const patch={denied:deniedPatch.status,status:patched.status,preserved:patchedData?.category_name===createdCategory.category_name&&patchedData?.is_active===false&&patchedData?.description==='Only this description changed'};
    const deniedReplace=await call('PUT',writePath,original,payload);
    const partial=await call('PUT',writePath,adminToken,{data:{type:'skill-categories',attributes:{is_active:false},meta:{reason:'Reject incomplete replacement'}}});
    const replacePayload={data:{type:'skill-categories',attributes:{category_name:'Browser API Replaced',description:null,is_active:false},meta:{reason:'Replace the isolated test category'}}};
    const replaced=await call('PUT',writePath,adminToken,replacePayload);
    const replacedData=(await replaced.json()).data;
    const repeatPut=await call('PUT',writePath,adminToken,replacePayload);
    const repeatData=(await repeatPut.json()).data;
    const deniedDelete=await call('DELETE',writePath,original);
    const deleted=await call('DELETE',writePath,adminToken);
    const missing=await call('GET',writePath,adminToken);
    const repeatDelete=await call('DELETE',writePath,adminToken);
    const lifecycle={deniedReplace:deniedReplace.status,partial:partial.status,replaced:replaced.status,
      replacement:replacedData?.category_id===createdCategory.category_id&&replacedData?.category_name==='Browser API Replaced'&&replacedData?.description===null&&replacedData?.is_active===false,
      repeatPut:repeatPut.status,idempotent:JSON.stringify(replacedData)===JSON.stringify(repeatData),deniedDelete:deniedDelete.status,deleted:deleted.status,missing:missing.status,repeatDelete:repeatDelete.status};
    const adminLogout=await call('POST','/api/v1/auth/logout',adminToken);
    const writes={forbidden:forbidden.status,created:created.status,location:created.headers.get('Location')?.endsWith('/api/v1/skill-categories/'+createdCategory.category_id)===true,
      inactive:createdCategory.is_active===false,saved:saved.status,duplicate:duplicate.status,hidden:hidden.status,logout:adminLogout.status};
    const legacy=await call('GET','/api/me',original);
    const refresh=await call('POST','/api/v1/auth/refresh',original);
    if(refresh.status!==200)return {login:login.status,refresh:refresh.status};
    const replacement=(await refresh.json()).data.access_token;
    const abilities={client:JSON.stringify(tokenAbilities(original))==='[]',admin:['category:create','category:update','category:replace','category:delete'].every(ability=>tokenAbilities(adminToken).includes(ability)),refresh:JSON.stringify(tokenAbilities(replacement))===JSON.stringify(tokenAbilities(original))};
    const oldToken=await call('GET','/api/v1/auth/me',original);
    const refreshed=await call('GET','/api/v1/auth/me',replacement);
    const logout=await call('POST','/api/v1/auth/logout',replacement);
    const loggedOut=await call('GET','/api/v1/auth/me',replacement);
    return {login:login.status,me:me.status,catalog:catalog.status,profiles,filters,writes,lifecycle,patch,abilities,legacy:legacy.status,refresh:refresh.status,rotated:original!==replacement,oldToken:oldToken.status,refreshed:refreshed.status,logout:logout.status,loggedOut:loggedOut.status};
  })()`, 60000);
  const expected={login:200,me:200,catalog:200,profiles:{list:200,compact:true,detail:200,biography:true,publicUser:true,skills:true,privateDocuments:true,ownProfile:200,noClientWorker:true,invalidInclude:422},filters:{filtered:200,matchedWorker:true,nested:200,categoryScoped:true,invalidFilter:422},writes:{forbidden:403,created:201,location:true,inactive:true,saved:200,duplicate:422,hidden:404,logout:200},lifecycle:{deniedReplace:403,partial:422,replaced:200,replacement:true,repeatPut:200,idempotent:true,deniedDelete:403,deleted:200,missing:404,repeatDelete:404},patch:{denied:403,status:200,preserved:true},abilities:{client:true,admin:true,refresh:true},legacy:401,refresh:200,rotated:true,oldToken:401,refreshed:200,logout:200,loggedOut:401};
  if(JSON.stringify(result)!==JSON.stringify(expected))throw new Error('JWT request checks failed: '+JSON.stringify(result));
  pass('JWT login, catalog access, refresh rotation and persistent logout revocation without portal cookies');
  pass('Versioned worker summaries, detail fields, optional user and skills, and private relationship rejection');
  pass('Combined worker filters, nested category scope and invalid date rejection over HTTP');
  pass('Cookie-free Admin JWT category creation, client denial, duplicate validation and inactive category visibility');
  pass('Admin PUT replacement, repeat PUT, DELETE and repeat DELETE; client writes and incomplete PUT rejected');
  pass('PATCH preserves omitted fields and signed token abilities reflect roles and survive refresh');
}
async function checkApiErrors() {
  const result=await evaluate(`(async()=>{
    const checks=[['POST','/api/v1/auth/login',422,{}],['GET','/api/v1/auth/me',401],['GET','/api/v1/no-such-route',404],['POST','/api/v1/worker-profiles',405,{}]];
    const results=[];
    for(const [method,path,status,body] of checks){
      const response=await fetch('http://localhost:8000'+path,{method,credentials:'omit',headers:{Accept:'application/json','Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
      const data=await response.json();
      results.push(response.status===status&&data.status===status&&Array.isArray(data.errors)&&data.errors.length>0&&data.errors.every(error=>error.status===status&&typeof error.message==='string'&&typeof error.source==='string')&&!('trace' in data));
    }
    return results;
  })()`,30000);
  if(result.length!==4||result.some(value=>!value))throw new Error('Versioned API error contract failed: '+JSON.stringify(result));
  pass('Consistent 401, 404, 405 and field validation errors over HTTP');
}
async function checkManagedResources() {
  const result = await evaluate(`(async()=>{
    const call=(method,path,token,body)=>fetch('http://localhost:8000'+path,{method,credentials:'omit',cache:'no-store',headers:{Accept:'application/json','Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});
    const signIn=async role=>{const response=await call('POST','/api/v1/auth/login',null,{email:role+'@browser.example.test',password:${JSON.stringify(password)}});if(response.status!==200)throw new Error('Resource API login failed: '+role+' '+response.status);return (await response.json()).data.access_token;};
    const worker=await signIn('worker');const admin=await signIn('admin');
    const own=await call('GET','/api/v1/auth/me?include=worker_profile',worker);
    const workerId=(await own.json()).data.worker_profile.worker_id;
    const catalog=await call('GET','/api/v1/skill-categories',worker);
    const categoryId=(await catalog.json()).data[0].category_id;
    const reason={reason:'Verify isolated account and skill management'};
    const attributes={full_name:'Managed Browser Worker',email:'managed@browser.example.test',contact_number:'09123456789',role:'worker',account_status:'active',password:${JSON.stringify(password)},password_confirmation:${JSON.stringify(password)}};
    const created=await call('POST','/api/v1/users',admin,{data:{type:'users',attributes,meta:reason}});
    if(created.status!==201)return {createUser:created.status};
    const user=(await created.json()).data;const userPath='/api/v1/users/'+user.user_id;
    const userDetail=await call('GET',userPath+'?include=worker_profile',admin);
    const details=(await userDetail.json()).data;
    const otherWorkerId=details.worker_profile.worker_id;
    const skillPath='/api/v1/worker-profiles/'+workerId+'/skills';
    const skillCreated=await call('POST',skillPath,worker,{data:{type:'worker-skills',attributes:{category_id:categoryId,years_experience:2}}});
    if(skillCreated.status!==201)return {createSkill:skillCreated.status};
    const skill=(await skillCreated.json()).data;const itemPath=skillPath+'/'+skill.worker_skill_id;
    const read=await call('GET',itemPath,worker);
    const changed=await call('PATCH',itemPath,worker,{data:{attributes:{years_experience:3}}});
    const changedSkill=(await changed.json()).data;
    const list=await call('GET',skillPath+'?sort=-years_experience',worker);const listed=await list.json();
    const wrongParent=await call('GET','/api/v1/worker-profiles/'+otherWorkerId+'/skills/'+skill.worker_skill_id,admin);
    const transfer=await call('PATCH',itemPath,worker,{data:{attributes:{years_experience:4},relationships:{worker:{data:{id:otherWorkerId}}}}});
    const workerPut=await call('PUT',itemPath,worker,{data:{attributes:{category_id:categoryId,years_experience:null}}});
    const adminPut=await call('PUT',itemPath,admin,{data:{attributes:{category_id:categoryId,years_experience:null},meta:reason}});
    const deletedSkill=await call('DELETE',itemPath,worker);const missingSkill=await call('GET',itemPath,worker);
    const forbiddenUsers=await call('GET','/api/v1/users',worker);
    const patched=await call('PATCH',userPath,admin,{data:{attributes:{full_name:'Updated Browser Worker'},meta:reason}});
    const replaced=await call('PUT',userPath,admin,{data:{attributes:{...attributes,full_name:'Updated Browser Worker'},meta:reason}});
    const users=await call('GET','/api/v1/users?role=worker&full_name=Updated*&sort=full_name',admin);const usersList=await users.json();
    const deletedUser=await call('DELETE',userPath,admin);const missingUser=await call('GET',userPath,admin);
    await call('POST','/api/v1/auth/logout',worker);await call('POST','/api/v1/auth/logout',admin);
    return {skills:{created:skillCreated.status,location:skillCreated.headers.get('Location')?.endsWith('/api/v1/worker-skills/'+skill.worker_skill_id),read:read.status,patch:changed.status,experience:changedSkill.years_experience,list:list.status,listed:listed.total===1&&listed.per_page===10,wrongParent:wrongParent.status,transfer:transfer.status,workerPut:workerPut.status,adminPut:adminPut.status,deleted:deletedSkill.status,missing:missingSkill.status},users:{created:created.status,profile:details.worker_profile.verification_status==='Pending'&&details.worker_profile.is_available===false,private:!('password_hash' in user)&&!('api_token_version' in user),forbidden:forbiddenUsers.status,patched:patched.status,replaced:replaced.status,list:users.status,listed:usersList.total===1&&usersList.per_page===10,deleted:deletedUser.status,missing:missingUser.status}};
  })()`, 60000);
  const expected={skills:{created:201,location:true,read:200,patch:200,experience:3,list:200,listed:true,wrongParent:404,transfer:422,workerPut:403,adminPut:200,deleted:200,missing:404},users:{created:201,profile:true,private:true,forbidden:403,patched:200,replaced:200,list:200,listed:true,deleted:200,missing:404}};
  if(JSON.stringify(result)!==JSON.stringify(expected))throw new Error('Managed resource checks failed: '+JSON.stringify(result));
  pass('Worker skill ownership, nested CRUD, scoped parent binding and Admin replacement over HTTP');
  pass('Private Admin user CRUD, automatic pending Worker profile, filters and pagination over HTTP');
}
async function checkLayouts() {
  await navigate('/admin/dashboard');await text('Welcome, Browser Admin');
  const separated=await evaluate(`(()=>{const cards=Array.from(document.querySelectorAll('.hp-dashboard>.hp-card'));return cards.length>=2&&cards[1].getBoundingClientRect().top-cards[0].getBoundingClientRect().bottom>=20;})()`);if(!separated)throw new Error('Dashboard cards have insufficient spacing');
  const screenshot=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(temp,'admin-dashboard.png'),Buffer.from(screenshot.data,'base64'));
  await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await sleep(300);if(await evaluate('document.documentElement.scrollWidth>window.innerWidth'))throw new Error('Admin mobile layout overflows');
  await navigate('/admin/settings');await text('Worker ranking');if(await evaluate('document.documentElement.scrollWidth>window.innerWidth'))throw new Error('Settings mobile layout overflows');
  const styled=await evaluate(`Array.from(document.querySelectorAll('.ho-panel button')).every(button=>parseFloat(getComputedStyle(button).borderRadius)>=8&&parseFloat(getComputedStyle(button).minHeight)>=40)`);if(!styled)throw new Error('Portal buttons are missing shared styles');pass('Mobile layout, button styling and card spacing');
}
async function checkSettings() {
  await navigate('/');await text('A helping hand,');
  const landingShot=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(temp,'landing-desktop.png'),Buffer.from(landingShot.data,'base64'));
  if(await evaluate(`document.querySelectorAll('a[href="/register"]').length!==1||Boolean(document.querySelector('input[type=password]'))`))throw new Error('Landing page duplicates registration or contains login fields');
  await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await sleep(200);
  if(await evaluate('document.documentElement.scrollWidth>window.innerWidth'))throw new Error('Landing overflows on mobile');
  await navigate('/login');await text('Welcome back');
  if(await evaluate(`document.querySelectorAll('a[href="/register"]').length!==1`))throw new Error('Login duplicates registration');
  await command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  pass('Separate landing and login pages, single registration link, mobile landing');
  const pictureFile=path.join(temp,'avatar.png');fs.writeFileSync(pictureFile,Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64'));
  for(const role of ['worker','client','admin']){
    await login(role);await navigate('/'+role+'/settings');await text('Profile details');await click('Edit profile');await label('Contact number','09999999999');await click('Save profile');await text('Profile updated');
    if(await evaluate(`Boolean(document.querySelector('[role=dialog]'))`))throw new Error('Profile dialog did not close');
    await click('Change picture');const dom=await command('DOM.getDocument');const input=await command('DOM.querySelector',{nodeId:dom.root.nodeId,selector:'input[type=file]'});
    await command('DOM.setFileInputFiles',{nodeId:input.nodeId,files:[pictureFile]});await click('Save picture');await text('Profile picture updated.');
    await until(()=>evaluate(`(()=>{const img=document.querySelector('.profile-avatar-link img');return img?.complete&&img.naturalWidth>0;})()`),'Authenticated avatar image did not load for '+role).catch(async error=>{const detail=await evaluate(`(async()=>{const profile=await(await fetch('http://localhost:8000/api/account/profile',{credentials:'include',headers:{Accept:'application/json'}})).json();const result=await fetch(profile.user.avatar_url,{credentials:'include'});return {url:profile.user.avatar_url,status:result.status,type:result.headers.get('Content-Type'),body:(await result.text()).slice(0,180)};})()`);throw new Error(error.message+': '+JSON.stringify(detail));});
    await command('Page.reload');await text('Profile details');await until(()=>evaluate(`Boolean(document.querySelector('.profile-avatar img'))`),'Picture did not persist after reload');
    if(role==='client'){
      await click('Edit address');await text('Default service address');await label('Street / address','Browser Street');await label('Barangay','Poblacion');await label('Latitude','12.75');await label('Longitude','121.49');await click('Save service address');await text('Service address saved.');
    }
    await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await sleep(150);
    if(await evaluate(`document.documentElement.scrollWidth>window.innerWidth||Boolean(document.querySelector('.ho-card'))`))throw new Error('Settings overflow or still use cards for '+role);
    await click('Edit profile');if(await evaluate(`document.querySelector('[role=dialog]').getBoundingClientRect().right>window.innerWidth`))throw new Error('Profile modal overflows');await click('Close');
    await command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
    if(role==='worker'){await click('Change picture');await click('Remove picture');await text('Profile picture removed.');await until(()=>evaluate(`!document.querySelector('.profile-avatar-link img')`),'Avatar did not revert to initials');}
    pass(role+' profile editing, authenticated photo upload, persistence, table and mobile modal');
  }
  await click('Edit appearance');await label('Primary','#6543ab');await label('Page background','#eef2ff');
  const preview=await evaluate(`({global:getComputedStyle(document.documentElement).getPropertyValue('--theme-primary').trim(),local:document.querySelector('.palette-preview').style.getPropertyValue('--theme-primary')})`);
  if(preview.global!=='#087f76'||preview.local!=='#6543ab')throw new Error('Appearance preview changed the global palette');
  await click('Close');if(await evaluate(`getComputedStyle(document.documentElement).getPropertyValue('--theme-primary').trim()!=='#087f76'`))throw new Error('Cancel applied appearance');
  await click('Edit appearance');await label('Primary','#6543ab');await label('Page background','#eef2ff');await label('Reason','Update the isolated browser theme');await click('Save system colors');await text('System colors saved.');await until(()=>evaluate(`!document.querySelector('[role=dialog]')`),'Appearance save did not close the dialog');
  await until(()=>evaluate(`getComputedStyle(document.documentElement).getPropertyValue('--theme-primary').trim()==='#6543ab'`),'Saved palette did not apply');
  await click('Edit appearance');await label('Tables and forms','#202530');await label('Page background','#151820');await label('Main text','#f4f6fc');await label('Secondary text','#b7c0d0');await label('Reason','Verify a readable dark palette');await click('Save system colors');await text('System colors saved.');await until(()=>evaluate(`!document.querySelector('[role=dialog]')&&getComputedStyle(document.querySelector('.hp-shell')).backgroundColor==='rgb(21, 24, 32)'`),'Dark appearance did not finish applying');
  const shot=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(temp,'admin-settings-dark.png'),Buffer.from(shot.data,'base64'));
  await login('client');await navigate('/client/settings');await text('Profile details');
  if(await evaluate(`getComputedStyle(document.documentElement).getPropertyValue('--theme-primary').trim()!=='#6543ab'||getComputedStyle(document.querySelector('.hc-shell')).backgroundColor!=='rgb(21, 24, 32)'`))throw new Error('Palette did not reach Client dashboard');
  await login('worker');await navigate('/worker/settings');await text('Profile details');
  if(await evaluate(`getComputedStyle(document.querySelector('.hp-shell')).backgroundColor!=='rgb(21, 24, 32)'`))throw new Error('Palette did not reach Worker dashboard');
  pass('Admin palette preview, cancellation, persistent light and dark colors across all dashboards');
  console.log('Settings browser acceptance passed. Screenshot: '+path.join(temp,'admin-settings-dark.png'));
}

async function checkLandingAndMapLayers() {
  await navigate('/');await text('A helping hand,');
  if(await evaluate(`document.querySelectorAll('a[href="/register"]').length!==1`))throw new Error('Landing must have exactly one registration link');
  for(const width of [1440,768,390,320]){
    await command('Emulation.setDeviceMetricsOverride',{width,height:width>700?1000:844,deviceScaleFactor:1,mobile:width<=700});await sleep(200);
    if(await evaluate('document.documentElement.scrollWidth>window.innerWidth'))throw new Error('Landing overflows at '+width+'px');
    if(width===1440||width===390){const shot=await command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(path.join(temp,'landing-'+width+'.png'),Buffer.from(shot.data,'base64'));}
  }
  await evaluate(`document.querySelector('.landing-faq summary').click()`);
  if(!await evaluate(`document.querySelector('.landing-faq details').open`))throw new Error('Landing FAQ does not open');
  await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await login('client');await navigate('/client/dashboard');await text('Find the right worker nearby');
  await until(()=>evaluate(`Boolean(document.querySelector('.hc-map-card .leaflet-container'))`),'Client map did not initialize');
  for(const align of ['start','end']){
    await evaluate(`document.querySelector('.hc-map-card').scrollIntoView({block:${JSON.stringify(align)}})`);await sleep(200);
    const layers=await evaluate(`(()=>{const nav=document.querySelector('.hc-mobile-nav'),r=nav.getBoundingClientRect(),top=document.elementFromPoint(r.left+r.width/2,r.top+8);return {navOnTop:nav.contains(top),mapIsolated:getComputedStyle(document.querySelector('.leaflet-container')).isolation==='isolate',overflow:document.documentElement.scrollWidth>innerWidth};})()`);
    if(!layers.navOnTop||!layers.mapIsolated||layers.overflow)throw new Error('Map overlaps mobile navigation: '+JSON.stringify(layers));
  }
  await evaluate(`document.querySelector('button[aria-label="More navigation options"]').click()`);await sleep(150);
  if(!await evaluate(`(()=>{const side=document.querySelector('.hc-sidebar'),r=side.getBoundingClientRect();return side.contains(document.elementFromPoint(r.right-30,Math.min(r.bottom-20,250)));})()`))throw new Error('Map overlaps the mobile menu');
  const shot=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(temp,'client-map-mobile.png'),Buffer.from(shot.data,'base64'));
  await evaluate(`document.querySelector('button[aria-label="More navigation options"]').click()`);
  await evaluate(`document.querySelector('.hc-mobile-nav button:nth-child(2)').click()`);await text('Client service requests');
  if(!await evaluate(`document.querySelector('.hc-mobile-nav button:nth-child(2)').getAttribute('aria-current')==='page'&&!document.querySelector('.hc-mobile-nav button:first-child').hasAttribute('aria-current')`))throw new Error('Mobile navigation highlights the wrong section');
  await command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await login('worker');await navigate('/worker/profile-services');await text('Verification: Pending');
  await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await sleep(150);
  if(await evaluate(`document.documentElement.scrollWidth>innerWidth||Boolean(document.querySelector('.ho-card'))`))throw new Error('Worker profile settings overflow or still use cards');
  const profileShot=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(temp,'worker-profile-mobile.png'),Buffer.from(profileShot.data,'base64'));
  await click('Edit service profile');
  await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await sleep(150);
  const editShot=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(temp,'worker-profile-edit-mobile.png'),Buffer.from(editShot.data,'base64'));
  if(await evaluate(`document.querySelector('[role=dialog]').getBoundingClientRect().right>innerWidth`))throw new Error('Worker edit dialog overflows');
  await click('Choose location on map');await text('Choose service location');await chooseMapPoint(true);await click('Use this location');
  if(await evaluate(`document.querySelector('[role=dialog]:not([aria-hidden=true]) h2')?.textContent==='Choose service location'`))throw new Error('Map picker did not close');
  await click('Close');
  pass('Landing at 1440, 768, 390 and 320px; single registration link and accessible FAQ');
  pass('Client navigation and menu stay above Leaflet; active tabs and Worker map picker work');
  console.log('Design screenshots: '+temp);
}

async function checkAdminCatalogAndInstallPlacement() {
  await navigate('/');await text('A helping hand,');
  if(await evaluate(`document.querySelectorAll('.hanaply-install-button').length!==1`))throw new Error('Landing must have one install button');
  for(const role of ['client','worker','admin']){
    await login(role);
    if(await evaluate(`Boolean(document.querySelector('.hanaply-install-button'))`))throw new Error('Install button remains in '+role+' portal');
  }
  await navigate('/admin/rates');await text('Electrical Repair');
  if(await evaluate(`Boolean(document.querySelector('[role=alert]'))`))throw new Error('Admin catalog returned an error');
  if(!portalCatalogPaths.has('/api/skill-categories')||portalCatalogPaths.has('/api/v1/skill-categories'))throw new Error('Admin catalog did not use the portal session endpoint');
  await click('Edit');await label('Description','Verified portal category editing');await label('Reason','Verify session-authenticated category management');
  await click('Save category');await text('Category saved.');
  await until(()=>evaluate(`!document.querySelector('[role=dialog]')`),'Category dialog did not close');
  await text('Verified portal category editing');
  await command('Page.reload');await text('Verified portal category editing');
  await click('Add service category');await label('Category name','Browser Session Category');await label('Reason','Verify session-authenticated creation');await click('Save category');await text('Browser Session Category');
  await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  if(await evaluate(`document.documentElement.scrollWidth>innerWidth`))throw new Error('Admin categories overflow on mobile');
  const shot=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(temp,'admin-catalog-mobile.png'),Buffer.from(shot.data,'base64'));
  pass('Cookie-session category listing, editing, creation and persistence; no portal install buttons');
  console.log('Admin catalog acceptance passed. Screenshot: '+path.join(temp,'admin-catalog-mobile.png'));
}

async function checkLoadingSkeletons() {
  async function release(pathname) {
    skeletonHoldPaths.delete(pathname);
    for(const [id,request] of skeletonHeld){
      if(new URL(request.request.url).pathname!==pathname)continue;
      skeletonHeld.delete(id);
      await command('Fetch.continueRequest',{requestId:id,url:testApiUrl(request.request.url)}).catch(()=>{});
    }
  }
  async function snapshot(name) {
    if(await evaluate('document.documentElement.scrollWidth>innerWidth'))throw new Error('Loading skeleton overflows: '+name);
    if(!await evaluate(`Boolean(document.querySelector('.hs-loading[role=status][aria-busy=true]'))`))throw new Error('Missing accessible loading state: '+name);
    const shot=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(temp,name+'.png'),Buffer.from(shot.data,'base64'));
  }
  for(const role of ['client','worker','admin']){
    await command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
    await login(role);
    const dataPath=role==='client'?'/api/workers':'/api/portal/overview';
    skeletonHoldPaths.add('/api/me');skeletonHoldPaths.add(dataPath);
    await navigate('/'+role+'/dashboard');
    await until(()=>evaluate(`Boolean(document.querySelector('.hs-portal-${role}'))`),'Account skeleton did not appear for '+role);
    for(const width of [1440,390,320]){
      await command('Emulation.setDeviceMetricsOverride',{width,height:width>700?1000:844,deviceScaleFactor:1,mobile:width<=700});
      await snapshot(role+'-entry-skeleton-'+width);
    }
    await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    if(!await evaluate(`getComputedStyle(document.querySelector('.hs-block'),'::after').animationName==='none'`))throw new Error('Skeleton ignores reduced-motion preference');
    await command('Emulation.setEmulatedMedia',{features:[]});
    await release('/api/me');
    await until(()=>evaluate(`!document.querySelector('.hs-portal')&&Boolean(document.querySelector('.hs-loading'))`),'Data skeleton did not appear for '+role);
    await snapshot(role+'-data-skeleton-mobile');
    await release(dataPath);
    await until(()=>evaluate(`!document.querySelector('.hs-loading')`),'Skeleton did not yield to loaded content for '+role);
    const [route,pathname]=role==='client'?['messages','/api/conversations']:role==='worker'?['profile-services','/api/worker/onboarding']:['verification','/api/admin/verifications'];
    skeletonHoldPaths.add(pathname);await navigate('/'+role+'/'+route);
    await until(()=>evaluate(`!document.querySelector('.hs-portal')&&Boolean(document.querySelector('.hs-loading'))`),'Section skeleton did not appear for '+role);
    await snapshot(role+'-section-skeleton-mobile');await release(pathname);
    await until(()=>evaluate(`!document.querySelector('.hs-loading')`),'Section skeleton did not clear for '+role);
    pass(role+' account and data skeletons at 1440/390/320px, reduced motion and successful loading');
  }
  console.log('Loading skeleton browser checks passed. Screenshots: '+temp);
}

async function checkDocumentation() {
  await command('Page.navigate',{url:'http://localhost:8000/docs/index.html'});
  await until(()=>evaluate(`document.title==='Hanaply API Documentation'&&typeof executeTryOut==='function'`),'API reference did not load');
  await evaluate(`(()=>{tryItOut('POSTapi-v1-auth-login');const form=document.getElementById('form-POSTapi-v1-auth-login');form.querySelector('[name=email]').value='client@browser.example.test';form.querySelector('[name=password]').value=${JSON.stringify(password)};form.requestSubmit();})()`);
  await until(()=>evaluate(`document.getElementById('execution-response-status-POSTapi-v1-auth-login').textContent.includes('200')`),'Documentation login failed');
  await evaluate(`(()=>{const token=JSON.parse(document.getElementById('execution-response-content-POSTapi-v1-auth-login').textContent).data.access_token;tryItOut('GETapi-v1-skill-categories');document.querySelector('#form-GETapi-v1-skill-categories [name=Authorization]').value='Bearer '+token;document.getElementById('form-GETapi-v1-skill-categories').requestSubmit();})()`);
  await until(()=>evaluate(`document.getElementById('execution-response-status-GETapi-v1-skill-categories').textContent.includes('200')`),'Documentation authenticated GET failed');
  if(!await evaluate(`Array.isArray(JSON.parse(document.getElementById('execution-response-content-GETapi-v1-skill-categories').textContent).data)`))throw new Error('Documentation GET did not return a category list');
  const exports=await evaluate(`(async()=>{const collection=await fetch('/docs/collection.json'),spec=await fetch('/docs/openapi.yaml');return {postman:collection.status,openapi:spec.status};})()`);
  if(exports.postman!==200||exports.openapi!==200)throw new Error('Documentation downloads failed');
  await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await sleep(200);
  if(await evaluate('document.documentElement.scrollWidth>innerWidth'))throw new Error('API documentation overflows on mobile');
  pass('Scribe UI signs in with a test JWT and executes an authenticated category GET; exports download');
  const token = await evaluate(`JSON.parse(document.getElementById('execution-response-content-POSTapi-v1-auth-login').textContent).data.access_token`);
  const collection = JSON.parse(fs.readFileSync(path.join(root, 'public/docs/collection.json'), 'utf8'));
  const collectionVariables = new Map();
  require('node:vm').runInNewContext(collection.event[0].script.exec.join('\n'), {pm:{
    response:{code:200, headers:{all:() => [{key:'Set-Cookie', value:'XSRF-TOKEN=' + encodeURIComponent('example=csrf+token') + '; Path=/'}]}, json:() => ({data:{access_token:token}})},
    collectionVariables:{set:(key, value) => collectionVariables.set(key, value)},
  }});
  if (collectionVariables.get('jwt_token') !== token || collectionVariables.get('csrf_token') !== 'example=csrf+token') throw new Error('Postman response script did not capture JWT and decode CSRF');
  pass('Complete Postman collection captures JWT and URL-decoded CSRF variables');
  // Use the fixture server directly so same-origin cookies survive the test's API URL rewriting.
  await command('Page.navigate', {url:'http://localhost:' + backendPort + '/docs/portal/index.html'});
  await until(() => evaluate(`document.readyState==='complete'&&document.title==='Hanaply Web Portal API'&&Boolean(document.getElementById('btn-tryout-POSTlogin'))`), 'Portal reference did not load');
  await evaluate(`(()=>{window.tryItOutBaseUrl=location.origin;tryItOut('POSTlogin');const form=document.getElementById('form-POSTlogin');form.querySelector('[name=email]').value='client@browser.example.test';form.querySelector('[name=password]').value=${JSON.stringify(password)};form.requestSubmit();})()`);
  await until(() => evaluate(`document.getElementById('execution-response-status-POSTlogin').textContent.includes('200')`), 'Portal documentation cookie login failed');
  await evaluate(`tryItOut('GETapi-me');document.getElementById('form-GETapi-me').requestSubmit()`);
  await until(() => evaluate(`document.getElementById('execution-response-status-GETapi-me').textContent.includes('200')`), 'Portal documentation session read failed');
  if (!await evaluate(`JSON.parse(document.getElementById('execution-response-content-GETapi-me').textContent).user.email==='client@browser.example.test'`)) throw new Error('Portal documentation returned the wrong account');
  if (await evaluate('document.documentElement.scrollWidth>innerWidth')) throw new Error('Portal reference overflows on mobile');
  pass('Portal reference initializes CSRF, signs in with cookies and reads the authenticated account');
  await command('Page.navigate', {url:'http://localhost:8000/docs/mobile/index.html'});
  await until(() => evaluate(`document.readyState==='complete'&&document.title==='Hanaply Android API'&&Boolean(document.getElementById('btn-tryout-GETapi-mobile-v1-account-profile'))`), 'Android reference did not load');
  await evaluate(`(()=>{tryItOut('GETapi-mobile-v1-account-profile');const form=document.getElementById('form-GETapi-mobile-v1-account-profile');form.querySelector('[name=Authorization]').value='Bearer '+${JSON.stringify(token)};form.requestSubmit();})()`);
  await until(() => evaluate(`document.getElementById('execution-response-status-GETapi-mobile-v1-account-profile').textContent.includes('200')`), 'Android documentation JWT read failed');
  if (await evaluate('document.documentElement.scrollWidth>innerWidth')) throw new Error('Android reference overflows on mobile');
  const screenshot = await command('Page.captureScreenshot', {format:'png'});
  fs.writeFileSync(path.join(temp, 'android-api-documentation.png'), Buffer.from(screenshot.data, 'base64'));
  pass('Android reference executes an authenticated JWT profile read at mobile width');
}
async function checkXenditCheckout(){
  await login('client');await navigate('/client/payments');await text('Client payment records');
  if(!await evaluate("document.body.innerText.includes('Payment completed')")){
  await click(env.HANAPLY_BROWSER_SESSION ? 'Resume Xendit Checkout' : 'Pay with Xendit');
  await until(()=>evaluate("['checkout-staging.xendit.co','dev.xen.to'].includes(location.hostname)"),'Xendit sandbox hosted checkout did not open');
  await text('GCash');
  await evaluate("Array.from(document.querySelectorAll('span,p,div,label')).find(e=>e.children.length===0&&e.textContent.trim()==='E-Wallet').click()");
  await click('Pay with GCash');
  await text('eWallet Test Payment');
  await until(()=>evaluate("document.readyState==='complete'"),'Sandbox simulator did not finish loading');await sleep(1000);
  const paymentButton=await evaluate("(()=>{const button=Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Proceed to Pay');const r=button.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()");
  await command('Input.dispatchMouseEvent',{type:'mousePressed',...paymentButton,button:'left',clickCount:1});
  await command('Input.dispatchMouseEvent',{type:'mouseReleased',...paymentButton,button:'left',clickCount:1});await sleep(2500);
  await navigate('/client/payments');
  }
  for(let attempt=0;attempt<20;attempt++){
    if(await evaluate("document.body.innerText.includes('Payment completed')"))break;
    await sleep(2500);
    await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Refresh payment status'&&!b.disabled)?.click()");
  }
  await text('Payment completed');
  const confirmed=await evaluate("(async()=>{const r=await fetch('http://localhost:8000/api/client/payments',{credentials:'include',headers:{Accept:'application/json'}});const data=await r.json();return data.data?.some(p=>p.payment_provider==='Xendit'&&p.payment_status==='Paid'&&Number(p.amount)===100);})()");
  if(!confirmed)throw new Error('Real sandbox checkout was not recorded as a verified PHP 100 Xendit payment');
  pass('Actual Xendit staging GCash checkout and server-side payment verification record Paid');
  const shot=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(temp,'xendit-hosted-checkout.png'),Buffer.from(shot.data,'base64'));
  console.log('Sandbox checkout screenshot: '+path.join(temp,'xendit-hosted-checkout.png'));
  await login('worker');await navigate('/worker/earnings');await text('Paid');
  pass('Worker sees the provider-confirmed Client payment in Earnings');
}
async function checkPayouts(){
  await login('worker');await navigate('/worker/settings');await text('Receiving account');await click('Add receiving account');await label('GCash mobile number','09123456789');await label('Street / barangay','Barangay Anilao');await label('Current password',password);await click('Save receiving account');await text('GCash receiving account saved for Admin review.');
  pass('Worker registers encrypted GCash receiving details through the settings modal');
  await login('admin');await navigate('/admin/payouts');await text('Browser Worker');await click('Review account');await text('09123456789');await label('Review reason','Receiving details checked with the Worker');await click('Save account review');await text('Receiving account review saved.');
  await login('worker');await navigate('/worker/earnings');await click('Request payout');await text('Receiving account: Browser Worker');await click('Confirm payout request');await text('Payout requested for Admin review');await text('Requested');
  const before=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(temp,'worker-payout-requested.png'),Buffer.from(before.data,'base64'));
  pass('Admin reviews the current account revision and Worker requests the verified service payment');
  await login('admin');await navigate('/admin/payouts');await click('Send test payout');await label('Current password',password);await label('Reason','Isolated sandbox wallet funds checked');await click('Confirm test payout');await text('Sandbox payout status: Processing');
  await until(()=>evaluate(`!document.querySelector('[role=dialog]')`),'Payout send modal did not close');await click('Refresh payouts');await text('Test transfer confirmed');
  const adminShot=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(temp,'admin-payout-confirmed.png'),Buffer.from(adminShot.data,'base64'));
  if(await evaluate(`Boolean(Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Send test payout'))`))throw new Error('Completed payout can be sent twice');
  pass('Admin initiates one simulated transfer and provider verification confirms receipt automatically');
  await login('worker');await navigate('/worker/earnings');await text('Test transfer confirmed');await text('Succeeded');
  await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await sleep(200);if(await evaluate('document.documentElement.scrollWidth>window.innerWidth'))throw new Error('Worker payout tables overflow the mobile page');
  pass('Worker sees separate Client Paid and payout Succeeded statuses, including mobile tables');
  console.log('Payout browser acceptance passed with simulated Xendit responses. Screenshot: '+path.join(temp,'admin-payout-confirmed.png'));
}
(async () => {
  try {
    await until(async () => (await fetch('http://127.0.0.1:' + backendPort + '/up')).ok, 'Isolated backend did not start');
    const activePort = path.join(profile, 'DevToolsActivePort');
    await until(() => fs.existsSync(activePort), 'Chrome did not start');
    const port = fs.readFileSync(activePort, 'utf8').split('\n')[0];
    await until(async () => (await fetch('http://127.0.0.1:' + port + '/json/list')).ok, 'Chrome debugging endpoint did not start');
    const targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
    socket = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
    await new Promise(resolve => socket.once('open', resolve));
    socket.on('message', bytes => {
      const event = JSON.parse(bytes);
      if(event.method==='Network.requestWillBeSent'&&event.params.request.method==='GET'){
        const pathname=new URL(event.params.request.url).pathname;
        if(['/api/skill-categories','/api/v1/skill-categories'].includes(pathname))portalCatalogPaths.add(pathname);
      }
      if (mobileMode && event.method === 'Network.requestWillBeSent' && /\/api\//.test(event.params.request.url)) observedApiOrigins.add(new URL(event.params.request.url).origin);
      if (event.id) {
        const call = pending.get(event.id); pending.delete(event.id);
        if (call) event.error ? call.reject(new Error(event.error.message)) : call.resolve(event.result);
      } else if (event.method === 'Page.javascriptDialogOpening' && xenditCheckoutMode) {
        command('Page.handleJavaScriptDialog', {accept:true}).catch(()=>{});
      } else if (event.method === 'Page.fileChooserOpened' && (mobileOnboardingMode || mobileSettingsMode)) {
        mobileNetwork.fileChooserNode = event.params.backendNodeId;
      } else if (event.method === 'Fetch.requestPaused') {
        const request = event.params;
        if(skeletonHoldPaths.has(new URL(request.request.url).pathname)&&!request.responseStatusCode&&!request.responseErrorReason){skeletonHeld.set(request.requestId,request);return;}
        if ((mobilePaymentsMode || mobileSettingsMode) && !request.responseStatusCode && !request.responseErrorReason && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.request.method)) mobileNetwork.mutations.push({ method: request.request.method, path: new URL(request.request.url).pathname });
        const messageSend = request.request.method === 'POST' && ((mobileMessagingMode && /\/requests\/[0-9]+\/messages$/.test(new URL(request.request.url).pathname)) || (mobileOnboardingMode && new URL(request.request.url).pathname === '/api/mobile/v1/worker/documents'));
        if (request.responseStatusCode || request.responseErrorReason) {
          if (messageSend && mobileNetwork.dropNextSendResponse && request.responseStatusCode === 201) {
            mobileNetwork.dropNextSendResponse = false;
            command('Fetch.failRequest', { requestId: request.requestId, errorReason: 'Failed' }).catch(() => {});
          } else command('Fetch.continueResponse', { requestId: request.requestId }).catch(() => {});
        } else if (messageSend && mobileNetwork.holdNextSend) { mobileNetwork.holdNextSend = false; mobileNetwork.held.push(request); }
        else command('Fetch.continueRequest', { requestId: request.requestId, url: testApiUrl(request.request.url) }).catch(() => {});
      } else if (event.method === 'Network.requestWillBeSent' && apiOrigins.some(origin => event.params.request.url.startsWith(origin + '/'))) {
        apiRequests.set(event.params.requestId, new URL(event.params.request.url).pathname);
      } else if (mobileMode && event.method === 'Network.responseReceived' && new URL(event.params.response.url).pathname === '/api/v1/auth/login' && event.params.response.status === 429) {
        const header = Object.entries(event.params.response.headers).find(([name]) => name.toLowerCase() === 'retry-after');
        const seconds = Number(header?.[1]);
        mobileNetwork.loginRetryAfter = Number.isFinite(seconds) && seconds >= 1 && seconds <= 60 ? seconds : 60;
      } else if (['Network.loadingFinished', 'Network.loadingFailed'].includes(event.method)) {
        if(event.method==='Network.loadingFailed'&&apiRequests.has(event.params.requestId))apiFailures.push({path:apiRequests.get(event.params.requestId),error:event.params.errorText,blocked:event.params.blockedReason,cors:event.params.corsErrorStatus});
        apiRequests.delete(event.params.requestId);
      }
    });
    await command('Page.enable');
    await command('Network.enable');
    await command('Emulation.setDeviceMetricsOverride', {width:1440,height:1000,deviceScaleFactor:1,mobile:false});
    await command('Fetch.enable', { patterns: [...apiOrigins.map(origin => ({ urlPattern: origin + '/*' })), ...(mobileMessagingMode ? [{ urlPattern: '*://*/api/mobile/v1/requests/*/messages', requestStage: 'Response' }] : []), ...(mobileOnboardingMode ? [{ urlPattern: '*://*/api/mobile/v1/worker/documents', requestStage: 'Response' }] : [])] });
    if(mobileMode){try{await require('../../../mobile/tests/browser.cjs')({command,evaluate,text,until,navigate,password,temp,pass,bookingsOnly:mobileBookingsMode,messagingOnly:mobileMessagingMode,onboardingOnly:mobileOnboardingMode,paymentsOnly:mobilePaymentsMode,settingsOnly:mobileSettingsMode,apiOrigin,mobileNetwork,documentFile,photoFile,legacyLabel:label});}catch(error){console.error('Mobile API origins: '+JSON.stringify([...observedApiOrigins]));throw error;}return;}
    if(xenditCheckoutMode){await checkXenditCheckout();return;}
    if(payoutMode){await checkPayouts();return;}
    if(process.argv.includes('--admin-catalog-only')){await checkAdminCatalogAndInstallPlacement();return;}
    if(process.argv.includes('--loading-only')){await checkLoadingSkeletons();return;}
    if(process.argv.includes('--design-only')){await checkLandingAndMapLayers();return;}
    if(process.argv.includes('--documentation-only')){await checkDocumentation();return;}
    if(process.argv.includes('--settings-only')){await checkSettings();return;}
    if(!process.argv.includes('--portal-ui-only')){await checkJwt();await checkApiErrors();}
    if(process.argv.includes('--resources-only')){await checkManagedResources();console.log('Managed resource browser acceptance passed.');return;}
    if(process.argv.includes('--jwt-only')){console.log('JWT browser acceptance passed.');return;}
    if(process.argv.includes('--layout-only')){await login('admin');await checkLayouts();console.log('Layout checks passed. Screenshot: '+path.join(temp,'admin-dashboard.png'));return;}
    await login('worker'); await navigate('/worker/profile-services'); await text('Verification: Pending');
    if(await evaluate(`Boolean(document.querySelector('.ho-card'))`))throw new Error('Worker profile still uses cards');
    await click('Edit service profile');
    await label('About your services', 'Local electrical services'); await label('Base rate (PHP)', '500'); await label('Service radius (km)', '10'); await label('Years of experience', '2');
    await click('Choose location on map');await text('Choose service location');await chooseMapPoint();
    const mapShot=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(temp,'worker-location-picker.png'),Buffer.from(mapShot.data,'base64'));
    await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await sleep(300);const selectedCoordinates=await chooseMapPoint(true);
    if(await evaluate('document.documentElement.scrollWidth>window.innerWidth'))throw new Error('Location picker overflows on mobile');
    await click('Use this location');await command('Emulation.setTouchEmulationEnabled',{enabled:false});await command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
    await evaluate(`document.querySelector('input[type=checkbox]').click()`); await click('Save service profile'); await text('Service profile saved.');
    const savedLocation=await evaluate(`(async()=>{const response=await fetch('http://localhost:8000/api/worker/onboarding',{credentials:'include',headers:{Accept:'application/json'}});const data=await response.json();return [Number(data.worker.latitude),Number(data.worker.longitude)];})()`);
    if(savedLocation.some((value,index)=>Math.abs(value-selectedCoordinates[index])>0.000001))throw new Error('Chosen map coordinates were not saved');pass('Desktop click and mobile tap save Worker location');
    await click('Manage documents');
    const dom = await command('DOM.getDocument'); const input = await command('DOM.querySelector', { nodeId: dom.root.nodeId, selector: 'input[type=file]' });
    await command('DOM.setFileInputFiles', { nodeId: input.nodeId, files: [documentFile] }); await click('Upload for review'); await text('Private document uploaded'); pass('Worker profile completion and private ID upload');
    await login('admin'); await navigate('/admin/documents');await text('Worker verification');
    if(process.argv.includes('--verification-only')){
      await text('Queue Applicant 10');const rows=await evaluate(`document.querySelector('.ho-data-table tbody').rows.length`);if(rows!==10)throw new Error('Verification page must contain ten Workers');
      await click('Next');await text('Page 2 of 2');pass('Worker table is paginated to ten rows');
    }
    await text('Browser Worker');await click('Verify');await text('Worker information');await text('Government ID');await click('View');
    await until(()=>evaluate(`Boolean(document.querySelector('iframe[title="Government ID preview"]'))`),'Private document preview did not open');
    await evaluate(`document.querySelector('.ho-file-preview').scrollIntoView({block:'start'});`);await sleep(1500);
    const previewShot=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(temp,'private-document-preview.png'),Buffer.from(previewShot.data,'base64'));await click('Close preview');
    const modalShot=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(temp,'worker-review-modal.png'),Buffer.from(modalShot.data,'base64'));pass('Profile and private documents open in one modal');
    if(process.argv.includes('--verification-only')){
      await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await sleep(300);
      if(await evaluate(`document.documentElement.scrollWidth>window.innerWidth||document.querySelector('[role=dialog]').getBoundingClientRect().right>window.innerWidth`))throw new Error('Worker review modal overflows on mobile');
      await evaluate(`const dialog=document.querySelector('[role=dialog]');dialog.scrollTop=dialog.scrollHeight;`);pass('Mobile review modal layout');
    }
    await label('Decision reason','Identity and service documents inspected');await click('Approve documents & verify');await text('Worker profile and documents reviewed successfully.');
    await until(()=>evaluate(`!document.querySelector('[role=dialog]')&&Boolean(document.querySelector('[data-status="Verified"]'))`),'Combined approval did not update the Worker table');pass('Single approval verifies profile and all documents');
    if(process.argv.includes('--verification-only')){console.log('Unified verification acceptance passed. Screenshot: '+path.join(temp,'worker-review-modal.png'));return;}
    await navigate('/admin/rates');await click('Add service category'); await label('Category name', 'Gardening'); await label('Reason', 'Add local service category'); await click('Save category'); await text('Category saved.');
    await navigate('/admin/settings'); await text('Worker ranking'); await click('Edit ranking'); await label('Reason', 'Confirm ranking priorities'); await click('Save ranking settings'); await text('Ranking settings saved.'); pass('Admin category and ranking management');
    await navigate('/admin/clients'); await text('Browser Client');await click('Manage'); await label('Account status', 'suspended'); await label('Reason', 'Account under review'); await click('Save account status'); await text('Account status saved.');
    await until(()=>evaluate(`Boolean(document.querySelector('[data-status="suspended"]'))`),'Account suspension did not persist');
    await click('Manage');await label('Account status', 'active'); await label('Reason', 'Account review complete'); await click('Save account status'); await text('Account status saved.');
    await until(()=>evaluate(`Boolean(document.querySelector('[data-status="active"]'))`),'Account reactivation did not persist');pass('Admin account suspension and reactivation');
    await login('worker'); await navigate('/worker/profile-services'); await text('Verification: Verified'); await click('Start accepting bookings'); await click('Accept bookings'); await text('Stop accepting bookings');
    await navigate('/worker/calendar'); await click('Add working hours'); await click('Save working hours'); await text('Working hours saved.'); pass('Worker availability and calendar');
    await login('client'); await text('Browser Worker');
    await evaluate(`document.querySelector('.hc-worker-name').click()`);await text('About my services');await text('Local electrical services');await click('Back to workers');
    if (await evaluate(`/live database|live profile status/i.test(document.body.innerText)`)) throw new Error('Technical database copy still visible');
    await click('Book Request'); await text('Book Browser Worker'); await label('Service address', 'Bongabong, Oriental Mindoro');
    const future = new Date(); future.setDate(future.getDate() + 14 + ((8 - future.getDay()) % 7)); const schedule = future.getFullYear() + '-' + String(future.getMonth()+1).padStart(2,'0') + '-' + String(future.getDate()).padStart(2,'0') + 'T10:00';
    await label('Schedule', schedule); await label('Job description', 'Repair the kitchen electrical outlet'); await click('Send request'); await text('Awaiting quote'); pass('Client booking dialog and cleaned discovery copy');
    await login('worker'); await text('Incoming requests');await text('Repair the kitchen electrical outlet');
    const workerShot=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(temp,'worker-requests.png'),Buffer.from(workerShot.data,'base64'));
    await click('View all requests');await text('Job requests');await text('Repair the kitchen electrical outlet');await click('Accept request');await click('Confirm change');await text('Request updated');
    await navigate('/worker/active-jobs'); await label('Quote amount (PHP)', '700'); await label('Scope of work', 'Outlet repair including materials'); await click('Send quote'); await text('Quote sent for Client approval.');
    await login('client'); await navigate('/client/requests');await text('Proposed');await click('View'); await text('₱700.00'); await click('Accept quote of ₱700.00');await click('Accept this amount'); await text('Quote accepted.');
    await login('worker'); await navigate('/worker/active-jobs'); await click('Start work');await click('Confirm change'); await text('In Progress'); await click('Complete job');await click('Confirm change'); await text('No active jobs'); pass('Quote approval and Worker job completion');
    await login('client'); await navigate('/client/requests'); await text('Completed');await click('View'); await click('Submit review');await text('Review saved');await click('View'); await text('Your rating: 5/5');await click('Close');
    await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    await navigate('/client/messages'); await text('Open messages');
    const inbox=await evaluate(`(()=>{const button=document.querySelector('.ho-inbox-list button'),r=button.getBoundingClientRect();return {visible:r.left>=0&&r.right<=innerWidth,overflows:document.documentElement.scrollWidth>innerWidth};})()`);
    if(!inbox.visible||inbox.overflows)throw new Error('Mobile inbox action is off screen: '+JSON.stringify(inbox));
    await click('Open messages');await label('Message','Thank you for the service');
    if(await evaluate(`(()=>{const field=document.querySelector('.ho-message-composer textarea'),r=field.getBoundingClientRect();return r.width<200||r.right>innerWidth||getComputedStyle(field).display==='none';})()`))throw new Error('Mobile message composer is hidden or clipped');
    await click('Send message'); await text('Thank you for the service');
    const messageShot=await command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(temp,'client-messages-mobile.png'),Buffer.from(messageShot.data,'base64'));
    await click('Close conversation');await text('Open messages');
    await command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
    pass('Mobile Client inbox action, message composer, send and back to conversations');
    await navigate('/client/support'); await label('Request number','1');await label('Description','Please review this service invoice.');await click('Submit report');await text('Report submitted.');
    await navigate('/client/payments'); await text('Service Request #1'); await text('700.00');if(!await evaluate(`Boolean(document.querySelector('table'))`))throw new Error('Client payment records are not tabular'); pass('Client tables, review, messaging and agreed payment amount');
    await login('worker'); await navigate('/worker/reviews'); await text('5/5'); await navigate('/worker/messages'); await text('1 unread'); await click('Open messages'); await text('Thank you for the service');
    await until(()=>evaluate(`(async()=>{const response=await fetch('http://localhost:8000/api/conversations',{credentials:'include',headers:{Accept:'application/json'}});const data=await response.json();return response.ok&&Number(data.data[0]?.unread_count)===0;})()`),'Opening the conversation did not acknowledge unread messages');
    await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await sleep(200);
    if(await evaluate('document.documentElement.scrollWidth>window.innerWidth'))throw new Error('Messages overflow on mobile');
    await command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
    pass('Worker reviews, inbox previews, unread message acknowledgement and mobile messaging');
    await login('admin'); for (const [route,expected] of [['workers','Browser Worker'], ['clients','Browser Client'], ['disputes','Report #1'], ['payments','No records found.'], ['audit-logs','worker_verification'], ['notifications','Worker document ready for review']]) { await navigate('/admin/' + route);await text(expected); if(await evaluate('Boolean(document.querySelector(".ho-error"))'))throw new Error('Admin page error: '+route); }
    await navigate('/admin/disputes');await text('Report #1');await click('Review');await label('Report decision','Resolved');await label('Review notes','Reviewed with both parties.');await click('Save report decision');await text('Decision saved and reporter notified.');pass('Admin reports, payments, audit logs and notifications');
    await checkLayouts();
    console.log('Browser acceptance passed. Screenshot: ' + path.join(temp, 'admin-dashboard.png'));
  } catch (error) { console.error(error.message); console.error('Pending API paths: '+JSON.stringify([...apiRequests.values()])); console.error('Failed API requests: '+JSON.stringify(apiFailures)); if (socket?.readyState === WebSocket.OPEN) { const screenshot = await command('Page.captureScreenshot', { format: 'png' }).catch(() => null); if (screenshot) { fs.writeFileSync(path.join(temp, 'failure.png'), Buffer.from(screenshot.data, 'base64')); console.error('Failure screenshot: ' + path.join(temp, 'failure.png')); } console.error((await evaluate('document.body.innerText').catch(() => '')).slice(0, 2500)); } process.exitCode = 1; }
  finally { socket?.close(); for (const child of [server, chrome]) { if (child.pid) spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore', timeout: 5000 }); } spawnSync('php', [...phpFlags, 'tests/Browser/fixtures.php', 'cleanup'], {cwd: root, env, windowsHide: true, stdio: 'ignore', timeout: 5000}); }
})();
