import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';

/** Thin line icons (UI chrome never uses emoji — spec §5). Static, trusted SVG strings. */
const PATHS = {
  apps: '<path stroke-width="3.8" d="M5 5h.01M12 5h.01M19 5h.01M5 12h.01M12 12h.01M19 12h.01M5 19h.01M12 19h.01M19 19h.01"/>',
  search:'<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',
  spit:'<path d="M12 2v3M5 5h14l-3 12H8zM12 17v4m-5 0h10M7 10l11-3M8 14l9-3"/>',
  book:'<rect x="5" y="3" width="15" height="18" rx="3"/><circle cx="13" cy="10" r="3"/><path d="M10 16h6M3 8h3M3 16h3"/>',
  wallet:'<path d="M20 8V6H5a2 2 0 0 1 0-4h12M3 4v14a2 2 0 0 0 2 2h15v-4"/><rect x="13" y="10" width="9" height="5" rx="2"/>',
  board:'<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 9h10M7 14h6"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4M17 3v4M3 10h18M8 15l3 3 5-5"/>',
  shield:'<path d="M12 2 4 5v6q0 7 8 11 8-4 8-11V5zM9 12l2 2 4-5"/>',
  dice: '<g transform="rotate(14 12 12)"><rect x="3" y="3" width="18" height="18" rx="4"/><path stroke-width="3" d="M8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01"/></g>',
  share: '<circle cx="6" cy="12" r="3"/><circle cx="18" cy="5" r="3"/><circle cx="18" cy="19" r="3"/><path d="M9 10.5l6-4m-6 7l6 4"/>',
  filter: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/>',
  locate: '<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="1.6"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
  map: '<path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15"/>',
  gamepad: '<path d="M7 7h10a5 5 0 0 1 5 5l-1 5a2.5 2.5 0 0 1-4.6 1L15 16H9l-1.4 2A2.5 2.5 0 0 1 3 17l-1-5a5 5 0 0 1 5-5zM7 10v4M5 12h4M15.5 11h.01M18 13.5h.01"/>',
  list: '<path d="M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  pin: '<path d="M12 21s-7-6.1-7-11.5A7 7 0 0 1 19 9.5C19 14.9 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  nav: '<path d="M3 11l18-8-8 18-2-8-8-2z"/>',
  trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4zM17 6h3a3 3 0 0 1-3 3M7 6H4a3 3 0 0 0 3 3"/>',
  chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>',
  minus: '<path d="M6 12h12"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  reset: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  chevron: '<path d="M6 9l6 6 6-6"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  grip: '<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  cube: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  gem: '<path d="M6 3h12l4 6-10 12L2 9z"/><path d="M2 9h20M12 21L8 9l4-6 4 6z"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6"/>',
} as const;

export type IconName = keyof typeof PATHS;

@Component({
  selector: 'kb-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span [innerHTML]="svg()"></span>`,
  styles: `:host { display: inline-flex; line-height: 0; } span { display: inline-flex; }`,
})
export class IconComponent {
  readonly name = input.required<IconName>();
  readonly size = input(16);
  private readonly sanitizer = inject(DomSanitizer);
  readonly svg = computed(() =>
    this.sanitizer.bypassSecurityTrustHtml(
      `<svg viewBox="0 0 24 24" width="${this.size()}" height="${this.size()}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[this.name()]}</svg>`,
    ),
  );
}

/** Orange rounded-square mark with three bars (logo). */
@Component({
  selector: 'kb-logo-mark',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<svg viewBox="0 0 32 32" [attr.width]="size()" [attr.height]="size()" aria-hidden="true">
    <rect x="2" y="2" width="28" height="28" rx="9" fill="#ff7a00" />
    <rect x="9" y="17" width="3.2" height="7" rx="1.2" fill="#1a0a00" />
    <rect x="14.4" y="10" width="3.2" height="14" rx="1.2" fill="#1a0a00" />
    <rect x="19.8" y="14" width="3.2" height="10" rx="1.2" fill="#1a0a00" />
  </svg>`,
  styles: `:host { display: inline-flex; }`,
})
export class LogoMarkComponent {
  readonly size = input(22);
}
