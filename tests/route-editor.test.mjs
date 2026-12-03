import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {validateTravelData,makeTravelBackup,travelRestoreRows} from '../lib/travel-backup.mjs';
const source=await readFile(new URL('../viajes/viajes.js',import.meta.url),'utf8');
const dist=source.slice(source.indexOf('function pointAlongRoute'),source.indexOf('function pointsForRoute'));
const stops=source.slice(source.indexOf('function routeStopFromPoint'),source.indexOf('function routeStopChanged'));
const {initialRouteStops}=new Function(dist+stops+';return {initialRouteStops}')();
test('Los puntos cercanos no se incorporan automáticamente a tramos antiguos',()=>{const route={coords:[[39,-1],[39,-0.5]]},points=[{lat:39,lon:-.75,nombre:'Cercano'}];const list=initialRouteStops(route,points);assert.equal(list.length,2)});
test('Las paradas elegidas mantienen el orden guardado aunque cambie la lista de waypoints',()=>{const route={coords:[[39,-1],[39,-.5]],routeStops:[{lat:39,lon:-1,label:'Origen',pointId:null},{lat:39,lon:-.6,label:'B',pointId:'b'},{lat:39,lon:-.8,label:'A',pointId:'a'},{lat:39,lon:-.5,label:'Destino',pointId:null}]},points=[{lat:39,lon:-.8,nombre:'A',routePointId:'a'},{lat:39,lon:-.6,nombre:'B',routePointId:'b'}];assert.deepEqual(initialRouteStops(route,points).map(x=>x.label),['Origen','B','A','Destino'])});
test('En tramos anteriores solo se incorporan los puntos asociados',()=>{const route={coords:[[39,-1],[39,-.5]],waypointIds:['a']},points=[{lat:39,lon:-.7,nombre:'A',routePointId:'a'},{lat:39,lon:-.8,nombre:'Cercano'}];assert.deepEqual(initialRouteStops(route,points).map(x=>x.label),['Origen del trazado','A','Destino del trazado'])});
const start=source.indexOf('async function recalculateEditedSection'),end=source.indexOf("$('routeEditAddSaved').onclick",start);
const calc=source.slice(start,end);
async function runCalc(fail=false){
 const fields={};for(const [k,v] of Object.entries({routeEditKey:'key',routeEditLength:'7.42',routeEditWidth:'2.4',routeEditHeight:'3',routeEditWeight:'3.5'}))fields[k]={value:v};for(const k of ['routeEditSave','routeEditCalculate','routeEditRemember','routeEditAvoidTolls','routeEditAvoidFerries'])fields[k]={checked:false,disabled:false};const edit={mode:'edit',coords:[[39,-1],[39,-.5]],stops:[{lat:39,lon:-1},{lat:39,lon:-.6},{lat:39,lon:-.8},{lat:39,lon:-.5}]},c={edit,fields,fail};
 const run=new Function('c',`let routeEdit=c.edit,routeEditBusy=false;const $=id=>c.fields[id],editRouteStatus=s=>c.status=s,drawMap=()=>{},updateRememberedOrsKey=()=>{},fetch=async(url,opts)=>{c.body=JSON.parse(opts.body);return c.fail?{ok:false,status:503,json:async()=>({})}:{ok:true,json:async()=>({features:[{geometry:{type:'LineString',coordinates:c.body.coordinates}}]})}};${calc};return recalculateEditedSection(routeEdit,null,[],null);`);await run(c);return c;
}
test('El planificador recibe todos los puntos en el orden seleccionado',async()=>{const c=await runCalc();assert.deepEqual(c.body.coordinates,[[-1,39],[-.6,39],[-.8,39],[-.5,39]]);assert.equal(c.edit.recalculated,true)});
test('Un fallo del servicio conserva el trazado anterior',async()=>{const c=await runCalc(true);assert.deepEqual(c.edit.coords,[[39,-1],[39,-.5]]);assert.equal(c.edit.recalculated,false);assert.match(c.status,/503/)});

test('El waypoint se guarda de inmediato sin modificar el tramo',async()=>{
 const begin=source.indexOf("$('waypointForm').onsubmit="),end=source.indexOf("\ndocument.addEventListener('click',async e=>{",begin),code=source.slice(begin,end),trip={id:'trip',data:{rutas:[{nombre:'original',coords:[[39,-1],[40,-2]]}],waypoints:[]}},fields={};
 for(const [k,v] of Object.entries({waypointName:'Nuevo',waypointDescription:'',waypointLat:'39.5',waypointLon:'-1.5',waypointIcon:'punto'}))fields[k]={value:v};
 for(const k of ['waypointForm','waypointError','waypointSave','waypointMove','waypointDelete','waypointCancel','waypointEditor','mapInfo'])fields[k]={textContent:'',disabled:false,close(){}};
 const c={trip,fields};
 const run=new Function('c',`let waypointDraft={tripId:'trip',index:null,routeTarget:null,routeTripId:'trip'},routeEdit={mode:'edit',tripId:'trip'},selectedMapTrip=null,chosenId='trip';const waypointIcons={punto:'x'},$=id=>c.fields[id],getSelected=()=>c.trip,owns=()=>true,saveTravel=async(t,data)=>{t.data=data},insertRouteStop=i=>c.added=i,drawMap=()=>{},crypto={randomUUID:()=> 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'};${code};return c.fields.waypointForm.onsubmit({preventDefault(){}});`);await run(c);assert.equal(c.trip.data.waypoints[0].nombre,'Nuevo');assert.equal(c.added,0);assert.equal(c.trip.data.rutas[0].nombre,'original');assert.deepEqual(c.trip.data.rutas[0].coords,[[39,-1],[40,-2]]);
});

test('Las flechas y quitar modifican solo paradas intermedias',()=>{
 const begin=source.indexOf("$('routeEditStops').addEventListener('click'"),end=source.indexOf("\n$('routeEditSuggestions').addEventListener",begin),code=source.slice(begin,end),c={handler:null,edit:{mode:'edit',stops:[{label:'Origen'},{label:'A'},{label:'B'},{label:'Destino'}],target:null}};
 const init=new Function('c',`let routeEdit=c.edit,routeEditBusy=false,mapCreateMode='';const $=()=>({addEventListener:(name,fn)=>c.handler=fn}),renderRouteStops=()=>{},drawMap=()=>{},editRouteStatus=()=>{},routeStopChanged=()=>{};${code}`);init(c);
 const click=dataset=>c.handler({target:{closest:()=>({dataset})}});click({stopDown:'1'});assert.deepEqual(c.edit.stops.map(x=>x.label),['Origen','B','A','Destino']);click({stopRemove:'1'});assert.deepEqual(c.edit.stops.map(x=>x.label),['Origen','A','Destino']);click({stopRemove:'0'});assert.equal(c.edit.stops.length,3);
});

test('Añadir un punto y cambiar origen o destino conserva el orden de los demás',()=>{
 const begin=source.indexOf('function insertRouteStop'),end=source.indexOf('\nfunction resizeExpandedMap',begin),code=source.slice(begin,end),pts=[{lat:39,lon:-.7,nombre:'Nueva parada'},{lat:38,lon:-1,nombre:'Nuevo origen'},{lat:40,lon:-.4,nombre:'Nuevo destino'}],c={edit:{mode:'edit',stops:[{label:'Origen'},{label:'A'},{label:'Destino'}],target:null},points:pts};
 const run=new Function('c',`let routeEdit=c.edit,routeEditBusy=false,mapCreateMode='';const getSelected=()=>({data:{waypoints:c.points}}),routeStopFromPoint=(p,i)=>({lat:p.lat,lon:p.lon,label:p.nombre,pointIndex:i}),routeStopChanged=()=>{},editRouteStatus=()=>{};${code};return insertRouteStop`)(c);
 run(0);assert.deepEqual(c.edit.stops.map(x=>x.label),['Origen','A','Nueva parada','Destino']);c.edit.target=0;run(1);c.edit.target=c.edit.stops.length-1;run(2);assert.deepEqual(c.edit.stops.map(x=>x.label),['Nuevo origen','A','Nueva parada','Nuevo destino']);
});

test('El orden de puntos se conserva en las copias y se rechazan datos inválidos',()=>{
 const id='11111111-1111-4111-8111-111111111111',route={nombre:'Tramo',coords:[[39,-1],[40,-2]],routeStops:[{lat:39,lon:-1,label:'Origen',pointId:null},{lat:39.5,lon:-1.5,label:'Parada',pointId:id},{lat:40,lon:-2,label:'Destino',pointId:null}]},data={nombre:'Viaje',rutas:[route]};
 validateTravelData(data);const backup=makeTravelBackup([{id,owner_id:'yo',data}],'yo'),restored=travelRestoreRows(backup,[],'yo',()=>id);assert.deepEqual(restored[0].data.rutas[0].routeStops.map(p=>p.label),['Origen','Parada','Destino']);assert.throws(()=>validateTravelData({nombre:'Viaje',rutas:[{...route,routeStops:[{lat:100,lon:0,label:'Error'}]}]}));
});

test('Cambiar una parada permite sustituirla por un waypoint conservando el resto',()=>{const begin=source.indexOf('function insertRouteStop'),end=source.indexOf('\nfunction resizeExpandedMap',begin),code=source.slice(begin,end),c={edit:{mode:'edit',stops:[{label:'Origen'},{label:'Antigua'},{label:'Destino'}],target:1},points:[{lat:39,lon:-1,nombre:'Nueva'}]};const run=new Function('c',`let routeEdit=c.edit,routeEditBusy=false,mapCreateMode='route-edit-pick-existing';const getSelected=()=>({data:{waypoints:c.points}}),routeStopFromPoint=(p,i)=>({lat:p.lat,lon:p.lon,label:p.nombre,pointIndex:i}),routeStopChanged=()=>{},editRouteStatus=()=>{};${code};return insertRouteStop`)(c);run(0);assert.deepEqual(c.edit.stops.map(x=>x.label),['Origen','Nueva','Destino']);assert.equal(c.edit.target,null)});
