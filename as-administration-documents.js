/* Documents générés localement : aucun participant ni téléphone dans les fichiers publics. */
(function () {
  const fields = ['location','departure','return','responsible','phone','context','objectives','classes','teachers','expenses'];
  const NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const defaults = ['prov-adjoint@citescolairehugorenoir.org','principal-adjoint@citescolairehugorenoir.org'];
  const busAddress = 'sec-intendance@citescolairehugorenoir.org';
  function recipients(bus, extra) {
    const additional = String(extra || '').split(/[;,\s]+/).filter(Boolean).map(v => v.toLowerCase());
    if (additional.some(v => !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$/i.test(v))) throw Error('Une adresse supplémentaire est invalide. Séparez les adresses par une virgule ou un point-virgule.');
    return [...new Set([...defaults,...(bus ? [busAddress] : []),...additional])];
  }
  function model(snapshot, content='both') {
    const {date,label,details = {},participants = []} = snapshot, admin = details.administration || {};
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !label?.trim()) throw Error('Renseignez la date et l’intitulé de la sortie avant de créer le formulaire.');
    if (!['form','participants','both'].includes(content)) throw Error('Choisissez le contenu du document.');
    if (content!=='form'&&snapshot.missingParticipants) throw Error('Certains participants enregistrés ne sont plus disponibles. Vérifiez la liste des élèves avant de générer le formulaire.');
    const d = new Date(date+'T12:00:00');
    if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0,10) !== date) throw Error('La date de sortie est invalide.');
    const dateLabel = d.toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
    const classes = [...new Set(participants.map(p => p.division || p.school_class_label || p.class_label || 'Classe non renseignée'))].sort((a,b)=>a.localeCompare(b,'fr',{numeric:true}));
    const transport = [admin.busRequired ? 'Bus nécessaire' : '',details.travelRequired ? details.transportMethod : ''].filter(Boolean).join(' — ');
    const values = {
      location:[details.exactLocation || 'Lieu à compléter',admin.contact?'Contact sur place : '+admin.contact:''].filter(Boolean).join('\n'),
      departure:dateLabel+(details.travelRequired ? details.departureTime ? ' à '+details.departureTime : ' — heure à compléter' : details.meetingTime ? ' à '+details.meetingTime+' (rendez-vous)' : ' — heure à compléter')+(details.departureLocation&&details.travelRequired?'\nLieu de départ : '+details.departureLocation:''),
      return:dateLabel+(details.travelRequired ? details.returnTime ? ' à '+details.returnTime : ' — heure à compléter' : details.endTime ? ' à '+details.endTime+' (fin)' : ' — heure à compléter'),
      responsible:admin.responsible || details.accompanyingTeacher || 'À compléter', phone:admin.phone || 'À compléter',
      context:[label,details.activity].filter(Boolean).join(' — '), objectives:admin.objectives || 'À compléter',
      classes:participants.length&&!snapshot.missingParticipants ? `${classes.join(', ')}\n${participants.length} élève(s) — Voir liste des participants${content==='form'?' (envoi séparé)':''}.` : 'La liste des participants sera transmise ultérieurement.',
      teachers:details.accompanyingTeacher || 'À compléter',
      expenses:[transport,admin.expenses].filter(Boolean).join('\n') || 'À compléter'
    };
    return {date,label,dateLabel,values,content,participants:content==='form'?[]:participants.map(p=>({last_name:p.last_name||'',first_name:p.first_name||'',division:p.division||p.school_class_label||p.class_label||'Non renseignée'})),busRequired:!!admin.busRequired};
  }
  function element(doc, name, text) { const e = doc.createElementNS(NS,'w:'+name); if(text !== undefined)e.textContent=text; return e; }
  function paragraph(doc,text,{bold=false,pageBreak=false}={}) {
    const p=element(doc,'p'),pr=element(doc,'pPr');
    if(pageBreak)pr.append(element(doc,'pageBreakBefore'));
    p.append(pr);const r=element(doc,'r'),rp=element(doc,'rPr'),font=element(doc,'rFonts');font.setAttributeNS(NS,'w:ascii','Calibri');font.setAttributeNS(NS,'w:hAnsi','Calibri');rp.append(font);const size=element(doc,'sz');size.setAttributeNS(NS,'w:val','20');rp.append(size);if(bold)rp.append(element(doc,'b'));r.append(rp,element(doc,'t',text));p.append(r);return p;
  }
  async function template(path) {
    const response=await fetch('assets/as-administration/'+path);if(!response.ok)throw Error('Le modèle administratif n’est pas encore disponible. Actualisez le site ou préparez la copie hors connexion.');return response.arrayBuffer();
  }
  async function docx(m) {
    const JSZip=await EpsLazyScripts.ensure('JSZip','assets/vendor/jszip-3.10.1.min.js','Le module Word n’a pas pu être chargé. Vérifiez la connexion ou préparez la copie hors connexion.');
    const zip=await JSZip.loadAsync(await template('formulaire-sortie.docx'));
    const xml=new DOMParser().parseFromString(await zip.file('word/document.xml').async('string'),'application/xml');
    if(xml.getElementsByTagName('parsererror').length)throw Error('Modèle Word illisible.');
    for(const t of [...xml.getElementsByTagNameNS(NS,'t')]){
      const match=/^\{\{([a-z]+)\}\}$/.exec(t.textContent);if(!match)continue;
      if(!fields.includes(match[1]))throw Error('Champ du modèle inconnu.');
      const lines=String(m.values[match[1]]||'').split('\n');t.textContent=lines[0];t.setAttribute('xml:space','preserve');
      let after=t;for(const line of lines.slice(1)){const br=element(xml,'br'),next=element(xml,'t',line);next.setAttribute('xml:space','preserve');after.after(br,next);after=next;}
    }
    const body=xml.getElementsByTagNameNS(NS,'body')[0],section=[...body.children].find(e=>e.localName==='sectPr');
    if(m.content==='participants')for(const node of [...body.children])if(node!==section)node.remove();
    const add=node=>body.insertBefore(node,section||null);
    if(m.participants.length){
      add(paragraph(xml,'Élèves participants — '+m.label,{bold:true,pageBreak:m.content!=='participants'}));add(paragraph(xml,m.dateLabel));
      const table=element(xml,'tbl'),props=element(xml,'tblPr'),borders=element(xml,'tblBorders');
      for(const side of ['top','left','bottom','right','insideH','insideV']){const b=element(xml,side);b.setAttributeNS(NS,'w:val','single');b.setAttributeNS(NS,'w:sz','4');b.setAttributeNS(NS,'w:color','D9D9D9');borders.append(b);}props.append(borders);const layout=element(xml,'tblLayout');layout.setAttributeNS(NS,'w:type','fixed');const tw=element(xml,'tblW');tw.setAttributeNS(NS,'w:w','10700');tw.setAttributeNS(NS,'w:type','dxa');props.append(layout,tw);table.append(props);const widths=[4000,4000,2700],grid=element(xml,'tblGrid');for(const width of widths){const col=element(xml,'gridCol');col.setAttributeNS(NS,'w:w',String(width));grid.append(col);}table.append(grid);
      [['Nom','Prénom','Classe'],...m.participants.map(p=>[p.last_name,p.first_name,p.division])].forEach((cells,i)=>{const row=element(xml,'tr');if(i===0){const pr=element(xml,'trPr');pr.append(element(xml,'tblHeader'));row.append(pr);}cells.forEach((text,j)=>{const cell=element(xml,'tc'),cp=element(xml,'tcPr'),cw=element(xml,'tcW');cw.setAttributeNS(NS,'w:w',String(widths[j]));cw.setAttributeNS(NS,'w:type','dxa');cp.append(cw);cell.append(cp,paragraph(xml,text,{bold:i===0}));row.append(cell);});table.append(row);});add(table);add(paragraph(xml,''));
    }
    zip.file('word/document.xml',new XMLSerializer().serializeToString(xml));
    return zip.generateAsync({type:'blob',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',compression:'DEFLATE'});
  }
  const cleanPdfText=value=>String(value??'').replace(/[\u202f\u00a0]/g,' ').replace(/[\u2010-\u2014]/g,'-').replace(/\u2026/g,'...');
  function wrap(text,font,size,width) {
    const lines=[];
    for(const paragraph of cleanPdfText(text).split('\n')){
      let line='';for(const word of paragraph.split(/\s+/)){
        if(font.widthOfTextAtSize(word,size)>width){if(line){lines.push(line);line='';}let part='';for(const char of word){if(font.widthOfTextAtSize(part+char,size)>width){lines.push(part);part='';}part+=char;}line=part;}
        else if(line&&font.widthOfTextAtSize(line+' '+word,size)>width){lines.push(line);line=word;}else line+=(line?' ':'')+word;
      }lines.push(line);
    }return lines;
  }
  async function pdf(m) {
    const PDFLib=await EpsLazyScripts.ensure('PDFLib','assets/vendor/pdf-lib-1.17.1.min.js','Le module PDF n’a pas pu être chargé. Vérifiez la connexion ou préparez la copie hors connexion.');
    const {PDFDocument,StandardFonts,rgb}=PDFLib,doc=m.content==='participants'?await PDFDocument.create():await PDFDocument.load(await template('formulaire-sortie.pdf'));
    const font=await doc.embedFont(StandardFonts.Helvetica),bold=await doc.embedFont(StandardFonts.HelveticaBold),page=m.content==='participants'?null:doc.getPage(0),overflow=[];
    const boxes=[[99.02,129.14],[149.18,179.18],[199.22,229.34],[248.42,278.57],[298.61,328.61],[348.65,371.5],[418.85,454.27],[474.31,526.87],[546.91,576.91],[596.95,632.38]];
    try {
      if(page)fields.forEach((field,i)=>{const [top,bottom]=boxes[i],x=i===5?252:218,width=560-x,lines=wrap(m.values[field],font,10,width),capacity=Math.max(1,Math.floor((bottom-top-4)/12));
        if(lines.length>capacity){overflow.push([field,m.values[field]]);lines.splice(Math.max(0,capacity-1),lines.length,'Suite en annexe');}
        lines.forEach((text,n)=>page.drawText(text,{x,y:841.92-top-13-n*12,size:10,font,color:rgb(0,0,0)}));
      });
      let annex=null,y=0;
      const newPage=title=>{annex=doc.addPage([595.32,841.92]);y=800;annex.drawText(title,{x:32,y,size:14,font:bold});y-=25;};
      const line=(text,strong=false)=>{if(!annex||y<48)newPage('Annexe — '+m.date);annex.drawText(cleanPdfText(text),{x:32,y,size:10,font:strong?bold:font});y-=15;};
      if(overflow.length){newPage('Compléments au formulaire');for(const [field,text] of overflow){line(({location:'Lieu et contact',departure:'Départ',return:'Retour',responsible:'Responsable',phone:'Téléphone',context:'Cadre',objectives:'Objectifs',classes:'Classes',teachers:'Accompagnateurs',expenses:'Dépenses et transport'})[field],true);wrap(text,font,10,530).forEach(t=>line(t));y-=10;}}
      if(m.participants.length){newPage('Liste des élèves participants');wrap(m.label+' — '+m.dateLabel,font,10,530).forEach(t=>line(t));y-=10;
        const head=()=>{for(const [text,x] of [['Nom',32],['Prénom',240],['Classe',440]])annex.drawText(text,{x,y,size:10,font:bold});y-=20;};head();
        for(const p of m.participants){const cols=[wrap(p.last_name,font,10,195),wrap(p.first_name,font,10,185),wrap(p.division,font,10,115)],height=Math.max(...cols.map(a=>a.length))*13+10;if(y-height<45){newPage('Élèves participants — suite');head();}cols.forEach((lines,i)=>lines.forEach((text,n)=>annex.drawText(text,{x:[32,240,440][i],y:y-n*13,size:10,font})));y-=height;}
      }
    } catch(error){if(/encode|WinAnsi/i.test(error.message))throw Error('Un caractère de cette fiche n’est pas pris en charge dans le PDF. Le téléchargement Word conserve le texte complet.');throw error;}
    return new Blob([await doc.save()],{type:'application/pdf'});
  }
  function filename(m,format){return (m.content==='form'?'formulaire-administration-':m.content==='participants'?'participants-administration-':'sortie-administration-')+m.date+'.'+format;}
  globalThis.AsAdministrationDocuments={model,recipients,docx,pdf,filename,defaults:Object.freeze(defaults),busAddress};
})();
