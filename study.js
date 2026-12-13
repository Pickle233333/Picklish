const byId=id=>document.getElementById(id);
const exercise=byId('exercise');
const bookKey='wordleaf-vocabulary-v1';
const reaction=element('aside','','feng-reaction');
reaction.hidden=true;
reaction.setAttribute('aria-hidden','true');
const portrait=new Image();
portrait.alt='风哥';
portrait.src='feng/face.png';
const caption=element('strong');
reaction.append(portrait,caption);
byId('test').append(reaction);
// The first second of the clip is silent, so playback can start on the answer tap.
const cheers=new Audio('feng/cheer.wav');
cheers.preload='auto';
let portraitLoaded=false;
const portraitReady=portrait.decode().catch(()=>{}).then(()=>{portraitLoaded=true;});
let reactionTimer, reactionFrame, reactionId=0;
function hideReaction(){
  reactionId++;
  clearTimeout(reactionTimer);
  cancelAnimationFrame(reactionFrame);
  cheers.pause();
  reaction.hidden=true;
  caption.hidden=true;
  delete reaction.dataset.direction;
}
async function showReaction(){
  hideReaction();
  stopSound();
  const id=reactionId;
  cheers.currentTime=0;
  cheers.muted=!portraitLoaded;
  const playable=cheers.play().then(()=>true,()=>false);
  await portraitReady;
  if(id!==reactionId)return;
  reaction.hidden=false;
  const visibleAt=performance.now();
  if(cheers.muted){
    cheers.currentTime=0;
    cheers.muted=false;
  }
  const playing=await Promise.race([playable,new Promise(resolve=>setTimeout(()=>resolve(false),2500))]);
  if(id!==reactionId)return;
  if(!playing)cheers.pause();
  function animate(){
    if(id!==reactionId)return;
    const elapsed=performance.now()-visibleAt;
    if(elapsed<1000 || (playing && cheers.currentTime<1 && elapsed<4000)){
      reactionFrame=requestAnimationFrame(animate);
      return;
    }
    caption.textContent='这是个好事！';
    caption.hidden=false;
    reaction.dataset.direction='side';
    reactionTimer=setTimeout(hideReaction,1850);
  }
  animate();
}
function action(label,fn,cls='secondary') {
  const b=element('button',label,cls);
  b.type='button';
  b.onclick=fn;
  return b;
}
function showPage(){
  hideReaction();
  if(['#reading','#account'].includes(location.hash))window.history.replaceState(null,'','#dictionary');
  const pages=['dictionary','cards','test'];
  const name=pages.includes(location.hash.slice(1))?location.hash.slice(1):'dictionary';
  for(const page of pages) byId(page).hidden=page!==name;
  document.querySelectorAll('nav a').forEach(a=>{
    if(a.hash==='#'+name) a.setAttribute('aria-current','page'); else a.removeAttribute('aria-current');
  });
  stopSound();
  if(dialog.open) dialog.close();
  if(selectionSearch.hidePopover) selectionSearch.hidePopover();
  else selectionSearch.hidden=true;
  window.scrollTo(0,0);
}
window.addEventListener('hashchange',showPage);
function loadBook(){
  try {
    const saved=JSON.parse(localStorage.getItem(bookKey)||'[]');
    return Array.isArray(saved)?saved.filter(row=>row && typeof row.word==='string' && valid.test(row.word) && typeof row.meaning==='string'):[];
  } catch {return [];}
}
let vocabulary=loadBook(), queue=[], mode='', current=null;
function saveBook(){
  try {localStorage.setItem(bookKey,JSON.stringify(vocabulary));}
  catch {byId('book-status').textContent='浏览器存储不可用，本次练习仍可继续。';}
  renderBook();
}
function markCardForReview(word,meaning){
  vocabulary=loadBook();
  let row=vocabulary.find(item=>item.word===word);
  if(!row){row={word,meaning};vocabulary.push(row);}
  Object.assign(row,{mark:'miss',choice:false,spell:false});
  saveBook();
}
function renderBook(){
  const book=byId('book');
  book.replaceChildren();
  if(!vocabulary.length){book.append(element('p','先录入一个想记住的单词，就可以开始复习。'));return;}
  for(const row of vocabulary){
    const line=element('div','','book-row');
    const mark=row.mark==='pass'?'✓ 已掌握':row.mark==='miss'?'✗ 待复习':'待练习';
    line.append(element('strong',row.word),element('span',mark,'mark '+(row.mark||'')),element('small',row.meaning));
    const remove=action('移出',()=>{
      vocabulary=vocabulary.filter(item=>item.word!==row.word);
      queue=queue.filter(item=>item.word!==row.word);
      saveBook();
      byId('book-status').textContent='已移出 '+row.word;
    });
    remove.setAttribute('aria-label','将 '+row.word+' 移出生词本');
    line.append(remove);
    book.append(line);
  }
}
async function addWord(word,meaning){
  word=word.trim().toLowerCase().replaceAll('’',"'").replace(/\s+/g,' ');
  if(!valid.test(word) || word.length>80) return '请输入英文单词或短语。';
  if(!meaning && !vocabulary.some(row=>row.word===word)) {
    const data=await getEntry(word);
    meaning=(data.chinese||'').split('\\n').slice(0,2).join('；');
    if(!meaning) return '暂缺中文释义，请在生词本里填写中文后保存。';
  }
  const existing=vocabulary.find(row=>row.word===word);
  if(existing) return '这个词已在生词本中。';
  vocabulary.push({word,meaning,mark:'',spell:false,choice:false});
  saveBook();
  return '已加入生词本';
}
document.addEventListener('click',async event=>{
  const b=event.target.closest('[data-save-word]');
  if(b){b.disabled=true;try{b.textContent=await addWord(b.dataset.saveWord,'');}finally{b.disabled=false;}}
});
byId('add-word').onsubmit=async event=>{
  event.preventDefault();
  const input=byId('new-word');
  const message=await addWord(input.value,byId('new-meaning').value.trim());
  byId('book-status').textContent=message;
  if(message==='已加入生词本') event.target.reset();
};
function shuffle(values){
  const list=[...values];
  for(let i=list.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[list[i],list[j]]=[list[j],list[i]];}
  return list;
}
function finishRound(){
  hideReaction();
  stopSound();
  current=null;
  queue=[];
  byId('book').hidden=false;
  exercise.replaceChildren(element('p','本轮结束。可以切换题型，或再练一次。'));
}
function assess(correct){
  if(correct) showReaction();
  else { hideReaction(); stopSound(); }
  const row=current;
  row[mode]=correct;
  if(!correct) row.mark='miss';
  saveBook();
  exercise.replaceChildren(element('h3',correct?'答对了':'再记一次'),element('p',row.word+' · '+row.meaning));
  if(row.spell && row.choice){
    exercise.append(action('✓ 标记已掌握',()=>{row.mark='pass';saveBook();nextQuestion();},'primary'));
  }else if(correct){
    exercise.append(element('p','另一种题型也答对后，就可以打勾。'));
  }
  exercise.append(action('✗ 待复习',()=>{row.mark='miss';row[mode]=false;saveBook();nextQuestion();}),action('下一题',nextQuestion));
}
function nextQuestion(){
  hideReaction();
  stopSound();
  const row=queue.shift();
  if(!row){finishRound();return;}
  current=row;
  byId('book').hidden=true;
  exercise.replaceChildren(element('small','本轮剩余 '+(queue.length+1)+' 词'));
  if(mode==='choice'){
    exercise.append(element('h3',row.word),element('p','选出这个词的中文释义。'));
    const pool=[...new Set([...vocabulary.map(x=>x.meaning),'海岸','布料','高兴地','预订房间','观察星星','橙色'])].filter(x=>x!==row.meaning);
    for(const value of shuffle([row.meaning,...shuffle(pool).slice(0,3)])) exercise.append(action(value,()=>assess(value===row.meaning),'option'));
  }else{
    const note=status('');
    const play=action('▶ 听单词',async()=>{
      const ok=await pronounce(row.word,'us',note);
      if(ok===false && row===current && note.isConnected) note.textContent='录音暂不可用，可使用下方设备朗读。';
    });
    const form=element('form');
    const input=element('input');
    input.required=true;input.placeholder='输入听到的单词';input.setAttribute('aria-label','英文拼写');input.autocomplete='off';input.spellcheck=false;input.autocapitalize='none';
    form.append(input,element('button','检查拼写','primary'));
    form.onsubmit=e=>{e.preventDefault();assess(input.value.trim().toLowerCase().replaceAll('’',"'")===row.word);};
    exercise.append(element('h3','听音拼写'),play,note);
    if('speechSynthesis' in window) exercise.append(action('设备朗读',()=>{stopSound();const s=new SpeechSynthesisUtterance(row.word);s.lang='en-US';speechSynthesis.speak(s);}));
    exercise.append(form);
  }
  exercise.append(action('结束本轮',finishRound));
}
for(const b of document.querySelectorAll('[data-mode]')) b.onclick=()=>{
  mode=b.dataset.mode;
  if(!vocabulary.length){exercise.replaceChildren(status('先添加一个生词再开始。'));return;}
  queue=[...shuffle(vocabulary.filter(x=>x.mark==='miss')),...shuffle(vocabulary.filter(x=>x.mark!=='miss'))];
  for(const other of document.querySelectorAll('[data-mode]')) other.setAttribute('aria-pressed',String(other===b));
  nextQuestion();
};
renderBook();
exercise.append(element('p','选择题型开始。两种题型都答对后，可点 ✓ 标记已掌握。答错会记为红叉。'));
showPage();
