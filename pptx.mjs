import {createRequire} from 'node:module';

const PptxGenJS=createRequire(import.meta.url)('pptxgenjs');
const palette=['F7C8D0','FBD472','BDE4D1','D7C9F6','B9DFFF'];

function paragraphs(value,limit) {
  const lines=String(value ?? '').replace(/\*\*|__|`/g,'').split(/\n+/)
    .map(line=>line.replace(/^\s*(?:#{1,6}\s+|[-*]\s+|>\s*)/,'').trim()).filter(Boolean);
  const groups=[];
  let group=[];
  let weight=0;
  for(const line of lines) {
    const characters=Array.from(line);
    for(let start=0;start<characters.length;start+=limit) {
      const part=characters.slice(start,start+limit).join('');
      const cost=Math.max(25,part.length);
      if(weight+cost>limit && group.length){groups.push(group);group=[];weight=0;}
      group.push(part);weight+=cost;
    }
  }
  if(group.length) groups.push(group);
  return groups;
}

function verifiedPhoto(photo) {
  const prefix=photo?.mime==='image/png'?'iVBORw0KGgo':photo?.mime==='image/jpeg'?'/9j/':'';
  if(!prefix || typeof photo.data!=='string' || photo.data.length>4_000_000 ||
      !photo.data.startsWith(prefix) || !/^[A-Za-z0-9+/]+=*$/.test(photo.data)) return null;
  const source=typeof photo.source==='string' && /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/i.test(photo.source)?photo.source:null;
  return {data:photo.mime+';base64,'+photo.data,source,credit:[photo.artist,photo.license].filter(x=>typeof x==='string').map(x=>x.slice(0,120)).join(' · ')};
}

function contain(data,x,y,w,h) {
  const bytes=Buffer.from(data.split(',')[1]??'','base64');
  let width,height;
  if(bytes.length>=24 && bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a') {
    width=bytes.readUInt32BE(16);height=bytes.readUInt32BE(20);
  } else {
    for(let offset=2;offset+9<bytes.length && bytes[offset]===255;) {
      const marker=bytes[offset+1];
      if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker)) {
        height=bytes.readUInt16BE(offset+5);width=bytes.readUInt16BE(offset+7);break;
      }
      const length=bytes.readUInt16BE(offset+2);
      if(length<2 || marker===218) break;
      offset+=2+length;
    }
  }
  if(!width || !height) return {x,y,w,h};
  const scale=Math.min(w/width,h/height);
  return {x:x+(w-width*scale)/2,y:y+(h-height*scale)/2,w:width*scale,h:height*scale};
}

export async function makeSlideDeck(title, slides) {
  const deck=new PptxGenJS();
  deck.layout='LAYOUT_WIDE';
  deck.title=title;
  deck.author='Sketch Bloom';
  deck.lang='zh-CN';
  deck.theme={headFontFace:'Microsoft YaHei',bodyFontFace:'Microsoft YaHei',lang:'zh-CN'};
  for(const [index,[heading,body,image,kicker]] of slides.entries()) {
    const media=typeof image==='string'?{data:'image/png;base64,'+image}:image;
    const lines=paragraphs(body,media?130:205);
    for(const [part,group] of (lines.length?lines:[[]]).entries()) {
      const page=deck.addSlide();
      const color=palette[index%palette.length];
      page.background={color:'FFF8E9'};
      page.addShape(deck.ShapeType.rect,{x:0,y:0,w:13.333,h:.21,line:{transparency:100},fill:{color}});
      page.addShape(deck.ShapeType.ellipse,{x:11.81,y:.38,w:.52,h:.52,line:{transparency:100},fill:{color}});
      page.addShape(deck.ShapeType.ellipse,{x:12.54,y:.62,w:.25,h:.25,line:{transparency:100},fill:{color:'FFB986'}});
      page.addText(kicker||'Sketch Bloom  /  写生课间',{x:.75,y:.46,w:10,h:.42,fontSize:14,bold:true,color:'655333',margin:0});
      page.addText(heading+(part?'（续）':''),{x:.75,y:1.03,w:11.75,h:.83,fontSize:34,bold:true,color:'352646',fit:'shrink',margin:0});
      const photoWidth=media?6.35:11.85;
      page.addShape(deck.ShapeType.roundRect,{x:.74,y:2.13,w:photoWidth,h:4.53,rectRadius:.2,line:{color,transparency:35},fill:{color:'FFFEF9'}});
      page.addText(group.join('\n'),{x:1.04,y:2.49,w:photoWidth-.6,h:3.87,fontSize:media?19:22,
        color:'3D3449',margin:0,fit:'shrink',valign:'top',breakLine:false,paraSpaceAfter:10});
      if(media) {
        page.addShape(deck.ShapeType.roundRect,{x:7.4,y:2.13,w:5.19,h:4.53,line:{transparency:100},fill:{color}});
        page.addImage({data:media.data,...contain(media.data,7.57,2.30,4.85,3.79)});
        page.addText((media.source?'照片来源  ·  ':'')+(media.credit||'课堂参考图'),{
          x:7.57,y:6.15,w:4.85,h:.33,margin:0,fontSize:9,fit:'shrink',color:'40364D',hyperlink:media.source?{url:media.source}:undefined});
      }
      page.addText('观察 · 发现 · 动手画',{x:.75,y:7.01,w:6,h:.26,margin:0,fontSize:10,color:'655333'});
      page.addNotes(group.join('\n'));
    }
  }
  return deck.write({outputType:'nodebuffer',compression:false});
}

export function makePptx(lesson,images,photos={},brief={}) {
  const photo=key=>verifiedPhoto(photos?.[key]);
  const angles=[['front','正面'],['side','侧面'],['upper','俯视'],['detail','局部特写']];
  const cover=photo('front')||angles.map(([key])=>photo(key)).find(Boolean)||images.front;
  const slides=[
    [lesson.title,[brief?.medium,brief?.level,Number.isFinite(brief?.minutes)?brief.minutes+' 分钟':''].filter(Boolean).join('  ·  ')||'课堂写生',cover,'写生课间  /  课堂导入'],
    ['这节课我们会学到',lesson.objective,null,'学习目标'],
    ['准备好画具',lesson.materials,null,'课前准备'],
    ['观察与技法',lesson.knowledge,photo('detail'),'先观察，再下笔'],
    ...angles.filter(([key])=>photo(key)||images[key]).map(([key,label])=>[
      label,'沿着外轮廓观察轮廓转折、遮挡关系与明暗变化。\n从其他角度再看一眼，找出变化最明显的地方。',
      photo(key)||images[key],'课堂写生  /  角度对照']),
    ...lesson.steps.map((step,i)=>[step.title,step.body,images['step'+i]||cover,'绘画示范  /  第 '+(i+1)+' 步']),
    ['试一试，你的画有什么发现？',lesson.assignment,null,'独立练习与作品分享']
  ];
  return makeSlideDeck(lesson.title,slides);
}

