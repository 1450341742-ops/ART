import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeConfig,setDesktopConfig,publicConfig,complete,studioChat,generateReference,startVideo,checkVideo} from './providers.mjs';

test('Bailian adapters use separate endpoints and never expose credentials',async t=>{
  const original=globalThis.fetch;
  const config=normalizeConfig({provider:'bailian',key:'test-key',workspace:'ws-test123',retrieval:'aid-test123'});
  setDesktopConfig(config);
  t.after(()=>{globalThis.fetch=original;setDesktopConfig(undefined);});
  assert.equal(publicConfig().model,'qwen-plus');
  assert.equal(publicConfig().key,undefined);
  assert.throws(()=>normalizeConfig({...config,workspace:'evil.example.com'}));
  const received=[];
  const id='966cebcd-dedc-4962-af88-123456789012';
  globalThis.fetch=async (address,options)=>{
    const {hostname,pathname}=new URL(address);
    received.push({hostname,pathname,options});
    if (pathname.endsWith('completions')) {
      assert.equal(hostname,'ws-test123.cn-beijing.maas.aliyuncs.com');
      const body=JSON.parse(options.body);
      assert.equal(body.model,'qwen-plus');
      return Response.json({choices:[{message:{content:'教案建议'}}]});
    }
    if (pathname.endsWith('/responses')) {
      assert.equal(hostname,'ws-test123.cn-beijing.maas.aliyuncs.com');
      assert.deepEqual(JSON.parse(options.body).tools,[{type:'web_search'}]);
      return Response.json({output:[
        {type:'web_search_call',status:'completed',action:{sources:[{title:'花卉资料',url:'https://example.com/flower'}]}},
        {type:'message',role:'assistant',content:[{type:'output_text',text:'找到花卉资料。'}]}
      ]});
    }
    if (pathname.endsWith('knowledge/search')) {
      assert.equal(JSON.parse(options.body).agent_id,'aid-test123');
      return Response.json({data:{nodes:[{text:'教材内容',metadata:{doc_name:'教材.pdf'}}]}});
    }
    if (pathname.endsWith('multimodal-generation/generation')) return Response.json({output:{choices:[{message:{content:[{type:'image',image:'https://dashscope-a717.oss-cn-beijing.aliyuncs.com/output.png'}]}}]}});
    if (pathname.endsWith('output.png')) return new Response(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aSfcAAAAASUVORK5CYII=','base64'));
    if (pathname.endsWith('video-synthesis')) {
      const body=JSON.parse(options.body);
      assert.equal(body.parameters.audio,false);
      assert.equal(options.headers['X-DashScope-Async'],'enable');
      return Response.json({output:{task_id:id}});
    }
    if (pathname.endsWith(id)) return Response.json({output:{task_status:'SUCCEEDED',video_url:'https://dashscope-result-sh.oss-accelerate.aliyuncs.com/output.mp4'}});
    if (pathname.endsWith('output.mp4')) return new Response(Buffer.from('0000ftyp0000'));
    throw new Error(pathname);
  };
  assert.equal((await complete([{role:'user',content:'生成'}])).choices[0].message.content,'教案建议');
  const history=[{role:'user',content:'画什么'}];
  assert.equal((await studioChat('web',history)).sources[0].title,'花卉资料');
  assert.equal((await studioChat('knowledge',history)).sources[0].title,'教材.pdf');
  const image=await generateReference('原创图');
  assert.equal(image,'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aSfcAAAAASUVORK5CYII=');
  assert.equal((await startVideo(image,'缓慢转动')).id,id);
  assert.deepEqual(await checkVideo(id),{status:'SUCCEEDED'});
  assert.equal((await checkVideo(id,true)).toString(),'0000ftyp0000');
  assert.ok(received.filter(x=>x.pathname.startsWith('/output.')).every(x=>!x.options.headers));
});

