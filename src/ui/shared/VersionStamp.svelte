<script lang="ts">
</script>

<footer class="px-2 py-1 text-right text-[0.6rem] text-muted font-mono pointer-events-none select-none max-md:pb-[calc(0.25rem_+_var(--toast-bottom-inset))] md:fixed md:bottom-0 md:right-0">
  {#if __APP_BUILD_CHANNEL__}<span class="text-amber-500">{__APP_BUILD_CHANNEL__}</span> · {/if}{__APP_COMMIT_HASH__} · {__APP_BUILD_TIME__}
</footer>
