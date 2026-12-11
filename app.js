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

async function getLocal(word) {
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
      script.onload = script.onerror = () => finish({});
      document.head.append(script);
    }));
  }
  const shard = await shards.get(key);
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
      const match = line.match(/^([a-z]+)\.\s+(.+)$/);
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
    selectionSearch.hidePopover();
    return;
  }
  const rect = selection.getRangeAt(0).getBoundingClientRect();
  if (!rect.width || rect.bottom < 0 || rect.top > innerHeight) {
    selectionSearch.hidePopover();
    return;
  }
  const parent = dialog.open ? dialog : document.body;
  if (selectionSearch.parentNode !== parent) parent.append(selectionSearch);
  selectionSearch.dataset.word = word;
  selectionSearch.textContent = '搜索';
  selectionSearch.setAttribute('aria-label','搜索 ' + word);
  selectionSearch.showPopover();
  selectionSearch.style.left = Math.max(6, Math.min(innerWidth - selectionSearch.offsetWidth - 6, rect.left)) + 'px';
  selectionSearch.style.top = (rect.top > selectionSearch.offsetHeight + 8 ? rect.top - selectionSearch.offsetHeight - 6 : rect.bottom + 6) + 'px';
}
document.addEventListener('selectionchange', updateSelection);
document.addEventListener('scroll', updateSelection, true);
window.addEventListener('resize', updateSelection);
selectionSearch.addEventListener('pointerdown', event => event.preventDefault());
async function openWordDialog(word) {
  const request = ++dialogRequest;
  selectionSearch.hidePopover();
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
  selectionSearch.hidePopover();
  document.body.append(selectionSearch);
});

document.addEventListener('click', event => {
  const target = event.target.closest('[data-search],[data-quick],[data-expand],[data-close],[data-speak]');
  if (!target) return;
  const {search:word,quick:preview,expand,close,speak} = target.dataset;
  if (preview && !dialog.open && !window.getSelection()?.toString().trim()) lookup(preview);
  if (word || expand) {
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
renderRecent();
search('serendipity',false);
