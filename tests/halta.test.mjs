import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeMcp,unpackPlaces,searchHalta} from '../viajes/halta.mjs';

test('Halta decodifica JSON y eventos SSE',()=>{
 assert.deepEqual(decodeMcp('data: {"jsonrpc":"2.0","id":2,"result":{}}\n\n').result,{});
 assert.equal(decodeMcp(''),null);
});
test('Halta valida coordenadas y conserva atribución',()=>{
 const r=unpackPlaces({result:{content:[{type:'text',text:JSON.stringify({places:[{lat:39,lon:2},{lat:100,lon:2}],attribution:'OSM'})}]}});
 assert.equal(r.places.length,1);assert.equal(r.attribution,'OSM');
 assert.throws(()=>unpackPlaces({error:{message:'fallo'}}),/fallo/);
});
test('Halta negocia sesión y consulta lugares sin guardar',async()=>{
 const calls=[];
 const fetcher=async(url,options)=>{
  const body=JSON.parse(options.body);calls.push({body,headers:options.headers});
  if(body.method==='initialize')return new Response(JSON.stringify({id:1,result:{protocolVersion:'2025-06-18'}}),{headers:{'Mcp-Session-Id':'test'}});
  if(body.method==='notifications/initialized')return new Response(null,{status:202});
  return new Response('data: '+JSON.stringify({id:2,result:{content:[{type:'text',text:JSON.stringify({places:[{lat:39,lon:2,name:'Área'}]})}]}})+'\n\n');
 };
 const r=await searchHalta({lat:39,lon:2,type:'motorhome_stop'},fetcher);
 assert.equal(r.places[0].name,'Área');assert.equal(calls.length,3);
 assert.equal(calls[2].headers['Mcp-Session-Id'],'test');
 assert.equal(calls[2].body.params.name,'nearby_places');
});
