import {ChangeDetectionStrategy,Component,input} from '@angular/core';
import type {Buddy} from './companions';

@Component({
  selector:'kb-buddy',
  changeDetection:ChangeDetectionStrategy.OnPush,
  host:{'[class.hot]':'hot()','aria-hidden':'true'},
  template:`
  <svg viewBox="0 0 100 100" fill="none" stroke="#32162b" stroke-width="3.3" stroke-linejoin="round" stroke-linecap="round">
    <ellipse fill="#190d27" opacity=".36" cx="50" cy="88" rx="28" ry="4" stroke="none"/>
    <g class="bounce">
      <path d="M32 74q-12 9-2 10l9-1 2-8m19-1 3 10q18 2 6-10" fill="#ffb85b"/>
      @switch(id()){
        @case('tomato'){
          <path fill="#fb4960" d="M48 24C14 13 3 62 30 76Q49 85 69 76C97 60 86 13 48 24Z"/>
          <path fill="#bd2943" stroke="none" d="M21 62Q52 88 81 46Q80 77 51 78Q28 77 21 62"/>
          <path fill="#83dd53" d="M46 23Q37 9 32 16L39 24 24 29 44 32 50 39 54 30 77 29 60 23 65 15 52 20 48 10 43 10Z"/>
          <path stroke="#ffbfaa" stroke-width="6" d="M26 43l4-5"/>
        }
        @case('fries'){
          <path fill="#ffc444" d="M25 49 14 21 25 16 34 34 31 11 43 10 46 31 50 6 62 8 58 36 72 14 83 21 73 49Z"/>
          <path stroke="#fff1a1" d="M22 23l4 10m11-17 2 13m16-17-2 15m20-6-6 12"/>
          <path fill="#ed4b39" d="M16 35Q50 47 84 35L76 76Q50 84 24 76Z"/>
          <path stroke="#ffbc43" d="M25 68Q50 75 75 68"/>
        }
        @case('pepper'){
          <path fill="#fc4254" d="M72 23C88 50 74 89 13 77Q26 68 24 51C20 14 55 13 72 23Z"/>
          <path fill="#6dcc5d" d="M49 19Q51 6 69 5L70 12 58 19Q74 19 77 36L58 29 51 36 45 26 31 29Q33 20 49 19Z"/>
          <path stroke="#ff9b80" stroke-width="5" d="M31 43l3-5"/>
          <path fill="#fff1cb" d="M65 80 78 52Q96 23 95 37Q96 62 75 62Z"/>
        }
        @case('dragon'){
          <g class="wings" fill="#ff8e40"><path d="M23 43 3 31 10 60 18 56 27 68M77 43 97 31 90 60 82 56 73 68"/></g>
          <path fill="#ffbd48" d="M36 34Q15 30 19 8L44 27M61 32Q84 32 80 8L56 27"/>
          <path fill="#53debd" d="M15 50Q21 22 51 24Q83 22 85 53Q86 80 50 80Q13 80 15 50Z"/>
          <path fill="#fff2ae" d="M29 66Q50 51 71 66Q71 79 50 79Q30 78 29 66Z"/>
          <path fill="#ffca4d" d="M36 28 31 12 44 17 50 5 57 17 69 11 64 28Z"/>
          <path fill="#ff426a" stroke="none" d="M45 20 50 14 55 20 50 26Z"/>
        }
      }
      <g class="eyes" fill="#311b36" stroke="none">
        <ellipse cx="37" cy="51" rx="5" ry="7"/><ellipse cx="63" cy="51" rx="5" ry="7"/>
        <g fill="#fff"><circle cx="35" cy="48" r="2"/><circle cx="61" cy="48" r="2"/></g>
      </g>
      <path d="M45 57Q50 64 55 57" stroke-width="2.8"/>
      <path d="M28 59h5m34 0h5" stroke="#ff98a3" stroke-width="4"/>
    </g>
    <path class="spark" fill="#fff6ac" stroke="#ffb435" stroke-width="1.4" d="M85 6 88 14 96 17 88 20 85 29 82 20 74 17 82 14Z"/>
  </svg>`,
  styles:`
  :host,svg{display:block;width:100%;pointer-events:none}svg{overflow:visible}
  g,path{transform-box:fill-box;transform-origin:center}
  @media(prefers-reduced-motion:no-preference){
    .bounce{animation:bob 2s infinite ease-in-out}
    .eyes{animation:blink 4s infinite}
    .spark{animation:shine 1.6s ease-in-out infinite}
    .wings{animation:flap .5s infinite alternate}
    .hot .bounce,:host(.hot) .bounce{animation-duration:.44s}
    @keyframes bob{50%{transform:translateY(-6px) rotate(-6deg)}}
    @keyframes blink{0%,88%,94%,100%{transform:scaleY(1)}91%{transform:scaleY(.1)}}
    @keyframes shine{50%{transform:scale(.4) rotate(45deg);opacity:.3}}
    @keyframes flap{to{transform:scaleX(.82)}}
  }`
})
export class BuddyArt {
  readonly id=input.required<Buddy>();
  readonly hot=input(false);
}
