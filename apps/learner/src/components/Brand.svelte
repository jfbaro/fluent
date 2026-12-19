<script lang="ts">
  /** The app icon beside the name: the same artwork as the Home Screen and the browser tab (decision 0067) */
  import appIcon from '../assets/icons/icon.svg';
</script>

<span class="brand whole-words"><img class="mark" src={appIcon} alt="" width="36" height="36" />Fluent</span>

<style>
  .brand {
    display: inline-flex;
    max-width: 100%;
    white-space: nowrap;
    align-items: center;
    gap: 8px;
    font-size: min(var(--fs-heading), var(--tap));
    font-weight: 700;
    letter-spacing: var(--track-heading);
  }
</style>
