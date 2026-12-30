// Cliente MCP de Halta Camp. Las consultas se realizan solo al solicitarlas el usuario.
export function parseRpc(text) {
  try { return JSON.parse(text); } catch {}
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith('data:')) {
      try { const value=JSON.parse(line.slice(5).trim()); if(value.id!==undefined)return value; } catch {}
    }
  }
  throw Error('Halta devolvió una respuesta que no se reconoce.');
}
export function normalizePlaces(result,type) {
  return (Array.isArray(result?.places)?result.places:[]).filter(p=>
    p && Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat)<=90 && Math.abs(p.lon)<=180
  ).map(p=>{
    const tags=p.tags||{}, labels=[];
    if(tags.drinking_water==='yes'||type==='water')labels.push('Agua');
    if(tags.power_supply==='yes'||tags.electricity==='yes')labels.push('Electricidad');
    if(tags.sanitary_dump_station==='yes'||type==='dump_station')labels.push('Vaciado');
    if(type==='lpg')labels.push('GLP');
    const category=type==='campsite'?'Camping':type==='motorhome_stop'?'Área AC':'Otro';
    const icono=type==='campsite'?'camping':type==='motorhome_stop'?'autocaravana':'punto';
    const source=typeof p.osmUrl==='string'&&/^https:\/\/(www\.)?openstreetmap\.org\/(node|way|relation)\/\d+/.test(p.osmUrl)?p.osmUrl:'https://www.openstreetmap.org/';
    return {nombre:String(p.name||p.kind||'Punto Halta').slice(0,120),lat:p.lat,lon:p.lon,categoria:category,icono,
      descripcion:['Fuente: Halta Camp · © OpenStreetMap contributors',source,
        labels.length?'Servicios indicados: '+labels.join(', '):'Servicios sin datos',
        tags.fee==='yes'?'De pago':tags.fee==='no'?'Gratuito':'Tarifa sin datos',
        p.near?'Cerca de '+p.near:'',tags.access&&tags.access!=='yes'?'Acceso: '+tags.access:''
      ].filter(Boolean).join('\n'),distanceKm:p.distanceKm,services:labels,source};
  });
}
export function createHaltaClient(fetcher=globalThis.fetch) {
  let session='',version='2025-06-18',counter=0,ready=null;
  async function rpc(method,params,notification=false) {
    const id=++counter,headers={'Content-Type':'application/json','Accept':'application/json, text/event-stream','MCP-Protocol-Version':version};
    if(session)headers['Mcp-Session-Id']=session;
    const body={jsonrpc:'2.0',method,...(params?{params}:{}),...(!notification?{id}:{})};
    let res;
    try {res=await fetcher('https://mcp.halta.camp/public',{method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(25000)});}
    catch {throw Error('No se pudo conectar con Halta. Comprueba la conexión o la disponibilidad del servicio.');}
    if(!res.ok)throw Error('Halta respondió con error '+res.status+'. Puede haberse agotado el límite compartido.');
    const sid=res.headers.get('Mcp-Session-Id');if(sid)session=sid;
    if(notification)return;
    const value=parseRpc(await res.text());
    if(value.error)throw Error(value.error.message||'Error de Halta.');
    return value.result;
  }
  async function init(){
    if(!ready)ready=(async()=>{
      const result=await rpc('initialize',{protocolVersion:version,capabilities:{},clientInfo:{name:'AuIdoViajes',version:'1.0'}});
      if(result?.protocolVersion)version=result.protocolVersion;
      await rpc('notifications/initialized',null,true);
    })().catch(e=>{ready=null;session='';throw e});
    return ready;
  }
  return async (name,args)=>{
    await init();
    try {
      const result=await rpc('tools/call',{name,arguments:args});
      if(result?.isError)throw Error(result.content?.[0]?.text||'Error de Halta.');
      const raw=result?.structuredContent||JSON.parse(result?.content?.find(c=>c.type==='text')?.text||'{}');
      return raw;
    } catch(e){ready=null;session='';throw e}
  };
}
export function mountHalta({sidebar,getMap,previewImport,notify}) {
  if(!sidebar||document.getElementById('halta-open'))return;
  const open=document.createElement('button');open.type='button';open.id='halta-open';open.className='light';open.textContent='Buscar en Halta Camp';
  sidebar.prepend(open);
  const dlg=document.createElement('dialog');dlg.id='halta-dialog';dlg.style.cssText='width:min(850px,96vw);max-height:90vh;overflow:auto';
  dlg.innerHTML=`<h2>Buscar en Halta Camp</h2><p>Busca lugares alrededor del centro del mapa. Las distancias son en línea recta.</p>
    <form id="halta-search"><div class="toolbar"><input id="halta-query" placeholder="Localidad (opcional)" aria-label="Localidad"><button type="button" class="light" id="halta-locate">Localizar</button></div>
    <div class="toolbar"><label>Tipo <select id="halta-type"><option value="motorhome_stop">Área AC</option><option value="campsite">Camping</option><option value="dump_station">Vaciado</option><option value="water">Agua</option><option value="lpg">GLP</option></select></label>
    <label>Radio (km) <select id="halta-radius"><option>5</option><option selected>10</option><option>25</option><option>50</option></select></label><label>Servicio <select id="halta-service"><option value="">Cualquiera</option><option>Agua</option><option>Electricidad</option><option>Vaciado</option><option>GLP</option></select></label><button class="red">Buscar aquí</button></div></form>
    <div id="halta-map" style="height:300px;background:#eee;border-radius:8px"></div>
    <p id="halta-status" role="status"></p><div id="halta-results"></div>
    <p><small>Datos de Halta Camp y © OpenStreetMap contributors. Comprueba acceso, servicios y apertura antes de viajar.</small></p>
    <div class="toolbar"><button id="halta-save" class="red" type="button" disabled>Revisar y guardar seleccionados</button><button id="halta-close" type="button" class="light">Cerrar</button></div>`;
  document.body.append(dlg);
  const $=id=>dlg.querySelector('#'+id),status=$('halta-status'),results=$('halta-results');
  const call=createHaltaClient();let map=null,layer=null,found=[],busy=false;
  function selection(){ $('halta-save').disabled=busy||!results.querySelector('input:checked'); }
  function clear(){found=[];results.replaceChildren();layer?.clearLayers();selection()}
  open.onclick=()=>{
    if(!globalThis.L){notify('El mapa no está disponible.');return}
    const parent=getMap(),center=parent?.getCenter()||{lat:40,lng:-3},zoom=parent?.getZoom()||6;
    dlg.showModal();
    if(!map){
      map=L.map($('halta-map')).setView(center,zoom);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© OpenStreetMap contributors',maxZoom:19}).addTo(map);
      layer=L.layerGroup().addTo(map);
    }else map.setView(center,zoom);
    clear();status.textContent='Mueve el mapa si lo necesitas y pulsa Buscar aquí.';
    requestAnimationFrame(()=>map.invalidateSize());
  };
  $('halta-close').onclick=()=>dlg.close();
  async function run(fn){
    if(busy)return;busy=true;selection();
    try{await fn()}catch(e){status.textContent=e.message}
    finally{busy=false;selection()}
  }
  $('halta-locate').onclick=()=>run(async()=>{
    const query=$('halta-query').value.trim();if(!query){status.textContent='Escribe una localidad.';return}
    status.textContent='Localizando…';
    const data=await call('geocode',{query,limit:1});
    const p=(data.results||data.places||data.matches||data.candidates||[])[0];
    if(!p||!Number.isFinite(p.lat)||!Number.isFinite(p.lon))throw Error('No se encontró la localidad.');
    clear();map.setView([p.lat,p.lon],11);status.textContent='Centro actualizado. Pulsa Buscar aquí.';
  });
  $('halta-search').onsubmit=e=>{e.preventDefault();run(async()=>{
    clear();const c=map.getCenter(),type=$('halta-type').value;
    status.textContent='Buscando en Halta…';
    const data=await call('nearby_places',{lat:c.lat,lon:c.lng,type,radiusKm:Number($('halta-radius').value),limit:30});
    const service=$('halta-service').value;
    found=normalizePlaces(data,type).filter(p=>!service||p.services.includes(service));
    found.forEach((p,i)=>{
      const row=document.createElement('label'),check=document.createElement('input');
      check.type='checkbox';check.value=String(i);check.addEventListener('change',selection);
      row.append(check,document.createTextNode(' '+p.nombre+(Number.isFinite(p.distanceKm)?' · '+p.distanceKm+' km':'')+' · '+(p.services.join(', ')||'Sin datos de servicios')));
      results.append(row);
      const label=document.createElement('span');label.textContent=p.nombre;
      const marker=L.marker([p.lat,p.lon]).bindPopup(label).addTo(layer);
      row.addEventListener('dblclick',()=>marker.openPopup());
    });
    status.textContent=found.length+' lugares encontrados. Selecciona los que quieras guardar.'+(data.closedPlaces?.length?' Hay lugares cerrados excluidos.':'');
  })};
  $('halta-save').onclick=()=>run(async()=>{
    const selected=[...results.querySelectorAll('input:checked')].map(c=>found[Number(c.value)]).filter(Boolean);
    if(!selected.length)return;
    dlg.close();
    try {await previewImport(selected,{status:document.getElementById('places-status'),fileName:'Halta Camp'});}
    catch(e){notify(e.message)}
  });
}

