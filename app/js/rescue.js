/* Notfall-Ansicht: Die im Browser gespeicherten Daten lassen sich nicht (vollständig) lesen.
   Verändert wird erst etwas, wenn eine Schaltfläche gewählt wird; der alte Inhalt wird vorher gesichert. */
'use strict';
async function showRescue(raw,data){
  const P=FFK.persist,S=FFK.store;
  const problems=data?S.inspect(data):[{index:null,reason:'Der gespeicherte Datensatz ist beschädigt und nicht lesbar.'}];
  const repairable=!!(data&&Array.isArray(data.fields));
  const backups=[];
  try{for(const b of await P.backups()){try{if(!S.inspect(await P.readBackup(b.name)).length)backups.push(b)}catch(e){}}}catch(e){}
  document.body.style.cssText='display:block;overflow:auto';
  document.body.innerHTML=`<div style="max-width:680px;margin:0 auto;padding:24px 16px">
    <h2>Die gespeicherten Daten sind fehlerhaft</h2>
    <p>Der Planer hat nichts verändert. Lade dir zuerst den gespeicherten Inhalt herunter.</p>
    <ul>${problems.slice(0,10).map(p=>`<li>${esc(S.problemText(p))}</li>`).join('')}${problems.length>10?`<li>… und ${problems.length-10} weitere</li>`:''}</ul>
    <div class="actions"><button class="pri" id="rsDownload">Gespeicherte Daten herunterladen</button>
    ${repairable?'<button id="rsRepair">Ohne die fehlerhaften Einträge starten</button>':''}</div>
    <h3 style="margin-top:20px">Sicherung wiederherstellen</h3>
    ${backups.length?`<table>${backups.map((b,i)=>`<tr><td>${esc(b.changed)}</td><td class="mut">${esc(b.kind)}</td><td><button class="link" data-rs="${i}">wiederherstellen</button></td></tr>`).join('')}</table>`:'<div class="mut">Keine lesbare automatische Sicherung vorhanden.</div>'}
    <label class="f">Oder eine heruntergeladene Sicherung bzw. die Datendatei wählen</label><input type="file" id="rsFile" accept=".json">
    <div class="err" id="rsErr" style="margin-top:8px"></div></div>`;
  const msg=e=>{$('rsErr').textContent=e.message||String(e)};
  /* Neuen Stand speichern und neu starten. Der Abgleich mit der Datendatei fragt danach nach, statt sie zu überschreiben. */
  const use=async next=>{await P.snapshot(null,'reparatur',raw);await P.forgetSync();await P.save(next);await P.flush();location.reload()};
  const load=async read=>{try{const d=await read();S.migrateCover(d);await use(S.checkData(d))}catch(e){msg(e instanceof SyntaxError?new Error('Die Datei ist keine gültige Sicherung.'):e)}};
  $('rsDownload').onclick=()=>download(`fruchtfolge-rohdaten-${today()}.json`,raw,'application/json');
  if($('rsRepair'))$('rsRepair').onclick=()=>use(S.repair(data)).catch(msg);
  document.querySelectorAll('[data-rs]').forEach(e=>e.onclick=()=>load(()=>P.readBackup(backups[+e.dataset.rs].name)));
  $('rsFile').onchange=()=>{const f=$('rsFile').files[0];if(f)load(async()=>JSON.parse(await f.text()))};
}
