const ipaFiles = new Map();
const audioInfo = new Map();
let activeAudio;
let playVersion = 0;

function stopSound() {
  playVersion++;
  activeAudio?.pause();
  window.speechSynthesis?.cancel();
}

async function jsonFile(url) {
  const response = await fetch(url, {signal:AbortSignal.timeout(5000)});
  if (!response.ok) throw new Error('Source unavailable');
  return response.json();
}

async function communitySounds(word) {
  if (!audioInfo.has(word)) {
    audioInfo.set(word,jsonFile('https://api.dictionaryapi.dev/api/v2/entries/en/'+encodeURIComponent(word))
      .then(rows=>rows.flatMap(row=>row.phonetics || []))
      .catch(()=>{audioInfo.delete(word);return [];}));
  }
  return audioInfo.get(word);
}

function regionalSound(rows,region) {
  const suffix = region === 'uk' ? /-(uk|gb)\.mp3$/i : /-us\.mp3$/i;
  return rows.find(row=>suffix.test(row.audio));
}

function tryRecording(url,version) {
  return new Promise(resolve=>{
    if (version!==playVersion) return resolve(false);
    const audio=new Audio();
    activeAudio=audio;
    const timer=setTimeout(()=>finish(false),4500);
    function finish(ok) {
      clearTimeout(timer);
      audio.onplaying=audio.onerror=null;
      if (!ok) audio.pause();
      resolve(ok);
    }
    audio.onplaying=()=>finish(true);
    audio.onerror=()=>finish(false);
    audio.src=url;
    audio.play().catch(()=>finish(false));
  });
}

async function pronounce(word,region,notice) {
  stopSound();
  const version=playVersion;
  const code=region==='uk'?'gb':'us';
  const key=encodeURIComponent(word);
  notice.textContent='正在加载录音…';
  const urls=[];
  if (['curiosity','resilient','serendipity','apple','water'].includes(word)) urls.push(['audio/'+key+'-'+code+'.mp3','词典录音']);
  urls.push(['https://ssl.gstatic.com/dictionary/static/sounds/20200429/'+key+'--_'+code+'_1.mp3','Google 词典录音']);
  const file=key+'__'+code+'_1';
  urls.push(['https://www.oxfordlearnersdictionaries.com/media/english/'+region+'_pron/'+file[0]+'/'+file.slice(0,3)+'/'+file.slice(0,5)+'/'+file+'.mp3','Oxford Learner’s Dictionaries 录音']);
  for (const [url,source] of urls) {
    if (version!==playVersion) return;
    if (await tryRecording(url,version)) { notice.textContent=source; return true; }
  }
  const recording=regionalSound(await communitySounds(word),region);
  if (recording && await tryRecording(recording.audio,version)) {notice.textContent='Free Dictionary API 录音';return true;}
  if(version===playVersion) notice.textContent='此口音录音暂不可用。';
  return false;
}

function pronunciationPanel(word, general) {
  const panel=element('div','','pronunciations');
  const note=element('small');
  note.setAttribute('role','status');
  const labels=[];
  for (const [region,name] of [['uk','英式'],['us','美式']]) {
    const row=element('div','','pron-row');
    const ipa=element('span','加载音标中…');
    labels.push(ipa);
    const listen=element('button','▶ 播放','secondary');
    listen.setAttribute('aria-label','播放'+name+'真人录音');
    listen.onclick=()=>pronounce(word,region,note);
    row.append(element('b',name),ipa,listen);
    panel.append(row);
  }
  panel.append(note);
  const initial=word[0];
  if (!ipaFiles.has(initial)) ipaFiles.set(initial,jsonFile('ipa/'+initial+'.json').catch(()=>{ipaFiles.delete(initial);return {};}));
  ipaFiles.get(initial).then(async data=>{
    const pair=Object.hasOwn(data,word)?data[word]:[];
    labels.forEach((label,i)=>label.textContent=pair[i] || '暂无分区音标');
    if (!pair[0] || !pair[1]) {
      const sounds=await communitySounds(word);
      ['uk','us'].forEach((region,i)=>{
        const phonetic=regionalSound(sounds,region)?.text;
        if (!pair[i] && phonetic) labels[i].textContent=phonetic;
      });
      if (!pair[0] && !pair[1] && general) panel.append(element('small','词条参考音标 '+general));
    }
  });
  return panel;
}
