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
  let lang = navigator.language.toLowerCase().split('-')[0];
  try {lang=localStorage.getItem('kb.lang')||lang;}catch{}
  const wordsByLang={
    uk:['Знайти заклад або вулицю','До мапи','Завантажуємо 3D-мапу…','Заклади','Збігів немає. Спробуй іншу вулицю.'],
    pl:['Znajdź lokal lub ulicę','Otwórz mapę','Wczytywanie mapy 3D…','Lokale','Brak wyników. Spróbuj innej ulicy.'],
    en:['Find a place or street','Open map','Loading 3D map…','Places','No matches. Try another street.']
  };
  if(!['uk','pl','en'].includes(lang))lang='uk';
  const copy=wordsByLang[lang];
  panel.lang=lang;
  panel.querySelector('h1').textContent=panel.dataset[lang]||panel.dataset.city;
  search.placeholder=copy[0];
  search.setAttribute('aria-label',search.placeholder);
  button.textContent=copy[1];
  panel.querySelector('small').textContent=copy[2];
  const filter = () => {
    const words=normalize(search.value).split(' ');
    let found=0;
    results.forEach((item,i)=>{
      item.hidden=!words.every(word=>index[i].includes(word));
      if(!item.hidden) found++;
    });
    counter.textContent=found?copy[3]+' · '+found:copy[4];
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
