import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.89.0/+esm';

const supabase=createClient(
    'https://pzwjyoqevlkheorqslod.supabase.co',
    'sb_publishable_UrNnp7u6qn4UnZ0Klr-SvA_08o9JR1w',
    {auth:{flowType:'pkce',storage:sessionStorage}}
);
const games=[
    {id:'com.simplecreativity.honeyhop',slug:'honey-hop',name:'Honey Hop'},
    {id:'com.simplecreativity.fruitglide',slug:'cooking',name:'Cooking Puzzle'},
    {id:'com.simplecreativity.berrystack',slug:'merry-town',name:'Merry Town'}
];
let game=games[0],allowed=[],generation=0;
const recent=p=>Date.parse(p.save.updated)>=Date.now()-86400000;
const account=p=>p.guest===true?'Tamu':p.guest===false?'Terhubung':'—';
const auth=supabase.auth;
let unlocked=false, gateUser=null;
const byId=id=>document.getElementById(id);
const format=value=>value==null?'—':new Intl.NumberFormat('id-ID',{maximumFractionDigits:1}).format(value);
let snapshot=null,busy=false;
function set(id,value){byId(id).textContent=value;}
function total(rows,key){return rows.reduce((sum,row)=>sum+(row.save?.[key]||0),0)}
function displayDate(value){return value?new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short'}).format(new Date(value)):'—'}
function render(){
    if(!snapshot)return;
    const rows=snapshot.players;
    const saved=rows.filter(p=>p.save);
    set('accounts',format(saved.length));
    set('active',format(saved.filter(recent).length));
    const levels=saved.filter(p=>Number.isFinite(p.save.level));
    set('average',levels.length?format(total(levels,'level')/levels.length):'—');
    for(const key of ['coins','diamonds','energy'])set(key,format(total(saved,key)));
    const query=byId('search').value.toLowerCase().trim(),filter=byId('filter').value;
    const shown=rows.filter(p=>(!query||(p.uid+' '+playerLabel(p)).toLowerCase().includes(query))&&(
        filter==='all'||filter==='saved'&&recent(p)||filter==='guest'&&p.guest===true||filter==='linked'&&p.guest===false
    )).sort((a,b)=>Date.parse(b.save.updated)-Date.parse(a.save.updated));
    set('row-count',format(shown.length)+' dari '+format(rows.length)+' pemain');
    const body=byId('players');
    body.replaceChildren();
    for(const p of shown){
        const row=document.createElement('tr');
        const cell=document.createElement('td');
        const name=document.createElement('strong');name.textContent=p.name||'Pemain '+p.uid.slice(0,6);
        const uid=document.createElement('small');uid.textContent=p.uid;
        const link=document.createElement('button');link.className='player-link';link.append(name,uid);link.addEventListener('click',()=>showDetail(p));cell.append(link);row.append(cell);
        const login=document.createElement('td'),pill=document.createElement('span');
        pill.className='pill'+(p.guest?' guest':'');
        pill.textContent=account(p);
        login.append(pill);row.append(login);
        for(const value of [format(p.save?.level),format(p.save?.coins),format(p.save?.diamonds),format(p.save?.energy),displayDate(p.save?.updated)]){
            const td=document.createElement('td');td.textContent=value;td.dataset.label=byId('player-list').querySelectorAll('th')[row.children.length].textContent;row.append(td);
        }
        body.append(row);
    }
    renderRanking();
    byId('empty').hidden=shown.length>0;
    byId('empty').querySelector('h3').textContent=rows.length?'Pemain tidak ditemukan':'Belum ada pemain tersinkron';
    set('empty-description',rows.length?'Coba cari UID lain atau ubah filter.':game.slug==='merry-town'?'Progres lokal belum tersinkron ke server.':'Pemain akan muncul setelah login dan cloud save pertama.');
}
let overview=false,scope='',summary=[];
async function readPlayers(target,token){
        const players=[];
        let cursor=null;
        for(;;){
            const {data,error}=await supabase.rpc('admin_players_v1',{target_app:target.id,after_uid:cursor});
            if(token!==generation)return [];
            if(error)throw error;
            for(const row of data)players.push({uid:row.uid,name:row.name,guest:row.guest,save:row});
            if(data.length<300)break;
            if(cursor===data.at(-1).uid)throw Error('Gagal memuat halaman berikutnya.');
            cursor=data.at(-1).uid;
        }
        return players;
}
function showSummary(groups){
    const rows=groups.flat();
    const unique=list=>new Set(list.map(p=>p.uid)).size;
    set('game-count',format(groups.length));
    set('unique-count',format(unique(rows)));
    set('recent-count',format(unique(rows.filter(recent))));
    const table=byId('comparison');
    table.replaceChildren();
    summary=groups.map((players,i)=>{
        const target=allowed[i];
        const latest=players.reduce((last,p)=>Math.max(last,Date.parse(p.save.updated)||0),0);
        const data=[target.name,players.length,players.filter(recent).length,total(players,'coins'),total(players,'diamonds'),latest?displayDate(latest):'Belum ada progres'];
        const tr=table.insertRow();
        const link=document.createElement('a');
        link.href='#'+target.slug;
        link.textContent=target.name;
        link.className=target.slug;
        tr.insertCell().append(link);
        for(let n=1;n<data.length;n++){
            const cell=tr.insertCell();
            cell.dataset.label=table.closest('table').tHead.rows[0].cells[n].textContent;
            cell.textContent=n===5?data[n]:format(data[n]);
        }
        return data;
    });
    byId('summary-csv').disabled=false;
}
byId('summary-csv').addEventListener('click',()=>{
    if(!unlocked||!overview||!summary.length)return;
    downloadCsv([['Game','Pemain','Sinkron 24 jam','Koin','Diamond','Sinkronisasi terakhir'],...summary],'laporan-semua-game.csv');
});
async function load(){
    if(busy||!unlocked||!gateUser)return;
    const token=generation;
    busy=true;
    byId('refresh').disabled=true;
    try{
        const groups=await Promise.all((overview?allowed:[game]).map(target=>readPlayers(target,token)));
        if(token!==generation)return;
        if(overview)showSummary(groups);
        else{
            const players=groups[0];
            snapshot={players};
            byId('export').disabled=!players.length;
            render();
        }
        byId('connection-dot').classList.remove('error');
        set('connection','Terhubung · Otomatis diperbarui setiap menit');
        set('updated','Diperbarui '+displayDate(Date.now()));
    }catch(error){
        if(token!==generation)return;
        if(error.code==='42501'||error.code==='PGRST301'){
            lock();accessFailure(error);return;
        }
        byId('connection-dot').classList.add('error');
        set('connection',snapshot||summary.length?'Pembaruan gagal. Data sebelumnya masih ditampilkan.':'Gagal mengambil data. Tekan Muat ulang.');
        if(!snapshot){byId('empty').querySelector('h3').textContent='Data belum tersedia';set('empty-description','Periksa koneksi Supabase.');}
    }finally{
        if(token===generation){busy=false;byId('refresh').disabled=false;}
    }
}
byId('refresh').addEventListener('click',load);
byId('search').addEventListener('input',render);
byId('filter').addEventListener('change',render);
setInterval(()=>{if(unlocked)load();},60000);

function clearData(){
    generation++;busy=false;snapshot=null;scope='';summary=[];
    byId('comparison').replaceChildren();
    byId('summary-csv').disabled=true;
    for(const key of ['game-count','unique-count','recent-count'])set(key,'—');
    byId('detail').close();
    for(const id of ['players','ranking','detail-stats'])byId(id).replaceChildren();
    for(const id of ['accounts','active','average','coins','diamonds','energy'])set(id,'—');
    for(const id of ['detail-status','detail-uid','updated','empty-description'])set(id,'');
    set('detail-name','Pemain');set('row-count','Memuat data…');set('connection','Menghubungkan Supabase…');
    byId('search').value='';byId('filter').value='all';byId('export').disabled=true;
    byId('empty').hidden=false;byId('empty').querySelector('h3').textContent='Memuat pemain';
    byId('rank-empty').hidden=true;
}
function navigate(){
    if(!unlocked||!allowed.length)return;
    const slug=location.hash.slice(1);
    const selected=allowed.find(g=>g.slug===slug);
    const reports=slug==='reports';
    if(selected)game=selected;
    overview=!reports&&!selected;
    byId('portfolio').hidden=!overview;
    document.body.classList.toggle('overview-page',overview);
    byId('game-picker').hidden=!reports||allowed.length<2;
    if(!selected&&!reports&&slug!=='overview')history.replaceState(null,'','#overview');
    byId('game-picker').value=game.id;
    for(const link of document.querySelectorAll('.nav-link')){
        const active=link.hash===location.hash;
        link.classList.toggle('nav-current',active);
        if(active)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
    }
    document.body.classList.toggle('game-page',!!selected);
    document.body.classList.toggle('report-page',reports);
    document.body.classList.toggle('cooking',game.slug==='cooking');
    const energy=byId('rank-metric').querySelector('[value=energy]');
    energy.hidden=energy.disabled=game.slug==='cooking';
    if(energy.disabled&&energy.selected)byId('rank-metric').value='diamonds';
    set('page-title',reports?'Peringkat':selected?game.name:'Laporan semua game');
    set('page-description',overview?'Pemain dan saldo per game':game.name+' · '+(reports?'Peringkat dan saldo pemain':'Progres pemain yang tersimpan di cloud'));
    const next=overview?'overview':game.id;
    if(scope!==next){clearData();scope=next;load();}
    window.scrollTo(0,0);
}
window.addEventListener('hashchange',navigate);
byId('game-picker').addEventListener('change',e=>{
    game=allowed.find(g=>g.id===e.target.value);
    if(document.body.classList.contains('game-page'))history.replaceState(null,'','#'+game.slug);
    navigate();
});

const metricLabels={diamonds:'Diamond',coins:'Koin',level:'Level',energy:'Energi'};
function ranked(key){
    return (snapshot?.players||[]).filter(p=>Number.isFinite(p.save?.[key])).sort((a,b)=>b.save[key]-a.save[key]||a.uid.localeCompare(b.uid));
}
function playerLabel(p){return p.name||'Pemain '+p.uid.slice(0,6);}
function renderRanking(){
    const key=byId('rank-metric').value,limit=Number(byId('rank-limit').value);
    const list=ranked(key).slice(0,limit);
    const tbody=byId('ranking');tbody.replaceChildren();
    set('rank-label',metricLabels[key]);
    byId('rank-empty').hidden=list.length>0;
    for(let i=0;i<list.length;i++){
        const p=list[i],tr=document.createElement('tr');
        const rank=document.createElement('td');rank.textContent='#'+(i+1);tr.append(rank);
        const cell=document.createElement('td'),button=document.createElement('button');button.className='player-link';
        const title=document.createElement('strong');title.textContent=playerLabel(p);
        const uid=document.createElement('small');uid.textContent=p.uid;
        button.append(title,uid);button.addEventListener('click',()=>showDetail(p));cell.append(button);tr.append(cell);
        for(const value of [format(p.save[key]),format(p.save.level),displayDate(p.save.updated)]){
            const td=document.createElement('td');td.textContent=value;tr.append(td);
        }
        tbody.append(tr);
    }
}
byId('rank-metric').addEventListener('change',renderRanking);
byId('rank-limit').addEventListener('change',renderRanking);

function detailStat(label,value){
    const item=document.createElement('article'),name=document.createElement('small'),amount=document.createElement('strong');
    name.textContent=label;amount.textContent=value;item.append(name,amount);byId('detail-stats').append(item);
}
function showDetail(p){
    if(!unlocked||!snapshot?.players.includes(p))return;
    set('detail-name',playerLabel(p));set('detail-uid',p.uid);
    byId('detail-stats').replaceChildren();
    const rank=ranked('diamonds'),position=rank.indexOf(p);
    detailStat('Peringkat diamond',position<0?'—':'#'+(position+1)+' / '+rank.length);
    for(const [key,label] of Object.entries(metricLabels))if(p.save[key]!=null)detailStat(label,format(p.save[key]));
    const labels={upgrades:'Renovasi',orders:'Pesanan utama',quickSent:'Pesanan kilat',merges:'Merge',arrivals:'Item datang',spins:'Spin',cleared:'Level selesai',levelEarnings:'Koin level'};
    for(const [key,value] of Object.entries(p.save.stats||{}))if(labels[key]&&/^\d+$/.test(value))detailStat(labels[key],format(Number(value)));
    detailStat('Sinkronisasi terakhir',displayDate(p.save.updated));
    set('detail-status',game.name+' · '+account(p));
    byId('detail').showModal();
}
byId('close-detail').addEventListener('click',()=>byId('detail').close());
byId('export').addEventListener('click',()=>{
    if(!snapshot)return;
    const rank=ranked('diamonds');
    const ranks=new Map(rank.map((p,i)=>[p.uid,i+1]));
    const data=[['UID','Nama','Rank diamond','Level','Koin','Diamond','Energi','Sync']];
    for(const p of snapshot.players)data.push([p.uid,p.name,ranks.get(p.uid),p.save?.level,p.save?.coins,p.save?.diamonds,p.save?.energy,displayDate(p.save?.updated)]);
    if(game.slug==='cooking')for(const row of data)row.splice(6,1);
    downloadCsv(data,'simple-creativity-'+game.slug+'-report.csv');
});
function downloadCsv(data,filename){
    const quote=value=>'"'+String(value??'').replaceAll('"','""').replace(/^\s*[=+@-]/,"'$&")+'"';
    const url=URL.createObjectURL(new Blob(['\uFEFF'+data.map(row=>row.map(quote).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
    const link=document.createElement('a');link.href=url;link.download=filename;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

const storageKey=uid=>'sc-admin-supabase-pin-v1:'+uid;
const bytesToHex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
async function pinHash(pin,salt){
    const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(pin),'PBKDF2',false,['deriveBits']);
    return bytesToHex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:Uint8Array.from(salt.match(/../g),s=>parseInt(s,16)),iterations:150000},key,256));
}
function lock(){
    unlocked=false;allowed=[];clearData();byId('game-picker').replaceChildren();
    document.body.classList.add('locked');
    byId('pin').value='';byId('pin-confirm').value='';
    byId('gate-error').textContent='';
    byId('google-signin').hidden=!!gateUser;
    byId('signout-gate').hidden=!gateUser;
    byId('retry-access').hidden=true;
    byId('pin-form').hidden=true;
    set('gate-message',gateUser?'Memeriksa akses admin…':'Masuk dengan akun Google admin.');
}
function accessFailure(error){
    byId('pin-form').hidden=true;
    const denied=error.code==='42501';
    const expired=['PGRST301','PGRST303','session_not_found','refresh_token_not_found'].includes(error.code);
    byId('retry-access').hidden=denied||expired;
    set('gate-message',denied?'Akses admin diperlukan.':expired?'Sesi berakhir.':'Akses belum dapat diperiksa.');
    set('gate-error',denied?'Akun ini belum punya akses admin. Pilih akun Google lain.':
        expired?'Masuk kembali dengan akun Google admin.':'Periksa koneksi internet, lalu coba lagi.');
}
async function checkAccess(){
    if(!gateUser)return;
    lock();
    const token=generation;
    try{
        const access=await Promise.all(games.map(async g=>{
            const {data,error}=await supabase.rpc('has_app_admin_access',{target_app:g.id});
            if(error)throw error;
            return data===true;
        }));
        if(token!==generation)return;
        allowed=games.filter((g,i)=>access[i]);
        if(!allowed.length)return accessFailure({code:'42501'});
        const setup=!localStorage.getItem(storageKey(gateUser.id));
        byId('pin-confirm-wrap').hidden=!setup;
        byId('pin-confirm').required=setup;
        set('gate-message',setup?'Buat PIN 6 angka untuk browser ini.':'Masukkan PIN untuk membuka dashboard.');
        set('pin-submit',setup?'Simpan PIN':'Buka dashboard');
        byId('pin-form').hidden=false;
        byId('pin').focus();
    }catch(error){if(token===generation)accessFailure(error);}
}
auth.onAuthStateChange((_event,session)=>{
    const user=session?.user??null;
    if(gateUser?.id===user?.id)return;
    gateUser=user;
    lock();
    // Start database requests after the auth callback releases its lock.
    if(user)setTimeout(checkAccess,0);
});
byId('retry-access').addEventListener('click',checkAccess);
async function login(){
    set('gate-error','');
    try{
        const {error}=await auth.signInWithOAuth({
            provider:'google',
            options:{redirectTo:location.origin+location.pathname,queryParams:{prompt:'select_account'}}
        });
        if(error)throw error;
    }catch{set('gate-error','Tidak bisa membuka login Google. Periksa koneksi dan coba lagi.');}
}
byId('google-signin').addEventListener('click',login);
async function logout(){
    lock();
    try{
        const {error}=await auth.signOut({scope:'local'});
        if(error)throw error;
        gateUser=null;lock();return true;
    }catch{
        set('gate-message','Sesi belum berakhir.');
        set('gate-error','Gagal keluar. Periksa koneksi lalu coba lagi.');return false;
    }
}
byId('signout').addEventListener('click',logout);
byId('signout-gate').addEventListener('click',async()=>{if(await logout())await login();});
byId('lock').addEventListener('click',checkAccess);
let attempts=0,waitUntil=0;
byId('pin-form').addEventListener('submit',async event=>{
    event.preventDefault();
    if(!gateUser||!allowed.length)return;
    if(Date.now()<waitUntil){set('gate-error','Tunggu 30 detik sebelum mencoba lagi.');return;}
    const pin=byId('pin').value;
    if(!/^\d{6}$/.test(pin))return;
    const userId=gateUser.id,token=generation;
    byId('pin-submit').disabled=true;
    try{
        const key=storageKey(userId),stored=localStorage.getItem(key);
        if(stored){
            const data=JSON.parse(stored);
            const hash=await pinHash(pin,data.salt);
            if(token!==generation)return;
            if(hash!==data.hash){
                if(++attempts>=5){waitUntil=Date.now()+30000;attempts=0;}
                set('gate-error',attempts?'PIN salah. Masukkan kembali 6 angka.':'Terlalu banyak percobaan. Tunggu 30 detik.');
                byId('pin').select();return;
            }
        }else{
            if(pin!==byId('pin-confirm').value){set('gate-error','Konfirmasi PIN berbeda. Ulangi PIN yang sama.');return;}
            const salt=bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
            const hash=await pinHash(pin,salt);
            if(token!==generation)return;
            localStorage.setItem(key,JSON.stringify({salt,hash}));
        }
        game=allowed.find(g=>g.slug===location.hash.slice(1))||allowed[0];
        for(const g of games)byId('nav-'+g.slug).hidden=!allowed.includes(g);
        byId('game-picker').replaceChildren(...allowed.map(g=>new Option(g.name,g.id)));
        byId('game-picker').hidden=allowed.length===1;
        attempts=0;unlocked=true;clearData();navigate();
        document.body.classList.remove('locked');
        byId('pin').value='';byId('pin-confirm').value='';
    }catch(e){
        if(token!==generation)return;
        unlocked=false;
        set('gate-error','PIN tidak bisa diperiksa. Pastikan browser mengizinkan penyimpanan situs.');
    }finally{byId('pin-submit').disabled=false;}
});
