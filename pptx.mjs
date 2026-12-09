import {crc32} from 'node:zlib';

function zip(parts) {
  const files = [], directory = [];
  let offset = 0;
  for (const [path, value] of Object.entries(parts)) {
    const data = Buffer.from(value), name = Buffer.from(path);
    const local = Buffer.alloc(30), entry = Buffer.alloc(46);
    const crc = crc32(data);
    local.writeUInt32LE(0x04034b50); local.writeUInt16LE(20,4);
    local.writeUInt32LE(crc,14); local.writeUInt32LE(data.length,18);
    local.writeUInt32LE(data.length,22); local.writeUInt16LE(name.length,26);
    entry.writeUInt32LE(0x02014b50); entry.writeUInt16LE(20,4); entry.writeUInt16LE(20,6);
    entry.writeUInt32LE(crc,16); entry.writeUInt32LE(data.length,20);
    entry.writeUInt32LE(data.length,24); entry.writeUInt16LE(name.length,28); entry.writeUInt32LE(offset,42);
    files.push(local,name,data); directory.push(entry,name);
    offset += local.length + name.length + data.length;
  }
  const central = Buffer.concat(directory), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(directory.length/2,8); end.writeUInt16LE(directory.length/2,10);
  end.writeUInt32LE(central.length,12); end.writeUInt32LE(offset,16);
  return Buffer.concat([...files,central,end]);
}

const doc = xml => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + xml;
const escaped = value => value.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const ns = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="' + rel + '" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const relationships = items => doc('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  items.map(([type,target],i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/'+type+'" Target="'+target+'"/>').join('')+'</Relationships>');
const group = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>';
const transform = (x,y,w,h) => '<a:xfrm><a:off x="'+x+'" y="'+y+'"/><a:ext cx="'+w+'" cy="'+h+'"/></a:xfrm>';
const textbox = (id,value,x,y,w,h,size,color) => '<p:sp><p:nvSpPr><p:cNvPr id="'+id+'" name="Text '+id+
  '"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>'+transform(x,y,w,h)+
  '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr wrap="square"><a:normAutofit/></a:bodyPr><a:lstStyle/>'+
  value.split(/\r?\n/).map(line=>'<a:p><a:r><a:rPr lang="zh-CN" sz="'+size+'"><a:solidFill><a:srgbClr val="'+color+
  '"/></a:solidFill></a:rPr><a:t>'+escaped(line)+'</a:t></a:r></a:p>').join('')+'</p:txBody></p:sp>';
const picture = '<p:pic><p:nvPicPr><p:cNvPr id="4" name="Reference"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>'+
  transform(7550000,2020000,3500000,3500000)+'<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>';
const common = body => '<p:cSld><p:spTree>'+group+body+'</p:spTree></p:cSld>';
const colorMap = '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>';

export function makePptx(lesson, images) {
  const slides = [
    [lesson.title,lesson.objective,images.front],
    ['材料与观察',lesson.materials+'\n\n'+lesson.knowledge],
    ...[['侧面',images.side],['俯视',images.upper]].filter(([,data])=>data)
      .map(([title,data])=>[title,'比较轮廓、遮挡关系与受光面。',data]),
    ...lesson.steps.map((step,i)=>[(i+1)+' · '+step.title,step.body,images['step'+i]]),
    ['课堂练习',lesson.assignment]
  ];
  const overrides = [
    ['/ppt/presentation.xml','presentation.main'],
    ['/ppt/slideMasters/slideMaster1.xml','slideMaster'],
    ['/ppt/slideLayouts/slideLayout1.xml','slideLayout'],
    ...slides.map((_,i)=>['/ppt/slides/slide'+(i+1)+'.xml','slide'])
  ];
  const parts = {
    '_rels/.rels':relationships([['officeDocument','ppt/presentation.xml']]),
    '[Content_Types].xml':doc('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'+
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>'+
      overrides.map(([path,type])=>'<Override PartName="'+path+'" ContentType="application/vnd.openxmlformats-officedocument.presentationml.'+type+'+xml"/>').join('')+'</Types>'),
    'ppt/presentation.xml':doc('<p:presentation '+ns+'><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>'+
      slides.map((_,i)=>'<p:sldId id="'+(256+i)+'" r:id="rId'+(i+2)+'"/>').join('')+
      '</p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>'),
    'ppt/_rels/presentation.xml.rels':relationships([['slideMaster','slideMasters/slideMaster1.xml'],...slides.map((_,i)=>['slide','slides/slide'+(i+1)+'.xml'])]),
    'ppt/slideMasters/slideMaster1.xml':doc('<p:sldMaster '+ns+'>'+common('')+colorMap+'<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>'),
    'ppt/slideMasters/_rels/slideMaster1.xml.rels':relationships([['slideLayout','../slideLayouts/slideLayout1.xml']]),
    'ppt/slideLayouts/slideLayout1.xml':doc('<p:sldLayout '+ns+' type="blank">'+common('')+'</p:sldLayout>'),
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels':relationships([['slideMaster','../slideMasters/slideMaster1.xml']])
  };
  slides.forEach(([title,body,image],i)=>{
    const name = 'slide'+(i+1), links = [['slideLayout','../slideLayouts/slideLayout1.xml']];
    if (image) {
      parts['ppt/media/'+name+'.png'] = Buffer.from(image,'base64');
      links.push(['image','../media/'+name+'.png']);
    }
    const content = textbox(2,title,940000,800000,10200000,1100000,3600,'593D35')+
      textbox(3,body,940000,2220000,image?6200000:10200000,3550000,2400,'403B32')+(image?picture:'');
    parts['ppt/slides/'+name+'.xml'] = doc('<p:sld '+ns+'>'+common(content)+'</p:sld>');
    parts['ppt/slides/_rels/'+name+'.xml.rels'] = relationships(links);
  });
  return zip(parts);
}

