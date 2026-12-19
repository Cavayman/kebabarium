// Available even while Angular and Maps are still downloading.
(() => {
  const panel = document.getElementById('city-start');
  if (!panel || !matchMedia('(max-width:800px)').matches) return;
  const search = panel.querySelector('input');
  const results = Array.from(panel.querySelectorAll('li'));
  const counter = panel.querySelector('output');
  const button = panel.querySelector('button');
  const normalize = s => s.toLowerCase().replace(/['’ʼ.-]/g,'').replace(/\s+/g,' ').trim();
  const index = results.map(item => normalize(item.textContent));
  let english = navigator.language.toLowerCase().startsWith('en');
  try {
    const lang = localStorage.getItem('kb.lang');
    if (lang) english = lang === 'en';
  } catch {}
  if (english) {
    panel.lang='en';
    panel.querySelector('h1').textContent=panel.dataset.city;
    search.placeholder='Find a place or street';
    search.setAttribute('aria-label',search.placeholder);
    button.textContent='Open map';
    panel.querySelector('small').textContent='Loading 3D map…';
  }
  const filter = () => {
    const words=normalize(search.value).split(' ');
    let found=0;
    results.forEach((item,i)=>{
      item.hidden=!words.every(word=>index[i].includes(word));
      if(!item.hidden) found++;
    });
    counter.textContent=found ? (english?'Places · ':'Заклади · ')+found :
      (english?'No matches. Try another street.':'Збігів немає. Спробуй іншу вулицю.');
  };
  filter();
  search.addEventListener('input',filter);
  const hold = () => {panel.dataset.hold='1';};
  if(search.value || panel.scrollTop || panel.contains(document.activeElement)) hold();
  panel.addEventListener('focusin',hold);
  panel.addEventListener('pointerdown',hold,{passive:true});
  panel.addEventListener('scroll',hold,{passive:true});
  button.addEventListener('click',()=>panel.remove());
  panel.classList.add('interactive');
})();
