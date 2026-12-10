// El diario se guarda en el viaje y hereda sus permisos y su copia de seguridad.
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function diaryLinks(value){const lines=String(value||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);if(lines.length>20)throw Error('Añade como máximo 20 enlaces por día.');return lines.map(line=>{if(line.length>2000)throw Error('Un enlace es demasiado largo.');let u;try{u=new URL(line)}catch{throw Error('Cada enlace debe ser una dirección web completa que empiece por https://.')}if(u.protocol!=='https:'||u.username||u.password)throw Error('Cada enlace debe empezar por https:// y no contener credenciales.');return u.href})}
export function diaryMarkdown(trip,entries){const lines=['# Diario de viaje: '+trip,'','Material para preparar reels o vídeos. Revisa los enlaces y los permisos antes de compartir.',''];for(const entry of [...entries].sort((a,b)=>a.fecha.localeCompare(b.fecha)||String(a.creado).localeCompare(String(b.creado)))){lines.push('## '+entry.fecha+(entry.titulo?' · '+entry.titulo:''),'');for(const [label,key] of [['Lugar','lugar'],['Experiencias','experiencias'],['Momentos destacados','momentos'],['Ideas para vídeos','ideas']])if(entry[key])lines.push('### '+label,'',entry[key],'');if(entry.enlaces?.length)lines.push('### Material enlazado','',...entry.enlaces.map((x,i)=>(i+1)+'. '+x),'')}return lines.join('\n')}
export function mountDiary({getTrip,owns,saveTravel,streetMapTiles,routeColor}){
 const panel=document.getElementById('panel-diario'),dialog=document.getElementById('diary-editor'),form=document.getElementById('diary-form');let draft=null,busy=false;
 const picker=document.getElementById('diary-place-picker');
 const placeStatus=document.getElementById('diary-place-status');
 let placeMap=null;
 const sorted=entries=>[...entries].sort((a,b)=>a.fecha.localeCompare(b.fecha)||String(a.creado).localeCompare(String(b.creado)));
 const safeLink=link=>{try{const u=new URL(link);return u.protocol==='https:'&&!u.username&&!u.password?u.href:''}catch{return ''}};
 function render(){const trip=getTrip();if(!trip)return;const entries=Array.isArray(trip.data.diario)?sorted(trip.data.diario):[];panel.innerHTML='<section class="panel"><h2>Diario del viaje</h2><p class="small">Anota lo vivido cada día, los momentos destacados y las ideas para tus vídeos. Los archivos permanecen en OneDrive; guarda aquí sus enlaces.</p><div class="toolbar">'+(owns(trip)?'<button type="button" class="red" data-diary-new>＋ Añadir día</button>':'')+(entries.length?'<button type="button" class="light" data-diary-export>Descargar diario para vídeos</button>':'')+'</div><p class="small">Los enlaces de OneDrive mantienen sus propios permisos. Revisa con quién compartes el archivo antes de enviar el diario.</p>'+(entries.length?entries.map(e=>'<article class="panel"><h3>'+esc(e.fecha)+(e.titulo?' · '+esc(e.titulo):'')+'</h3>'+(e.lugar?'<p><strong>Lugar:</strong> '+esc(e.lugar)+'</p>':'')+[['Experiencias','experiencias'],['Momentos destacados','momentos'],['Ideas para vídeos','ideas']].map(([label,key])=>e[key]?'<h4>'+label+'</h4><p class="note-text">'+esc(e[key])+'</p>':'').join('')+(e.enlaces?.length?'<h4>Fotos y vídeos enlazados</h4><ol>'+e.enlaces.map((link,i)=>safeLink(link)?'<li><a href="'+esc(safeLink(link))+'" target="_blank" rel="noopener noreferrer">Abrir archivo '+(i+1)+' ↗</a></li>':'<li>Enlace no válido</li>').join('')+'</ol>':'')+(owns(trip)?'<div class="toolbar"><button type="button" class="light" data-diary-edit="'+esc(e.id)+'">Editar</button><button type="button" class="light" data-diary-delete="'+esc(e.id)+'">Eliminar</button></div>':'')+'</article>').join(''):'<p>Todavía no hay días anotados.</p>')+'<p id="diary-status" role="status" class="small"></p></section>'}
 function open(entry){const trip=getTrip();if(!trip||!owns(trip))return;draft={tripId:trip.id,id:entry?.id||null,source:entry?JSON.stringify(entry):null};form.reset();placeStatus.hidden=true;for(const name of ['fecha','titulo','lugar','experiencias','momentos','ideas'])form.elements[name].value=entry?.[name]||'';form.elements.enlaces.value=(entry?.enlaces||[]).join('\n');document.getElementById('diary-form-error').textContent='';document.getElementById('diary-title').textContent=entry?'Editar día':'Añadir día al diario';dialog.showModal()}
 panel.addEventListener('click',async e=>{const trip=getTrip();if(!trip)return;if(e.target.closest('[data-diary-new]')){open();return}if(e.target.closest('[data-diary-export]')){const text=diaryMarkdown(trip.data.nombre,trip.data.diario||[]),blob=new Blob([text],{type:'text/markdown;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='diario-viaje.md';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return}const edit=e.target.closest('[data-diary-edit]'),del=e.target.closest('[data-diary-delete]');if(!edit&&!del)return;const item=(trip.data.diario||[]).find(x=>x.id===(edit?edit.dataset.diaryEdit:del.dataset.diaryDelete));if(!item||!owns(trip))return;if(edit){open(item);return}if(!confirm('¿Eliminar esta anotación del diario? Los archivos enlazados no se borrarán.'))return;try{await saveTravel(trip,{...trip.data,diario:trip.data.diario.filter(x=>x.id!==item.id)});render()}catch(x){document.getElementById('diary-status').textContent=x.message}});
 document.getElementById('diary-pick-place').onclick=()=>{
  const trip=getTrip();
  if(!draft||busy||trip?.id!==draft.tripId||!owns(trip)||picker.open)return;
  const points=(trip.data.waypoints||[]).filter(p=>p&&typeof p.nombre==='string'&&p.nombre.trim()&&
   Number.isFinite(p.lat)&&Math.abs(p.lat)<=90&&Number.isFinite(p.lon)&&Math.abs(p.lon)<=180);
  const bounds=points.map(p=>[p.lat,p.lon]);
  const routes=(trip.data.rutas||[]).flatMap((route,index)=>{
   const coords=route?.coords;
   if(!Array.isArray(coords)||coords.length<2||!coords.every(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Math.abs(p[0])<=90&&Number.isFinite(p[1])&&Math.abs(p[1])<=180))return [];
   return [{route,index,coords}];
  });
  placeStatus.hidden=true;
  if((!points.length&&!routes.length)||!window.L){
   placeStatus.textContent=!window.L?'No se ha podido cargar el mapa. Puedes escribir el lugar.':'Este viaje todavía no tiene puntos ni tramos guardados.';
   placeStatus.hidden=false;
   return;
  }
  const activeDraft=draft;
  document.getElementById('diary-place-hint').textContent=points.length
   ?'Pulsa un punto del viaje para usar su nombre.'
   :'Este viaje tiene tramos, pero aún no tiene puntos guardados. Puedes escribir el lugar en el diario.';
  picker.showModal();
  placeMap=L.map('diary-place-map');
  streetMapTiles().addTo(placeMap);
  for(const {route,index,coords} of routes){
   L.polyline(coords,{color:routeColor(index),weight:4,dashArray:route.straightFallback?'6 6':undefined})
    .bindTooltip(esc(route.nombre||'Tramo '+(index+1)))
    .addTo(placeMap);
   for(const coord of coords)bounds.push(coord);
  }
  for(const point of points){
   const name=point.nombre.trim();
   L.marker([point.lat,point.lon],{title:name,alt:name})
    .bindTooltip(esc(name))
    .on('click',()=>{
     const current=getTrip();
     if(draft===activeDraft&&current?.id===activeDraft.tripId&&owns(current))form.elements.lugar.value=name.slice(0,120);
     picker.close();
    })
    .addTo(placeMap);
  }
  placeMap.fitBounds(bounds,{padding:[24,24],maxZoom:15});
 };
 document.getElementById('diary-place-cancel').onclick=()=>picker.close();
 picker.addEventListener('close',()=>{placeMap?.remove();placeMap=null});
 document.getElementById('diary-cancel').onclick=()=>dialog.close();
 form.onsubmit=async e=>{e.preventDefault();if(!draft||busy)return;const trip=getTrip();if(!trip||trip.id!==draft.tripId||!owns(trip))return;const old=(trip.data.diario||[]).find(x=>x.id===draft.id);if(draft.id&&JSON.stringify(old)!==draft.source){document.getElementById('diary-form-error').textContent='Esta anotación ha cambiado. Cierra y vuelve a abrirla.';return}busy=true;document.getElementById('diary-save').disabled=true;try{const f=new FormData(form),fecha=String(f.get('fecha')||''),timestamp=Date.parse(fecha);if(!/^\d{4}-\d{2}-\d{2}$/.test(fecha)||!Number.isFinite(timestamp)||new Date(timestamp).toISOString().slice(0,10)!==fecha)throw Error('Selecciona una fecha válida.');const entry={id:old?.id||crypto.randomUUID(),fecha,titulo:String(f.get('titulo')||'').trim(),lugar:String(f.get('lugar')||'').trim(),experiencias:String(f.get('experiencias')||'').trim(),momentos:String(f.get('momentos')||'').trim(),ideas:String(f.get('ideas')||'').trim(),enlaces:diaryLinks(f.get('enlaces')),creado:old?.creado||new Date().toISOString(),actualizado:new Date().toISOString()};if(!entry.experiencias&&!entry.momentos&&!entry.ideas&&!entry.enlaces.length)throw Error('Añade alguna experiencia, momento, idea o enlace.');const all=trip.data.diario||[];await saveTravel(trip,{...trip.data,diario:old?all.map(x=>x.id===old.id?entry:x):[...all,entry]});dialog.close();render()}catch(x){document.getElementById('diary-form-error').textContent=x.message}finally{busy=false;document.getElementById('diary-save').disabled=false}};
 return {render};
}