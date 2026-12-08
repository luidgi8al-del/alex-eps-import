/* Alertes de l’accueil : données du compte courant, aucune action automatique. */
(()=>{
 let owner=null,groups={};
 const account=()=>typeof session!=='undefined'?session?.user_id:null;
 function set(kind,rows,expected=account()){if(account()!==expected)return;if(owner!==expected){owner=expected;groups={};}groups[kind]=rows;render();}
 async function go(row){if(account()!==owner)return;try{if(row.target==='sync'){await openSettings();document.getElementById('accountSection')?.scrollIntoView({block:'center'});return;}if(row.target==='as'){showTab('unss');await initUnssTab();await showUnssTab('dates');const event=unssDateEvents.find(e=>String(e.id)===String(row.id));if(event)await openUnssDatePanel(event);return;}showTab('equipement');initInstallationsTab({deferLoad:true});showEquipTab(row.target==='epi'?'epi':row.target==='stock'?'materiel':'installations');}catch{}}
 function buttons(host,rows){host.replaceChildren();for(const row of rows){const button=document.createElement('button');button.type='button';button.className='home-alert-action';button.textContent=row.label+' ›';button.onclick=e=>{e.stopPropagation();go(row);};host.append(button);}}
 function render(){const rows=account()===owner?Object.values(groups).flat():[],source=document.getElementById('homeAlertContent'),card=source?.closest('.homeAlert');if(!source)return;buttons(source,rows);if(card)card.hidden=!rows.length;const title=document.getElementById('homeAlertTitle');if(title)title.textContent='À traiter'+(rows.length?' · '+rows.length:'');
 const mobile=document.getElementById('mobileHome');if(mobile){let box=document.getElementById('homeActionAlerts');if(!box){box=document.createElement('details');box.id='homeActionAlerts';box.innerHTML='<summary></summary><div></div>';mobile.querySelector('.mobile-home-intro')?.after(box);}box.hidden=!rows.length;box.querySelector('summary').textContent='⚠ '+rows.length+' alerte'+(rows.length>1?'s':'')+' à traiter';buttons(box.querySelector('div'),rows);}
 // L’ancien résumé dans le bouton Planning ne doit pas contenir les alertes interactives.
 const old=document.getElementById('homeMobileAlert');if(old)old.hidden=true;
 }
 window.addEventListener('eps:pwa-sync-state',e=>{const d=e.detail||{};set('sync',d.conflicts?[{target:'sync',label:d.conflicts+' saisie(s) à vérifier'}]:d.state==='error'?[{target:'sync',label:'Synchronisation à vérifier'}]:[]);});
 globalThis.EpsHomeAlerts={set,render};render();
})();
