// Consulta puntual a Halta Camp mediante MCP público. No guarda datos automáticamente.
export const HALTA_URL='https://mcp.halta.camp/public';
export function decodeMcp(text){
 const raw=text.trim();
 if(!raw) return null;
 try{return JSON.parse(raw)}catch{}
 const events=raw.split(/\r?\n\r?\n/);
 for(const event of events){
  const data=event.split(/\r?\n/).filter(l=>l.startsWith('data:')).map(l=>l.slice(5).trimStart()).join('\n');
  if(data){try{const value=JSON.parse(data);if(value.id!==undefined||value.error)return value}catch{}}
 }
 throw new Error('Respuesta de Halta no reconocida.');
}
export function unpackPlaces(message){
 if(message?.error)throw new Error(message.error.message||'Error de Halta.');
 if(message?.result?.isError)throw new Error('Halta no pudo completar la consulta.');
 const result=message?.result;
 let data=result?.structuredContent;
 if(!data){
  const content=result?.content?.find(c=>c.type==='text')?.text;
  if(!content)throw new Error('Halta no ha devuelto datos.');
  try{data=JSON.parse(content)}catch{throw new Error('Formato de datos de Halta no reconocido.')}
 }
 if(!Array.isArray(data.places))throw new Error('La respuesta no contiene una lista de lugares.');
 return {places:data.places.filter(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180),attribution:data.attribution||'© OpenStreetMap contributors',note:data.emptyNote||''};
}
export async function searchHalta({lat,lon,type,radiusKm=10},fetcher=fetch){
 if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)throw new Error('Centro de mapa no válido.');
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
 let session='',version='2025-06-18';
 async function send(body){
  const headers={'Content-Type':'application/json','Accept':'application/json, text/event-stream','MCP-Protocol-Version':version};
  if(session)headers['Mcp-Session-Id']=session;
  const response=await fetcher(HALTA_URL,{method:'POST',headers,body:JSON.stringify(body),signal:controller.signal});
  if(!response.ok)throw new Error('Halta respondió HTTP '+response.status+'. Prueba más tarde.');
  session=response.headers.get('Mcp-Session-Id')||session;
  return decodeMcp(await response.text());
 }
 try{
  const init=await send({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:version,capabilities:{},clientInfo:{name:'au-ido-viajes',version:'1.0'}}});
  if(init?.error)throw new Error(init.error.message||'No se pudo iniciar Halta.');
  version=init?.result?.protocolVersion||version;
  await send({jsonrpc:'2.0',method:'notifications/initialized'});
  const response=await send({jsonrpc:'2.0',id:2,method:'tools/call',params:{name:'nearby_places',arguments:{lat,lon,type,radiusKm,limit:30,source:'osm'}}});
  return unpackPlaces(response);
 }finally{clearTimeout(timer)}
}
export function mountHalta(map,{onSave,canSave=()=>false}={}){
 const layer=L.layerGroup().addTo(map);
 const panel=document.createElement('section');panel.className='panel halta-panel';
 const heading=document.createElement('h3');heading.textContent='Buscar con Halta Camp';
 const help=document.createElement('p');help.className='small';help.textContent='Centra el mapa en la zona deseada. Al buscar se envían las coordenadas del centro a Halta Camp.';
 const kind=document.createElement('select');kind.setAttribute('aria-label','Tipo de lugar');
 for(const [value,label] of [['motorhome_stop','Áreas de autocaravanas'],['campsite','Campings'],['dump_station','Vaciado'],['water','Agua potable'],['fuel','Gasolineras'],['lpg','GLP']])kind.add(new Option(label,value));
 const radius=document.createElement('select');radius.setAttribute('aria-label','Radio en km');
 for(const n of [5,10,20,50])radius.add(new Option(n+' km',String(n)));radius.value='10';
 const search=document.createElement('button');search.type='button';search.className='red';search.textContent='Buscar en el centro';
 const clear=document.createElement('button');clear.type='button';clear.className='light';clear.textContent='Quitar resultados';
 const status=document.createElement('p');status.className='small';status.setAttribute('role','status');
 const list=document.createElement('div');
 const tools=document.createElement('div');tools.className='toolbar';tools.append(kind,radius,search,clear);
 panel.append(heading,help,tools,status,list);
 const host=document.getElementById('mapSidebar');host.prepend(panel);
 let busy=false,epoch=0;
 function reset(){epoch++;layer.clearLayers();list.replaceChildren();status.textContent='';}
 clear.onclick=reset;
 search.onclick=async()=>{
  if(busy)return;
  reset();const token=epoch,center=map.getCenter(),type=kind.value;
  busy=true;search.disabled=true;status.textContent='Consultando Halta Camp…';
  try{
   const result=await searchHalta({lat:Number(center.lat.toFixed(3)),lon:Number(center.lng.toFixed(3)),type,radiusKm:Number(radius.value)});
   if(token!==epoch)return;
   status.textContent=result.places.length+' lugares. '+result.attribution+' · Halta Camp. '+result.note;
   for(const p of result.places){
    const name=String(p.name||p.kind||'Lugar sin nombre').slice(0,120);
    const marker=L.circleMarker([p.lat,p.lon],{radius:7,color:'#1565c0',fillOpacity:0.8}).addTo(layer);
    const popup=document.createElement('div');const title=document.createElement('strong');title.textContent=name;popup.append(title);
    const detail=document.createElement('p');detail.textContent=(Number.isFinite(p.distanceKm)?p.distanceKm.toFixed(1)+' km en línea recta. ':'')+'Datos de OpenStreetMap · Halta Camp';popup.append(detail);
    marker.bindPopup(popup);
    const row=document.createElement('div');row.className='toolbar';
    const focus=document.createElement('button');focus.type='button';focus.className='light';focus.textContent=name;focus.onclick=()=>{map.setView([p.lat,p.lon],14);marker.openPopup()};
    row.append(focus);
    if(canSave()&&onSave){
     const add=document.createElement('button');add.type='button';add.className='light';add.textContent='Preparar guardado';
     add.onclick=()=>{if(canSave())onSave({nombre:name,lat:p.lat,lon:p.lon,descripcion:'Fuente: Halta Camp / OpenStreetMap. Verificar acceso y servicios.'},type)};
     row.append(add);
    }
    list.append(row);
   }
  }catch(error){if(token===epoch)status.textContent='No se pudo consultar Halta. '+(error.name==='AbortError'?'Tiempo de espera agotado.':error.message)+' Comprueba la conexión o las restricciones del navegador.'}
  finally{busy=false;search.disabled=false}
 };
 return {reset};
}
