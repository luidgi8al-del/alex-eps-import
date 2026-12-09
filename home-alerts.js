/* Alertes de l’accueil : données du compte courant, aucune action automatique. */
(()=>{
 let owner=null,groups={};
 const account=()=>typeof session!=='undefined'?session?.user_id:null;
 function set(kind,rows,expected=account()){if(account()!==expected)return;if(owner!==expected){owner=expected;groups={};}groups[kind]=rows;render();}
 async function go(row){if(account()!==owner)return;try{if(row.target==='sync'){await openSettings();document.getElementById('accountSection')?.scrollIntoView({block:'center'});return;}if(row.target==='as'){showTab('unss');await initUnssTab();await showUnssTab('dates');const event=unssDateEvents.find(e=>String(e.id)===String(row.id));if(event)await openUnssDatePanel(event);return;}showTab('equipement');initInstallationsTab({deferLoad:true});showEquipTab(row.target==='epi'?'epi':row.target==='stock'?'materiel':'installations');}catch{}}
 function buttons(host,rows){host.replaceChildren();for(const row of rows){const button=document.createElement('button');button.type='button';button.className='home-alert-action';button.textContent=row.label+' ›';button.onclick=e=>{e.stopPropagation();go(row);};host.append(button);}}
 // Fenêtre urgente des sorties AS incomplètes à J-7 : une fois fermée, elle ne revient que
 // le lendemain, et seulement si la sortie n’est toujours pas complète.
 const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
 const dismissKey=()=>'eps:as-urgent-closed:'+owner;
 function dismissed(){try{return JSON.parse(localStorage.getItem(dismissKey())||'{}')||{};}catch{return {};}}
 function dismiss(rows){const seen=dismissed(),day=today();for(const id of Object.keys(seen))if(seen[id]!==day)delete seen[id];for(const row of rows)seen[String(row.id)]=day;try{localStorage.setItem(dismissKey(),JSON.stringify(seen));}catch{}}
 function urgent(rows){if(!document.body)return;const box=document.getElementById('homeUrgentAlert');const seen=dismissed(),day=today();const list=rows.filter(row=>row.urgent&&row.target==='as'&&seen[String(row.id)]!==day);
  if(!list.length){box?.remove();return;}if(box&&box.dataset.ids===list.map(r=>r.id).join('|'))return;box?.remove();
  const el=document.createElement('div');el.id='homeUrgentAlert';el.className='home-urgent-overlay';el.dataset.ids=list.map(r=>r.id).join('|');
  el.innerHTML='<section class="home-urgent-dialog" role="alertdialog" aria-modal="true" aria-labelledby="homeUrgentTitle"><button type="button" class="home-urgent-close" aria-label="Fermer">×</button><div class="home-urgent-icon">⚠️</div><h2 id="homeUrgentTitle">'+(list.length>1?list.length+' sorties AS à compléter':'Sortie AS à compléter')+'</h2><div class="home-urgent-list"></div><p class="home-urgent-note">Le rappel aux professeurs accompagnants partira automatiquement 7 jours avant, ou dès que la fiche sera complète.</p></section>';
  const host=el.querySelector('.home-urgent-list');
  for(const row of list){const item=document.createElement('article');item.className='home-urgent-item';const title=document.createElement('b');title.textContent=(row.eventLabel||'Sortie AS')+(row.days===0?' · aujourd’hui':row.days===1?' · demain':' · dans '+row.days+' jours');const text=document.createElement('p');text.textContent=row.detail||row.label;const open=document.createElement('button');open.type='button';open.className='home-urgent-open';open.textContent='Ouvrir la fiche';open.onclick=()=>{dismiss(list);el.remove();go(row);};item.append(title,text,open);host.append(item);}
  el.querySelector('.home-urgent-close').onclick=()=>{dismiss(list);el.remove();};
  el.addEventListener('keydown',e=>{if(e.key==='Escape'){dismiss(list);el.remove();}});
  document.body.append(el);el.querySelector('.home-urgent-close').focus();}
 function render(){const rows=account()===owner?Object.values(groups).flat():[],source=document.getElementById('homeAlertContent'),card=source?.closest('.homeAlert');if(!source)return;buttons(source,rows);if(card)card.hidden=!rows.length;const title=document.getElementById('homeAlertTitle');if(title)title.textContent='À traiter'+(rows.length?' · '+rows.length:'');urgent(rows);
 const mobile=document.getElementById('mobileHome');if(mobile){let box=document.getElementById('homeActionAlerts');if(!box){box=document.createElement('details');box.id='homeActionAlerts';box.innerHTML='<summary></summary><div></div>';mobile.querySelector('.mobile-home-intro')?.after(box);}box.hidden=!rows.length;box.querySelector('summary').textContent='⚠ '+rows.length+' alerte'+(rows.length>1?'s':'')+' à traiter';buttons(box.querySelector('div'),rows);}
 // L’ancien résumé dans le bouton Planning ne doit pas contenir les alertes interactives.
 const old=document.getElementById('homeMobileAlert');if(old)old.hidden=true;
 }
 window.addEventListener('eps:pwa-sync-state',e=>{const d=e.detail||{};set('sync',d.conflicts?[{target:'sync',label:d.conflicts+' saisie(s) à vérifier'}]:d.state==='error'?[{target:'sync',label:'Synchronisation à vérifier'}]:[]);});
 globalThis.EpsHomeAlerts={set,render};render();
})();
