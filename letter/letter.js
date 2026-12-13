'use strict';
// The long page used to be the front page. A link to one of its sections now goes to house.html.
const moved = ['#house','#inside','#bedrooms','#gallery','#area','#details'].includes(location.hash);
if(moved) location.replace('house.html'+location.hash);
const find = selector => document.querySelector(selector);
const film = find('#film'), main = find('main'), sheet = find('article');
const objects = [...document.querySelectorAll('nav button')];
const motion = matchMedia('(prefers-reduced-motion: reduce)');
let frame = 0, mapStarted = false, opening = false, timer;
function showPhoto(step) {
  frame = (frame + photos.length + step) % photos.length;
  const [src, text] = photos[frame];
  find('#photo').src = src;
  find('#photo').alt = text;
  find('#caption').textContent = (frame + 1) + ' / ' + photos.length + '  ·  ' + text;
}
function loadMap(){
  if(mapStarted) return;
  mapStarted = true;
  if(location.protocol !== 'file:'){
    const script = document.createElement('script');
    script.src='map.js?v=10';
    document.body.append(script);
    return;
  }
  // Local files cannot load the 3D modules. Keep the site's sketch and clickable places.
  const atlas=find('#atlas');
  atlas.classList.add('is-live');
  atlas.querySelectorAll('.places li').forEach(item=>{
    const title=item.querySelector('h3');
    const row=document.createElement('button'), more=document.createElement('div');
    row.className='places__name';
    row.textContent=title.textContent;
    row.setAttribute('aria-expanded','false');
    title.replaceChildren(row);
    more.className='places__more';
    while(title.nextSibling) more.append(title.nextSibling);
    item.append(more);
    row.onclick=()=>row.setAttribute('aria-expanded',String(item.classList.toggle('is-active')));
  });
}
function view(id){
  main.classList.remove('unfold');
  main.classList.toggle('inside',Boolean(id));
  sheet.hidden=!id;
  for(const section of sheet.querySelectorAll('section')) section.hidden=section.id!==id;
  for(const button of objects) button.setAttribute('aria-expanded', String(button.getAttribute('aria-controls')===id));
  if(id==='album') showPhoto(0);
  if(id==='explore') loadMap();
  if(id){
    const title=find('#'+id+' h2');
    title.tabIndex=-1;
    title.focus({preventScroll:true});
  } else find('#home').focus({preventScroll:true});
  window.scrollTo(0,0);
}
function enter(animate){
  if(opening) return;
  opening=true;
  cancelAnimationFrame(cropFrame);
  drive.pause();
  main.hidden=false;
  film.inert=true;
  view('');
  if(animate && !motion.matches){
    main.inert=true;
    film.style.setProperty('--small',String(Math.min(innerWidth*.82,innerHeight*.84)/Math.max(innerWidth,innerHeight*filmRatio())));
    film.classList.add('opening');
    for(const button of objects){
      const box=button.getBoundingClientRect();
      button.style.setProperty('--x',(innerWidth/2-box.left-box.width/2)+'px');
      button.style.setProperty('--y',(innerHeight*.68-box.top-box.height/2)+'px');
      button.style.setProperty('--delay',(0.87+objects.indexOf(button)*.115)+'s');
    }
    main.classList.add('unfold');
    timer=setTimeout(finishOpening,2660);
  } else film.hidden=true;
  try { localStorage.setItem('honeywoods-pocket-4k-11','yes'); } catch {}
}
function finishOpening(){
  clearTimeout(timer);
  film.hidden=true;
  main.inert=false;
  main.classList.remove('unfold');
  find('#home').focus({preventScroll:true});
}
find('#replay').onclick=()=>{
  clearTimeout(timer);
  view('');
  main.hidden=true;
  film.hidden=false;
  film.inert=false;
  film.classList.remove('opening');
  opening=false;
  find('#skip').focus({preventScroll:true});
  startDrive();
};
find('#skip').onclick=()=>enter(false);
find('#seal').onclick=()=>enter(true);
find('#home').onclick=find('#close').onclick=()=>view('');
find('#read').onclick=()=>view('transcript');
find('#locate').onclick=()=>view('explore');
find('#prev').onclick=()=>showPhoto(-1);
find('#next').onclick=()=>showPhoto(1);
for(const button of objects) button.onclick=()=>view(button.getAttribute('aria-expanded')==='true'?'':button.getAttribute('aria-controls'));
document.addEventListener('keydown',event=>{
  if(event.key==='Escape') return main.hidden?enter(false):main.inert?finishOpening():view('');
  if(!find('#album').hidden && ['ArrowLeft','ArrowRight'].includes(event.key)) showPhoto(event.key==='ArrowLeft'?-1:1);
});
const drive=find('#drive'), play=find('#play'), seal=find('#seal');
const cinema=new URL('.',document.currentScript.src);
// The film plays at normal speed until the letter is held out, 8 seconds in, then speeds up to the seal.
const letterAt=8, quick=2.5;
let cropFrame, low=false;
const filmRatio=()=>low ? 854/480 : 3840/2158;
const cover=()=>Math.max(1,innerHeight*filmRatio()/innerWidth);
// On a tall screen the film holds at half the screen's height, so it is not a thin band.
const wide=()=>Math.max(1,cover()/2);
const firstShot=()=>Math.max(wide(),Math.min(1.2,cover()));
// Widen the phone view during the exchange, then match the seal close-up.
function trackShot(){
  if(opening || drive.ended || drive.paused) return;
  const t=drive.currentTime;
  const ease=(a,b)=>{
    const u=Math.max(0,Math.min(1,(t-a)/(b-a)));
    return u*u*(3-2*u);
  };
  const full=cover(), hold=wide();
  const width=hold+(firstShot()-hold)*(1-ease(1,2.5))+(full-hold)*ease(11.5,14.95);
  drive.style.setProperty('--crop',String(width));
  const rate=1+(quick-1)*ease(letterAt,letterAt+.8);
  if(drive.playbackRate!==rate) drive.playbackRate=rate;
  cropFrame=requestAnimationFrame(trackShot);
}
function handoff(){
  if(opening) return;
  play.hidden=true;
  if(drive.ended && !motion.matches && !drive.error) {
    film.classList.add('freeze');
    drive.style.setProperty('--crop',String(cover()));
  }
  film.classList.add('handoff');
  cancelAnimationFrame(cropFrame);
  seal.disabled=false;
  if(film.contains(document.activeElement)) seal.focus({preventScroll:true});
}
function runVideo(){
  play.hidden=true;
  drive.playbackRate=drive.defaultPlaybackRate;
  drive.play().catch(error=>{
    if(!opening && error.name==='NotAllowedError') play.hidden=false;
  });
}
function startDrive(){
  film.classList.remove('rolling','handoff','freeze');
  seal.disabled=true;
  low=false;
  film.classList.remove('preview');
  drive.style.setProperty('--crop',String(firstShot()));
  if(motion.matches){ handoff(); return; }
  drive.src=new URL('seedance-pocket-1080.mp4',cinema).href;
  runVideo();
}
drive.onplaying=()=>{
  film.classList.add('rolling');
  cancelAnimationFrame(cropFrame);
  trackShot();
};
drive.onended=handoff;
drive.onerror=()=>{
  if(opening) return;
  if(low){ handoff(); return; }
  low=true;
  film.classList.add('preview');
  drive.src=new URL('seedance-pocket.mp4',cinema).href;
  runVideo();
};
play.onclick=runVideo;
if(!moved){
  try { if(localStorage.getItem('honeywoods-pocket-4k-11')==='yes') enter(false); } catch {}
  if(!opening){
    film.hidden=false;
    startDrive();
  }
}
