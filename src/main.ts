import './app.css';
import faviconUrl from './assets/favicon.png';

const link = document.createElement('link');
link.rel = 'icon';
link.type = 'image/png';
link.href = faviconUrl;
document.head.appendChild(link);

import { mount } from 'svelte';
import App from './ui/app/App.svelte';
import { createAppStore } from './ui/bindings/appStore.svelte';
import { createInitialAppState } from './ui/bindings/boot';
import { installTeardown } from './ui/bindings/teardown';
import { installHashRouting, syncHashToRoute } from './ui/bindings/hashRouting';
import { installThemeBinding, syncThemeToSettings } from './ui/bindings/themeBinding';
import { createLocalStoragePort } from './ports/localStoragePort';
import { createDownloadPort } from './ports/downloadPort';
import { createFilePickPort } from './ports/filePickPort';
import { createUrlLoadPort } from './ports/urlLoadPort';
import { createRngPort } from './ports/rngPort';
import { EpochMs } from './domain/time/EpochMs';

const ports = { storage: createLocalStoragePort(), download: createDownloadPort(), filePick: createFilePickPort(), urlLoad: createUrlLoadPort() };
const deps = { rng: createRngPort(), now: () => EpochMs.of(Date.now()) };

const initial = createInitialAppState(ports, deps);
// The onSettingsChange closure references `store` before its initializer
// completes, which is safe: it only ever runs after construction.
const store = createAppStore(initial, deps, ports, {
  onRouteChange: syncHashToRoute,
  onSettingsChange: () => syncThemeToSettings(store),
});

installTeardown(store);
// Before mount, so the deep-linked route is set before first render (no
// landing-page flash). The onRouteChange wiring above makes the boot
// handshake write-free.
installHashRouting(store);
// Before mount, so the booted theme applies before first paint. When the
// pre-paint script in index.html already applied the same resolution, the
// class toggle is a no-op — the boot handshake is write-free the same way
// hashRouting's is.
installThemeBinding(store);

const target = document.getElementById('app');
if (target === null) throw new Error('main: #app element missing from index.html');
const app = mount(App, { target, props: { appStore: store } });

export default app;
