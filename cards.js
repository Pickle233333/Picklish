(() => {
  const key = 'wordleaf-ielts-review-v1';
  const intervals = [1, 3, 7, 14, 30, 60];
  const face = byId('card-face');
  const actions = byId('card-actions');
  const feedback = byId('card-feedback');
  let deck, loading, group = [], index = 0, page = 0;
  let progress = Object.create(null);
  try { Object.assign(progress, JSON.parse(localStorage.getItem(key) || '{}')); } catch {}

  const position = byId('card-position');
  let lastVisitDay = '';

  function saveProgress() {
    try { localStorage.setItem(key, JSON.stringify(progress)); }
    catch { feedback.textContent += ' 当前设备无法保存进度。'; }
  }

  function recommend() {
    const now = Date.now();
    const due = deck.filter(([word]) => progress[word]?.due <= now)
      .sort(([a],[b]) => progress[a].due - progress[b].due);
    const started = deck.filter(([word]) => progress[word]?.learning && !(progress[word]?.due <= now));
    const fresh = shuffle(deck.filter(([word]) => !progress[word]));
    fresh.sort((a,b) => (Number(b[3])*2 + Number(Boolean(b[4]))) - (Number(a[3])*2 + Number(Boolean(a[4]))));
    group = [...due, ...started, ...fresh].slice(0,10);
    index = 0;
    lastVisitDay = new Date().toDateString();
    showCard();
  }

  function section(label, text, className) {
    const title = element('h3', label, 'section-title');
    const content = element('p',text,className);
    if (label.startsWith('英文')) content.lang='en';
    face.append(title, content);
  }

  function readCard(card, retry=false) {
    const [word,en,zh,,example] = card;
    const title = element('h2',word);
    title.lang = 'en';
    face.replaceChildren(title, pronunciationPanel(word));
    section('英文释义', en, 'card-definition');
    if (example) section('英文例句',example,'card-example');
    section('中文释义',zh);
    face.append(action('查看完整词条',()=>openWordDialog(word),'entry-link'));
    const start = () => {
      progress[word] = {...progress[word],learning:true,round:0,reading:false};
      saveProgress();
      showCard();
    };
    actions.replaceChildren(action(retry?'开始第一轮':'记住了',start,'primary'));
    if (!retry) actions.append(action('没有记住',()=>{
      progress[word] = {...progress[word],learning:true,round:0,reading:true};
      saveProgress();
      feedback.textContent = '再读一次释义和例句，准备好后开始第一轮。';
      readCard(card,true);
    }));
  }

  function differentMeanings(a,b) {
    if (a[1]===b[1]) return false;
    const parts = text => text.replace(/[a-z.]/gi,'').split(/[；;，,、]/).map(t=>t.trim()).filter(Boolean);
    const meanings = new Set(parts(a[2]));
    return !parts(b[2]).some(meaning=>meanings.has(meaning));
  }

  function quiz(card,round) {
    const [word,,zh,,example] = card;
    const reverse=round===1;
    const title=element('h2',reverse?zh:word,reverse?'reverse-prompt':'');
    title.lang=reverse?'zh-CN':'en';
    face.replaceChildren(title);
    if (round<2 && example) {
      const stem=word.split(' ')[0].replace(/(?:ies|ing|ed|es|s)$/,'').slice(0,Math.max(2,word.length-2));
      const hint=reverse ? example.replace(/[A-Za-z]+(?:[-'][A-Za-z]+)*/g, token =>
        token.toLowerCase().startsWith(stem) || token.toLowerCase()===word ? '____' : token) : example;
      if(!reverse || hint.includes('____')) section('英文例句',hint,'card-example');
    }
    face.append(element('h3',reverse?'选出对应的英文单词':'选出对应的中文释义','section-title'));
    const options=[card], labels=new Set([reverse?word:zh]);
    for(const candidate of shuffle(deck)) {
      const label=candidate[reverse?0:2];
      if(labels.has(label)||!differentMeanings(card,candidate))continue;
      labels.add(label); options.push(candidate);
      if(options.length===4)break;
    }
    actions.replaceChildren(...shuffle(options).map(candidate=>action(candidate[reverse?0:2],()=>{
      answer(card,round,candidate===card);
    },'option')));
  }

  function answer(card,round,correct) {
    const [word,,meaning]=card;
    const state=progress[word]||{};
    if(!correct) {
      const reviewing=Number.isFinite(state.due);
      if(reviewing) markCardForReview(word,meaning);
      progress[word]={...state,stage:0,learning:true,reading:true,round:0};
      feedback.textContent=reviewing?'复习答错，已记入生词本。再看一次词卡。':'再看一次这个义项，然后从第一轮重试。';
      saveProgress();
      showCard();
      return;
    }
    if(round<2) {
      progress[word]={...state,learning:true,reading:false,round:round+1};
      feedback.textContent='答对了。';
      saveProgress();
      showCard();
      return;
    }
    const stage=Math.min((Number(state.stage)||0)+1,intervals.length);
    const due=new Date();
    due.setDate(due.getDate()+intervals[stage-1]);
    due.setHours(0,0,0,0);
    progress[word]={stage,due:due.getTime()};
    feedback.textContent=word+' 已过关，'+(stage===1?'明天':intervals[stage-1]+' 天后')+'复习。';
    saveProgress();
    index++;
    showCard();
  }

  function showCard() {
    stopSound();
    actions.replaceChildren();
    if (index>=group.length) {
      position.textContent='';
      face.replaceChildren(element('h2',group.length?'这组学完了':'当前没有到期词卡'));
      actions.append(action('查看下一组推荐',recommend,'primary'));
      return;
    }
    const card=group[index], state=progress[card[0]]||{};
    const due=state.due<=Date.now();
    const test=!state.reading && (state.learning || due);
    const round=Math.max(0,Math.min(2,Number(state.round)||0));
    position.textContent=(due?'到期复习':'本组')+' · '+(index+1)+' / '+group.length+(test?' · 第 '+(round+1)+' 轮 / 3':'');
    if(test) quiz(card,round);
    else readCard(card,Boolean(state.reading));
  }

  function listWords() {
    if (!deck) return;
    const text = byId('deck-search').value.trim().toLowerCase();
    const filtered = deck.filter(([word,,,frequent]) =>
      word.includes(text) && (!byId('only-frequent').checked || frequent));
    const pages = Math.ceil(filtered.length/8);
    page = Math.min(page,Math.max(0,pages-1));
    const list = byId('deck-list');
    list.replaceChildren(...filtered.slice(page*8,page*8+8).map(card =>
      action(card[0]+(card[3]?' · 高频':''),()=>{
        group=[card]; index=0; feedback.textContent=''; showCard();
        face.scrollIntoView({block:'center'});
      },'book-title')));
    if (!filtered.length) list.append(element('p','没有匹配的词条。'));
    const back = action('上一页',()=>{page--;listWords();});
    const next = action('下一页',()=>{page++;listWords();});
    back.disabled = page===0;
    next.disabled = page+1>=pages;
    byId('deck-pages').replaceChildren(back,element('small',pages?(page+1)+' / '+pages:'0 / 0'),next);
  }

  async function openDeck() {
    if (location.hash !== '#cards' || loading) return;
    if (deck) {
      if (new Date().toDateString() !== lastVisitDay || group.slice(index).every(card=>!progress[card[0]]?.learning) && deck.some(([w])=>progress[w]?.due<=Date.now() && !group.slice(index).some(c=>c[0]===w))) recommend();
      return;
    }
    loading = true;
    try {
      const response = await fetch('ielts-cards.json');
      if (!response.ok) throw new Error('Unable to load deck');
      deck = await response.json();
      byId('deck-count').textContent = deck.length.toLocaleString()+' 个备考词条 · '+deck.filter(card=>card[3]).length.toLocaleString()+' 个高频词';
      recommend();
      listWords();
    } catch {
      byId('deck-count').textContent='词库加载失败，请重试。';
      actions.replaceChildren(action('重试',openDeck));
    } finally { loading=false; }
  }
  byId('deck-search').oninput = byId('only-frequent').onchange = ()=>{page=0;listWords();};
  window.addEventListener('hashchange',openDeck);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)openDeck();});
  openDeck();
})();
