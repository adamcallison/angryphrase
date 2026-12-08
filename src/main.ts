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
import { createLocalStoragePort } from './ports/localStoragePort';
import { createDownloadPort } from './ports/downloadPort';
import { createFilePickPort } from './ports/filePickPort';
import { createUrlLoadPort } from './ports/urlLoadPort';
import { createRngPort } from './ports/rngPort';
import { EpochMs } from './domain/time/EpochMs';

const ports = { storage: createLocalStoragePort(), download: createDownloadPort(), filePick: createFilePickPort(), urlLoad: createUrlLoadPort() };
const deps = { rng: createRngPort(), now: () => EpochMs.of(Date.now()) };

const initial = createInitialAppState(ports, deps);
const store = createAppStore(initial, deps, ports, { onRouteChange: syncHashToRoute });

installTeardown(store);
// Before mount, so the deep-linked route is set before first render (no
// landing-page flash). The onRouteChange wiring above makes the boot
// handshake write-free.
installHashRouting(store);

const target = document.getElementById('app');
if (target === null) throw new Error('main: #app element missing from index.html');
const app = mount(App, { target, props: { appStore: store } });

export default app;
