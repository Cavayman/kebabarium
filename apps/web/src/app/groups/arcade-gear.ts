import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'kb-arcade-gear',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (lava()) {
      <div class="furnace" [style.height.%]="14 + lava() * 4">
        @for (n of flames; track n) {
          <svg viewBox="0 0 12 20" preserveAspectRatio="none" [style.animation-delay.s]="-n * .37">
            <path fill="#ff3820" d="M0 20V8H2V12H4V5H6V0H8V9H10V6H12V20Z"/>
            <path fill="#ff9720" d="M0 20V15H3V12H6V7H8V14H10V12H12V20Z"/>
            <path fill="#fff687" d="M2 20V17H5V13H7V16H9V20Z"/>
          </svg>
        }
      </div>
    }
    @if (solar()) {
      <div class="orbit">
        @for (n of five; track n) {
          @if (n < solar()) {
            <svg class="star" viewBox="0 0 16 16" [style.transform]="'rotate(' + (60 + n * 360 / solar()) + 'deg)'">
              <path fill="#ff9516" d="M6 0H10V3H13V6H16V10H13V13H10V16H6V13H3V10H0V6H3V3H6Z"/>
              <path fill="#ffea63" d="M6 2H10V5H12V6H14V10H11V12H9V14H7V12H5V10H2V6H5V5H6Z"/>
              <path fill="#432033" d="M5 6H7V9H5ZM9 6H11V9H9Z"/>
              <path fill="#fff" d="M6 3H9V5H6Z"/>
            </svg>
          }
        }
      </div>
    }
    @if (kitsune()) {
      <svg class="fox" viewBox="0 0 44 36" [class.fever]="hot()">
        @for (n of five; track n) {
          @if (n < kitsune()) {
            <g [attr.transform]="'rotate(' + ((n - (kitsune()-1)/2) * 35) + ' 22 24)'">
              <path fill="#f34b83" d="M19 23V16H17V9H19V5H22V1H25V6H27V14H25V20H23V23Z"/>
              <path fill="#fff4c9" d="M19 8V5H22V1H25V6H27V11H24V8Z"/>
            </g>
          }
        }
        <path fill="#301431" d="M10 9H14V11H17V14H27V11H30V9H34V28H31V31H27V33H17V31H13V28H10Z"/>
        <path fill="#ff982a" d="M12 11H14V14H17V16H27V14H30V11H32V26H12Z"/>
        <path fill="#fff4d0" d="M12 23H16V25H20V23H24V25H28V23H32V27H29V29H26V31H18V29H15V27H12Z"/>
        <path fill="#29112a" d="M16 20H19V24H16ZM25 20H28V24H25ZM20 26H24V28H20Z"/>
        <path fill="#ff5184" d="M13 24H16V26H13ZM28 24H31V26H28ZM20 17H24V19H20Z"/>
      </svg>
    }
  `,
  styles: [`
    :host { position:absolute; inset:0; pointer-events:none; overflow:hidden; border-radius:17px; }
    svg { shape-rendering:crispEdges; }
    .furnace { position:absolute; bottom:0; left:16%; width:68%; display:flex; }
    .furnace svg { width:10%; height:100%; transform-origin:bottom; }
    .orbit { position:absolute; width:min(76cqw,88cqh); aspect-ratio:1; left:50%; top:50%; translate:-50% -50%; }
    .star { position:absolute; top:-5%; width:10%; left:45%; transform-origin:50% 550%; }
    .fox { position:absolute; width:min(23cqw,27cqh); top:2%; right:14%; }
    .fever { filter:hue-rotate(-42deg); }
    @media (prefers-reduced-motion:no-preference) {
      .fox { animation:float-fox 2.1s ease-in-out infinite alternate; }
      .orbit { animation:orbit-stars 13s linear infinite; }
      .furnace svg { animation:burn .55s ease-in-out alternate infinite; }
    }
    @keyframes float-fox { to { transform:translate(-10%,16%) rotate(7deg); } }
    @keyframes orbit-stars { to { transform:rotate(360deg); } }
    @keyframes burn { to { transform:scaleY(.5); opacity:.75; } }
  `],
})
export class ArcadeGear {
  readonly lava = input.required<number>();
  readonly kitsune = input.required<number>();
  readonly solar = input.required<number>();
  readonly hot = input.required<boolean>();
  readonly five = [0,1,2,3,4];
  readonly flames = Array.from({length:10}, (_, i) => i);
}
