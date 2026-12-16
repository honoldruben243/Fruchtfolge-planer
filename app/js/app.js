/* Oberfläche des Fruchtfolge-Planers. */
'use strict';
/* ---------- Hilfen ---------- */
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const MONTHS=['Jan','Feb','Mär','Apr','Mai','Jun','Jul','Aug','Sep','Okt','Nov','Dez'];
const D=iso=>iso?new Date(iso+'T00:00:00'):null;
const fmt=iso=>iso?D(iso).toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit',year:'2-digit'}):'';
const num=(n,d=1)=>Number(n).toLocaleString('de-DE',{minimumFractionDigits:d,maximumFractionDigits:d});
const today=()=>FFK.util.iso(FFK.util.today());
/* Zahl für ein Eingabefeld (Dezimalkomma) bzw. Eingabe für die Speicherung: Unlesbares bleibt stehen und wird gemeldet. */
const deNum=v=>v==null||v===''?'':String(v).replace('.',',');
const numIn=(v,whole)=>{const s=String(v??'').trim(),x=FFK.util.parseDe(s,whole);return !s||Number.isNaN(x)?s:x};
/* Rechenkern und Speicher laufen im Browser; api() spricht die lokale Schnittstelle an (kein Server). */
let STORE=null,API=null;
async function api(path,opt={}){
  const r=await API.request(opt.method||'GET',path,opt.body);
  if(r.status>=400)throw new Error((r.body&&r.body.error)||('Fehler '+r.status));return r.body;
}
const post=(p,b)=>api(p,{method:'POST',body:b});
function toast(msg,err){const t=document.createElement('div');t.className='toast'+(err?' err':'');t.textContent=msg;$('toasts').appendChild(t);setTimeout(()=>t.remove(),err?6000:3200)}
function fail(e){toast(e.message||String(e),true)}
let saveTimer;
const fmtStamp=(s,sec)=>s?new Date(s).toLocaleString('de-DE',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',...(sec?{second:'2-digit'}:{})})+' Uhr':'unbekannt';
function renderLastSaved(){
  const el=$('lastSaved');if(!el||!STORE)return;const m=FFK.persist.modified(STORE.data),st=FFK.persist.status();
  el.innerHTML=m?`Zuletzt gespeichert: <b>${fmtStamp(m)}</b>${st.linked&&st.permission==='granted'&&!st.conflict?` · auch in „${esc(st.name)}“`:''}`:'Noch nichts gespeichert.';
}
function saved(){renderLastSaved();$('saveState').textContent='✓ gespeichert';clearTimeout(saveTimer);saveTimer=setTimeout(()=>$('saveState').textContent='',2500)}
function sel(id,opts,cur,attrs=''){return `<select id="${id}" ${attrs}>${opts.map(([v,t])=>`<option value="${esc(v)}"${String(v)===String(cur??'')?' selected':''}>${esc(t)}</option>`).join('')}</select>`}
function chk(id,label,on,help){return `<label class="c"><input type="checkbox" id="${id}"${on?' checked':''}> ${label}${help?` <span class="help" title="${esc(help)}">?</span>`:''}</label>`}
const help=t=>`<span class="help" title="${esc(t)}">?</span>`;

/* Dialog statt prompt/confirm */
function dialog({title,text='',fields=[],ok='OK',cancel='Abbrechen',alt='',danger=false}){
  return new Promise(res=>{
    const d=$('dlg');let done=false;const fin=v=>{if(done)return;done=true;if(d.open)d.close();res(v)};
    const fh=f=>{
      const lab=`<label class="f" for="dlg_${f.id}">${esc(f.label)}</label>`;
      if(f.type==='select')return lab+sel('dlg_'+f.id,f.options,f.value);
      if(f.type==='checkbox')return `<label class="c"><input type="checkbox" id="dlg_${f.id}"${f.value?' checked':''}> ${esc(f.label)}</label>`;
      if(f.type==='file')return lab+`<input type="file" id="dlg_${f.id}" accept="${esc(f.accept||'')}">`;
      return lab+`<input id="dlg_${f.id}"${f.type==='date'?' type="date"':''} value="${esc(f.value??'')}" placeholder="${esc(f.placeholder||'')}" ${f.type==='number'?'inputmode="decimal"':''}>`;
    };
    d.innerHTML=`<form><h3>${esc(title)}</h3>${text?`<p class="mut" style="font-size:13px">${text}</p>`:''}${fields.map(fh).join('')}
      <div class="err" id="dlgErr"></div><div class="dlgbtns">${cancel?`<button type="button" id="dlgNo">${esc(cancel)}</button>`:''}${alt?`<button type="button" id="dlgAlt">${esc(alt)}</button>`:''}<button class="${danger?'danger':'pri'}">${esc(ok)}</button></div></form>`;
    const form=d.querySelector('form');
    form.onsubmit=e=>{e.preventDefault();const v={};
      for(const f of fields){const el=$('dlg_'+f.id);v[f.id]=f.type==='checkbox'?el.checked:f.type==='file'?el.files[0]:el.value.trim();
        if(f.required&&!v[f.id]){$('dlgErr').textContent=`Bitte „${f.label}“ angeben.`;el.focus();return}}
      fin(v)};
    if($('dlgNo'))$('dlgNo').onclick=()=>fin(null);
    if($('dlgAlt'))$('dlgAlt').onclick=()=>fin({alt:true});
    d.oncancel=e=>{e.preventDefault();fin(null)};
    d.showModal();const first=d.querySelector('input:not([type=checkbox]),select');if(first){first.focus();if(first.select)first.select()}
  });
}
const confirmDlg=(title,text,ok='Ja',danger=false)=>dialog({title,text,ok,danger}).then(v=>v!==null);

/* ---------- Zustand ---------- */
let CAT=null,SET=null,FIELDS=[],SHOWN=[],SEL=null,DETAIL=null,FARM=null,layers={};
const CROP_COL={WHEAT:'#d4a017',BARLEY:'#e6c35c',RYE:'#a1885a',TRITICALE:'#c9a227',SPELT:'#9c7a12',OAT:'#e8d48f',SPRINGBARLEY:'#efd36a',SPRINGWHEAT:'#ddb33b',
  CANOLA:'#f2de00',SUNFLOWER:'#ffab00',SOYBEAN:'#8bc34a',PEA:'#43a047',FABA_BEAN:'#2e7d32',LENTIL:'#9e9d24',LUPIN:'#5c6bc0',MAIZE:'#ef6c00',SILAGEMAIZE:'#f4511e',
  SORGHUM:'#bf360c',POTATO:'#8d6e63',SUGARBEET:'#ab47bc',CARROT:'#ff7043',BEETROOT:'#ad1457',GREENBEAN:'#66bb6a',SPINACH:'#00897b',ONION:'#c0ca33',
  GRASS:'#7cb342',ALFALFA:'#26a69a',CLOVER:'#d81b60',OILSEEDRADISH:'#fff176',MUSTARD:'#fdd835',GRUENLAND:'#4e9a4e',
  MALTBARLEY:'#f3dc8a',GREENRYE:'#8fae5a',TRITICALE_GPS:'#b5a03a',WINTERPEA:'#1b5e20',ALFALFA_GREEN:'#4db6ac',CLOVER_GREEN:'#f06292'};
const colorFor=t=>t?(CROP_COL[t]||'#607d8b'):'#9a9a90';
const cropTitle=n=>n==='GRUENLAND'?'Dauergrünland':((CAT.crops.find(c=>c.name===n)||{}).title||n);

/* ---------- Tabs ---------- */
function showTab(name){
  document.querySelectorAll('#mainTabs button').forEach(b=>b.classList.toggle('on',b.dataset.tab===name));
  for(const t of ['fields','farm','work','help'])$('tab-'+t).hidden=t!==name;
  $('main').scrollTop=0;
  if(name==='work')loadWork();if(name==='farm')loadBackups();if(name==='help')loadAbout();
}
document.querySelectorAll('#mainTabs button').forEach(b=>b.onclick=()=>showTab(b.dataset.tab));

/* ---------- Karte ---------- */
const map=L.map('map',{zoomControl:true}).setView([51.1,10.4],6);
const BASES={
  'Karte (BKG TopPlusOpen)':L.tileLayer('https://sgx.geodatenzentrum.de/wmts_topplus_open/tile/1.0.0/web/default/WEBMERCATOR/{z}/{y}/{x}.png',{maxZoom:19,maxNativeZoom:18,attribution:'© <a href="https://gdz.bkg.bund.de" target="_blank" rel="noopener">BKG</a> (dl-de/by-2-0)'}),
  'OpenStreetMap':L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>-Mitwirkende'}),
  'Satellit (Esri)':L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,attribution:'Esri World Imagery'})};
const BASE_NAMES=Object.keys(BASES);
let baseName=localStorage.getItem('ffk_base');if(!BASES[baseName])baseName=BASE_NAMES[0];
BASES[baseName].addTo(map);L.control.layers(BASES,null,{position:'topright'}).addTo(map);
map.on('baselayerchange',e=>{baseName=e.name;localStorage.setItem('ffk_base',e.name)});
/* Fällt ein Kartendienst aus (keine Kachel lädt), einmalig auf den nächsten wechseln; ohne Internet nur ein Hinweis. */
const triedBases=new Set([baseName]);let tileWarned=false;
for(const [name,layer] of Object.entries(BASES)){let ok=0,bad=0;
  layer.on('tileload',()=>{ok++});
  layer.on('tileerror',()=>{bad++;if(ok||bad<6||name!==baseName)return;
    const next=navigator.onLine?BASE_NAMES.find(n=>!triedBases.has(n)&&n!=='Satellit (Esri)'):null;
    if(!next){if(!tileWarned){tileWarned=true;toast('Kartenbilder sind gerade nicht erreichbar (Internet?). Planen und Speichern funktionieren trotzdem.')}return}
    triedBases.add(next);map.removeLayer(layer);BASES[next].addTo(map);baseName=next;
    toast(`Kartendienst „${name}“ nicht erreichbar – gewechselt zu „${next}“.`)})}
L.control.scale({imperial:false}).addTo(map);
const fieldLayer=L.featureGroup().addTo(map);
const legend=L.control({position:'bottomleft'});legend.onAdd=()=>{const d=L.DomUtil.create('div','legend');d.id='legend';return d};legend.addTo(map);
/* „Mein Standort“: einmalige Abfrage, keine laufende Verfolgung. */
let locLayer=null;
const locCtl=L.control({position:'topleft'});
locCtl.onAdd=()=>{
  const d=L.DomUtil.create('div','leaflet-bar');
  d.innerHTML='<a href="#" role="button" class="locbtn" id="locBtn" title="Karte auf meinen Standort zentrieren">⌖ Mein Standort</a>';
  L.DomEvent.disableClickPropagation(d);
  L.DomEvent.on(d.firstChild,'click',e=>{L.DomEvent.preventDefault(e);locate()});
  return d;
};
locCtl.addTo(map);
function locate(){
  const b=$('locBtn');if(b.classList.contains('busy'))return;
  if(!navigator.geolocation){toast(window.isSecureContext===false?'Standort geht nur über eine sichere Verbindung (https).':'Dieser Browser kann den Standort nicht ermitteln.');return}
  b.classList.add('busy');b.textContent='⌖ Suche …';
  const done=()=>{b.classList.remove('busy');b.textContent='⌖ Mein Standort'};
  navigator.geolocation.getCurrentPosition(pos=>{
    done();const ll=[pos.coords.latitude,pos.coords.longitude],acc=pos.coords.accuracy||0;
    if(locLayer)map.removeLayer(locLayer);
    locLayer=L.layerGroup([
      L.circle(ll,{radius:acc,color:'#1a73e8',weight:1,fillOpacity:.1,interactive:false}),
      L.circleMarker(ll,{radius:7,color:'#fff',weight:2,fillColor:'#1a73e8',fillOpacity:1}).bindTooltip(`Mein Standort (± ${Math.round(acc)} m)`)
    ]).addTo(map);
    if(acc>0&&acc<5000)map.fitBounds(L.latLng(ll).toBounds(acc*2),{maxZoom:17});else map.setView(ll,Math.max(map.getZoom(),15));
  },err=>{
    done();
    toast(err.code===1?'Standort nicht freigegeben. Du kannst ihn in den Browser-Einstellungen für diese Seite erlauben.'
      :err.code===3?'Standort hat zu lange gedauert. Bitte noch einmal versuchen.'
      :'Standort gerade nicht verfügbar (kein GPS- oder Netzsignal).');
  },{enableHighAccuracy:true,timeout:15000,maximumAge:60000});
}
let mode=null; // 'draw' | 'farm' | 'edit'
function hint(html,buttons=[]){
  const h=$('mapHint');if(!html){h.hidden=true;h.innerHTML='';return}
  h.innerHTML=`<div>${html}</div>`+buttons.map((b,i)=>`<button data-h="${i}" class="${b.pri?'pri':''}">${esc(b.t)}</button>`).join('');
  h.querySelectorAll('[data-h]').forEach(e=>e.onclick=buttons[+e.dataset.h].fn);h.hidden=false;
}
function idleHint(){if(mode)return;hint(FIELDS.length?'':'Noch keine Schläge. Ort suchen und <b>„+ Schlag einzeichnen“</b> wählen.')}
let drawer=null;
function startDraw(){
  stopModes();mode='draw';showTab('fields');
  drawer=new L.Draw.Polygon(map,{allowIntersection:false,showArea:false,shapeOptions:{color:'#ffd400',weight:3}});drawer.enable();
  hint('Eckpunkte des Schlags anklicken. Zum Abschluss den <b>ersten Punkt</b> anklicken. Tipp: Satellitenbild über das Ebenen-Symbol rechts oben.',[{t:'Letzten Punkt löschen',fn:()=>drawer.deleteLastVertex()},{t:'Abbrechen',fn:stopModes}]);
}
function stopModes(){
  if(drawer){drawer.disable();drawer=null}
  if(mode==='edit'&&editLayer){editLayer.editing.disable();editLayer=null;drawFields(false)}
  mode=null;map.getContainer().style.cursor='';hint('');idleHint();
}
map.on(L.Draw.Event.CREATED,async e=>{
  const geom=e.layer.toGeoJSON().geometry;mode=null;drawer=null;hint('');
  const tmp=L.geoJSON(geom,{style:{color:'#ffd400',weight:3,dashArray:'4'}}).addTo(map);
  const v=await dialog({title:'Neuer Schlag',fields:[{id:'name',label:'Name des Schlags',placeholder:'z. B. Am Hohlweg',required:true}],ok:'Speichern'});
  map.removeLayer(tmp);if(!v){idleHint();return}
  try{const r=await post('/api/fields',{name:v.name,geometry:geom});toast(`„${v.name}“ gespeichert: ${num(r.area_ha,2)} ha`);await refresh(false);await select(r.id)}catch(err){fail(err)}
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&mode&&!$('dlg').open)stopModes()});
let editLayer=null;
function startEdit(){
  const ls=layers[SEL]||[];if(!ls.length)return;
  const f=FIELDS.find(x=>x.id===SEL);if(f.geometry.type!=='Polygon'){toast('Mehrteilige Flächen (Import) lassen sich hier nicht bearbeiten.',true);return}
  stopModes();mode='edit';editLayer=ls[0];editLayer.editing.enable();map.fitBounds(editLayer.getBounds(),{maxZoom:18});
  hint('Eckpunkte ziehen, mittlere Punkte ziehen fügt Ecken hinzu.',[{t:'Speichern',pri:true,fn:async()=>{
    const g=editLayer.toGeoJSON().geometry;editLayer.editing.disable();editLayer=null;mode=null;hint('');
    try{const r=await post(`/api/fields/${SEL}/geometry`,{geometry:g});toast(`Fläche neu berechnet: ${num(r.area_ha,2)} ha`)}catch(e){fail(e)}
    await refresh(false);await loadDetail()}},{t:'Abbrechen',fn:stopModes}]);
}
function drawFields(fit){
  if(mode==='edit')return;
  fieldLayer.clearLayers();layers={};
  for(const f of FIELDS){
    const polys=L.geoJSON(f.geometry).getLayers();layers[f.id]=polys;
    for(const l of polys){
      const on=f.id===SEL;l.setStyle({color:on?'#ffd400':colorFor(f.target),fillColor:colorFor(f.target),weight:on?4:2,fillOpacity:on?.5:.4});
      l.bindTooltip(`<b>${esc(f.name)}</b><br>${num(f.area_ha,2)} ha · ${esc(f.target?cropTitle(f.target):'ohne Plan')}`,{sticky:true});
      l.on('click',()=>{if(!mode)select(f.id)});fieldLayer.addLayer(l);
    }
  }
  if(fit&&fieldLayer.getLayers().length)map.fitBounds(fieldLayer.getBounds(),{padding:[30,30],maxZoom:16});
  const used=[...new Set(FIELDS.map(f=>f.target||''))];
  $('legend').innerHTML=used.length?used.map(t=>`<div><span class="dot" style="background:${colorFor(t)}"></span>${esc(t?cropTitle(t):'ohne Plan')}</div>`).join(''):'';
  $('legend').style.display=used.length?'':'none';
}

/* Hofstelle */
function drawFarm(){
  if(window.farmMarker){map.removeLayer(window.farmMarker);window.farmMarker=null}
  if(FARM)window.farmMarker=L.marker([FARM.lat,FARM.lon],{title:'Hofstelle'}).addTo(map).bindTooltip('Hofstelle: '+esc(FARM.name));
  $('farmTxt').textContent=FARM?`Hofstelle: ${FARM.name} – Entfernungen in der Schlagliste.`:'';
  $('farmBtn').textContent=FARM?'Hofstelle verschieben':'Hofstelle setzen';
}
$('farmBtn').onclick=()=>{stopModes();mode='farm';map.getContainer().style.cursor='crosshair';hint('Auf die Karte klicken, wo die Hofstelle liegt.',[{t:'Abbrechen',fn:stopModes}])};
map.on('click',async e=>{
  if(mode!=='farm')return;stopModes();
  const v=await dialog({title:'Hofstelle',fields:[{id:'name',label:'Name',value:FARM?FARM.name:'Hof',required:true}],ok:'Speichern'});if(!v)return;
  try{FARM=await post('/api/farm',{name:v.name,lat:e.latlng.lat,lon:e.latlng.lng});drawFarm();toast('Hofstelle gespeichert');await refresh(false)}catch(err){fail(err)}
});
$('geoBtn').onclick=geoSearch;$('geoQ').onkeydown=e=>{if(e.key==='Enter')geoSearch()};
async function geoSearch(){
  const q=$('geoQ').value.trim();if(!q)return;const box=$('geoRes');box.innerHTML='<div class="mut">Suche …</div>';
  try{
    let j;
    try{const r=await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=de,at,ch,lu,fr,nl,be,dk,pl,cz&q='+encodeURIComponent(q));if(!r.ok)throw new Error(r.status);j=await r.json()}
    catch(e){/* Ersatz: Photon (Komoot), ebenfalls OpenStreetMap-Daten */
      const r=await fetch('https://photon.komoot.io/api/?limit=5&lang=de&lat=51.1&lon=10.4&q='+encodeURIComponent(q));const g=await r.json();
      j=(g.features||[]).map(f=>{const p=f.properties||{};return {lat:f.geometry.coordinates[1],lon:f.geometry.coordinates[0],
        display_name:[p.name,p.street&&(p.street+(p.housenumber?' '+p.housenumber:'')),p.postcode,p.city||p.town||p.village,p.state,p.country].filter(Boolean).join(', ')}})}
    box.innerHTML='';if(!j.length){box.innerHTML='<div class="mut">Nichts gefunden.</div>';return}
    j.forEach(x=>{const b=document.createElement('div');b.className='flist';b.innerHTML=`<div class="it">📍 <span class="nm">${esc(x.display_name)}</span></div>`;
      b.onclick=()=>{map.setView([+x.lat,+x.lon],15);box.innerHTML=''};box.appendChild(b)});
  }catch(e){box.innerHTML='<div class="err">Suche nicht erreichbar – Internetverbindung prüfen.</div>'}
}
$('drawBtn').onclick=startDraw;

/* Import */
$('importBtn').onclick=async()=>{
  const v=await dialog({title:'Flächen importieren',text:'Shapefile (als ZIP mit .shp, .dbf, .shx und .prj), GeoJSON oder KML – z. B. der Flächenexport aus dem Antragsprogramm deines Landes. Koordinatensysteme wie ETRS89/UTM werden automatisch umgerechnet.',
    fields:[{id:'file',label:'Datei',type:'file',accept:'.zip,.geojson,.json,.kml',required:true},{id:'nf',label:'Spalte mit dem Schlagnamen (optional)',placeholder:'automatisch'}],ok:'Importieren'});
  if(!v)return;
  try{const q=new URLSearchParams({filename:v.file.name});if(v.nf)q.set('name_field',v.nf);
    toast('Importiere …');const r=await api('/api/import?'+q,{method:'POST',body:v.file});toast(`${r.imported} Schläge importiert`+(r.skipped?` (${r.skipped} ungültige Flächen übersprungen)`:''));await refresh(true)}catch(e){fail(e)}
};

/* ---------- Schlagliste und Erste Schritte ---------- */
async function refresh(fit){FIELDS=await api('/api/fields');drawList();drawFields(fit);renderOnboard();idleHint()}
function drawList(){
  const total=FIELDS.reduce((s,f)=>s+f.area_ha,0);
  $('sum').textContent=FIELDS.length?`${FIELDS.length} Schläge · ${num(total,1)} ha`:'';
  $('flBar').hidden=FIELDS.length<2;
  const q=$('flFilter').value.trim().toLowerCase();
  const kind=$('flKind').querySelector('.on').dataset.k;
  const crops=[...new Set(FIELDS.map(f=>f.target||''))].sort((a,b)=>!a-!b||cropTitle(a).localeCompare(cropTitle(b),'de'));
  const crop=crops.includes($('flCrop').value)?$('flCrop').value:'*';
  $('flCrop').innerHTML='<option value="*">Alle Kulturen</option>'+crops.map(c=>`<option value="${esc(c)}">${c?esc(cropTitle(c)):'ohne Plan'}</option>`).join('');
  $('flCrop').value=crop;
  const hay=f=>(f.name+' '+(f.place||'')).toLowerCase();
  const list=SHOWN=FIELDS.filter(f=>(!q||hay(f).includes(q))&&(!kind||f.kind===kind)&&(crop==='*'||(f.target||'')===crop))
    .sort((a,b)=>a.name.localeCompare(b.name,'de',{numeric:true}));
  $('csvBtn').hidden=!list.length;
  $('flist').innerHTML=FIELDS.length?(list.length?'':'<div class="empty">Keine Schläge passen zum Filter.</div>')+list.map(f=>`<div class="it" data-id="${esc(f.id)}"><span class="dot" style="background:${colorFor(f.target)}"></span>
    <span class="nm"><b>${esc(f.name)}</b><span class="mut">${f.place?esc(f.place)+' · ':''}${num(f.area_ha,2)} ha · ${esc(f.target?cropTitle(f.target):(f.kind==='gruenland'?'Dauergrünland, ohne Plan':'noch kein Plan'))}${f.km!=null?' · '+num(f.km)+' km':''}</span></span><span class="mut">›</span></div>`).join('')
    :'<div class="empty">Noch keine Schläge.<br>Mit <b>„+ Schlag einzeichnen“</b> legst du den ersten an.<br><br>Erst mal nur ausprobieren?<br><button class="pri" id="demoBtn" style="margin-top:6px">Beispielbetrieb laden</button><br><br><button class="link" id="migrateBtn">Bereits Daten vorhanden (frühere Version oder anderer PC)? Daten übernehmen …</button><br><br><small>Deine Daten bleiben in diesem Browser auf diesem Gerät – nichts wird ins Internet hochgeladen.</small></div>';
  if($('migrateBtn'))$('migrateBtn').onclick=migrate;
  if($('demoBtn'))$('demoBtn').onclick=loadDemo;
  updateDemoBanner();
  $('flist').querySelectorAll('[data-id]').forEach(e=>e.onclick=()=>select(e.dataset.id));
}
$('flFilter').oninput=drawList;
$('flCrop').onchange=drawList;

/* CSV-Export der angezeigten Schläge (Semikolon, Dezimalkomma, UTF-8 mit BOM: öffnet direkt in Excel/LibreOffice). */
const csvCell=v=>{let s=v==null?'':String(v);if(/^[=+\-@\t\r]/.test(s))s="'"+s;return /[;"\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s};
const deDate=iso=>iso?iso.split('-').reverse().join('.'):'';
function nextTask(d){
  for(const c of d.cycles){if(c.forecast)continue;const t=c.tasks.find(t=>!t.done&&!t.skipped&&t.kind!=='advisory');if(t)return t}
  return null;
}
$('csvBtn').onclick=async()=>{
  try{
    const rows=[['Name','Ort/Gemarkung','Fläche (ha)','Nutzung','Vorfrucht','Kultur','Nächste Arbeit','von','bis']];
    for(const f of SHOWN){
      const d=await api('/api/fields/'+f.id),g=f.kind==='gruenland',t=nextTask(d),prev=!g&&d.plan&&d.plan.previous;
      rows.push([f.name,f.place||'',f.area_ha.toFixed(2).replace('.',','),g?'Dauergrünland':'Acker',prev?cropTitle(prev):'',
        f.target?cropTitle(f.target):'',t?t.label:'',t?deDate(t.start):'',t?deDate(t.finish):'']);
    }
    download(`schlaege-${today()}.csv`,'\uFEFF'+rows.map(r=>r.map(csvCell).join(';')).join('\r\n')+'\r\n','text/csv;charset=utf-8');
    toast(`${SHOWN.length} Schläge als CSV exportiert`);
  }catch(e){fail(e)}
};
$('flKind').onclick=e=>{const b=e.target.closest('button');if(!b)return;$('flKind').querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));drawList()};
/* Schutz beim Laden einer Datei/Sicherung: Ist der Browser-Stand neuer, wird nachgefragt. */
function isOlder(data){
  const cur=FFK.persist.modified(STORE.data),inc=FFK.persist.modified(data);
  return !!(STORE.data.fields.length&&cur&&(!inc||inc<cur));
}
const stampRows=(data,src)=>`<br><br>Browser: <b>${fmtStamp(FFK.persist.modified(STORE.data),1)}</b><br>${src}: <b>${fmtStamp(FFK.persist.modified(data),1)}</b>`;
const olderText=(data,src)=>`Im Browser ist ein <b>neuerer Stand</b> als in der ${src}. Beim Laden gehen die neueren Änderungen verloren (der Browser-Stand wird vorher gesichert).`+stampRows(data,src);
async function okToLoad(data,src){
  return !isOlder(data)||confirmDlg(`Älteren Stand laden?`,olderText(data,src),'Trotzdem laden',true);
}
async function migrate(){
  const v=await dialog({title:'Daten übernehmen',text:`Wähle die Datei mit deinen bisherigen Daten:<br>• <b>frühere Version 1.x</b>: Benutzerordner → <b>FruchtfolgePlaner</b> → <b>daten.json</b><br>• <b>anderer PC</b>: eine heruntergeladene Sicherung (fruchtfolge-sicherung-….json) oder deine Datendatei`+
    (FFK.persist.fileSupported?'<br><br>Tipp: Unter <b>Betrieb → Datendatei auf dem PC → „Vorhandene Datendatei öffnen“</b> wird die Datei zusätzlich als Datendatei weiterverwendet.':''),
    fields:[{id:'file',label:'Datei',type:'file',accept:'.json',required:true}],ok:'Übernehmen'});
  if(!v)return;
  try{const data=JSON.parse(await v.file.text());if(!await okToLoad(data,'Datei'))return;const r=await post('/api/restore',data);toast(`Übernommen: ${r.fields} Schläge`);await reloadAll()}
  catch(e){fail(e instanceof SyntaxError?new Error('Die Datei ist keine gültige Sicherung.'):e)}
}
async function loadDemo(){
  try{const r=await post('/api/restore',FFK.demo.build());localStorage.setItem('ffk_demo','1');toast(`Beispielbetrieb geladen: ${r.fields} Schläge`);await reloadAll()}catch(e){fail(e)}
}
function updateDemoBanner(){
  const b=$('demoBanner');b.hidden=!(localStorage.getItem('ffk_demo')&&FIELDS.length);
  if(b.hidden)return;
  b.innerHTML='<span><b>Beispielbetrieb</b> (erfunden) – probier alles aus, es bleibt nur in deinem Browser.</span><button id="demoEnd">Beispiel beenden</button>';
  $('demoEnd').onclick=async()=>{
    const ok=await dialog({title:'Beispiel beenden',text:'Alle Schläge des Beispielbetriebs (und was du daran geändert hast) werden entfernt. Danach startest du mit einem leeren Betrieb. Eine Sicherung wird vorher automatisch angelegt.',ok:'Beispiel entfernen',danger:true});
    if(!ok)return;
    try{await post('/api/restore',{fields:[],farm:null,settings:{}});localStorage.removeItem('ffk_demo');localStorage.removeItem('ffk_onboard_hide');toast('Beispiel entfernt – jetzt kannst du deinen eigenen Betrieb anlegen.');await reloadAll()}catch(e){fail(e)}
  };
}
function renderOnboard(){
  if(localStorage.getItem('ffk_onboard_hide'))return void($('onboard').hidden=true);
  const steps=[['Bundesland wählen',!!(SET&&SET.land),()=>showTab('farm')],['Hofstelle setzen',!!FARM,()=>$('farmBtn').click()],
    ['Ersten Schlag einzeichnen',FIELDS.length>0,startDraw],['Kultur für einen Schlag planen',FIELDS.some(f=>f.target),()=>FIELDS[0]&&select(FIELDS[0].id)],
    ['Standort beschreiben → Empfehlung',FIELDS.some(f=>f.has_site),()=>{const f=FIELDS.find(x=>x.kind==='acker');if(f)select(f.id,'rec')}]];
  if(FFK.persist.fileSupported)steps.push(['Datendatei auf dem PC festlegen (empfohlen)',FFK.persist.status().linked,()=>{showTab('farm');$('fileCard').scrollIntoView({behavior:'smooth'})}]);
  const open=steps.filter(s=>!s[1]).length;
  if(!open){$('onboard').hidden=true;return}
  $('onboard').hidden=false;
  $('onboard').innerHTML=`<div class="between"><h3 style="margin:0">Erste Schritte</h3><button class="link" id="obHide">ausblenden</button></div>
    <ul class="steps">${steps.map((s,i)=>`<li class="${s[1]?'done':''}"><span class="ok">${s[1]?'✓':i+1}</span><span class="t">${esc(s[0])}</span>${s[1]?'':`<button data-ob="${i}">Los</button>`}</li>`).join('')}</ul>`;
  $('obHide').onclick=()=>{localStorage.setItem('ffk_onboard_hide','1');renderOnboard()};
  $('onboard').querySelectorAll('[data-ob]').forEach(b=>b.onclick=()=>steps[+b.dataset.ob][2]());
}

/* ---------- Schlagansicht ---------- */
let SUB='plan';
async function select(id,sub){
  stopModes();SEL=id;showTab('fields');$('fieldsHome').hidden=true;$('fieldView').hidden=false;
  if(sub)SUB=sub;
  drawFields(false);const ls=layers[id];if(ls&&ls.length)map.fitBounds(L.featureGroup(ls).getBounds(),{maxZoom:17,padding:[30,30]});
  await loadDetail(true);
}
$('backBtn').onclick=()=>{stopModes();SEL=null;DETAIL=null;$('fieldView').hidden=true;$('fieldsHome').hidden=false;drawFields(false);drawList()};
async function loadDetail(full){
  DETAIL=await api('/api/fields/'+SEL);const d=DETAIL,g=d.kind==='gruenland';
  const f=FIELDS.find(x=>x.id===SEL)||{};
  $('fName').textContent=d.name;
  const crop=d.cycles[0]?d.cycles[0].title:'noch kein Plan';
  $('fMeta').textContent=`${f.place?f.place+' · ':''}${num(d.area_ha,2)} ha · ${g?'Dauergrünland':'Acker'} · ${crop}${f.km!=null?' · '+num(f.km)+' km zur Hofstelle':''}`;
  renderQuick(d,g);
  $('printHead').innerHTML=`<h2>${esc(d.name)}</h2><div>${esc($('fMeta').textContent)} · Stand ${new Date().toLocaleDateString('de-DE')}</div>`;
  const subs=g?[['plan','Jahresplan'],['soil','Boden']]:[['plan','Plan & Arbeiten'],['rec','Empfehlung'],['soil','Boden']];
  if(!subs.some(s=>s[0]===SUB))SUB='plan';
  $('subTabs').innerHTML=subs.map(([k,t])=>`<button data-s="${k}" class="${k===SUB?'on':''}">${t}</button>`).join('');
  $('subTabs').querySelectorAll('button').forEach(b=>b.onclick=()=>showSub(b.dataset.s));
  if(full){renderPlan();renderSoil();if(g)$('sub-rec').innerHTML='';else renderRec()}else{renderCycles();renderSoilList();renderNutr();if(!g)updateSlots()}
  showSub(SUB);
}
/* Kompakte Übersicht (nur auf schmalen Bildschirmen sichtbar, per CSS). */
function renderQuick(d,g){
  const t=nextTask(d),late=t&&t.finish<today(),prev=!g&&d.plan&&d.plan.previous;
  const cell=(k,v)=>`<div class="q"><span>${k}</span><b>${v}</b></div>`;
  $('fQuick').innerHTML=cell('Kultur',esc(d.cycles[0]?d.cycles[0].title:'noch kein Plan'))+cell('Vorfrucht',prev?esc(cropTitle(prev)):'–')+cell('Fläche',num(d.area_ha,2)+' ha')
    +`<button type="button" class="q qn${late?' late':''}" id="qNext"${t?'':' disabled'}><span>Nächste Arbeit</span><b>${t?esc(t.label):'keine offen'}</b>${t?`<small>${late?'überfällig seit '+fmt(t.finish):fmt(t.start)+' bis '+fmt(t.finish)}</small>`:''}</button>`;
  $('qNext').onclick=()=>{showSub('plan');const r=document.querySelector('#cycles tr.next,#cycles tr.late');if(r)r.scrollIntoView({behavior:'smooth',block:'center'})};
}
function showSub(k){
  SUB=k;document.querySelectorAll('#subTabs button').forEach(b=>b.classList.toggle('on',b.dataset.s===k));
  document.querySelectorAll('[data-sub]').forEach(e=>e.hidden=e.id!=='sub-'+k);
  if(k==='rec'&&recSiteFilled()&&!$('recOut').dataset.done)runRecommend();
}
$('renBtn').onclick=async()=>{const f=FIELDS.find(x=>x.id===SEL)||{};
  const v=await dialog({title:'Name und Ort',fields:[{id:'n',label:'Name',value:DETAIL.name,required:true},{id:'p',label:'Ort/Gemarkung (optional)',value:f.place||'',placeholder:'z. B. Altenweddingen'}],ok:'Speichern'});if(!v)return;
  try{await post('/api/fields/'+SEL,{name:v.n,place:v.p});saved();await refresh(false);await loadDetail(false)}catch(e){fail(e)}};
$('delBtn').onclick=async()=>{if(!await confirmDlg('Schlag löschen?',`„${esc(DETAIL.name)}“ mit Plan und Bodenproben wird gelöscht. Vorher wird automatisch eine Sicherung angelegt (Betrieb → Datensicherung → Automatische Sicherungen).`,'Löschen',true))return;
  try{await FFK.persist.snapshot(STORE.data,'loeschen')}catch(e){fail(new Error('Nicht gelöscht: Die Sicherung davor ist fehlgeschlagen ('+(e.message||e)+').'));return}
  try{await api('/api/fields/'+SEL,{method:'DELETE'});toast('Schlag gelöscht – der Stand davor ist gesichert');$('backBtn').click();await refresh(false)}catch(e){fail(e)}};
$('geomBtn').onclick=startEdit;
$('printBtn').onclick=()=>{showSub('plan');setTimeout(()=>window.print(),50)};
window.addEventListener('beforeprint',()=>{if(SEL)showSub('plan')});

/* --- Plan --- */
/* Kulturliste: Varianten (Nutzungsrichtung/Saatzeit) stehen direkt hinter der zugehörigen Kultur. */
const isVariant=n=>!!(FFK.crops.CROPS[n]&&FFK.crops.CROPS[n].variant);
function orderedCrops(){
  const by=new Map(CAT.crops.map(c=>[c.name,c])),out=[],seen=new Set();
  const push=c=>{if(c&&!seen.has(c.name)){seen.add(c.name);out.push(c)}};
  for(const c of CAT.crops){
    if(isVariant(c.name))continue;
    push(c);
    const ch=FFK.crops.choiceOf(c.name);if(!ch)continue;
    const opts=ch.options.map(o=>o[0]);
    for(let i=opts.indexOf(c.name)+1;i<opts.length&&isVariant(opts[i]);i++)push(by.get(opts[i]));
  }
  CAT.crops.forEach(push);
  return out;
}
function cropOptions(none){return (none?[['','– keine / unbekannt –']]:[]).concat(orderedCrops().map(c=>[c.name,`${c.title} (${c.group})`]))}
/* Hauptkultur: erst die Kultur, dann (falls vorhanden) Nutzungsrichtung bzw. Saatzeit. */
function targetOptions(){
  const out=[],seen=new Set();
  for(const c of orderedCrops()){
    const ch=FFK.crops.choiceOf(c.name);
    if(!ch){out.push([c.name,`${c.title} (${c.group})`]);continue}
    if(seen.has(ch.id))continue;seen.add(ch.id);
    out.push([ch.options[0][0],`${ch.title} …`]);
  }
  return out;
}
const targetBase=n=>{const ch=n&&FFK.crops.choiceOf(n);return ch?ch.options[0][0]:(n||'')};
function syncUse(cur){
  const box=$('pUseBox'),u=$('pUse');if(!box||!u)return;
  const ch=FFK.crops.choiceOf($('pTarget').value);
  box.hidden=!ch;
  if(!ch){u.innerHTML='';return}
  const want=ch.options.some(o=>o[0]===cur)?cur:ch.options[0][0];
  u.innerHTML=ch.options.map(([v,t])=>`<option value="${esc(v)}"${v===want?' selected':''}>${esc(t)}</option>`).join('');
}
function setTarget(n){if(!$('pTarget'))return;$('pTarget').value=targetBase(n);syncUse(n)}
const targetValue=()=>{const u=$('pUse');return u&&!$('pUseBox').hidden&&u.value?u.value:$('pTarget').value};
let HIST=[];
function renderPlan(){
  const d=DETAIL,g=d.kind==='gruenland';
  const p=d.plan||(g?{}:{previous:'',target:'',start:today()});
  let h=`<div class="card noprint"><div class="row"><div><label class="f">Nutzung</label>${sel('pKind',[['acker','Acker (Fruchtfolge)'],['gruenland','Dauergrünland']],d.kind)}</div></div>
    ${chk('pRed','Fläche liegt in einem Roten (nitratbelasteten) Gebiet',d.red,'Strengere Düngesperrfristen; der Empfehler berücksichtigt die N-Begrenzung.')}</div>
    <form id="planForm" class="card noprint" autocomplete="off">${g?grassForm(p):arableForm(p)}</form><div id="cycles"></div>`;
  $('sub-plan').innerHTML=h;
  $('pKind').onchange=async()=>{
    if(d.plan&&!await confirmDlg('Nutzung wechseln?','Der bisherige Plan dieses Schlags wird verworfen.','Wechseln',true)){$('pKind').value=d.kind;return}
    try{await post(`/api/fields/${SEL}/kind`,{kind:$('pKind').value});saved();await refresh(false);await loadDetail(true)}catch(e){fail(e)}};
  $('pRed').onchange=async()=>{try{await post(`/api/fields/${SEL}/flags`,{red:$('pRed').checked});saved();await loadDetail(false)}catch(e){fail(e)}};
  $('planForm').onsubmit=e=>e.preventDefault();
  $('planForm').addEventListener('change',savePlan);
  $('planForm').addEventListener('change',renderNutr);
  if(!g){HIST=(p.history||[]).map(x=>({...x}));renderHist();$('histAdd').onclick=addHist;$('sugBtn').onclick=suggestRot;
    $('pTarget').addEventListener('change',()=>syncUse(''))}
  else $('gLevel').addEventListener('change',applyGrassLevel);
  renderCycles();renderNutr();
}
/* Bodenversorgung × Kultur × Vorfrucht: Praxis-Hinweise direkt bei der Kulturwahl (nur Orientierung). */
const latestSoil=()=>{const s=(DETAIL&&DETAIL.soil)||[];return s.length?s[s.length-1]:null};
const soilTypeOf=soil=>(soil&&soil.soil_type)||((DETAIL&&DETAIL.site)||{}).soil_type||'';
function nutrBox(hints,summary,title){
  if(!summary&&!hints.length)return '';
  return `<div class="nutr" style="margin-top:8px">${summary?`<div class="mut"><b>${esc(title)}</b> – Anspruch/Entzug: ${esc(summary)}</div>`:''}
    ${hints.map(h=>`<div class="${h.warn?'note':'info'}">${h.warn?'⚠ ':''}${esc(h.text)}</div>`).join('')}
    <div class="mut" style="font-size:12px">${esc(FFK.planner.NUTRIENT_DISCLAIMER)}</div></div>`;
}
function renderNutr(){
  const box=$('pNutr');if(!box||!DETAIL)return;
  const P=FFK.planner,soil=latestSoil(),st=soilTypeOf(soil);
  let c,prev=null;
  if(DETAIL.kind==='gruenland'){
    c=P.grassNutrientCrop({use:$('gUse').value,cuts:+$('gCuts').value,product:$('gProd').value,intensity:$('gLevel').value||null});
  }else{
    c=FFK.crops.crop(targetValue());prev=FFK.crops.crop($('pPrev').value);
  }
  if(!c){box.innerHTML='';return}
  box.innerHTML=nutrBox(P.nutrientHints(c,prev,soil,st),P.nutrientSummary(c,st),c.title);
}
function arableForm(p){
  const o=p.options||{},rot=p.rotation||[];
  return `${!p.target?'<div class="info">Wähle Vorfrucht und Kultur – oder lass dir unter <b>Empfehlung</b> passende Kulturen vorschlagen.</div>':''}
  <fieldset><legend>Anbau</legend>
  <div class="row"><div><label class="f">Vorfrucht (zuletzt geerntet)</label>${sel('pPrev',cropOptions(true),p.previous)}</div>
  <div><label class="f">Kultur, die angebaut wird</label>${sel('pTarget',[['','– bitte wählen –'],...targetOptions()],targetBase(p.target))}</div></div>
  <div id="pUseBox"${FFK.crops.choiceOf(p.target)?'':' hidden'}><label class="f">Nutzung / Saatzeit ${help('Nutzungsrichtung bzw. Saatzeit der Kultur: bestimmt Saat- und Erntefenster sowie Arbeitsgänge im Plan.')}</label>${sel('pUse',(FFK.crops.choiceOf(p.target)||{options:[]}).options,p.target)}</div>
  <div id="pNutr"></div>
  <div class="row"><div><label class="f">Planung ab ${help('Ab wann geplant wird: Ernte der Vorfrucht bzw. Übernahme der Fläche.')}</label><input type="date" id="pStart" value="${esc(p.start||today())}"></div>
  <div><label class="f">Zwischenfrucht ${help('Zwischen Vorfrucht und Kultur. Ergänzt Aussaat und Beenden im Arbeitsplan, wenn genug Zeit bis zur Saat bleibt.')}</label>${sel('pCatch',Object.entries(CAT.catch_crops||{none:'Keine'}),p.catch_crop||'none')}</div></div>
  </fieldset>
  <fieldset><legend>Folgekulturen (Fruchtfolge)</legend>
  <div class="row">${[0,1,2].map(i=>`<div><label class="f">${i+1}. Folgejahr</label>${sel('pRot'+i,cropOptions(true),rot[i])}</div>`).join('')}</div>
  <button type="button" id="sugBtn" style="margin-top:8px"${p.target?'':' disabled'}>Folgekulturen vorschlagen</button></fieldset>
  <details><summary class="mut">Bewirtschaftung (Bodenbearbeitung, Düngung, Optionen)</summary><fieldset style="margin-top:6px">
  <div class="row"><div><label class="f">Bodenbearbeitung</label>${sel('pTill',Object.entries(CAT.tillage),o.tillage||'mulch')}</div>
  <div><label class="f">Arbeitsfenster ${help('Tage, die ein Arbeitsgang auf diesem Schlag dauern darf.')}</label>${sel('pWork',CAT.work_choices.map(n=>[n,n+' Tage']),o.work_days||5)}</div>
  <div><label class="f">Düngung</label>${sel('pFert',[['mineral','Mineraldünger'],['npk','N/P/K getrennt']],o.fertilizer||'mineral')}</div></div>
  <div class="grid2">${chk('pSoilT','Bodenprobe als ersten Schritt',o.soil_sample!==false)}${chk('pStones','Steine sammeln',o.stones)}
  ${chk('pOrg','Organische Düngung',o.organic)}</div></fieldset></details>
  <details${(p.history||[]).length?'':''}><summary class="mut">Anbauhistorie (frühere Jahre – wichtig für Anbaupausen)</summary>
  <table id="histTbl" style="margin-top:6px"></table><button id="histAdd" type="button" style="margin-top:6px">+ Jahr</button>
  <div class="mut">Die Vorfrucht oben zählt automatisch zum Jahr des Planstarts.</div></details>`;
}
function grassForm(p){
  const y=p.year||new Date().getFullYear(),fc=p.first_cut||'05-15';
  return `<fieldset><legend>Nutzung</legend><div class="row"><div><label class="f">Planungsjahr</label><input type="number" id="gYear" min="2000" max="2100" value="${y}"></div>
  <div><label class="f">Art</label>${sel('gUse',Object.entries(CAT.grass_use),p.use||'wiese')}</div></div>
  <div class="row"><div><label class="f">Nutzungsintensität ${help('Setzt Schnittzahl, ersten Schnitt, Schnittabstand und Konservierung auf praxisübliche Richtwerte. Die Werte darunter lassen sich danach anpassen.')}</label>${sel('gLevel',[['','Individuell (Werte unten)'],...Object.entries(FFK.grassland.INTENSITY).map(([k,v])=>[k,v.title])],p.intensity||'')}</div></div>
  <div class="row"><div><label class="f">Schnitte pro Jahr</label>${sel('gCuts',[0,1,2,3,4,5].map(n=>[n,n]),p.cuts??3)}</div>
  <div><label class="f">Erster Schnitt</label><input type="date" id="gFirst" value="${y}-${esc(fc)}"></div></div>
  <div class="row"><div><label class="f">Tage zwischen Schnitten</label><input type="number" id="gInt" min="21" max="90" value="${p.interval||42}"></div>
  <div><label class="f">Konservierung</label>${sel('gProd',Object.entries(CAT.grass_product),p.product||'silage')}</div>
  <div><label class="f">Düngung</label>${sel('gFert',[['mineral','Mineraldünger'],['npk','N/P/K getrennt']],p.fertilizer||'mineral')}</div></div>
  <div class="grid2">${chk('gSoilT','Bodenprobe im Frühjahr',p.soil_sample!==false)}${chk('gOrg','Gülle/Gärrest im Frühjahr',p.organic)}${chk('gOver','Nachsaat bei Lücken',p.overseed!==false)}</div><div id="pNutr"></div></fieldset>`;
}
/* Intensitätsstufe gewählt: Richtwerte in die Felder übernehmen (anschließend speichert das Formular). */
function applyGrassLevel(){
  const v=FFK.grassland.INTENSITY[$('gLevel').value];if(!v)return;
  $('gCuts').value=String(v.cuts);$('gInt').value=v.interval;$('gProd').value=v.product;
  $('gFirst').value=`${$('gYear').value||new Date().getFullYear()}-${v.first_cut}`;
}
function renderHist(){
  const t=$('histTbl');if(!t)return;
  t.innerHTML=HIST.length?HIST.map((h,i)=>`<tr><td style="width:96px"><input type="number" data-hy="${i}" min="1950" max="2200" value="${esc(h.year)}"></td>
    <td>${sel('h'+i,cropOptions(true),h.crop,`data-hc="${i}"`)}</td><td style="width:30px"><button type="button" class="link" data-hdel="${i}" title="Zeile löschen">✕</button></td></tr>`).join(''):'<tr><td class="mut">Keine Einträge.</td></tr>';
  t.querySelectorAll('[data-hy]').forEach(e=>e.oninput=()=>{HIST[+e.dataset.hy].year=e.value});
  t.querySelectorAll('[data-hc]').forEach(e=>e.onchange=()=>{HIST[+e.dataset.hc].crop=e.value});
  t.querySelectorAll('[data-hdel]').forEach(e=>e.onclick=()=>{HIST.splice(+e.dataset.hdel,1);renderHist();savePlan()});
}
function addHist(){const ys=HIST.map(x=>+x.year).filter(Boolean);const st=+(($('pStart').value||'').slice(0,4))||new Date().getFullYear();
  HIST.push({year:(ys.length?Math.min(...ys):st)-1,crop:''});renderHist();const s=$('histTbl').querySelector('select:last-of-type');if(s)s.focus()}
function planBody(){
  if(DETAIL.kind==='gruenland'){
    const f=$('gFirst').value||`${$('gYear').value}-05-15`;
    return {year:+$('gYear').value,use:$('gUse').value,intensity:$('gLevel').value||null,cuts:+$('gCuts').value,first_cut:f.slice(5,10),interval:+$('gInt').value,product:$('gProd').value,
      fertilizer:$('gFert').value,soil_sample:$('gSoilT').checked,organic:$('gOrg').checked,overseed:$('gOver').checked};
  }
  return {previous:$('pPrev').value||null,target:targetValue(),start:$('pStart').value||today(),catch_crop:$('pCatch').value||'none',
    options:{tillage:$('pTill').value,work_days:+$('pWork').value,fertilizer:$('pFert').value,stones:$('pStones').checked,organic:$('pOrg').checked,soil_sample:$('pSoilT').checked},
    rotation:[0,1,2].map(i=>$('pRot'+i).value).filter(Boolean),history:HIST.filter(h=>h.crop&&h.year).map(h=>({crop:h.crop,year:+h.year}))};
}
let saving=Promise.resolve();
function savePlan(){saving=saving.then(doSavePlan).catch(fail);return saving}
async function doSavePlan(){
  const d=DETAIL,b=planBody();
  if(d.kind!=='gruenland'&&!b.target){if($('sugBtn'))$('sugBtn').disabled=true;return}
  const old=d.plan||{},prog=Object.values(old.progress||{}).some(x=>x.done);
  if(prog&&d.kind!=='gruenland'&&(old.target!==b.target||(old.previous||null)!==b.previous||old.start!==b.start)){
    if(!await confirmDlg('Arbeitsplan neu beginnen?','Kultur, Vorfrucht oder Startdatum wurden geändert. Bereits abgehakte Arbeiten werden dabei zurückgesetzt.','Ändern',true)){
      setTarget(old.target);$('pPrev').value=old.previous||'';$('pStart').value=old.start;return}
  }
  await post(`/api/fields/${SEL}/plan`,b);saved();
  if($('sugBtn'))$('sugBtn').disabled=false;
  $('recOut')&&($('recOut').dataset.done='');
  await refresh(false);await loadDetail(false);
}
async function suggestRot(){
  try{await savePlan();const r=await api(`/api/fields/${SEL}/suggest?count=3`);[0,1,2].forEach(i=>$('pRot'+i).value=r.rotation[i]||'');
    await savePlan();toast('Folgekulturen vorgeschlagen'+(DETAIL.site&&Object.values(DETAIL.site).some(v=>v)?' (standortbezogen)':''))}catch(e){fail(e)}
}
function renderCycles(){
  const d=DETAIL,g=d.kind==='gruenland',box=$('cycles');if(!box)return;
  if(!d.cycles.length){box.innerHTML='';return}
  const t0=today();let h='';
  for(const [ci,c] of d.cycles.entries()){
    const col=c.score>=75?'var(--acc)':c.score>=40?'var(--warn)':'var(--bad)';
    const nextId=!c.forecast&&(c.tasks.find(t=>!t.done&&!t.skipped&&t.kind!=='advisory')||{}).id;
    h+=`<div class="card cycle"><div class="head">${c.score==null?'':`<span class="badge" style="background:${col}" title="Fruchtfolge-Bewertung 0–100">${c.score}</span>`}
      <div style="flex:1"><b>${esc(c.title)}</b> <span class="mut">${g?'Jahr':'Ernte'} ${c.year}${c.forecast?' · Vorschau':''}</span></div></div>
      ${c.reasons.slice(0,2).map(r=>`<div class="mut">${esc(r)}</div>`).join('')}
      ${c.gloez?`<div class="note">${esc(c.gloez)}</div>`:''}
      ${c.warnings.length?`<details${ci===0?'':' '}><summary class="mut">⚠ ${c.warnings.length} Hinweis${c.warnings.length>1?'e':''}</summary>${c.warnings.map(w=>`<div class="note">${esc(w)}</div>`).join('')}</details>`:''}
      ${ci===0&&nextId?'<div class="mut noprint" style="margin:6px 0 2px">Grün markiert: nächste offene Arbeit. Details beim Darüberfahren.</div>':''}<table><thead><tr><th style="width:26px"></th><th>Arbeit</th><th>Zeitraum</th><th class="num">Std.</th></tr></thead>`;
    for(const t of c.tasks){
      const late=!c.forecast&&!t.done&&!t.skipped&&t.finish<t0&&t.kind!=='advisory';
      const cls=t.done?'done':t.skipped?'skip':t.id===nextId?'next':late?'late':'';
      h+=`<tr class="${cls}"><td>${c.forecast||t.kind==='advisory'?'':`<input type="checkbox" data-done="${esc(t.id)}"${t.done?' checked':''} title="erledigt">`}</td>
      <td class="lbl" title="${esc(t.detail)}">${esc(t.label)}${t.optional?'<span class="opt">bei Bedarf</span>':''}${late?' <span class="err" title="Zeitraum vorbei">• überfällig</span>':''}
        <div class="mut det">${esc(t.detail)}</div>${t.note?`<div class="note">⚠ ${esc(t.note)}</div>`:''}
        ${!c.forecast&&t.kind!=='advisory'&&!t.done?`<button class="link noprint" data-skip="${esc(t.id)}">${t.skipped?'doch nötig':'entfällt'}</button>`:''}</td>
      <td class="dt">${fmt(t.start)}<br><span class="mut">bis ${fmt(t.finish)}</span></td>
      <td class="num">${t.hours!=null?(c.forecast?num(t.hours):`<button class="link" data-mach="${esc(t.id)}" title="Arbeitsbreite, Geschwindigkeit, Wirkungsgrad ändern">${num(t.hours)}</button>`):''}</td></tr>`;
    }
    h+=`</table>${ci===0?closeHtml(d,c,g):''}</div>`;
  }
  box.innerHTML=h;
  if($('closeBtn'))$('closeBtn').onclick=closeSeason;
  box.querySelectorAll('[data-done]').forEach(e=>e.onchange=()=>mark({task_id:e.dataset.done,done:e.checked}));
  box.querySelectorAll('[data-skip]').forEach(e=>e.onclick=()=>{const t=d.cycles[0].tasks.find(x=>x.id===e.dataset.skip);mark({task_id:t.id,skipped:!t.skipped})});
  box.querySelectorAll('[data-mach]').forEach(e=>e.onclick=async()=>{
    const t=d.cycles[0].tasks.find(x=>x.id===e.dataset.mach),m=t.machine||{};
    const v=await dialog({title:'Maschine: '+t.label,text:'Stunden = Fläche ÷ (Breite × Geschwindigkeit ÷ 10 × Wirkungsgrad).',
      fields:[{id:'w',label:'Arbeitsbreite (m)',value:deNum(m.width),type:'number'},{id:'s',label:'Geschwindigkeit (km/h)',value:deNum(m.speed),type:'number'},{id:'f',label:'Wirkungsgrad (%)',value:deNum(m.efficiency),type:'number'},
        ...(FFK.workload.groupOf(t.kind)?[{id:'farm',label:'Für alle Schläge verwenden (Maschine des Betriebs)',type:'checkbox'}]:[])],ok:'Speichern'});
    if(!v)return;const p=x=>FFK.util.parseDe(x);
    try{await post(`/api/fields/${SEL}/machine`,{task_id:t.id,kind:t.kind,farm:!!v.farm,width:p(v.w),speed:p(v.s),efficiency:p(v.f)});saved();
      if(v.farm){SET=await api('/api/settings');fillSettings()}
      await loadDetail(false)}catch(err){fail(new Error('Werte ungültig (Breite/Geschwindigkeit 0,1–100, Wirkungsgrad 1–100)'))}
  });
}
async function mark(b){try{await post(`/api/fields/${SEL}/task`,b);saved();await loadDetail(false)}catch(e){fail(e)}}

/* --- Anbaujahr abschließen --- */
/* Knopf unter dem laufenden Arbeitsplan; hervorgehoben, sobald geerntet ist bzw. das Planjahr vorbei ist. */
function closeHtml(d,c,g){
  const over=g?c.year<new Date().getFullYear():c.tasks.some(t=>t.id==='harvest'&&t.done);
  return `<div class="noprint" style="margin-top:8px">${over?`<div class="info">${g?`Der Plan steht noch auf ${c.year}.`:'Die Ernte ist abgehakt.'} Jetzt abschließen, damit der nächste Arbeitsplan beginnt.</div>`:''}
    <button type="button" id="closeBtn"${over?' class="pri"':''}>${g?`Jahr ${c.year} abschließen …`:'Anbaujahr abschließen …'}</button></div>`;
}
async function closeSeason(){
  await saving;
  const d=DETAIL,fid=SEL,c=d.cycles[0],g=d.kind==='gruenland';
  if(!c)return;
  let body={};
  if(g){
    if(!await confirmDlg(`Jahr ${c.year} abschließen?`,`Der Jahresplan ${c.year+1} beginnt, die abgehakten Arbeiten werden zurückgesetzt. Vorher wird eine Sicherung angelegt.`,'Abschließen'))return;
  }else{
    const harvest=c.tasks.find(t=>t.id==='harvest');
    const rot=(d.plan&&d.plan.rotation)||[],crop=FFK.crops.crop(c.crop);
    const v=await dialog({title:'Anbaujahr abschließen',text:`${harvest&&!harvest.done?'<b>Die Ernte ist noch nicht abgehakt.</b><br>':''}<b>${esc(c.title)}</b> wird zur Vorfrucht und kommt in die Anbauhistorie. Der Arbeitsplan beginnt neu. Vorher wird eine Sicherung angelegt.`,
      fields:[{id:'date',label:'Geerntet bzw. abgeschlossen am',type:'date',value:(harvest&&harvest.done_at)||today(),required:true},
        {id:'next',label:'Nächste Kultur',type:'select',options:[['','– bitte wählen –'],...cropOptions(false)],value:rot[0]||(crop&&crop.group==='grass'?c.crop:''),required:true}],ok:'Abschließen'});
    if(!v)return;body={date:v.date,next:v.next};
    if(body.date>today()){fail(new Error('Das Datum liegt in der Zukunft.'));return}
  }
  try{await FFK.persist.snapshot(STORE.data,'saisonwechsel')}
  catch(e){fail(new Error('Nicht abgeschlossen: Die Sicherung davor ist fehlgeschlagen ('+(e.message||e)+').'));return}
  try{await post(`/api/fields/${fid}/close`,body);saved();await refresh(false);await loadDetail(true);toast(g?`Jahresplan ${c.year+1} angelegt`:'Neues Anbaujahr angelegt')}
  catch(e){fail(e)}
}

/* --- Empfehlung --- */
const SITE_FLAGS=[['irrigation','Beregnung möglich'],['waterlogging','Staunässe / hoher Grundwasserstand'],['erosion','Hanglage / erosionsgefährdet'],['stones','Steiniger Boden'],
  ['blackgrass','Ackerfuchsschwanz / Windhalm'],['clubroot','Kohlhernie bekannt'],['nematodes','Rübennematoden bekannt']];
function renderRec(){
  const d=DETAIL,s=d.site||{},soil=(d.soil||[]).slice(-1)[0]||{};
  $('sub-rec').innerHTML=`<div class="card"><h3>Standort beschreiben</h3>
  <div class="mut">Je genauer die Angaben, desto besser die Empfehlung. Änderungen werden gespeichert und die Liste aktualisiert sich.</div>
  <form id="siteForm" autocomplete="off">
  <div class="row"><div><label class="f">Bodenart</label>${sel('stType',[['',soil.soil_type?'aus Bodenprobe: '+soil.soil_type:'– bitte wählen –'],...CAT.soil_types.map(t=>[t,t])],s.soil_type||'')}</div>
    <div><label class="f">Ackerzahl ${help('Aus Bodenschätzung bzw. Flurstücksauskunft, 1–100.')}</label><input id="stAz" inputmode="numeric" placeholder="z. B. 55" value="${esc(s.ackerzahl??'')}"></div>
    <div><label class="f">pH</label><input id="stPh" inputmode="decimal" placeholder="${soil.ph!=null?'Probe: '+esc(soil.ph):'z. B. 6,5'}" value="${esc(s.ph??'')}"></div></div>
  <div class="row"><div><label class="f">Niederschlag mm/Jahr</label><input id="stPr" inputmode="numeric" placeholder="z. B. 650" value="${esc(s.precip??'')}"></div>
    <div><label class="f">Jahresmittel °C</label><input id="stT" inputmode="decimal" placeholder="z. B. 9,2" value="${esc(s.temp??'')}"></div>
    <div><label class="f">Höhe m ü. NN</label><input id="stEl" inputmode="numeric" placeholder="z. B. 180" value="${esc(s.elevation??'')}"></div></div>
  <div style="margin:8px 0"><button id="climBtn" type="button">Klimawerte für diesen Schlag schätzen</button> <span class="mut">(Internet, Open-Meteo)</span><div id="climMsg" class="mut"></div></div>
  <div class="grid2">${SITE_FLAGS.map(([k,t])=>`<label class="c"><input type="checkbox" id="st_${k}"${s[k]?' checked':''}> ${t}</label>`).join('')}</div>
  <div class="mut" style="margin-top:6px">Betriebsangaben (Verträge, Futter, Öko) unter <button type="button" class="link" id="toFarm">Betrieb</button>.</div>
  </form></div>
  <div class="card"><div class="between"><h3 style="margin:0">Empfohlene Kulturen</h3><div style="width:200px" id="slotBox"><select id="stSlot"></select></div></div>
  <div id="recOut"><div class="mut" style="margin-top:6px">Gib mindestens die Bodenart an, dann erscheint die Bewertung.</div></div></div>`;
  $('siteForm').addEventListener('change',()=>{$('recOut').dataset.done='';runRecommend()});
  $('stSlot').onchange=runRecommend;updateSlots();
  $('climBtn').onclick=fetchClimate;$('toFarm').onclick=()=>showTab('farm');
}
function updateSlots(){
  const s=$('stSlot');if(!s)return;const p=DETAIL.plan||{},rot=p.rotation||[],cur=s.value||'0';
  const slots=[[0,'Kultur nach der Vorfrucht'],...[1,2,3].filter(i=>p.target&&i<=rot.length+1).map(i=>[i,`${i}. Folgejahr nach ${i===1?cropTitle(p.target):cropTitle(rot[i-2])}`])];
  s.innerHTML=slots.map(([v,t])=>`<option value="${v}">${esc(t)}</option>`).join('');
  s.value=slots.some(x=>String(x[0])===cur)?cur:'0';$('slotBox').hidden=slots.length<2;
}
const recSiteFilled=()=>!!($('stType')&&($('stType').value||(DETAIL.soil||[]).length||$('stAz').value||$('stPr').value));
function siteBody(){const v=id=>$(id).value.trim();const b={soil_type:v('stType'),ackerzahl:numIn(v('stAz')),ph:numIn(v('stPh')),precip:numIn(v('stPr'),true),temp:numIn(v('stT')),elevation:numIn(v('stEl'),true)};
  for(const [k] of SITE_FLAGS)b[k]=$('st_'+k).checked;return b}
function centroid(geom){const ring=(geom.type==='Polygon'?geom.coordinates[0]:geom.coordinates[0][0]).slice(0,-1);
  return [ring.reduce((a,c)=>a+c[1],0)/ring.length,ring.reduce((a,c)=>a+c[0],0)/ring.length]}
/* Klimadaten von Open-Meteo: füllen Jahresmittel/Niederschlag/Höhe und liefern Kennwerte für Standorthinweise
   (Sommerniederschlag, Spätfrost, Frühjahrsnässe …). Ohne Verbindung bleibt es bei den statischen Standortdaten. */
async function fetchClimate(){
  const f=FIELDS.find(x=>x.id===SEL);if(!f)return;const fid=SEL;
  const msg=t=>{if(SEL===fid&&$('climMsg'))$('climMsg').textContent=t};
  const offline=()=>msg('Klimadaten gerade nicht erreichbar – die Hinweise beruhen auf den Standortangaben. Werte ggf. vom DWD eintragen.');
  if(typeof navigator!=='undefined'&&navigator.onLine===false){offline();return}
  let j;
  const y=new Date().getFullYear()-1,y0=y-9;msg(`Lade Klimadaten ${y0}–${y} …`);
  const ctl=typeof AbortController!=='undefined'?new AbortController():null,timer=ctl&&setTimeout(()=>ctl.abort(),20000);
  try{
    const [lat,lon]=centroid(f.geometry);
    const q=new URLSearchParams({latitude:lat.toFixed(4),longitude:lon.toFixed(4),start_date:`${y0}-01-01`,end_date:`${y}-12-31`,daily:'temperature_2m_mean,temperature_2m_min,precipitation_sum',timezone:'Europe/Berlin'});
    const r=await fetch('https://archive-api.open-meteo.com/v1/archive?'+q,ctl?{signal:ctl.signal}:{});if(!r.ok)throw new Error('HTTP '+r.status);
    j=await r.json();
  }catch(e){offline();return}finally{if(timer)clearTimeout(timer)}
  try{
    const d=(j&&j.daily)||{},t=(d.temperature_2m_mean||[]).filter(x=>x!=null),p=(d.precipitation_sum||[]).filter(x=>x!=null);
    if(!t.length||!p.length){offline();return}
    if(SEL!==fid||!$('stT'))return;
    $('stT').value=num(t.reduce((a,b)=>a+b,0)/t.length,1);$('stPr').value=Math.round(p.reduce((a,b)=>a+b,0)/(p.length/365.25));
    if(j.elevation!=null&&!$('stEl').value)$('stEl').value=Math.round(j.elevation);
    const stats=FFK.advisor.climateStats(d);
    if(stats)await post(`/api/fields/${fid}/climate`,{climate:stats});
    msg(`Mittel ${y0}–${y} (Reanalyse, Näherung – bei Bedarf mit DWD-Werten vergleichen).${stats?' Klima-Hinweise (Trockenheit, Spätfrost, Frühjahr) sind unten bei den Kulturen ergänzt.':''}`);
  }catch(e){offline()}
  if(SEL!==fid||!$('recOut'))return;$('recOut').dataset.done='';runRecommend();
}
const CATCOL={'sehr empfehlenswert':'var(--acc)','empfehlenswert':'#5f8f3a','bedingt geeignet':'var(--warn)','nicht empfohlen':'var(--bad)'};
function recItem(it,slot,open){
  const li=(xs,cls)=>`<ul class="${cls}">${xs.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`;
  const own=it.pros.filter(x=>!x.startsWith('Allgemein: ')),gen=it.pros.filter(x=>x.startsWith('Allgemein: ')).map(x=>x.slice(11));
  const when=it.sow?`Aussaat ab ${fmt(it.sow)} · Ernte ${it.harvest_year}`:'mehrjährig';
  const canTake=it.sow||slot===0;
  return `<details class="rec"${open?' open':''}><summary><span class="badge" style="background:${CATCOL[it.category]}">${it.score}</span>
    <span style="flex:1"><b>${esc(it.title)}</b><br><span class="mut">${esc(it.category)} · ${esc(when)}</span></span>
    ${(it.nutrient||[]).some(h=>h.warn)?'<span class="err" title="Bodenvorrat passt nicht zum Anspruch der Kultur – Details aufklappen">⚠ Boden</span>':''}
    ${canTake?`<button type="button" class="pri" data-take="${esc(it.crop)}">Übernehmen</button>`:''}</summary>
    <div class="mut" style="margin-top:6px">Fruchtfolge <span class="mini" style="width:${it.rotation*0.6}px"></span> ${it.rotation} · Standort <span class="mini" style="width:${it.site*0.6}px"></span> ${it.site}</div>
    <h4>Warum diese Kultur</h4>${own.length?li(own,'pro'):'<div class="mut">Keine standortbezogenen Vorteile erkannt.</div>'}${gen.length?li(gen,'gen'):''}
    ${(it.local||[]).length?`<h4>Standort- und Klimahinweise</h4>${li(it.local,'loc')}`:''}
    <h4>Nachteile an diesem Standort</h4>${it.cons_site.length?li(it.cons_site,'con'):'<div class="mut">Keine erkannt (nur so gut wie die Angaben).</div>'}
    <h4>Allgemeine Nachteile</h4>${li(it.cons_general,'gen')}
    ${(it.nutrient||[]).length?`<h4>Bodenversorgung (pH, P, K, Mg)</h4>${it.nutrient.map(h=>`<div class="${h.warn?'note':'info'}">${h.warn?'⚠ ':''}${esc(h.text)}</div>`).join('')}`:''}</details>`;
}
let recSeq=0;
async function runRecommend(){
  const out=$('recOut');if(!out)return;const seq=++recSeq;const slot=+($('stSlot').value||0);
  if(!recSiteFilled()){out.innerHTML='<div class="mut" style="margin-top:6px">Gib mindestens die Bodenart an, dann erscheint die Bewertung.</div>';return}
  out.innerHTML='<div class="mut" style="margin-top:6px">Berechne …</div>';
  try{
    const r=await post(`/api/fields/${SEL}/recommend`,{site:siteBody(),slot});if(seq!==recSeq)return;saved();
    const f=FIELDS.find(x=>x.id===SEL);if(f&&!f.has_site){f.has_site=true;renderOnboard()}
    let nn={items:{},disclaimer:FFK.planner.NUTRIENT_DISCLAIMER};
    try{nn=FFK.advisor.nutrientNotes(FFK.planner.planFrom(DETAIL.plan||{}),slot,latestSoil(),siteBody())}catch(e){}
    r.items.forEach(it=>it.nutrient=nn.items[it.crop]||[]);
    const nWarn=r.items.filter(it=>it.nutrient.some(h=>h.warn)).length;
    const top=r.items.filter(x=>x.score>=58).slice(0,5),rest=r.items.filter(x=>!top.includes(x));
    out.dataset.done='1';
    out.innerHTML=`<div class="mut" style="margin:6px 0">${slot===0?'Kultur':slot+'. Folgejahr'} nach <b>${esc(r.previous||'unbekannter Vorfrucht')}</b>. Punkte: je zur Hälfte Fruchtfolge und Standort.</div>
      ${r.hints.map(h=>`<div class="note">${esc(h)}</div>`).join('')}
      ${r.local&&r.local.hints.length?`<details class="loc" open><summary class="mut" style="margin:6px 0"><b>Standort- und Klimahinweise für diesen Schlag</b></summary>${r.local.hints.map(h=>`<div class="info">${esc(h)}</div>`).join('')}</details>`:''}
      ${r.catch_crop?`<div class="info cc"><b>Zwischenfrucht: ${esc(r.catch_crop.title)}</b><ul>${r.catch_crop.hints.map(h=>`<li>${esc(h)}</li>`).join('')}</ul></div>`:''}
      <div class="info">${latestSoil()?`Bodenversorgung aus der Probe vom ${fmt(latestSoil().date)}: ${nWarn?`bei ${nWarn} Kultur${nWarn>1?'en':''} passt der Bodenvorrat (pH, P, K, Mg) nicht zum Anspruch (⚠ Boden).`:'keine Engpässe für die bewerteten Kulturen erkannt.'}`:'Keine Bodenprobe hinterlegt – Hinweise zur Bodenversorgung je Kultur erscheinen, sobald unter <b>Boden</b> eine Probe eingetragen ist.'}
        <div class="mut" style="font-size:12px">${esc(nn.disclaimer)}</div></div>
      ${top.length?top.map((it,i)=>recItem(it,slot,i===0)).join(''):'<div class="note">Keine Kultur ist hier klar empfehlenswert. Weitere Kulturen unten ansehen und Angaben prüfen.</div>'}
      <details><summary class="mut" style="margin:6px 0">Weitere Kulturen (${rest.length}), absteigend bewertet</summary>${rest.map(it=>recItem(it,slot,false)).join('')}</details>
      <div class="mut">${esc(r.disclaimer)}</div>`;
    out.querySelectorAll('[data-take]').forEach(b=>b.onclick=async ev=>{ev.preventDefault();ev.stopPropagation();
      const id=slot===0?'pTarget':'pRot'+(slot-1);if(!$(id))return;if(slot===0)setTarget(b.dataset.take);else $(id).value=b.dataset.take;
      await savePlan();showSub('plan');toast(`${cropTitle(b.dataset.take)} übernommen`)});
  }catch(e){if(seq===recSeq)out.innerHTML=`<div class="note">${esc(e.message)}</div>`}
}

/* --- Boden --- */
function renderSoil(){
  const cls=[['','–'],...Object.entries(CAT.classes).map(([k,v])=>[k,`${k} (${v})`])];
  $('sub-soil').innerHTML=`<div class="card"><h3>Bodenproben</h3><div id="soilList"></div></div>
  <div class="card"><h3>Neue Probe aus dem Laborbericht</h3><form id="soilForm" autocomplete="off">
  <div class="row"><div><label class="f">Datum der Probe</label><input type="date" id="sDate" max="${today()}"></div><div><label class="f">Labor</label><input id="sLab"></div></div>
  <div class="row"><div><label class="f">Bodenart</label>${sel('sType',[['','–'],...CAT.soil_types.map(t=>[t,t])],'')}</div><div><label class="f">pH</label><input id="sPh" inputmode="decimal"></div><div><label class="f">Humus %</label><input id="sHum" inputmode="decimal"></div></div>
  <div class="row"><div><label class="f">Kalkbedarf lt. Labor (dt CaO/ha, 0 = keiner)</label><input id="sLime" inputmode="decimal"></div></div>
  <div class="row"><div><label class="f">P-Klasse ${help('Gehaltsklasse A (sehr niedrig) bis E (sehr hoch) laut Labor.')}</label>${sel('sPc',cls,'')}</div><div><label class="f">K-Klasse</label>${sel('sKc',cls,'')}</div><div><label class="f">Mg-Klasse</label>${sel('sMc',cls,'')}</div></div>
  <details><summary class="mut">Messwerte (optional)</summary><div class="row"><div><label class="f">P (mg/100 g)</label><input id="sPv" inputmode="decimal"></div><div><label class="f">K (mg/100 g)</label><input id="sKv" inputmode="decimal"></div><div><label class="f">Mg (mg/100 g)</label><input id="sMv" inputmode="decimal"></div></div></details>
  <label class="f">Notiz</label><input id="sNote">
  <button class="pri" style="margin-top:10px">Probe speichern</button></form></div>`;
  $('soilForm').onsubmit=saveSample;renderSoilList();
}
function renderSoilList(){
  const box=$('soilList');if(!box)return;const s=DETAIL.soil||[];
  box.innerHTML=s.length?`<table><tr><th>Datum</th><th>pH</th><th>P/K/Mg</th><th>Kalk</th><th></th></tr>${s.map((x,i)=>`<tr><td>${fmt(x.date)}</td><td>${esc(deNum(x.ph)||'–')}</td><td>${esc(x.p_class||'–')} / ${esc(x.k_class||'–')} / ${esc(x.mg_class||'–')}</td><td>${esc(deNum(x.lime_need)||'–')}</td><td><button class="link" data-sdel="${i}">löschen</button></td></tr>`).reverse().join('')}</table>
    <div class="mut">Die neueste Probe steuert Kalk-, P-, K- und Mg-Arbeiten im Plan und liefert Bodenart/pH für die Empfehlung.</div>`
    :'<div class="mut">Noch keine Probe. Der Plan enthält einen Probetermin als ersten Schritt.</div>';
  box.querySelectorAll('[data-sdel]').forEach(e=>e.onclick=async()=>{if(!await confirmDlg('Probe löschen?','Die Bodenprobe wird entfernt.','Löschen',true))return;
    try{await post(`/api/fields/${SEL}/soil/delete`,{index:+e.dataset.sdel});saved();await loadDetail(false)}catch(err){fail(err)}});
}
async function saveSample(ev){
  ev.preventDefault();const v=id=>$(id).value.trim();
  if(!v('sDate')){toast('Bitte das Datum der Probe angeben.',true);$('sDate').focus();return}
  try{await post(`/api/fields/${SEL}/soil`,{date:v('sDate'),lab:v('sLab'),soil_type:v('sType'),ph:v('sPh'),humus:v('sHum'),lime_need:v('sLime'),
    p_class:v('sPc'),k_class:v('sKc'),mg_class:v('sMc'),p_val:v('sPv'),k_val:v('sKv'),mg_val:v('sMv'),note:v('sNote')});
    toast('Bodenprobe gespeichert');$('soilForm').reset();await loadDetail(false);if(DETAIL.kind!=='gruenland'){renderRec()}}catch(e){fail(e)}
}

/* ---------- Betrieb ---------- */
let ANIMALS=[];
const FARM_FLAGS={fEco:'eco',fForage:'forage',fBiogas:'biogas',fBeet:'c_beet',fPotato:'c_potato',fVeg:'c_veg'};
function renderLand(){
  const info=CAT.regions.laender.find(x=>x.code===$('land').value);
  const safeUrl=u=>/^https?:\/\//.test(u)?u:'#';
  $('landInfo').innerHTML=info?info.notes.map(n=>`<div class="note" style="background:var(--acc2);color:inherit">${esc(n)}</div>`).join('')+info.links.map(([t,u])=>`<div><a href="${esc(safeUrl(u))}" target="_blank" rel="noopener noreferrer">${esc(t)}</a></div>`).join(''):'';
}
function renderAnimals(){
  $('animBox').hidden=!$('animOn').checked;
  $('animTbl').innerHTML='<tr><th>Tierart</th><th>Anzahl</th><th>kg N/Tier·Jahr</th><th></th></tr>'+ANIMALS.map((a,i)=>
    `<tr><td><input data-a="${i}" data-f="name" value="${esc(a.name)}" placeholder="z. B. Milchkühe" data-set></td><td><input data-a="${i}" data-f="count" value="${esc(a.count)}" inputmode="decimal" data-set></td><td><input data-a="${i}" data-f="n_per_animal" value="${esc(a.n_per_animal)}" inputmode="decimal" data-set></td><td><button type="button" class="link" data-arm="${i}">✕</button></td></tr>`).join('');
  $('animTbl').querySelectorAll('input').forEach(e=>e.oninput=()=>{ANIMALS[+e.dataset.a][e.dataset.f]=e.value});
  $('animTbl').querySelectorAll('[data-arm]').forEach(e=>e.onclick=()=>{ANIMALS.splice(+e.dataset.arm,1);renderAnimals();saveSettings()});
}
function renderHerd(){
  const h=SET&&SET.herd;if(!h||!SET.animals_enabled){$('herd').hidden=true;return}$('herd').hidden=false;
  $('herd').innerHTML=`Organischer N: <b>${num(h.total_n,0)} kg</b> · ${h.n_per_ha==null?'keine Fläche':'<b>'+num(h.n_per_ha)+' kg N/ha</b> LF'} (Grenze ${h.limit})${h.over?' <span class="err">⚠ über der Grenze</span>':''}`;
}
function fillSettings(){
  const dm=v=>v?v.slice(3)+'.'+v.slice(0,2)+'.':'';
  $('land').value=SET.land||'';$('shS').value=dm(SET.shift_start);$('shE').value=dm(SET.shift_end);$('rdS').value=dm(SET.red_start);$('rdE').value=dm(SET.red_end);
  $('animOn').checked=SET.animals_enabled;ANIMALS=SET.animals.map(a=>({...a,count:deNum(a.count),n_per_animal:deNum(a.n_per_animal)}));
  for(const [id,k] of Object.entries(FARM_FLAGS))$(id).checked=!!SET[k];
  renderLand();renderAnimals();renderHerd();renderPark();
}
/* Maschinen des Betriebs: eine Zeile je Gerät, leer = Richtwert. */
function renderPark(){
  const W=FFK.workload,park=SET.machines||{};
  $('parkTbl').innerHTML='<tr><th>Gerät</th><th>Breite m</th><th>km/h</th><th>Wirkg. %</th></tr>'+W.PARK.map(([title,kinds],i)=>{
    const v=park[kinds[0]],d=W.DEFAULTS[kinds[0]];
    const cell=(k,n,label)=>`<td><input data-pk="${i}" data-pv="${k}" inputmode="decimal" value="${v?esc(deNum(v[k])):''}" placeholder="${esc(deNum(d[n]))}" aria-label="${esc(title+': '+label)}"></td>`;
    return `<tr><td>${esc(title)}</td>${cell('width',0,'Breite in Metern')}${cell('speed',1,'Geschwindigkeit')}${cell('efficiency',2,'Wirkungsgrad')}</tr>`}).join('');
  const n=W.PARK.filter(([,k])=>park[k[0]]).length;
  $('parkSum').textContent=n?(n===1?'1 eigenes Gerät eingetragen':`${n} eigene Geräte eingetragen`):'Geräte eintragen';
  $('parkTbl').querySelectorAll('input').forEach(e=>e.onchange=()=>savePark(+e.dataset.pk));
}
async function savePark(i){
  const W=FFK.workload,[title,kinds]=W.PARK[i],d=W.DEFAULTS[kinds[0]];
  const inputs=['width','speed','efficiency'].map(k=>$('parkTbl').querySelector(`[data-pk="${i}"][data-pv="${k}"]`));
  const park={...(SET.machines||{})};
  if(inputs.every(e=>!e.value.trim()))for(const k of kinds)delete park[k];
  else{
    const [width,speed,efficiency]=inputs.map((e,n)=>e.value.trim()?FFK.util.parseDe(e.value):d[n]);
    if(!W.valid({width,speed,efficiency})){fail(new Error(`${title}: Werte ungültig (Breite/Geschwindigkeit 0,1–100, Wirkungsgrad 1–100). Nicht gespeichert.`));return}
    for(const k of kinds)park[k]={width,speed,efficiency};
  }
  try{SET=await post('/api/settings',{machines:park});saved();
    const n=W.PARK.filter(([,k])=>(SET.machines||{})[k[0]]).length;$('parkSum').textContent=n?(n===1?'1 eigenes Gerät eingetragen':`${n} eigene Geräte eingetragen`):'Geräte eintragen';
    if(SEL)await loadDetail(false)}catch(e){fail(e)}
}
async function saveSettings(){
  const flags=Object.fromEntries(Object.entries(FARM_FLAGS).map(([id,k])=>[k,$(id).checked]));
  try{SET=await post('/api/settings',{land:$('land').value,shift_start:$('shS').value,shift_end:$('shE').value,red_start:$('rdS').value,red_end:$('rdE').value,
    animals_enabled:$('animOn').checked,animals:ANIMALS.filter(a=>a.name).map(a=>({...a,count:numIn(a.count,true),n_per_animal:numIn(a.n_per_animal)})),...flags});saved();renderHerd();renderLand();renderOnboard();
    if($('recOut'))$('recOut').dataset.done='';}catch(e){fail(e)}
}
function initSettings(){
  const R=CAT.regions;
  $('land').innerHTML='<option value="">– bitte wählen –</option>'+R.laender.map(l=>`<option value="${esc(l.code)}">${esc(l.name)}</option>`).join('');
  $('rules').innerHTML=R.rules.map(r=>`<div>• ${esc(r)}</div>`).join('');$('disc').textContent=R.disclaimer;
  $('tab-farm').addEventListener('change',e=>{if(e.target.matches('[data-set]')){if(e.target.id==='animOn')renderAnimals();saveSettings()}});
  $('animAdd').onclick=()=>{ANIMALS.push({name:'',count:'',n_per_animal:''});renderAnimals();$('animTbl').querySelector('tr:last-child input').focus()};
}
async function loadBackups(){
  renderFileCard();
  try{const i=await api('/api/info');
    $('backupList').innerHTML=i.backups.length?`<table>${i.backups.map((b,n)=>`<tr><td>${esc(b.changed)}</td><td class="mut">${esc(b.kind)}</td><td><button class="link" data-rb="${n}">wiederherstellen</button></td></tr>`).join('')}</table>`:'<div class="mut">Noch keine Sicherung (entsteht täglich beim ersten Öffnen, sobald Schläge angelegt sind).</div>';
    $('backupList').querySelectorAll('[data-rb]').forEach(el=>el.onclick=async()=>{
      const b=i.backups[+el.dataset.rb];
      try{const data=await FFK.persist.readBackup(b.name),old=isOlder(data);
        if(!await confirmDlg(old?'Älteren Stand wiederherstellen?':'Sicherung wiederherstellen?',old?olderText(data,'Sicherung'):`Alle aktuellen Daten werden durch die Sicherung vom ${esc(b.changed)} (${esc(b.kind)}) ersetzt. Der jetzige Stand wird vorher gesichert.`+stampRows(data,'Sicherung'),'Wiederherstellen',true))return;const r=await post('/api/restore-backup',{name:b.name});toast(`Wiederhergestellt: ${r.fields} Schläge`);await reloadAll()}catch(e){fail(e)}});
  }catch(e){}
}
$('restoreBtn').onclick=async()=>{
  const v=await dialog({title:'Sicherung einspielen',text:'Eine zuvor heruntergeladene Sicherungsdatei (.json) auswählen. Alle aktuellen Daten werden ersetzt; der jetzige Stand wird vorher automatisch gesichert.',
    fields:[{id:'file',label:'Sicherungsdatei',type:'file',accept:'.json',required:true}],ok:'Einspielen',danger:true});
  if(!v)return;
  try{const data=JSON.parse(await v.file.text());if(!await okToLoad(data,'Sicherung'))return;const r=await post('/api/restore',data);toast(`Eingespielt: ${r.fields} Schläge`);await reloadAll()}
  catch(e){fail(e instanceof SyntaxError?new Error('Die Datei ist keine gültige Sicherung.'):e)}
};
$('exportBtn').onclick=exportData;
function download(name,text,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;document.body.appendChild(a);a.click();
  setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1000)}
function exportData(){download(`fruchtfolge-sicherung-${today()}.json`,STORE.exportJson(),'application/json');localStorage.setItem('ffk_last_export',today());toast('Sicherung heruntergeladen (Ordner „Downloads“)');renderFileCard()}
async function reloadAll(){SEL=null;$('fieldView').hidden=true;$('fieldsHome').hidden=false;SET=await api('/api/settings');fillSettings();await loadFarm();await refresh(true);loadBackups()}

/* ---------- Datendatei auf dem PC ---------- */
function browserName(){
  const b=(navigator.userAgentData&&navigator.userAgentData.brands||[]).map(x=>x.brand).join(' ')+' '+navigator.userAgent;
  return /Edg/.test(b)?'Microsoft Edge':/OPR|Opera/.test(b)?'Opera':/Firefox/.test(b)?'Firefox':/Chrome|Chromium/.test(b)?'Google Chrome':/Safari/.test(b)?'Safari':'diesem Browser'}
function renderFileCard(){
  const P=FFK.persist,st=P.status(),box=$('fileBox');if(!box)return;
  $('storeInfo').innerHTML=`<div id="lastSaved" style="color:var(--ink);margin-bottom:4px"></div>`+esc(`Die Daten liegen im Speicher von ${browserName()} auf diesem Gerät. Öffne den Planer deshalb immer mit demselben Browser (bzw. über das Programmsymbol).`);renderLastSaved();
  const last=localStorage.getItem('ffk_last_export');
  if(!st.supported){box.innerHTML=`<div class="note">Dieser Browser kann keine Datendatei auf dem PC beschreiben. Die Daten liegen nur im Browser-Speicher – bitte regelmäßig <b>„Sicherung herunterladen“</b> nutzen${last?` (zuletzt am ${fmt(last)})`:''}. Mit Microsoft Edge oder Google Chrome geht es automatisch.</div>`;return}
  if(!st.linked){box.innerHTML=`<div class="mut">Empfohlen: Die Daten zusätzlich in einer Datei auf dem PC speichern (z. B. in „Dokumente“ oder einem OneDrive-Ordner). Jede Änderung wird dann automatisch auch dorthin geschrieben – so gehen die Daten auch beim Löschen der Browserdaten nicht verloren.</div>
    <div class="actions" style="margin-top:8px"><button class="pri" id="fileNew">Datendatei anlegen …</button><button id="fileOpen">Vorhandene Datendatei öffnen …</button></div>`}
  else if(st.permission!=='granted'){box.innerHTML=`<div class="note">Datendatei „${esc(st.name)}“: Der Browser fragt nach jedem Neustart einmal nach der Erlaubnis.</div>
    <div class="actions" style="margin-top:8px"><button class="pri" id="fileGrant">Zugriff erlauben</button><button id="fileUnlink">Verknüpfung lösen</button></div>`}
  else if(st.conflict){box.innerHTML=`<div class="note">„${esc(st.name)}“ wurde an anderer Stelle geändert und wird gerade nicht beschrieben.</div>
    <div class="actions" style="margin-top:8px"><button class="pri" id="fileResolve">Stände abgleichen …</button><button id="fileUnlink">Verknüpfung lösen</button></div>`}
  else{box.innerHTML=`<div class="info">✓ Jede Änderung wird automatisch in <b>${esc(st.name)}</b> gespeichert.</div>
    <div class="actions" style="margin-top:8px"><button id="fileOpen">Andere Datendatei öffnen …</button><button id="fileUnlink">Verknüpfung lösen</button></div>`}
  const on=(id,fn)=>{if($(id))$(id).onclick=fn};
  const done=()=>{renderFileCard();renderOnboard();updateFileBanner()};
  on('fileNew',async()=>{try{await P.createFile(STORE.data);toast('Datendatei angelegt – Änderungen werden jetzt automatisch gespeichert.');done()}catch(e){if(e.name!=='AbortError')fail(e)}});
  on('fileOpen',async()=>{try{const {handle,data}=await P.openFile();
      const empty=!STORE.data.fields.length&&!STORE.data.farm;
      if(data&&!empty){const old=isOlder(data);
        const v=await dialog({title:old?'Älteren Stand aus der Datei laden?':'Daten aus der Datei laden?',ok:old?'Trotzdem Datei laden':'Datei laden',alt:'Browser-Stand behalten',danger:true,
          text:(old?olderText(data,'Datei'):`Die Datei enthält ${data.fields.length} Schläge. Sollen sie die Daten im Browser ersetzen?`+stampRows(data,'Datei'))
            +'<br><br>„Browser-Stand behalten“ schreibt die Browser-Daten in die Datei. Der jeweils andere Stand wird vorher gesichert.'});
        if(!v)return;
        if(v.alt){await P.snapshot(data,'dateiabgleich');await P.linkFile(handle,data);await P.save(STORE.data,false);toast('Datei verknüpft – sie enthält jetzt den Browser-Stand.')}
        else{FFK.store.checkData(data);await P.linkFile(handle,data);await loadFromFile(data);toast('Daten aus der Datei geladen')}}
      else if(data){FFK.store.checkData(data);await P.linkFile(handle,data);await loadFromFile(data);toast('Daten aus der Datei geladen')}
      else{await P.linkFile(handle,null);await P.save(STORE.data,false);toast('Datei verknüpft')}
      done()}catch(e){if(e.name!=='AbortError')fail(e)}});
  on('fileGrant',grantFile);
  on('fileResolve',showConflict);
  on('fileUnlink',async()=>{if(!await confirmDlg('Verknüpfung lösen?','Die Datei bleibt auf dem PC erhalten, wird aber nicht mehr aktualisiert.','Lösen'))return;await P.unlink();done()});
}
/* Stand der Datei übernehmen; der bisherige Browser-Stand wird vorher gesichert. */
async function takeFile(data){
  FFK.store.checkData(data);FFK.store.migrateCover(data);
  await FFK.persist.snapshot(STORE.data,'dateiabgleich');
  STORE.adopt(data);await FFK.persist.acceptFile(data);await FFK.persist.save(STORE.data,false);
  localStorage.removeItem('ffk_demo');
}
async function loadFromFile(data){await takeFile(data);await reloadAll()}
async function syncFile(){
  const r=await FFK.persist.compareFile(STORE.data);
  if(r.action==='load'){await loadFromFile(r.file);toast('Neuerer Stand aus der Datendatei geladen')}
  else if(r.action==='write')await FFK.persist.save(STORE.data,false);
  else if(r.action==='conflict')await showConflict();
}
let conflictOpen=false;
async function showConflict(){
  const file=FFK.persist.conflictData();if(!file||conflictOpen||$('dlg').open||mode)return;
  conflictOpen=true;
  try{
    const v=await dialog({title:'Datei und Browser unterscheiden sich',
      text:'Die Datendatei wurde an anderer Stelle geändert (z. B. auf einem zweiten PC), und auch hier gibt es einen eigenen Stand. Welcher soll gelten? Der andere bleibt unter „Automatische Sicherungen“ erhalten.'+stampRows(file,'Datei'),
      ok:'Datei laden',alt:'Browser-Stand behalten',cancel:'Später',danger:true});
    if(v&&v.alt){await FFK.persist.snapshot(file,'dateiabgleich');await FFK.persist.acceptFile(file);await FFK.persist.save(STORE.data,false);toast('Die Datei enthält jetzt den Browser-Stand.')}
    else if(v){await loadFromFile(file);toast('Daten aus der Datei geladen')}
  }catch(e){fail(e)}finally{conflictOpen=false;renderFileCard();updateFileBanner()}
}
async function grantFile(){
  try{if(await FFK.persist.reconnect())await syncFile();renderFileCard();updateFileBanner()}catch(e){fail(e)}
}
function updateFileBanner(){
  const st=FFK.persist.status(),b=$('fileBanner');
  b.hidden=!(st.linked&&(st.permission!=='granted'||st.conflict));
  if(b.hidden)return;
  if(st.permission!=='granted'){b.innerHTML=`<span>Datendatei „${esc(st.name)}“ ist noch nicht verbunden.</span><button class="pri" id="bannerGrant">Verbinden</button>`;$('bannerGrant').onclick=grantFile}
  else{b.innerHTML=`<span>„${esc(st.name)}“ wurde an anderer Stelle geändert und wird gerade nicht beschrieben.</span><button class="pri" id="bannerResolve">Abgleichen</button>`;$('bannerResolve').onclick=()=>{stopModes();showConflict()}}
}

/* ---------- Arbeit: anstehende Arbeiten ---------- */
let AG_UNDO=null;
async function loadAgenda(){
  const days=+$('agDays').value||14;
  const a=await api('/api/agenda?days='+days);
  const row=(x,i)=>`<div class="ag">${x.forecast?'<span class="agbox"></span>':`<input type="checkbox" data-ag="${i}" title="erledigt" aria-label="${esc(x.label+' – '+x.name)} erledigt">`}
    <div><b>${esc(x.label)}</b>${x.optional?'<span class="opt">bei Bedarf</span>':''}${x.forecast?'<span class="opt">Vorschau</span>':''}
      <div class="mut"><button class="link" data-open="${esc(x.field)}">${esc(x.name)}</button> · ${esc(x.crop)} · ${fmt(x.start)} bis ${fmt(x.finish)}${x.hours!=null?' · '+num(x.hours)+' h':''}</div>
      ${x.note?`<div class="note">⚠ ${esc(x.note)}</div>`:''}</div></div>`;
  const late=a.items.map((x,i)=>x.overdue?row(x,i):'').join(''),soon=a.items.map((x,i)=>x.overdue?'':row(x,i)).join('');
  const h=a.items.reduce((s,x)=>s+(x.hours||0),0);
  $('agenda').innerHTML=(AG_UNDO?`<div class="info">Erledigt: ${esc(AG_UNDO.label)} (${esc(AG_UNDO.name)}) <button class="link" id="agUndo">rückgängig</button></div>`:'')+
    (a.close.length?`<div class="info">Geerntet? Anbaujahr abschließen: ${a.close.map(c=>`<button class="link" data-open="${esc(c.field)}">${esc(c.name)}</button>`).join(', ')}</div>`:'')+
    (late?`<h4 class="agh late">Überfällig</h4>${late}`:'')+
    (soon?`<h4 class="agh">In den nächsten ${days} Tagen</h4>${soon}`:'')+
    (a.items.length?`<div class="mut" style="margin-top:6px">${a.items.length} Arbeiten · ca. ${num(h)} Maschinenstunden</div>`
      :`<div class="mut" style="margin-top:8px">${FIELDS.some(f=>f.target)?`In den nächsten ${days} Tagen steht nichts an.`:'Noch kein Arbeitsplan. Wähle bei einem Schlag Vorfrucht und Kultur.'}</div>`);
  $('agenda').querySelectorAll('[data-open]').forEach(e=>e.onclick=()=>select(e.dataset.open,'plan'));
  $('agenda').querySelectorAll('[data-ag]').forEach(e=>e.onchange=async()=>{
    const x=a.items[+e.dataset.ag];e.disabled=true;
    try{await post(`/api/fields/${x.field}/task`,{task_id:x.task_id,done:true});AG_UNDO=x;saved();await loadWork()}catch(err){fail(err)}});
  if($('agUndo'))$('agUndo').onclick=async()=>{
    try{await post(`/api/fields/${AG_UNDO.field}/task`,{task_id:AG_UNDO.task_id,done:false});AG_UNDO=null;saved();await loadWork()}catch(e){fail(e)}};
}
$('agDays').onchange=()=>loadAgenda().catch(fail);

/* ---------- Arbeit: Maschinenstunden ---------- */
async function loadWork(){
  loadAgenda().catch(fail);
  const y=+$('year').value||new Date().getFullYear();
  try{const w=await api('/api/workload?year='+y);const vals=Object.values(w.months),max=Math.max(1,...vals),tot=vals.reduce((a,b)=>a+b,0);
    $('work').innerHTML=`<table>${MONTHS.map((m,i)=>{const v=w.months[i+1];return `<tr><td style="width:40px">${m}</td><td style="width:70px" class="num">${num(v)} h</td><td><div class="bar" style="width:${v/max*100}%"></div></td></tr>`}).join('')}
      <tr><td><b>Jahr</b></td><td class="num"><b>${num(tot)} h</b></td><td></td></tr></table>`;
    const rows=w.fields.map(f=>({...f,sum:Object.values(f.months).reduce((a,b)=>a+b,0)})).filter(f=>f.sum>0).sort((a,b)=>b.sum-a.sum);
    $('workFields').innerHTML=rows.length?`<table><tr><th>Schlag</th><th class="num">Std. ${y}</th><th>Hauptmonate</th></tr>${rows.map(f=>{
      const top=Object.entries(f.months).filter(([,v])=>v>0).sort((a,b)=>b[1]-a[1]).slice(0,3).map(([m])=>MONTHS[m-1]).join(', ');
      return `<tr data-id="${esc(f.id)}" style="cursor:pointer"><td>${esc(f.name)}</td><td class="num">${num(f.sum)}</td><td class="mut">${top}</td></tr>`}).join('')}</table>`:'<div class="mut">Keine offenen Arbeiten in diesem Jahr.</div>';
    $('workFields').querySelectorAll('[data-id]').forEach(r=>r.onclick=()=>select(r.dataset.id,'plan'));
  }catch(e){fail(e)}
}
async function loadAbout(){const st=FFK.persist.status();
  $('about').innerHTML=`Version ${esc(FFK.VERSION)} (läuft komplett im Browser, keine Installation von Python nötig)<br>
  Daten: im Speicher dieses Browsers${st.linked?` und in der Datendatei „${esc(st.name)}“`:''}<br>
  Flächenimport: Shapefile (ZIP), GeoJSON, KML<br>
  Karten: BKG TopPlusOpen (dl-de/by-2-0), © OpenStreetMap-Mitwirkende, Esri World Imagery<br>
  Bibliotheken: Leaflet (BSD-2), Leaflet.draw (MIT), shpjs (MIT), proj4js (MIT)`}

/* ---------- Start und Lebenszeichen ---------- */
async function loadFarm(){const f=await api('/api/farm');FARM=f&&f.lat!=null?f:null;drawFarm()}

/* ---------- Start: Daten laden, Speicher und Datendatei verbinden ---------- */
let saveFlag=0;
function onSave(data){
  $('saveState').textContent='speichert …';const n=++saveFlag;
  FFK.persist.save(data).then(()=>{if(n===saveFlag)saved()});
}
const HOOKS={
  info:async()=>({version:FFK.VERSION,backups:await FFK.persist.backups()}),
  restore:async data=>{FFK.store.checkData(data);FFK.store.migrateCover(data);localStorage.removeItem('ffk_demo');await FFK.persist.backupBeforeRestore(STORE.data);return STORE.replace(data)},
  restoreBackup:async name=>HOOKS.restore(await FFK.persist.readBackup(name)),
};
FFK.persist.onError(e=>toast('Speichern in die Datendatei fehlgeschlagen: '+(e.message||e)+' – die Daten sind im Browser gesichert.',true));
FFK.persist.onExternalChange(async()=>{
  /* In einem anderen Fenster des Planers wurde gespeichert: Stand übernehmen. */
  let data=null;try{data=await FFK.persist.load()}catch(e){return fail(e)}
  if(!data)return;FFK.store.migrateCover(data);STORE.data=data;
  if(mode||$('dlg').open){return}
  renderLastSaved();const sel=SEL,sub=SUB;SET=await api('/api/settings');fillSettings();await loadFarm();await refresh(false);
  if(sel&&STORE.field(sel)){SEL=sel;SUB=sub;await loadDetail(true)}else if(sel){$('backBtn').click()}
});
window.addEventListener('beforeunload',e=>{if(FFK.persist.busy()){e.preventDefault();e.returnValue=''}});
(async()=>{
  try{
    const y=new Date().getFullYear();$('year').innerHTML=[y-1,y,y+1,y+2,y+3].map(v=>`<option${v===y?' selected':''}>${v}</option>`).join('');$('year').onchange=loadWork;
    let data=null;
    try{data=await FFK.persist.load()}catch(e){if(e.raw===undefined)throw e;return await showRescue(e.raw,null)}
    if(data&&FFK.store.inspect(data).length)return await showRescue(JSON.stringify(data,null,1),data);
    const fst=await FFK.persist.initFile();
    STORE=new FFK.store.Store(data,onSave);API=FFK.api.create(STORE,HOOKS);
    FFK.persist.dailyBackup(STORE.data).catch(()=>{});FFK.persist.requestPersistence();
    /* Datendatei vor dem ersten eigenen Speichern vergleichen. */
    if(fst.linked&&fst.permission==='granted'){
      try{const r=await FFK.persist.compareFile(STORE.data);
        if(r.action==='load'){await takeFile(r.file);setTimeout(()=>toast('Neuerer Stand aus der Datendatei geladen'),300)}
        else if(r.action==='write')await FFK.persist.save(STORE.data,false)}
      catch(e){setTimeout(()=>toast('Datendatei nicht lesbar: '+e.message,true),300)}
    }
    if(FFK.store.migrateCover(STORE.data))STORE.save();
    CAT=await api('/api/catalog');initSettings();SET=await api('/api/settings');fillSettings();await loadFarm();await refresh(true);updateFileBanner();
    if(!FIELDS.length&&FARM)map.setView([FARM.lat,FARM.lon],14);
    FFK.persist.onConflict(()=>{updateFileBanner();renderFileCard();renderLastSaved();showConflict()});
    showConflict();
  }catch(e){console.error(e);document.body.innerHTML=`<div style="padding:30px;font:16px system-ui;max-width:640px"><h2>Der Fruchtfolge-Planer konnte nicht starten</h2>
    <p>Der Browser-Speicher ist nicht verfügbar. Mögliche Ursachen: privates/InPrivate-Fenster, gesperrte Website-Daten oder ein sehr alter Browser.</p>
    <p>Bitte den Planer in einem normalen Fenster von <b>Microsoft Edge</b> oder <b>Google Chrome</b> öffnen.</p><p style="color:#777">${esc(e.message)}</p></div>`}
})();
if(/^https?:$/.test(location.protocol)&&'serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
