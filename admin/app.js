import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, setPersistence, browserSessionPersistence, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
import { getFirestore, collection, doc, getDocFromServer, getDocsFromServer, limit, orderBy, query, startAfter } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';

const config = await fetch('./firebase-config.json').then(r=>r.json());
const firebase=initializeApp(config);
const auth=getAuth(firebase);
const db=getFirestore(firebase);
const playersRef=collection(db,"players");
await setPersistence(auth,browserSessionPersistence);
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
    const auth=rows.filter(p=>p.providers!=null);
    set('accounts',snapshot.firestoreAvailable?format(saved.length):'—');
    set('saves',snapshot.firestoreAvailable?format(saved.length):'—');
    set('active',snapshot.firestoreAvailable?format(saved.filter(p=>new Date(p.save.updated).getTime()>=Date.now()-86400000).length):'—');
    set('average',saved.length?format(total(saved,'level')/saved.length):'—');
    for(const key of ['coins','diamonds','energy'])set(key,snapshot.firestoreAvailable?format(total(saved,key)):'—');
    const query=byId('search').value.toLowerCase().trim(),filter=byId('filter').value;
    const shown=rows.filter(p=>(!query||(p.uid+' '+p.name).toLowerCase().includes(query))&&(
        filter==='all'||filter==='saved'&&p.save||filter==='guest'&&p.providers?.length===0||filter==='linked'&&p.providers?.length>0
    )).sort((a,b)=>String(b.save?.updated||'').localeCompare(String(a.save?.updated||''))||((b.lastLoginAt||0)-(a.lastLoginAt||0)));
    set('row-count',format(shown.length)+' dari '+format(rows.length)+' pemain');
    const body=byId('players');
    body.replaceChildren();
    for(const p of shown){
        const row=document.createElement('tr');
        const cell=document.createElement('td');
        const name=document.createElement('strong');name.textContent=p.name||'Pemain';
        const uid=document.createElement('small');uid.textContent=p.uid;
        const link=document.createElement('button');link.className='player-link';link.append(name,uid);link.addEventListener('click',()=>showDetail(p));cell.append(link);row.append(cell);
        const login=document.createElement('td'),pill=document.createElement('span');
        pill.className='pill'+(p.providers?.length===0?' guest':'');
        pill.textContent=p.save?'Tersimpan':'Belum sync';
        login.append(pill);row.append(login);
        for(const value of [format(p.save?.level),format(p.save?.coins),format(p.save?.diamonds),format(p.save?.energy),displayDate(p.save?.updated)]){
            const td=document.createElement('td');td.textContent=value;row.append(td);
        }
        body.append(row);
    }
    renderRanking();
    byId('empty').hidden=shown.length>0;
    byId('empty').querySelector('h3').textContent=rows.length?'Pemain tidak ditemukan':'Belum ada pemain tersinkron';
    set('empty-description',rows.length?'Coba cari UID lain atau ubah filter.':'Pemain akan muncul setelah login dan cloud save pertama.');
}
async function load(){
    if(busy)return;
    busy=true;byId('refresh').disabled=true;
    try{
        if(!unlocked||!auth.currentUser)return;
        const data=await loadPlayers();
        if(!unlocked)return;
        snapshot=data;
        const online=data.firestoreAvailable;
        byId('connection-dot').classList.toggle('error',!online);
        set('connection',data.firestoreAvailable?'Firestore terhubung · Google admin':'Firestore belum tersedia');
        set('updated','Diperbarui '+displayDate(data.updated));
        render();
    }catch(error){
        byId('connection-dot').classList.add('error');set('connection',error.message);
        if(!snapshot){byId('empty').querySelector('h3').textContent='Data belum tersedia';set('empty-description','Periksa koneksi dan sesi Firebase CLI, lalu Refresh.');}
    }finally{busy=false;byId('refresh').disabled=false}
}
byId('refresh').addEventListener('click',load);
byId('search').addEventListener('input',render);
byId('filter').addEventListener('change',render);
setInterval(()=>{if(unlocked)load();},60000);

function navigate(){
    const game=location.hash==='#honey-hop',reports=location.hash==='#reports';
    const overview=byId('nav-overview'), honey=byId('nav-honey-hop');
    for(const [link,active] of [[overview,!game&&!reports],[honey,game],[byId('nav-report'),reports]]){
        link.classList.toggle('nav-current',active);
        if(active)link.setAttribute('aria-current','page');
        else link.removeAttribute('aria-current');
    }
    document.body.classList.toggle('game-page',game);
    document.body.classList.toggle('report-page',reports);
    set('page-title',reports?'Reports':game?'Honey Hop':'Overview');
    set('page-description',reports?'Ranking pemain dan laporan saldo.':game?'Pemain dan progres game.':'Ringkasan pemain dan ekonomi game.');
    window.scrollTo(0,0);
}
window.addEventListener('hashchange',navigate);
navigate();

const metricLabels={diamonds:'Diamond',coins:'Koin',level:'Level',energy:'Energi'};
function ranked(key){
    return (snapshot?.players||[]).filter(p=>Number.isFinite(p.save?.[key])).sort((a,b)=>b.save[key]-a.save[key]||a.uid.localeCompare(b.uid));
}
function playerLabel(p){return p.name||'Pemain';}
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
let detailRequest=0;
function detailStat(label,value){
    const item=document.createElement('article'),name=document.createElement('small'),amount=document.createElement('strong');
    name.textContent=label;amount.textContent=value;item.append(name,amount);byId('detail-stats').append(item);
}
async function showDetail(p){
    const ticket=++detailRequest;
    set('detail-name',playerLabel(p));set('detail-uid',p.uid);
    byId('detail-stats').replaceChildren();
    const rank=ranked('diamonds');
    const position=rank.findIndex(x=>x.uid===p.uid);
    detailStat('Ranking diamond',position<0?'—':'#'+(position+1)+' / '+rank.length);
    for(const key of Object.keys(metricLabels))detailStat(metricLabels[key],format(p.save?.[key]));
    detailStat('Revision',format(p.save?.revision));

    detailStat('Sync terakhir',displayDate(p.save?.updated));
    set('detail-status',p.save?'Memuat progres detail…':'Akun belum memiliki cloud save.');
    if(!byId('detail').open)byId('detail').showModal();
    if(!p.save)return;
    try{
        requireSession();
        const detail=await getDocFromServer(doc(playersRef,p.uid));
        if(!detail.exists())throw Error('Progres cloud pemain belum tersedia.');
        const raw=JSON.parse(detail.data().data||'{}');
        const run=raw.run||{};
        const data={name:raw.profile?.displayName,xp:Number.isInteger(run.upgrades)?run.upgrades*100:null,renovations:run.upgrades,orders:run.orders,quickOrders:run.quickSent,merges:run.merges,arrivals:run.arrivals,spins:run.spins};
        if(ticket!==detailRequest)return;
        if(data.name)set('detail-name',data.name);
        for(const [label,key] of [['Total XP','xp'],['Renovasi','renovations'],['Pesanan utama','orders'],['Pesanan kilat','quickOrders'],['Merge','merges'],['Item datang','arrivals'],['Spin','spins']])detailStat(label,format(data[key]));
        set('detail-status','Data dari snapshot cloud terakhir.');
    }catch(error){if(ticket===detailRequest)set('detail-status',error.message);}
}
byId('close-detail').addEventListener('click',()=>{detailRequest++;byId('detail').close();});
byId('export').addEventListener('click',()=>{
    if(!snapshot)return;
    const quote=value=>'"'+String(value??'').replaceAll('"','""').replace(/^[=+@-]/,"'$&")+'"';
    const rank=ranked('diamonds');
    const ranks=new Map(rank.map((p,i)=>[p.uid,i+1]));
    const data=[['UID','Nama','Rank diamond','Level','Koin','Diamond','Energi','Sync']];
    for(const p of snapshot.players)data.push([p.uid,p.name,ranks.get(p.uid),p.save?.level,p.save?.coins,p.save?.diamonds,p.save?.energy,displayDate(p.save?.updated)]);
    const url=URL.createObjectURL(new Blob(['\uFEFF'+data.map(row=>row.map(quote).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
    const link=document.createElement('a');link.href=url;link.download='simple-creativity-honey-hop-report.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});

function requireSession(){
    if(!unlocked||!auth.currentUser)throw Error('Dashboard terkunci.');
    return auth.currentUser;
}
async function probeAdmin(){
    const user=requireSession();
    // Refresh the token used by Firestore before retrying a previously denied session.
    await user.getIdToken(true);
    const result=await user.getIdTokenResult();
    if(result.signInProvider!=='google.com'||result.claims.email_verified!==true){
        throw Error('Keluar lalu masuk lagi dengan akun Google admin yang terverifikasi.');
    }
    await getDocsFromServer(query(playersRef,limit(1)));
}
async function loadPlayers(){
    requireSession();
    const players=[];
    const pageSize=300;
    let cursor;
    for(;;){
        const constraints=[orderBy('__name__'),limit(pageSize)];
        if(cursor)constraints.push(startAfter(cursor));
        const page=await getDocsFromServer(query(playersRef,...constraints));
        for(const player of page.docs){
            const record=player.data();
            const save={updated:record.updated?.toDate?.().toISOString()??null};
            for(const key of ['level','coins','diamonds','energy','revision']){
                save[key]=Number.isFinite(record[key])?record[key]:null;
            }
            players.push({uid:player.id,name:'',providers:null,save});
        }
        if(page.size<pageSize)break;
        cursor=page.docs.at(-1);
    }
    return {players,firestoreAvailable:true,authAvailable:false,updated:new Date().toISOString()};
}
const storageKey=uid=>'honey-admin-pin-v1:'+uid;
const bytesToHex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
async function pinHash(pin,salt){
    const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(pin),'PBKDF2',false,['deriveBits']);
    return bytesToHex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:Uint8Array.from(salt.match(/../g),s=>parseInt(s,16)),iterations:150000},key,256));
}
function lock(){
    unlocked=false;snapshot=null;detailRequest++;
    if(byId('detail').open)byId('detail').close();
    byId('players').replaceChildren();byId('ranking').replaceChildren();byId('detail-stats').replaceChildren();
    byId('detail-name').textContent='Pemain';byId('detail-uid').textContent='';
    for(const key of ['accounts','saves','active','average','coins','diamonds','energy'])set(key,'—');
    document.body.classList.add('locked');
    byId('pin').value='';byId('pin-confirm').value='';
    byId('gate-error').textContent='';
    byId('google-signin').hidden=!!gateUser;byId('signout-gate').hidden=!gateUser;
    byId('pin-form').hidden=!gateUser;
    const setup=gateUser&&!localStorage.getItem(storageKey(gateUser.uid));
    byId('pin-confirm-wrap').hidden=!setup;byId('pin-confirm').required=!!setup;
    set('gate-message',gateUser?(setup?'Buat PIN 6 digit untuk mengunci dashboard di browser ini.':'Masukkan PIN untuk membuka dashboard.'):
        'Login Google dengan akun admin yang telah diberi akses.');
    set('pin-submit',setup?'Simpan PIN':'Buka dashboard');
}
onAuthStateChanged(auth,user=>{gateUser=user;lock();});
byId('google-signin').addEventListener('click',async()=>{
    byId('gate-error').textContent='';
    try{const provider=new GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});await signInWithPopup(auth,provider);}
    catch(e){set('gate-error','Login Google gagal atau dibatalkan. Coba lagi.');}
});
async function logout(){await signOut(auth);gateUser=null;lock();}
byId('signout').addEventListener('click',logout);
byId('signout-gate').addEventListener('click',logout);
byId('lock').addEventListener('click',lock);
let attempts=0,waitUntil=0;
byId('pin-form').addEventListener('submit',async event=>{
    event.preventDefault();
    if(!gateUser)return;
    if(Date.now()<waitUntil){set('gate-error','Tunggu sebentar sebelum mencoba lagi.');return;}
    const pin=byId('pin').value;
    if(!/^\d{6}$/.test(pin))return;
    byId('pin-submit').disabled=true;
    try{
        const key=storageKey(gateUser.uid),stored=localStorage.getItem(key);
        if(stored){
            const data=JSON.parse(stored);
            if(await pinHash(pin,data.salt)!==data.hash){
                if(++attempts>=5){waitUntil=Date.now()+30000;attempts=0;}
                throw Error('PIN salah.');
            }
        }else{
            if(pin!==byId('pin-confirm').value)throw Error('Konfirmasi PIN berbeda.');
            const salt=bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
            localStorage.setItem(key,JSON.stringify({salt,hash:await pinHash(pin,salt)}));
        }
        attempts=0;unlocked=true;
        // The server-side rules are the authority, including when no player documents exist.
        await probeAdmin();
        document.body.classList.remove('locked');
        byId('pin').value='';byId('pin-confirm').value='';load();
    }catch(e){
        unlocked=false;
        const message=e.code==='permission-denied'?'Firestore menolak akses akun '+(gateUser?.email??'ini')+'.':e.message;
        set('gate-error',message);
    }
    finally{byId('pin-submit').disabled=false;}
});
