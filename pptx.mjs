import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const PptxGenJS = require('pptxgenjs');

export async function makeSlideDeck(title, slides) {
  const deck = new PptxGenJS();
  deck.layout = 'LAYOUT_WIDE';
  deck.title = title;
  deck.author = 'Sketch Bloom';
  deck.lang = 'zh-CN';

  function slide(title,body,image) {
    const page = deck.addSlide();
    page.addText(title,{x:1.03,y:0.87,w:11.15,h:1.21,fontSize:36,color:'593D35',
      fontFace:'Microsoft YaHei',fit:'shrink',valign:'top'});
    page.addText(body,{x:1.03,y:2.43,w:image?6.77:11.15,h:3.88,fontSize:24,color:'403B32',
      fontFace:'Microsoft YaHei',fit:'shrink',valign:'top'});
    if (image) page.addImage({data:'image/png;base64,'+image,x:8.26,y:2.21,w:3.83,h:3.83});
  }

  for (const [slideTitle,body,image] of slides) slide(slideTitle,body,image);
  return deck.write({outputType:'nodebuffer',compression:false});
}

export function makePptx(lesson, images) {
  const slides = [
    [lesson.title,lesson.objective,images.front],
    ['材料与观察',lesson.materials+'\n\n'+lesson.knowledge],
    ...[['侧面',images.side],['俯视',images.upper]].filter(([,image])=>image)
      .map(([title,image])=>[title,'比较轮廓、遮挡关系与受光面。',image]),
    ...lesson.steps.map((step,i)=>[(i+1)+' · '+step.title,step.body,images['step'+i]]),
    ['课堂练习',lesson.assignment]
  ];
  return makeSlideDeck(lesson.title,slides);
}
