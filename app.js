const entry = document.querySelector('#entry');
const quick = document.querySelector('#quick');
const query = document.querySelector('#query');
const recent = document.querySelector('#recent');
const cache = new Map();
const shards = new Map();
const receiveShard = new Map();
window.wordleafLexicon = (key, data) => receiveShard.get(key)?.(data);
const valid = /^[a-z]+(?:[ '-][a-z]+)*$/;
const posNames = {n:'noun',v:'verb',a:'adjective',s:'adjective',r:'adverb',adj:'adjective',adv:'adverb'};
const defaults = {
  curiosity: ['/ˌkjʊəriˈɒsəti/', 'noun', 'A strong desire to learn or know about something.', 'Her curiosity led her to ask more questions.', '好奇心；求知欲'],
  serendipity: ['/ˌserənˈdɪpəti/', 'noun', 'The experience of finding something good or valuable by chance.', 'Finding the little bookshop was pure serendipity.', '机缘巧合；意外发现有价值事物的运气'],
  resilient: ['/rɪˈzɪliənt/', 'adjective', 'Able to recover after something difficult happens.', 'The plants proved resilient after the storm.', '有韧性的；能从困难中恢复的'],
};
const quickIntro = '轻点单词可预览。选中英文单词，再点「搜索」，可查看完整释义。';
let mainRequest = 0;
let quickRequest = 0;
let history = [];
try {
  const saved = JSON.parse(localStorage.getItem('wordleaf-recent') || '[]');
  if (Array.isArray(saved)) history = saved.filter(word => typeof word === 'string' && valid.test(word)).slice(0, 8);
} catch {}

function element(tag, value, className) {
  const node = document.createElement(tag);
  if (value) node.textContent = value;
  if (className) node.className = className;
  return node;
}

function button(label, action, value, className) {
  const node = element('button', label, className);
  node.type = 'button';
  node.dataset[action] = value;
  return node;
}

function link(label, url) {
  const node = element('a', label);
  node.href = url;
  node.target = '_blank';
  node.rel = 'noopener noreferrer';
  return node;
}

function interactiveText(tag, text, className) {
  const node = element(tag, '', className);
  node.lang = 'en';
  for (const piece of text.split(/([A-Za-z]+(?:['’-][A-Za-z]+)*)/)) {
    if (!/^[A-Za-z]/.test(piece)) {
      node.append(piece);
      continue;
    }
    const span = element('span', piece, 'lookup-word');
    span.dataset.quick = piece.toLowerCase().replaceAll('’', "'");
    node.append(span);
  }
  return node;
}

async function loadShard(word) {
  const key = word.slice(0, 2).replace(/[^a-z]/g, '');
  if (!shards.has(key)) {
    shards.set(key, new Promise(resolve => {
      const script = document.createElement('script');
      const finish = data => {
        receiveShard.delete(key);
        script.remove();
        resolve(data);
      };
      receiveShard.set(key, finish);
      script.src = 'lexicon/' + key + '.js';
      script.onerror = () => {shards.delete(key);finish({});};
      script.onload = () => {if(receiveShard.has(key)) finish({});};
      document.head.append(script);
    }));
  }
  return shards.get(key);
}

async function getLocal(word) {
  const shard = await loadShard(word);
  return Object.hasOwn(shard, word) ? shard[word] : [];
}

async function getEntry(word) {
  if (Object.hasOwn(defaults, word)) {
    const [phonetic, pos, definition, example, chinese] = defaults[word];
    return {phonetic, groups:[{pos, senses:[{definition,example}]}], chinese, source:'Picklish 示例词条'};
  }
  if (cache.has(word)) return cache.get(word);
  const [phonetic, definitions, chinese] = await getLocal(word);
  if (definitions) {
    const groups = new Map();
    for (const line of definitions.split('\\n')) {
      const match = line.match(/^(n|v|a|s|r|adj|adv)\.?\s+(.+)$/);
      const pos = match ? posNames[match[1]] || match[1] : '';
      if (!groups.has(pos)) groups.set(pos, []);
      if (line.trim()) groups.get(pos).push({definition:match ? match[2] : line});
    }
    const result = {phonetic, chinese, groups:[...groups].map(([pos,senses])=>({pos,senses})).filter(group=>group.senses.length), source:'ECDICT'};
    if (result.groups.length) {
      cache.set(word,result);
      return result;
    }
  }
  try {
    const response = await fetch('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(word), {signal:AbortSignal.timeout(8000)});
    if (response.status === 404) return {chinese};
    if (!response.ok) throw new Error('Dictionary request failed');
    const rows = await response.json();
    const sounds = rows.flatMap(row => row.phonetics || []);
    const groups = rows.flatMap(row => (row.meanings || []).map(item => ({pos:item.partOfSpeech,senses:item.definitions || []}))).filter(group=>group.senses.length);
    const result = {phonetic:rows[0]?.phonetic || sounds.find(sound=>sound.text)?.text || phonetic, chinese, groups, source:'Free Dictionary API'};
    if (groups.length) cache.set(word,result);
    return result;
  } catch {
    return {chinese, unavailable:true};
  }
}

function status(message) {
  const node = element('p', message);
  node.setAttribute('role','status');
  return node;
}

function heading(word, tag) {
  const head = element('div', '', 'head');
  const title = element(tag, word);
  title.lang = 'en';
  head.append(title);
  return head;
}

function definitionsInto(target, groups, compact) {
  if (!groups?.length) return;
  for (const group of compact ? groups.slice(0, 1) : groups) {
    if (group.pos) target.append(element('p', group.pos, 'pos'));
    const list = element('ol', '', 'senses');
    for (const sense of compact ? group.senses.slice(0, 1) : group.senses) {
      const item = interactiveText('li', sense.definition);
      if (sense.example && !compact) item.append(interactiveText('span', sense.example, 'example'));
      list.append(item);
    }
    target.append(list);
  }
}

function oxford(word) {
  return link('在牛津学习者词典中查找', 'https://www.oxfordlearnersdictionaries.com/search/english/?q=' + encodeURIComponent(word));
}

function render(target, word, result, compact) {
  target.append(heading(word, compact ? 'h3' : 'h2'));
  target.append(pronunciationPanel(word,result.phonetic));
  if (result.groups?.length) target.append(button('加入生词本','saveWord',word,'secondary'));
  if (!compact) target.append(element('h3', 'ENGLISH DEFINITION', 'section-title'));
  if (result.groups?.length) definitionsInto(target, result.groups, compact);
  else target.append(status(result.unavailable ? '暂时无法连接在线词典，请稍后重试。' : '没有找到英文释义。'));
  if (!compact && result.groups?.length) showRelated(target,word,result);
  if (!compact || result.chinese) {
    target.append(element(compact ? 'h4' : 'h3', '中文释义', 'section-title'));
    target.append(element('p', result.chinese ? result.chinese.split('\\n').join('\n') : '暂未收录此词的中文释义。', 'chinese'));
  }
  const source = element('p', '', 'source');
  if (result.source) {
    const urls = {ECDICT:'https://github.com/skywind3000/ECDICT','Free Dictionary API':'https://dictionaryapi.dev/'};
    source.append('英文来源 ', urls[result.source] ? link(result.source, urls[result.source]) : result.source, ' · ');
  }
  if (result.chinese && !Object.hasOwn(defaults, word)) source.append('中文来源 ', link('ECDICT','https://github.com/skywind3000/ECDICT'), ' · ');
  source.append(oxford(word));
  target.append(source);
}

function renderRecent() {
  recent.replaceChildren(...(history.length ? history.map(word=>button(word,'search',word)) : [element('p','查过的单词会显示在这里。')]));
}

function resetQuick() {
  quickRequest++;
  quick.classList.remove('active');
  quick.replaceChildren(element('div','QUICK LOOKUP','kicker'), element('h2','随文查词'), element('p',quickIntro));
}

async function search(value, remember = true) {
  const word = value.trim().toLowerCase().replaceAll('’', "'").replace(/\s+/g, ' ');
  closeMatches();
  const request = ++mainRequest;
  resetQuick();
  if (!valid.test(word) || word.length > 80) {
    entry.replaceChildren(status('请输入英文单词或短语。'));
    return;
  }
  if (remember) query.value = word;
  entry.replaceChildren(status('正在查询 ' + word + '…'));
  const result = await getEntry(word);
  if (request !== mainRequest) return;
  entry.replaceChildren();
  render(entry, word, result, false);
  if (remember) {
    history = [word, ...history.filter(item=>item!==word)].slice(0,8);
    try {localStorage.setItem('wordleaf-recent',JSON.stringify(history));} catch {}
    renderRecent();
  }
}

async function lookup(word) {
  const request = ++quickRequest;
  const title = element('div','QUICK LOOKUP','kicker');
  const controls = element('div','','quick-actions');
  controls.append(button('查看完整词条','expand',word,'primary'),button('关闭','close','yes','secondary'));
  quick.classList.add('active');
  quick.replaceChildren(title, status('正在查询 ' + word + '…'), controls);
  const result = await getEntry(word);
  if (request !== quickRequest) return;
  quick.replaceChildren(title);
  render(quick,word,result,true);
  quick.append(controls);
}

document.querySelector('#search').addEventListener('submit', event => {
  event.preventDefault();
  search(query.value);
});

const selectionSearch = document.querySelector('#selection-search');
const dialog = document.querySelector('#word-dialog');
const dialogEntry = document.querySelector('#dialog-entry');
let dialogRequest = 0;

function updateSelection() {
  const selection = window.getSelection();
  const word = selection?.toString().trim().toLowerCase().replaceAll('’', "'") || '';
  if (!selection?.rangeCount || !valid.test(word) || word.includes(' ') || word.length > 80) {
    selectionSearch.hidePopover?.();
    if (!selectionSearch.hidePopover) selectionSearch.hidden=true;
    return;
  }
  const rect = selection.getRangeAt(0).getBoundingClientRect();
  if (!rect.width || rect.bottom < 0 || rect.top > innerHeight) {
    selectionSearch.hidePopover?.();
    if (!selectionSearch.hidePopover) selectionSearch.hidden=true;
    return;
  }
  const parent = dialog.open ? dialog : document.body;
  if (selectionSearch.parentNode !== parent) parent.append(selectionSearch);
  selectionSearch.dataset.word = word;
  selectionSearch.textContent = '搜索';
  selectionSearch.setAttribute('aria-label','搜索 ' + word);
  if(selectionSearch.showPopover) selectionSearch.showPopover();
  else selectionSearch.hidden=false;
  selectionSearch.style.left = Math.max(6, Math.min(innerWidth - selectionSearch.offsetWidth - 6, rect.left)) + 'px';
  selectionSearch.style.top = (rect.top > selectionSearch.offsetHeight + 8 ? rect.top - selectionSearch.offsetHeight - 6 : rect.bottom + 6) + 'px';
}
document.addEventListener('selectionchange', updateSelection);
document.addEventListener('scroll', updateSelection, true);
window.addEventListener('resize', updateSelection);
selectionSearch.addEventListener('pointerdown', event => event.preventDefault());
async function openWordDialog(word) {
  const request = ++dialogRequest;
  selectionSearch.hidePopover?.();
    if (!selectionSearch.hidePopover) selectionSearch.hidden=true;
  window.getSelection().removeAllRanges();
  dialogEntry.replaceChildren(status('正在查询 ' + word + '…'));
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  const result = await getEntry(word);
  if (!dialog.open || request !== dialogRequest) return;
  dialogEntry.replaceChildren();
  render(dialogEntry,word,result,false);
}
selectionSearch.addEventListener('click',()=>openWordDialog(selectionSearch.dataset.word));
document.querySelector('#dismiss').onclick = () => dialog.close();
dialog.addEventListener('close', () => {
  dialogRequest++;
  selectionSearch.hidePopover?.();
    if (!selectionSearch.hidePopover) selectionSearch.hidden=true;
  document.body.append(selectionSearch);
});

document.addEventListener('click', event => {
  const target = event.target.closest('[data-search],[data-quick],[data-expand],[data-close],[data-speak]');
  if (!target) return;
  const {search:word,quick:preview,expand,close,speak} = target.dataset;
  if (preview && !dialog.open && !window.getSelection()?.toString().trim()) lookup(preview);
  if (word || expand) {
    if(dialog.open) dialog.close();
    if(location.hash!=='#dictionary') location.hash='#dictionary';
    search(word || expand);
    entry.scrollIntoView({block:'nearest'});
  }
  if (close) resetQuick();
  if (speak) {
    const utterance = new SpeechSynthesisUtterance(speak);
    utterance.lang = 'en-GB';
    speechSynthesis.cancel();
    speechSynthesis.speak(utterance);
  }
});
document.addEventListener('keydown', event => {if (event.key === 'Escape') resetQuick();});

const suggestions = document.getElementById('matches');
let pendingSuggestions;
let activeIndex = -1;
function closeMatches() {
  clearTimeout(pendingSuggestions);
  suggestions.hidden = true;
  activeIndex = -1;
  query.setAttribute('aria-expanded','false');
  query.removeAttribute('aria-activedescendant');
}
query.addEventListener('input', () => {
  closeMatches();
  const prefix = query.value.trim().toLowerCase();
  if (!/^[a-z]{2,35}$/.test(prefix)) return;
  pendingSuggestions = setTimeout(async () => {
    const shard = await loadShard(prefix);
    if (document.activeElement !== query || query.value.trim().toLowerCase() !== prefix) return;
    const words = Object.keys(shard).filter(w => w.startsWith(prefix) && valid.test(w) && shard[w][1])
      .sort((a,b) => a.length-b.length || a.localeCompare(b)).slice(0,6);
    if (!words.length) return;
    suggestions.replaceChildren(...words.map((word,i) => {
      const option = button('', 'search', word);
      option.append(element('span',word),element('small',shard[word][2]?.split('\\n')[0]));
      option.id = 'match-'+i;
      option.tabIndex = -1;
      option.setAttribute('role','option');
      return option;
    }));
    suggestions.hidden = false;
    query.setAttribute('aria-expanded','true');
  },160);
});
suggestions.addEventListener('mousedown',event=>event.preventDefault());
document.addEventListener('pointerdown',event=>{
  if (event.target!==query && !suggestions.contains(event.target)) closeMatches();
});
query.addEventListener('keydown',event=>{
  if (suggestions.hidden) return;
  if (event.key==='Escape'||event.key==='Tab') return closeMatches();
  const options = [...suggestions.children];
  if (event.key==='Enter' && activeIndex>=0) {
    event.preventDefault();
    options[activeIndex].click();
  }
  if (!['ArrowDown','ArrowUp'].includes(event.key)) return;
  event.preventDefault();
  if (activeIndex<0) activeIndex=event.key==='ArrowDown'?0:options.length-1;
  else activeIndex=(activeIndex+(event.key==='ArrowDown'?1:-1)+options.length)%options.length;
  options.forEach((option,i)=>option.setAttribute('aria-selected',String(i===activeIndex)));
  query.setAttribute('aria-activedescendant',options[activeIndex].id);
});

const irregularForms = new Map(Object.entries({
  went:'go',gone:'go',ran:'run',running:'run',children:'child',women:'woman',men:'man',
  mice:'mouse',feet:'foot',teeth:'tooth',bought:'buy',brought:'bring',thought:'think',
  written:'write',wrote:'write',saw:'see',seen:'see',did:'do',done:'do',ate:'eat',
  eaten:'eat',made:'make',took:'take',taken:'take',gave:'give',given:'give',better:'good',
  best:'good',was:'be',were:'be',been:'be',had:'have',has:'have',studies:'study'
}));
function showRelated(target,word,result) {
  const base = irregularForms.get(word) || result.chinese?.match(/(?:^|[（\s])([a-z]+)的(?:复数|过去式|过去分词|现在分词|第三人称)/i)?.[1];
  if (base && base!==word) {
    const line=element('div','','related');
    line.append('原形 ',button(base,'search',base,'secondary'));
    target.append(line);
  }
  const slot=element('div','','usage');
  target.append(slot);
  examplesFor(word).then(pair=>{
    if (!pair || !slot.isConnected) return;
    slot.append(element('h3','IN CONTEXT','section-title'),interactiveText('p',pair[0],'context-definition'),interactiveText('p',pair[1],'card-example'));
  });
}
const usageFiles = new Map();
async function examplesFor(word){
  const initial=word[0];
  if(!usageFiles.has(initial)){
    usageFiles.set(initial,jsonFile('examples/'+initial+'.json').catch(()=>{usageFiles.delete(initial);return {};}));
  }
  const examples=await usageFiles.get(initial);
  return Object.hasOwn(examples,word)?examples[word]:null;
}

renderRecent();
search('serendipity',false);

// Measure the longest word so phrases can wrap at spaces without splitting a word.
const narrowScreen = matchMedia('(max-width: 760px)');
const wordSelector = '.head h2, .quick .head h3, .learn-card h2[lang=en], #exercise h3, .book-row strong, .book-title, .option, .recent button';
const measureWord = document.createElement('canvas').getContext('2d');
function fitWordTitles() {
  for (const title of document.querySelectorAll(wordSelector)) {
    title.style.removeProperty('font-size');
    if (!narrowScreen.matches || !title.clientWidth || !measureWord) continue;
    const words = title.textContent.match(/[a-zA-Z]+(?:[-’'][a-zA-Z]+)*/g);
    if (!words) continue;
    const style = getComputedStyle(title);
    const width = title.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    measureWord.font = [style.fontStyle,style.fontWeight,style.fontSize,style.fontFamily].join(' ');
    const longest = Math.max(...words.map(word => measureWord.measureText(word).width));
    if (longest > width && width > 0) {
      title.style.fontSize = Math.max(14, Math.floor(parseFloat(style.fontSize) * (width-2) / longest)) + 'px';
    }
  }
}
let fitFrame;
function scheduleFit() {
  cancelAnimationFrame(fitFrame);
  fitFrame = requestAnimationFrame(fitWordTitles);
}
new MutationObserver(scheduleFit).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','open']});
window.addEventListener('resize',scheduleFit);
document.fonts?.ready.then(scheduleFit);
scheduleFit();
