<script lang="ts" module>
  export type IconName =
    | 'back'
    | 'chevron'
    | 'plus'
    | 'more'
    | 'more-vertical'
    /** Safari 27's Page Menu, at the left end of its address bar: three lines, the last one shorter */
    | 'page-menu'
    | 'link'
    | 'search'
    | 'play'
    | 'pause'
    | 'cards'
    | 'translate'
    | 'eye-off'
    | 'lock'
    | 'download'
    | 'clock'
    | 'document'
    | 'pencil'
    | 'person'
    | 'sliders'
    | 'check'
    | 'arrow-left'
    | 'arrow-right'
    | 'arrow-up'
    | 'arrow-down'
    | 'repeat'
    | 'cloud-up'
    | 'help'
    | 'mail'
    | 'close'
    | 'trash'
    | 'undo'
    | 'chart'
    | 'gear'
    | 'share'
    | 'add-square'
    | 'compass'
    | 'bell'
    | 'phone'
    | 'headphones'
    | 'skip-back'
    | 'skip-forward'
    | 'list'
    | 'shuffle'
    | 'external';
</script>

<script lang="ts">
  let { name, size = 24, stroke = 1.9 }: { name: IconName; size?: number; stroke?: number } = $props();
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width={stroke}
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
  focusable="false"
>
  {#if name === 'back'}<path d="M15 4.5 7.5 12l7.5 7.5" />
  {:else if name === 'chevron'}<path d="m9 5 7 7-7 7" />
  {:else if name === 'plus'}<path d="M12 4.5v15M4.5 12h15" />
  {:else if name === 'more'}<circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none" /><circle
      cx="12"
      cy="12"
      r="1.6"
      fill="currentColor"
      stroke="none"
    /><circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none" />
  {:else if name === 'more-vertical'}<circle cx="12" cy="5" r="1.6" fill="currentColor" stroke="none" /><circle
      cx="12"
      cy="12"
      r="1.6"
      fill="currentColor"
      stroke="none"
    /><circle cx="12" cy="19" r="1.6" fill="currentColor" stroke="none" />
  {:else if name === 'link'}<path d="M10 14a4.2 4.2 0 0 0 6 0l3-3a4.2 4.2 0 0 0-6-6l-1.2 1.2" /><path
      d="M14 10a4.2 4.2 0 0 0-6 0l-3 3a4.2 4.2 0 0 0 6 6l1.2-1.2"
    />
  {:else if name === 'search'}<circle cx="10.5" cy="10.5" r="6.5" /><path d="m20 20-4.6-4.6" />
  {:else if name === 'play'}<!-- Its weight, not its box, is on the middle, so it looks centred in a circle as it is:
      no button moves it (decision 0097) --><path
      d="M7.56 5.2v13.6a.8.8 0 0 0 1.2.7l11-6.8a.8.8 0 0 0 0-1.4l-11-6.8a.8.8 0 0 0-1.2.7Z"
      fill="currentColor"
      stroke="none"
    />
  {:else if name === 'pause'}<rect
      x="6.5"
      y="5"
      width="3.6"
      height="14"
      rx="1"
      fill="currentColor"
      stroke="none"
    /><rect x="13.9" y="5" width="3.6" height="14" rx="1" fill="currentColor" stroke="none" />
  {:else if name === 'cards'}<rect x="3.5" y="7.5" width="12" height="12" rx="3" /><path
      d="M8.5 7.5V6.5a3 3 0 0 1 3-3h6a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-2"
    />
  {:else if name === 'translate'}<path
      d="M3 5.5h9M7.5 3.5v2M5.2 5.5c.7 3 2.9 5.4 5.6 6.6M10 5.5c-.8 3.4-3.2 6-6.5 7.4"
    /><path d="m12.5 21 4-9.5 4 9.5M14 17.5h5" />
  {:else if name === 'eye-off'}<path d="M3 3l18 18" /><path
      d="M10.6 5.2A10.6 10.6 0 0 1 12 5c5 0 8.5 4.2 9.5 7-.4 1.1-1.2 2.5-2.4 3.8M6.6 6.6C4.6 7.9 3.2 9.9 2.5 12c1 2.8 4.5 7 9.5 7 1.8 0 3.4-.5 4.8-1.3"
    /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
  {:else if name === 'lock'}<rect x="5" y="10.5" width="14" height="10" rx="2.5" /><path
      d="M8 10.5V8a4 4 0 0 1 8 0v2.5"
    />
  {:else if name === 'download'}<path d="M12 3.5v11M7.5 10l4.5 4.5 4.5-4.5" /><path
      d="M4.5 15.5v2a3 3 0 0 0 3 3h9a3 3 0 0 0 3-3v-2"
    />
  {:else if name === 'clock'}<circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" />
  {:else if name === 'pencil'}<path d="M4 20h4L19 9l-4-4L4 16v4z" /><path d="M13.5 6.5l4 4" />
  {:else if name === 'document'}<path d="M6.5 3.5h7l4 4v13h-11z" /><path d="M13.5 3.5v4h4" />
  {:else if name === 'person'}<circle cx="12" cy="8" r="4" /><path
      d="M4.5 20.5c1.2-3.8 4.2-5.5 7.5-5.5s6.3 1.7 7.5 5.5"
    />
  {:else if name === 'sliders'}<path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle
      cx="9"
      cy="17"
      r="2"
    />
  {:else if name === 'check'}<path d="m4.5 12.5 4.5 4.5 10.5-10.5" />
  {:else if name === 'arrow-left'}<path d="M20 12H4.5M10.5 6l-6 6 6 6" />
  {:else if name === 'arrow-right'}<path d="M4 12h15.5M13.5 6l6 6-6 6" />
  {:else if name === 'arrow-up'}<path d="M12 20V4.5M6 10.5l6-6 6 6" />
  {:else if name === 'arrow-down'}<path d="M12 4v15.5M6 13.5l6 6 6-6" />
  {:else if name === 'repeat'}<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" /><path d="M19.5 3.5v4.2h-4.2" />
  {:else if name === 'cloud-up'}<path
      d="M7.5 19h9.5a4.5 4.5 0 0 0 .4-8.98 6 6 0 0 0-11.55 1.7A3.75 3.75 0 0 0 7.5 19Z"
    /><path d="M12 16v-5" /><path d="m9.5 13 2.5-2.5 2.5 2.5" />
  {:else if name === 'help'}<circle cx="12" cy="12" r="8.5" /><path
      d="M9.6 9.6a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1.1.9-1.1 1.6v.4"
    /><circle cx="12" cy="16.9" r="1" fill="currentColor" stroke="none" />
  {:else if name === 'mail'}<rect x="3" y="5.5" width="18" height="13" rx="2" /><path d="m3.5 7 8.5 6 8.5-6" />
  {:else if name === 'close'}<path d="M6 6l12 12M18 6 6 18" />
  {:else if name === 'trash'}<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13" />
  {:else if name === 'undo'}<path d="M9 7 4.5 11.5 9 16" /><path d="M5 11.5h9.5a5 5 0 0 1 0 10H12" />
  {:else if name === 'chart'}<path d="M5 20V11M12 20V5M19 20v-7" />
  {:else if name === 'external'}<path
      d="M14 4h6v6M20 4l-10 10M10 5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-5"
    />
  {:else if name === 'share'}<path d="M12 3.5v11M8 7.5l4-4 4 4" /><path d="M8.5 10.5H6.5v10h11v-10h-2" />
  {:else if name === 'add-square'}<rect x="3.5" y="3.5" width="17" height="17" rx="4" /><path d="M12 8v8M8 12h8" />
  {:else if name === 'page-menu'}<path d="M4.5 7h15M4.5 12h15M4.5 17h10" />
  {:else if name === 'compass'}<circle cx="12" cy="12" r="8.5" /><path d="m15.5 8.5-2 5-5 2 2-5Z" />
  {:else if name === 'bell'}<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z" /><path d="M10 20.5a2 2 0 0 0 4 0" />
  {:else if name === 'headphones'}<path d="M4.5 15.5V12a7.5 7.5 0 0 1 15 0v3.5" /><rect
      x="3.5"
      y="14"
      width="4.5"
      height="6.5"
      rx="2"
    /><rect x="16" y="14" width="4.5" height="6.5" rx="2" />
  {:else if name === 'skip-back'}<path d="M6 5.5v13" stroke-width="2.4" /><path
      d="M19 6.3v11.4a.8.8 0 0 1-1.2.7l-9.1-5.7a.8.8 0 0 1 0-1.4l9.1-5.7a.8.8 0 0 1 1.2.7Z"
      fill="currentColor"
      stroke="none"
    />
  {:else if name === 'skip-forward'}<path d="M18 5.5v13" stroke-width="2.4" /><path
      d="M5 6.3v11.4a.8.8 0 0 0 1.2.7l9.1-5.7a.8.8 0 0 0 0-1.4L6.2 5.6A.8.8 0 0 0 5 6.3Z"
      fill="currentColor"
      stroke="none"
    />
  {:else if name === 'list'}<path d="M9 6.5h11M9 12h11M9 17.5h11" /><circle
      cx="4.5"
      cy="6.5"
      r="1.3"
      fill="currentColor"
      stroke="none"
    /><circle cx="4.5" cy="12" r="1.3" fill="currentColor" stroke="none" /><circle
      cx="4.5"
      cy="17.5"
      r="1.3"
      fill="currentColor"
      stroke="none"
    />
  {:else if name === 'shuffle'}<path d="M3.5 7h3.2c1.9 0 3.1.9 4.1 2.4l2.4 3.7c1 1.5 2.2 2.4 4.1 2.4h3.2" /><path
      d="M3.5 16.5h3.2c1.3 0 2.3-.4 3.1-1.1M13.6 8.1c.8-.7 1.8-1.1 3.1-1.1h3.8"
    /><path d="m18 4.5 2.5 2.5L18 9.5M18 13l2.5 2.5L18 18" />
  {:else if name === 'phone'}<rect x="6.5" y="2.5" width="11" height="19" rx="2.5" /><path d="M10.5 18.5h3" />
  {:else if name === 'gear'}<circle cx="12" cy="12" r="3" /><path
      d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"
    />
  {/if}
</svg>
