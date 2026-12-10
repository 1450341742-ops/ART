import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createStudioServer} from './server.mjs';
import {makePptx} from './pptx.mjs';
import {readBrief,sampleLesson,validLesson} from './agent.mjs';

test('validates course inputs and lesson structure',()=>{
  assert.deepEqual(readBrief({theme:' 郁金香 ',medium:'素描',level:'儿童入门',minutes:45}),
    {theme:'郁金香',medium:'素描',level:'儿童入门',minutes:45});
  assert.throws(()=>readBrief({theme:'花',medium:'toString',level:'儿童入门',minutes:45}));
  assert.ok(validLesson(sampleLesson()));
  assert.ok(!validLesson({...sampleLesson(),steps:[]}));
});

test('exports editable text and optional reference images',async()=>{
  const pptx=await makePptx({...sampleLesson(),title:'写生 & 光 < 影'},{front:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aSfcAAAAASUVORK5CYII='});
  assert.equal(pptx.readUInt32LE(),0x04034b50);
  assert.match(pptx.toString(),/ppt\/theme\/theme1\.xml/);
  assert.match(pptx.toString(),/relationships\/theme/);
  assert.match(pptx.toString(),/<a:t>写生 &amp; 光 &lt; 影<\/a:t>/);
  assert.match(pptx.toString(),/ppt\/media\/[^<\s]+\.png/);
});

test('serves the workbench, sample, and PPTX endpoint',async()=>{
  const server=createStudioServer();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  try {
    const page=await fetch(base);
    assert.match(await page.text(),/今天画什么/);
    assert.equal((await fetch(base+'/app.js')).status,200);
    const studio=await fetch(base+'/studio3d');
    assert.equal(studio.status,200);
    assert.match(await studio.text(),/3D 写生观察/);
    const {lesson}=await (await fetch(base+'/api/sample')).json();
    const post=(path,body,headers={})=>fetch(base+path,{method:'POST',
      headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
    assert.equal((await post('/api/pptx',{lesson:{} })).status,400);
    assert.equal((await post('/api/pptx',{lesson},{Origin:'http://other.test'})).status,403);
    const response=await post('/api/pptx',{lesson});
    assert.equal(response.status,200);
    assert.match(response.headers.get('content-type'),/presentationml/);
    assert.equal(Buffer.from(await response.arrayBuffer()).readUInt32LE(),0x04034b50);
  } finally { await new Promise(resolve=>server.close(resolve)); }
});

test('returns the local plan and protects the desktop loopback endpoint',async()=>{
  const {once} = await import('node:events');
  const {planWorkspace} = await import('./agent.mjs');
  const server = createStudioServer({desktopToken:'test-desktop-token'});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  try {
    const origin = 'http://127.0.0.1:'+server.address().port;
    assert.equal((await fetch(origin)).status,403);
    const headers = {'Content-Type':'application/json','X-Sketch-Desktop':'test-desktop-token'};
    const brief = {theme:'花瓣观察',medium:'素描',level:'儿童入门',minutes:45};
    const result = await planWorkspace('完成写生课件',brief,false);
    assert.equal(result.source,'local');
    assert.deepEqual(result.plan.map(step=>step.tool),['lesson','image','classroom','export']);
    const error = await fetch(origin+'/api/plan',{method:'POST',headers,body:JSON.stringify({goal:' ',brief})});
    assert.equal(error.status,400);
    const page = await fetch(origin,{headers});
    assert.match(await page.text(),/Agent 工作台/);
  } finally {await new Promise(resolve=>server.close(resolve));}
});


import {findPhotos,loadPhoto} from './photos.mjs';

test('keeps photo attribution and rejects untrusted image downloads',async()=>{
  const original=globalThis.fetch;
  let count=0;
  globalThis.fetch=async url=>{
    count++;
    assert.equal(url.hostname,'commons.wikimedia.org');
    assert.match(url.searchParams.get('gsrsearch'),/tulip.*side profile/);
    return Response.json({query:{pages:[
      {index:1,title:'File:Tulip.jpg',imageinfo:[{
        mime:'image/jpeg',thumburl:'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a/Tulip.jpg/1000px-Tulip.jpg',
        descriptionurl:'https://commons.wikimedia.org/wiki/File:Tulip.jpg',
        extmetadata:{Artist:{value:'<b>Example author</b>'},LicenseShortName:{value:'CC BY 4.0'}}
      }]},
      {index:2,title:'File:External.jpg',imageinfo:[{mime:'image/jpeg',thumburl:'https://example.org/x.jpg'}]}
    ]}});
  };
  try {
    const [photo,...others]=await findPhotos('郁金香写生','side');
    assert.deepEqual(others,[]);
    assert.equal(photo.artist,'Example author');
    assert.equal(photo.license,'CC BY 4.0');
    assert.equal(photo.angle,'side');
    await assert.rejects(loadPhoto('https://example.org/foreign.jpg'),/图库/);
    assert.equal(count,1);
  } finally {globalThis.fetch=original;}
});
