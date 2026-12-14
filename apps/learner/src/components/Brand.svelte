<script lang="ts">
  /** The app icon beside the name: the same artwork as the Home Screen and the browser tab (decision 0067) */
  import appIcon from '../assets/icons/icon.svg';
</script>

<span class="brand"><img class="mark" src={appIcon} alt="" width="36" height="36" />Fluent</span>

<style>
  .brand {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    font-size: var(--fs-heading);
    font-weight: 780;
    --tracking: var(--track-title);
  }
</style>
