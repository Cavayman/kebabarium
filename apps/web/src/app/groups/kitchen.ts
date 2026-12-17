import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { Shift } from '@kebabarium/shared';

@Component({
  selector: 'kb-kitchen',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './kitchen.scss',
  template: `
    @for (i of racks; track i) {
      @if (i < auto()) {
        <svg
          class="oven"
          viewBox="0 0 60 56"
          [style.top.%]="(((i % 5) + 0.5) * 100) / rows(auto(), 5, i)"
          [style.left.%]="1 + ((i - (i % 5)) / 5) * (23 / columns())"
          [style.width]="'min(18cqh,' + 21 / columns() + 'cqw)'"
          [style.--delay]="-i * 0.32 + 's'"
        >
          <ellipse cx="30" cy="51" rx="24" ry="4" fill="#110b19" />
          <rect
            x="6"
            y="4"
            width="48"
            height="47"
            rx="11"
            fill="#322843"
            stroke="#100e19"
            stroke-width="3"
          />
          <rect
            x="7"
            y="3"
            width="46"
            height="42"
            rx="10"
            fill="#645975"
            stroke="#ddc6aa"
            stroke-width="2"
          />
          <rect x="10" y="6" width="40" height="35" rx="8" fill="#211828" />
          <path d="M16 12h10m-10 4h6" stroke="#ffc347" stroke-width="2" stroke-linecap="round" />
          <circle cx="43" cy="12" r="3" fill="#77ffda" />
          <rect x="13" y="20" width="34" height="18" rx="5" fill="#b73610" />
          <path class="heat" d="M14 33q5-16 10-7t9-2q3 6 12 0v10H14Z" fill="#ffaf36" />
          <g class="fan" fill="#fff1af">
            <path d="M30 29q-13-9-2-8ZM30 29q13 9 2 8ZM30 29q9-13 8-2ZM30 29q-9 13-8 2Z" />
          </g>
          <rect
            x="24"
            y="39"
            width="12"
            height="12"
            rx="4"
            fill="#201a2b"
            stroke="#b7a8c2"
            stroke-width="2"
          />
        </svg>
      }
    }
    @for (k of crew(); track $index; let i = $index) {
      <svg
        class="chef"
        [class]="k"
        viewBox="0 0 80 80"
        [style.top.%]="(((i % 6) + 0.5) * 100) / rows(crew().length, 6, i)"
        [style.right.%]="i >= 6 ? 13 : 1"
        [style.width]="
          'min(' + 92 / rows(crew().length, 6, i) + 'cqh,' + (crew().length > 6 ? 11 : 19) + 'cqw)'
        "
        [style.--delay]="-i * 0.35 + 's'"
      >
        <ellipse cx="42" cy="74" rx="26" ry="4" fill="#100913" opacity=".7" />
        <g stroke="#251328" stroke-width="3" stroke-linejoin="round">
          <g class="walk">
            <path d="M30 63q-12 11 8 10l4-10M49 63q-9 11 9 10l2-10" fill="#513048" />
            <path d="M25 43h35l4 22q-21 6-41 0Z" fill="currentColor" />
            <path d="M34 49h16l4 15H31Z" fill="#fff3d4" />
            <path d="M60 49q17-1 8 10q-9 4-8-10" fill="#ffe4ae" />
            <rect x="17" y="18" width="51" height="35" rx="16" fill="#ffce90" />
            @if (k === 'ace') {
              <path
                d="M15 33Q17 3 43 10Q69 8 70 32L52 29H28ZM18 42Q41 51 67 40Q66 58 41 55Q20 55 18 42"
                fill="#483860"
              />
              <path d="M14 29L4 12L18 18L65 15L76 24L67 28Z" fill="currentColor" />
            } @else if (k === 'regular') {
              <path
                d="M23 27L21 21C4 16 21-1 32 9C32-1 53-1 54 9C72 3 79 21 63 22L62 27Z"
                fill="white"
              />
            } @else {
              <path d="M12 26H65Q63 2 40 9Q19 8 17 21Z" fill="#ffc02f" />
              <path d="M32 43L40 40L46 43L40 49Z" fill="#ff852e" />
            }
            <path d="M29 34v4M50 34v4" stroke-width="5" stroke-linecap="round" />
            <path d="M21 42h6m25 0h6" stroke="#ff8178" stroke-width="4" />
            <g class="work">
              <path d="M23 55L14 41" stroke="#362337" stroke-width="7" />
              @if (k === 'rookie') {
                <path d="M17 44L-1 50L-13 21L6 18Z" fill="#c6e5f1" />
                <path d="M-10 22L1 48" stroke="white" />
                <circle cx="2" cy="24" r="2" fill="#394b62" stroke="none" />
              } @else if (k === 'regular') {
                <path d="M18 43L6 48Q-11 20 -8 2Z" fill="#d4f6ff" />
                <path d="M7 44L-5 13" stroke="white" />
              } @else {
                <path d="M19 42Q-2 26 -13 0Q-18 27 9 49Z" fill="#b3afff" />
                <path d="M8 45Q-8 30 -12 10" stroke="#fff" />
                <path d="M4 50L23 39" stroke="#ffcb57" stroke-width="4" />
              }
              <path
                class="glint"
                d="M-5 15l2 6 7 2-7 2-2 7-2-7-7-2 7-2Z"
                fill="#fff"
                stroke="none"
              />
              <circle cx="23" cy="55" r="7" fill="#ffe5af" />
            </g>
          </g>
        </g>
      </svg>
    }
    <svg class="hearth" viewBox="0 0 180 84">
      @for (i of [0, 1, 2, 3, 4, 5, 6]; track i) {
        <g [attr.transform]="'translate(' + (i * 21 + 26) + ',68)'">
          <g class="flame" [style.animation-delay]="-i * 0.37 + 's'">
            <path
              d="M0 3Q-22 2 -14 -24Q-12 -16 -9 -18C-16 -37 1 -45 -3 -64Q12 -51 9 -32L16 -39Q27 3 0 3"
              fill="#ff541c"
            />
            <path d="M0 2Q-18 0 -8 -21L-4 -15Q3 -23 2 -42Q21 -5 0 2" fill="#ffb31b" />
            <path d="M0 2Q-7 -2 -2 -11L2 -19Q12 2 0 2" fill="#fff5a1" />
          </g>
          <circle class="spark" r="2.4" fill="#ffdb62" [style.animation-delay]="-i * 0.26 + 's'" />
        </g>
      }
      @for (i of [0, 1, 2, 3]; track i) {
        <g
          [attr.transform]="'translate(' + (i * 39 + 14) + ',62) rotate(' + (i % 2 ? -9 : 9) + ')'"
        >
          <rect width="43" height="14" rx="5" fill="#5c231b" stroke="#2d1213" stroke-width="2" />
          <path d="M4 3L24 6L18 9L38 7" fill="none" stroke="#fb6422" stroke-width="2" />
          <ellipse cx="41" cy="7" rx="5" ry="7" fill="#ff9037" stroke="#7e2e16" stroke-width="2" />
        </g>
      }
    </svg>
    @if (sauce()) {
      <svg class="squeeze" viewBox="0 0 140 95" [style.--drip]="6 - sauce() * 0.55 + 's'">
        <path
          class="stream"
          d="M72 32Q56 40 56 55Q56 66 65 76"
          fill="none"
          stroke="#fff1ba"
          [attr.stroke-width]="2 + sauce() / 2"
          stroke-linecap="round"
        />
        <g class="bottle" transform="translate(72 32)">
          <g transform="rotate(58)" stroke="#4c1c23" stroke-width="1.8">
            <path d="M-5 -14L0 1L5 -14Z" fill="#fff3c6" />
            <rect x="-9" y="-19" width="18" height="7" rx="2" fill="#fa8e32" />
            <rect x="-13" y="-57" width="26" height="39" rx="9" fill="#fa4938" />
            <path d="M-12 -47H12V-28H-12Z" fill="#fff5c0" stroke="none" />
            <path d="M-6 -41v4m12-4v4m-9 1q3 5 6 0" stroke-linecap="round" fill="none" />
            <path d="M-8 -51v4" stroke="white" stroke-linecap="round" />
          </g>
        </g>
      </svg>
    }
    <div class="tray">
      @for (n of slots; track n) {
        @if (progress() >= n * 2 + 1) {
          <i [style.left.%]="14 + n * 15"></i>
        }
      }
    </div>
    @for (id of [wrap()]; track id) {
      @if (id) {
        <svg class="roll" viewBox="0 0 100 100">
          <ellipse
            cx="50"
            cy="56"
            rx="45"
            ry="40"
            fill="#f5b96e"
            stroke="#8c4422"
            stroke-width="3"
          />
          <path fill="#90ce33" d="M24 66Q7 12 34 21Q42-1 53 15Q82 2 76 33L73 70Z" />
          <path fill="#aa4020" d="M28 32L70 21L75 56L35 78Z" />
          <circle cx="39" cy="26" r="13" fill="#ff4a37" stroke="#ffc595" stroke-width="3" />
          <path stroke="#fff5dc" stroke-width="6" fill="none" d="M32 43L70 33L37 59L63 51" />
          <path class="fold left" d="M5 51Q9 32 18 29L69 74L53 94Q9 95 5 51" fill="#e89a50" />
          <path class="fold right" (animationend)="folded.emit()" d="M95 51Q91 32 82 29L17 73Q53 123 95 51" fill="#ffdaa1" />
          <path fill="#ff7535" d="M15 65L85 54L78 80L24 88Z" />
          <path
            stroke="#38142a"
            stroke-linecap="round"
            stroke-width="5"
            d="M36 69v4m24-8v4m-17 2q6 8 10-1"
            fill="none"
          />
        </svg>
      }
    }
  `,
})
export class Kitchen {
  readonly racks = Array.from({ length: 15 }, (_, i) => i);
  readonly columns = computed(() => Math.max(1, Math.ceil(this.auto() / 5)));
  rows(count: number, limit: number, index: number) {
    return Math.min(limit, count - index + (index % limit));
  }
  readonly slots = [0, 1, 2, 3, 4];
  readonly auto = input.required<number>();
  readonly crew = input.required<Shift[]>();
  readonly progress = input.required<number>();
  readonly sauce = input.required<number>();
  readonly folded = output<void>();
  readonly wrap = input.required<number>();
}
