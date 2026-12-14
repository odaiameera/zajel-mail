<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import CornerActions from '$lib/components/CornerActions.svelte';
	import Sidebar from '$lib/components/Sidebar.svelte';
	import AppRail from '$lib/components/AppRail.svelte';
	import AIAssistantRail from '$lib/components/AIAssistantRail.svelte';
	import ComposerShell from '$lib/components/composer/ComposerShell.svelte';
	import ProfileCard from '$lib/components/ProfileCard.svelte';
	import ToastContainer from '$lib/components/ToastContainer.svelte';
	import StepUpDialog from '$lib/components/StepUpDialog.svelte';
	import ShortcutHelp from '$lib/components/ShortcutHelp.svelte';
	import SearchInput from '$lib/components/SearchInput.svelte';
	import { goto, afterNavigate, invalidateAll, onNavigate, replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import { PHONE_QUERY, sidebarIsDrawer } from '$lib/stores/viewport';
	import { composer, openCompose, setMode } from '$lib/stores/compose';
	import { MAILTO_PARAM, composeFromMailto } from '$lib/utils/mailto';
	import { onMount, setContext, untrack, type Snippet } from 'svelte';
	import { APP_PANEL, type AppPanelContext } from '$lib/app-panel';
	import { createReadingPaneStore } from '$lib/stores/readingPane';
	import { applyLook, applyTheme, watchSystemTheme } from '$lib/theme';
	import { externalLogos } from '$lib/stores/appearance';
	import { profilePhoto } from '$lib/stores/profilePhoto';
	import { realtime } from '$lib/stores/realtime';
	import { calendarNotify } from '$lib/stores/calendarNotify';
	import { canNotify, showNotification, subscribePush } from '$lib/notifications';
	import { showToast } from '$lib/stores/toast';
	import { watchForSignOut } from '$lib/signed-out';
	import { holdRecheckDelay } from '$lib/inbox-hold';
	import { browser } from '$app/environment';
	import {
		SIDEBAR_WIDTH,
		leftColumnWidth,
		listWidth as listPane,
		listHeight as listHeightPane,
		nudgeWidth,
		sidebarWidth as sidebarPane,
		startWidthDrag
	} from '$lib/stores/paneWidths';
	import { loadUserState, reloadUserState } from '$lib/stores/userState';
	import { AI_ASSISTANT_CONTEXT, type AIAssistantContext } from '$lib/types/assistant';
	import { LABELS_CONTEXT, type LabelsContext } from '$lib/types/labels';
	import type { LayoutData } from './$types';

	let { data, children }: { data: LayoutData; children: Snippet } = $props();

	// Intentionally the initial value from the server.
	let { readingPaneDefault } = data;
	const readingPane = createReadingPaneStore(readingPaneDefault);
	setContext('readingPane', readingPane);
	// After that it follows the saved setting whenever that changes (Settings
	// → Appearance, another tab, Import, Reset). Only a change: every reload
	// of `data` brings the same value again, and that must not undo a pane
	// just switched from a list's own button, whose save is still on its way.
	const savedReadingPane = $derived(data.readingPaneDefault);
	$effect(() => readingPane.follow(savedReadingPane));
	// The theme likewise. The first paint takes it from a cookie; this puts
	// right a browser whose cookie is behind, and shows one brought in by
	// Import or Reset. Only a change here too, so a theme being tried out in
	// Settings before Save isn't taken back by new mail arriving.
	const savedTheme = $derived(data.theme);
	$effect(() => applyTheme(savedTheme));
	// System follows the operating system's setting as it changes.
	$effect(() => watchSystemTheme(savedTheme));
	// The rest of the look on <html> (accent, text size, motion), and whether
	// avatars may show logos from other servers. The first paint takes the
	// first three from a cookie too (see app.html).
	// Each a plain value, as the theme is: every reload (new mail) brings a
	// new appearance object, and re-applying it would take back an accent or
	// text size being tried out in Settings before Save.
	const savedAccent = $derived(data.appearance.accent);
	const savedTextSize = $derived(data.appearance.textSize);
	const savedMotion = $derived(data.appearance.motion);
	const savedExternalLogos = $derived(data.appearance.externalLogos);
	$effect(() => applyLook({ accent: savedAccent, textSize: savedTextSize, motion: savedMotion }));
	$effect(() => externalLogos.set(savedExternalLogos));
	// Signatures, sending addresses and the per-account settings are loaded
	// into a store when the app opens. They belong to the account in use, so
	// switching account fetches them again: the composer went on offering
	// the last account's signatures and From addresses, and Settings listed
	// signatures that couldn't be saved. Before the page under this layout
	// is redrawn for the new account, so it sees a store that isn't loaded
	// yet and waits for it.
	let stateOfAccount = untrack(() => data.activeAccountId);
	$effect.pre(() => {
		const id = data.activeAccountId;
		if (id === stateOfAccount) return;
		stateOfAccount = id;
		void reloadUserState();
	});
	// A getter, so consumers see the labels of the current page data (a new
	// label, another account) rather than those of the first load.
	setContext<LabelsContext>(LABELS_CONTEXT, {
		get current() {
			return data.labels ?? [];
		}
	});

	let searchQuery = $state(page.url.searchParams.get('q') ?? '');

	$effect(() => {
		// Keep the search box in sync with the URL. Navigating to /inbox,
		// /folder/*, etc. clears the chips; /search hydrates them from `q`.
		if (page.url.pathname === '/search') {
			searchQuery = page.url.searchParams.get('q') ?? '';
		} else {
			searchQuery = '';
		}
	});
	let profileOpen = $state(false);
	let profileCardEl = $state<HTMLDivElement | undefined>(undefined);
	let sidebarCollapsed = $state(false);
	let assistantOpen = $state(page.url.searchParams.get('assistant') === 'open');
	let currentEmailId = $state<string | null>(null);

	// The composer and the agent open in the same spot above the corner
	// buttons, so one gives way to the other: opening the agent folds a
	// message being written down to its bar, and bringing the composer up
	// (or starting a new message) closes the agent.
	function openAssistant() {
		if ($composer.mode === 'popup' || $composer.mode === 'fullscreen' || $composer.mode === 'integrated') setMode('minimized');
		assistantOpen = true;
	}
	$effect(() => {
		const mode = $composer.mode;
		if (mode === 'popup' || mode === 'fullscreen' || mode === 'integrated') untrack(() => { assistantOpen = false; });
	});

	setContext<AIAssistantContext>(AI_ASSISTANT_CONTEXT, {
		open: openAssistant,
		setCurrentEmail: (id) => { currentEmailId = id; },
		clearCurrentEmail: (id) => {
			if (currentEmailId === id) currentEmailId = null;
		}
	});

	const avatarLetter = $derived((data.displayName ?? 'O')[0].toUpperCase());
	// An account's colour (the avatar and its ring) is there to tell linked
	// accounts apart. With only one it is just a
	// second accent competing with the real one, so it waits for a second.
	const accountColor = $derived(
		(data.accounts?.length ?? 0) > 1 ? (data.activeAccountColor ?? null) : null
	);

	// The left column is the open app's own navigation (see $lib/app-panel):
	// folders anywhere in Mail, otherwise whatever panel the page hosts, and
	// nothing but a gutter for a page that hosts none.
	let appPanel = $state.raw<Snippet | null>(null);
	// Ownership is checked against a plain variable, not the state. Going
	// from one panel-hosting page to another (Calendar → Contacts), the new
	// page registers before the old one's onDestroy runs, and inside that
	// navigation's update the state can still read as the old panel — so a
	// check against it cleared the panel that had just been set.
	let ownPanel: Snippet | null = null;
	setContext<AppPanelContext>(APP_PANEL, {
		set: (panel) => { ownPanel = panel; appPanel = panel; },
		clear: (panel) => {
			if (ownPanel !== panel) return;
			ownPanel = null;
			appPanel = null;
		},
		closeDrawer: () => { drawerOpen = false; }
	});
	const inMail = $derived(/^\/(inbox|folder|email|search|flagged)(\/|$)/.test(page.url.pathname));
	// Apps that always host a panel get their column from the start. The
	// shell's own markup (the column width) is written before the page has
	// registered its panel, so going by `appPanel` alone rendered these
	// pages with no column on a full load, and the panel slid in only once
	// the page's script ran.
	const panelRoute = $derived(/^\/(calendar|contacts|settings)(\/|$)/.test(page.url.pathname));
	const panelKind = $derived<'mail' | 'app' | 'none'>(
		inMail ? 'mail' : appPanel || panelRoute ? 'app' : 'none'
	);
	const railCollapsed = $derived(panelKind === 'mail' && sidebarCollapsed && !$sidebarIsDrawer);
	// The left column's width is yours to drag (its right edge, the side of
	// the island), and it is one width for every app: Mail's folders and the
	// panels of Calendar, Contacts and Settings all take it, so the island's
	// edge stays put when you move between them. Only the mail sidebar
	// collapses to an icon strip; app panels are always full width. The
	// stores live for the whole session; they are filled from the cookies
	// once, in the browser only, since on the server a module's store would
	// be shared by every request; the server draws from the page data
	// instead.
	if (browser) {
		untrack(() => {
			sidebarPane.set(data.paneSidebarWidth);
			listPane.set(data.paneListWidth);
			listHeightPane.set(data.paneListHeight);
		});
	}
	const sidebarPx = $derived(browser ? $sidebarPane : data.paneSidebarWidth);
	let resizingSidebar = $state(false);
	// Room for the island beside it: Mail's list and a reading pane at their
	// narrowest, plus the app rail. The other apps keep to the same cap, so
	// a width set in one is never out of reach in another.
	const sidebarMax = () => Math.min(SIDEBAR_WIDTH.max, window.innerWidth - 52 - 640);
	const sidebarWidth = $derived(leftColumnWidth(panelKind, sidebarPx, sidebarCollapsed));
	const resizeLabel = $derived(
		panelKind === 'mail'
			? 'Resize the folder list'
			: page.url.pathname.startsWith('/calendar')
				? 'Resize the calendar list'
				: page.url.pathname.startsWith('/contacts')
					? 'Resize the contact lists'
					: page.url.pathname.startsWith('/settings')
						? 'Resize the settings list'
						: 'Resize the side panel'
	);
	// Settings on a phone opens on its own section list (/settings), with a
	// way back to it from every section, so the drawer has nothing to add.
	const settingsRoute = $derived(page.url.pathname.startsWith('/settings'));

	// Below `lg` the left column becomes a drawer opened from the header,
	// and it closes itself once you pick somewhere to go.
	let drawerOpen = $state(false);
	afterNavigate(() => { drawerOpen = false; });

	// The search page with nothing searched for yet, which is where the
	// installed app's Search shortcut lands: the box is ready to type in.
	let searchInput = $state<{ focus: () => void }>();
	afterNavigate(() => {
		if (page.url.pathname === '/search' && !page.url.searchParams.get('q')) searchInput?.focus();
	});

	// A mailto: link this app was asked to handle (see routes/mailto): open
	// the composer with what the link asks for. The link then comes off the
	// address, so a refresh, or the back button, doesn't start the message
	// over on top of whatever has been written since.
	afterNavigate(() => {
		const link = page.url.searchParams.get(MAILTO_PARAM);
		if (link === null) return;
		openCompose(composeFromMailto(link));
		const rest = new URL(page.url);
		rest.searchParams.delete(MAILTO_PARAM);
		replaceState(rest, page.state);
	});

	// Dragging the open drawer (or the dimmed page beside it) to the left
	// moves it with the finger. Let go past a third of its width, or with a
	// flick, and it closes; otherwise it springs back. Touch and pen only —
	// a mouse closes it with a click.
	let drawerEl = $state<HTMLDivElement | undefined>(undefined);
	let dragX = $state(0);
	let dragWidth = $state(280);
	let dragging = $state(false);
	let drag: { x: number; y: number; axis: 'x' | 'y' | null; lastX: number; lastT: number; vx: number } | null = null;
	let suppressClick = false;

	function onDrawerPointerDown(e: PointerEvent) {
		if (!drawerOpen || !$sidebarIsDrawer || e.pointerType === 'mouse') return;
		drag = { x: e.clientX, y: e.clientY, axis: null, lastX: e.clientX, lastT: e.timeStamp, vx: 0 };
	}

	function onDrawerPointerMove(e: PointerEvent) {
		if (!drag) return;
		const dx = e.clientX - drag.x;
		if (!drag.axis) {
			const dy = e.clientY - drag.y;
			if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
			// Mostly vertical: a scroll, not a drag.
			if (Math.abs(dy) >= Math.abs(dx)) {
				drag = null;
				return;
			}
			drag.axis = 'x';
			dragWidth = drawerEl?.offsetWidth || 280;
			dragging = true;
			try {
				(e.currentTarget as Element).setPointerCapture(e.pointerId);
			} catch {
				// The pointer is already gone.
			}
		}
		const dt = Math.max(1, e.timeStamp - drag.lastT);
		drag.vx = 0.8 * ((e.clientX - drag.lastX) / dt) + 0.2 * drag.vx;
		drag.lastX = e.clientX;
		drag.lastT = e.timeStamp;
		dragX = Math.min(0, dx);
	}

	function onDrawerPointerEnd(e: PointerEvent) {
		const ended = drag;
		drag = null;
		if (!ended?.axis) return;
		// px/ms, and only if the finger was still moving when it lifted.
		const flick = e.type === 'pointerup' && e.timeStamp - ended.lastT < 100 && ended.vx < -0.4;
		if (e.type === 'pointerup' && (dragX < -dragWidth / 3 || flick)) drawerOpen = false;
		dragging = false;
		dragX = 0;
		// The lifted finger can still produce a click on whatever is under
		// it; a drag isn't a tap.
		suppressClick = true;
		setTimeout(() => { suppressClick = false; }, 50);
	}

	function onDrawerClickCapture(e: MouseEvent) {
		if (!suppressClick) return;
		e.preventDefault();
		e.stopPropagation();
	}

	// Moving between apps on a phone (Mail, Calendar, Contacts, Settings),
	// the page content fades out and the next app fades in; the header and
	// tab bar stay put. Uses the View Transitions API where there is one
	// (Safari 18, Chrome); elsewhere the switch is instant, as it is on
	// wider screens and with reduced motion. The name that picks out the
	// content is set only for the transition (see .app-switching in
	// layout.css): permanently, it would make the content a stacking context
	// and trap the pages' own modals beneath the tab bar.
	function appOf(pathname: string): string {
		if (/^\/(inbox|folder|email|search|flagged)(\/|$)/.test(pathname)) return 'mail';
		return pathname.split('/')[1] ?? '';
	}

	onNavigate((navigation) => {
		if (!navigation.from || !navigation.to) return;
		if (appOf(navigation.from.url.pathname) === appOf(navigation.to.url.pathname)) return;
		if (
			typeof document.startViewTransition !== 'function' ||
			!window.matchMedia(PHONE_QUERY).matches ||
			window.matchMedia('(prefers-reduced-motion: reduce)').matches
		) {
			return;
		}
		const root = document.documentElement;
		root.classList.add('app-switching');
		return new Promise<void>((resolve) => {
			const transition = document.startViewTransition(async () => {
				resolve();
				await navigation.complete.catch(() => {});
			});
			transition.finished.finally(() => root.classList.remove('app-switching')).catch(() => {});
		});
	});
	// Mail lists, where the phone layout floats a Compose button. Not an open
	// message: there the button would sit on top of the text being read.
	const onMailRoute = $derived(
		/^\/(inbox|folder|search|flagged)(\/|$)/.test(page.url.pathname)
	);

	onMount(() => {
		// Phase 13: avatar / labels / signatures live server-side now.
		// Wipe leftover localStorage + cookie state from earlier phases on
		// the first load after deploy so stale browser data can't shadow
		// the canonical SQLite values.
		const PHASE_13_CLEARED_KEY = 'ameera.phase13.cleared';
		try {
			if (!localStorage.getItem(PHASE_13_CLEARED_KEY)) {
				localStorage.removeItem('profile_photo_v2');
				localStorage.removeItem('profile_photo');
				localStorage.removeItem('ameera_signature');
				localStorage.removeItem('label_meta');
				localStorage.removeItem('folder_meta');
				localStorage.setItem(PHASE_13_CLEARED_KEY, '1');
			}
		} catch {
			// Private mode / quota errors — best-effort.
		}
		document.cookie = 'label_meta=; Path=/; Max-Age=0';
		document.cookie = 'folder_meta=; Path=/; Max-Age=0';
		// Phase 15a: legacy plain-text signature cookie is replaced by the
		// SQLite-backed Signatures page. Wipe it so stale browser data
		// can't reappear in any future export.
		document.cookie = 'signature=; Path=/; Max-Age=0';

		loadUserState();
		profilePhoto.hydrate();

		// Offer this app as the system handler for mailto: links, so it can be
		// set as the default mail app the way Gmail/Outlook web can. Browsers
		// gate this behind a user gesture / prior engagement and only prompt
		// once, so a quiet best-effort call here is enough.
		try {
			navigator.registerProtocolHandler?.('mailto', '/mailto?to=%s');
		} catch {
			// Unsupported browser or blocked by policy — non-fatal.
		}

		const handler = () => readingPane.setFromViewport(window.innerWidth);
		window.addEventListener('resize', handler);

		// Real-time push: keep the SSE connection open for the lifetime of
		// the (app) layout. We deliberately don't disconnect on
		// `document.hidden` — screen lock, App Nap, Spaces switch, or just
		// looking away can flip visibility for arbitrary durations, and
		// the user expects new mail to be live the moment they look back,
		// not after a fresh handshake.
		realtime.connect();

		// The session ended while the app was open (signed out from another
		// device, or expired): say so, and offer the way back. Loading this
		// page again is that way: signed out, it leads to the sign-in form
		// and then back here. Offered, not done: a message being written
		// would be lost with the page.
		const stopWatching = watchForSignOut(() => {
			showToast({
				message: 'You have been signed out.',
				duration: 0,
				action: { label: 'Sign in', onClick: () => location.reload() }
			});
		});

		return () => {
			stopWatching();
			window.removeEventListener('resize', handler);
			realtime.disconnect();
			calendarNotify.stop();
		};
	});

	// A device with a push subscription gets new mail and reminders from the
	// server (see $lib/server/push), so the open app leaves those system
	// notifications to it rather than showing each one twice. Each load
	// renews the subscription, which also re-links it after a new sign-in;
	// a device turned off in Settings → Notifications is left alone.
	let pushActive = $state(false);
	// A primitive, so the effect below runs when notifications are turned on
	// or off, not on every data refresh.
	const notificationsOn = $derived(data.notificationsEnabled);
	$effect(() => {
		if (!notificationsOn || !canNotify()) {
			pushActive = false;
			return;
		}
		subscribePush({ auto: true })
			.then((ok) => { pushActive = ok; })
			.catch(() => { pushActive = false; });
	});

	// The stream is opened for the account active at connect time (the
	// cookie the hooks read), so an in-app switch would leave it listening
	// to the old account. Reopen it when the active account changes.
	let streamAccount: string | null | undefined;
	$effect(() => {
		const id = data.activeAccountId ?? null;
		if (streamAccount !== undefined && streamAccount !== id) untrack(() => realtime.connect());
		streamAccount = id;
	});

	// Calendar push: poll CalDAV change tokens + VALARM reminders while any
	// notification channel is on. Reacts to settings changes live.
	$effect(() => {
		const wantsCalendar =
			data.notificationsEnabled && (data.notifyCalendarEvents || data.notifyEventReminders);
		const options = {
			newEvents: data.notifyCalendarEvents,
			reminders: data.notifyEventReminders,
			remindersByPush: pushActive
		};
		if (wantsCalendar) {
			calendarNotify.start(options);
			calendarNotify.setOptions(options);
		} else {
			calendarNotify.stop();
		}
	});

	// New mail the Inbox is holding for Jev (see inbox-hold) normally shows
	// when Jev marks it, which the mail server's push brings here. If Jev
	// never answers, nothing changes on the server when the hold runs out,
	// so the page refreshes itself then, and the message (with its unread
	// count and alert below) appears in Important.
	$effect(() => {
		const endsIn = data.inboxHoldEndsIn;
		if (endsIn === null || endsIn === undefined) return;
		const timer = setTimeout(() => void invalidateAll(), holdRecheckDelay(endsIn));
		return () => clearTimeout(timer);
	});

	// Watch the inbox unread count for new mail. Kept as a plain `let`
	// (not `$state`) so writes don't re-trigger the effect that reads it.
	// `-1` is the "no baseline yet" sentinel — first effect run captures
	// the starting value without firing a toast.
	let lastInboxUnread = -1;
	/** Whose Inbox the count is. Another account's is a new baseline, not new mail. */
	let countedAccount: string | null | undefined = undefined;

	$effect(() => {
		const inbox = data.mailboxes.find((m) => m.role === 'inbox');
		if (!inbox) return;

		const current = inbox.unreadEmails;
		// Switching to an account with more unread mail announced the
		// difference as "N new messages".
		const account = data.activeAccountId ?? null;
		if (lastInboxUnread === -1 || account !== countedAccount) {
			lastInboxUnread = current;
			countedAccount = account;
			return;
		}

		if (current > lastInboxUnread) {
			const delta = current - lastInboxUnread;
			const onInbox = page.url.pathname === '/inbox';

			if (!onInbox) {
				showToast({
					message: `${delta} new message${delta === 1 ? '' : 's'}`,
					action: { label: 'View', onClick: () => goto('/inbox') }
				});
			}

			if (data.notificationsEnabled && !pushActive) {
				void showNotification(delta === 1 ? 'New message' : `${delta} new messages`, {
					body: 'Your inbox has new mail.',
					tag: 'ameera-mail-new',
					url: '/inbox'
				});
			}
		}

		lastInboxUnread = current;
	});

	function submitSearch(raw: string) {
		goto(`/search?q=${encodeURIComponent(raw)}`);
	}

	function handleClickOutside(e: MouseEvent) {
		if (profileOpen && profileCardEl && !profileCardEl.contains(e.target as Node)) {
			profileOpen = false;
		}
	}
</script>

<svelte:window
	onclick={handleClickOutside}
	onkeydown={(e) => { if (e.key === 'Escape' && drawerOpen) drawerOpen = false; }}
/>

<!--
	Two layouts from one grid. From `md` up: header across the top, then
	sidebar | content | agent anchor | app rail. Below `md` (phones): a single
	column of header, content, and the app rail turned into a bottom tab bar;
	the sidebar leaves the grid as a slide-in drawer and the agent drawer goes
	full-width. The desktop columns ride in a custom property so the same
	element can drop them below `md` — an inline grid-template-columns would
	win over any class.

	Between `md` and `lg` (phones in landscape, tablets in portrait) the
	desktop layout keeps everything but the left column, which is the
	drawer there too: a 224px column left the mail list and reading pane a
	sliver each at those widths.

	Added to the Home Screen on iOS, the page runs under the status bar
	(black-translucent, viewport-fit=cover), so the shell pads itself by the
	safe-area insets: the chrome colour runs up behind the clock and the
	header starts below it. In a browser tab the insets are 0. Its height is
	--app-height, not 100dvh, which iOS reports a status bar short there
	until something is dragged (see layout.css).
-->
<!--
	Behind the status bar on the Home Screen: a fixed, opaque strip in the
	chrome colour. iOS 27 blurs the top of an installed web app unless it
	finds a fixed element along the top edge to take the colour from. WebKit
	(LocalFrameView::fixedContainerEdges) hit-tests the middle of the top
	edge 4px down and wants a fixed or sticky box at least 90% of the width,
	over 10px tall and mostly opaque. The shell itself isn't fixed, so
	without this the blur smeared the account-colour border into a fade. Not
	pointer-events-none: when the closed drawer's dimmer (invisible, above
	this) is hit first, WebKit retries honouring pointer-events and must land
	here. Under the dimmer and the drawer so both still cover it; 0 tall in a
	browser tab.
-->
<div
	aria-hidden="true"
	class="fixed inset-x-0 top-0 z-[38] h-[env(safe-area-inset-top)] bg-surface"
></div>
<div
	class="app-shell h-[var(--app-height)] overflow-hidden bg-surface grid grid-cols-1 grid-rows-[auto_1fr_auto] md:grid-rows-[auto_1fr] md:[grid-template-columns:8px_minmax(0,1fr)_0px_52px] lg:[grid-template-columns:var(--shell-cols)]
		pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] md:pb-[env(safe-area-inset-bottom)]
		density-{data.density}"
	data-preview-lines={data.appearance.previewLines ?? undefined}
	data-avatars={data.appearance.avatars ? undefined : 'off'}
	data-separators={data.appearance.separators ? undefined : 'off'}
	style="--shell-cols: {sidebarWidth} minmax(0, 1fr) 0px 52px;
		transition: {resizingSidebar ? 'none' : 'grid-template-columns 0.3s ease'};"
>
	<!-- Row 1: Full-width header. From `md` it's three columns with the search
	     in the middle one, so the search stays put, centred, however wide the
	     sidebar is dragged or whether it's collapsed. On phones it's a row and
	     the search takes the room between the menu and the avatar. -->
	<div class="col-span-full flex items-center h-14 pl-2 md:pl-0 pr-0 gap-2 md:gap-4 md:grid md:grid-cols-[minmax(0,1fr)_minmax(240px,520px)_minmax(0,1fr)]">
		<!-- The header's left padding lives in this column, so both sides of the
		     search are the same width and it sits on the window's centre. -->
		<div class="flex items-center gap-2 md:gap-4 md:pl-4 min-w-0">
			<button
				type="button"
				onclick={() => { drawerOpen = true; }}
				class="lg:hidden w-10 h-10 shrink-0 flex items-center justify-center rounded-lg text-text-secondary hover:text-text hover:bg-surface-hover transition-colors cursor-pointer {panelKind === 'none' ? 'invisible' : settingsRoute ? 'max-md:invisible' : ''}"
				aria-label="Open menu"
				aria-expanded={drawerOpen}
			>
				<Icon name="menu" size={20} />
			</button>
			<h1 class="max-md:hidden font-wordmark text-lg font-bold text-text tracking-tight leading-none shrink-0 overflow-hidden whitespace-nowrap">
				{railCollapsed ? '' : 'zajel.'}
			</h1>
		</div>
		<SearchInput bind:this={searchInput} bind:value={searchQuery} onSubmit={submitSearch} mailboxes={data.mailboxes} />
		<div class="flex items-center justify-end min-w-0">
			<!-- 52px wrapper aligns avatar center with the AppRail column below -->
			<div class="w-[52px] shrink-0 flex items-center justify-center">
				<button
					onclick={(e) => { e.stopPropagation(); profileOpen = !profileOpen; }}
					class="w-8 h-8 rounded-full bg-accent text-white flex items-center justify-center text-xs font-semibold select-none shrink-0 cursor-pointer transition-shadow overflow-hidden"
					style={accountColor
						? `background-color: ${accountColor}; box-shadow: 0 0 0 2px var(--color-surface), 0 0 0 4px ${accountColor};`
						: ''}
					title="Accounts — {data.userEmail}"
				>
					{#if $profilePhoto.url}
						<img
							src={$profilePhoto.url}
							alt="Profile"
							class="w-full h-full object-cover origin-center pointer-events-none select-none"
							style="transform: translate({$profilePhoto.offsetX * (32 / 80)}px, {$profilePhoto.offsetY * (32 / 80)}px) scale({$profilePhoto.zoom});"
							draggable="false"
						/>
					{:else}
						{avatarLetter}
					{/if}
				</button>
			</div>
		</div>
	</div>

	<!--
		Row 2, Col 2: Main content — the tray.

		Mail list and reading pane sit on --color-bg, rounded on all four
		corners and inset from the bottom of the window so the chrome colour
		shows beneath. The chrome around it (sidebar, app rail, header) stays on
		--color-surface and runs to the window edge.

		Note the direction: the CHROME is the recessed tone and the CONTENT is
		the raised one — #080b10 chrome under a #10151e tray in dark, #f6f8fa
		chrome under a #ffffff tray in light. That is
		GitHub's own model, where the global header and sidebars sit behind the
		page rather than above it, and it holds in both themes. (It is the
		reverse of what this app did before, when the content was the darker
		tone; if the tray ever stops reading as raised, that inversion is the
		first thing to check.)

		Only the bottom is inset: left and right already meet the chrome, so the
		corners alone separate them.
	-->
	<main class="row-start-2 md:col-start-2 md:mb-2 overflow-hidden min-w-0 min-h-0 bg-bg md:island-corners">
		<!-- What fades when switching apps on a phone; the tray behind it stays. -->
		<div class="app-content h-full">
			{@render children()}
		</div>
	</main>

	<!-- Row 2, Col 1: the open app's navigation — after <main> in the DOM so
	     the page has registered its panel (if any) before this renders; grid
	     placement puts it back on the left. `lg:contents` keeps the panel
	     itself as the grid item on wide screens; below `lg` this wrapper is
	     the drawer. The mail sidebar's collapse button closes the drawer
	     there, since a 48px icon strip makes no sense as an overlay.
	     The drawer slides on the `translate` property (what Tailwind's
	     translate utilities set), with iOS's sheet curve: quick to start,
	     long to settle, and a little quicker out than in. The backdrop stays
	     in the DOM so it can fade out as well as in. -->
	{#if panelKind !== 'none'}
		<button
			type="button"
			class="lg:hidden fixed inset-0 z-40 bg-black/50 cursor-default touch-none transition-opacity ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none
				{drawerOpen ? 'opacity-100 duration-[320ms]' : 'opacity-0 pointer-events-none duration-[240ms]'}"
			style={dragging ? `opacity: ${Math.max(0, 1 + dragX / dragWidth)}; transition: none;` : undefined}
			aria-label="Close menu"
			aria-hidden={!drawerOpen}
			tabindex={drawerOpen ? 0 : -1}
			onclick={() => { drawerOpen = false; }}
			onpointerdown={onDrawerPointerDown}
			onpointermove={onDrawerPointerMove}
			onpointerup={onDrawerPointerEnd}
			onpointercancel={onDrawerPointerEnd}
		></button>
		<!-- The drag is a touch shortcut; Escape and the backdrop close it otherwise. -->
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div
			bind:this={drawerEl}
			class="lg:contents max-lg:fixed max-lg:inset-y-0 max-lg:-bottom-[var(--app-under)] max-lg:left-0 max-lg:z-50 max-lg:w-[280px] max-lg:max-w-[85vw] max-lg:bg-sidebar
				max-lg:transition-[translate,visibility,box-shadow] max-lg:ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none
				max-lg:touch-pan-y max-lg:[&_*]:touch-pan-y
				max-lg:pt-[env(safe-area-inset-top)] max-lg:pb-[env(safe-area-inset-bottom)] max-lg:pl-[env(safe-area-inset-left)]
				{drawerOpen ? 'max-lg:shadow-2xl max-lg:duration-[320ms]' : 'max-lg:-translate-x-full max-lg:invisible max-lg:duration-[240ms]'}"
			style={dragging ? `translate: ${dragX}px 0; transition: none;` : undefined}
			onpointerdown={onDrawerPointerDown}
			onpointermove={onDrawerPointerMove}
			onpointerup={onDrawerPointerEnd}
			onpointercancel={onDrawerPointerEnd}
			onclickcapture={onDrawerClickCapture}
		>
			<div class="lg:col-start-1 lg:row-start-2 h-full min-h-0 overflow-hidden relative">
				{#if !railCollapsed && !$sidebarIsDrawer}
					<!-- The column's edge, against the island: drag it to widen or
					     narrow the folders, or whichever app's panel is here.
					     Nothing is drawn, only the cursor changes over it; a
					     keyboard focus still shows. -->
					<!-- A focusable separator is ARIA's window splitter: an interactive control. -->
					<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
					<div
						role="separator"
						aria-orientation="vertical"
						aria-label={resizeLabel}
						aria-valuemin={SIDEBAR_WIDTH.min}
						aria-valuemax={SIDEBAR_WIDTH.max}
						aria-valuenow={sidebarPx}
						tabindex="0"
						class="max-lg:hidden absolute inset-y-0 right-0 z-10 w-1.5 cursor-col-resize touch-none outline-none focus-visible:bg-accent/40"
						onpointerdown={(e) => startWidthDrag(e, sidebarPane, { max: sidebarMax, onDragging: (d) => (resizingSidebar = d) })}
						onkeydown={(e) => { if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) nudgeWidth(e, sidebarPane, SIDEBAR_WIDTH, sidebarMax()); }}
						ondblclick={() => sidebarPane.reset()}
					></div>
				{/if}
				{#if panelKind === 'mail'}
					<Sidebar
						mailboxes={data.mailboxes}
						labels={data.labels ?? []}
						folderExpanded={data.folderExpanded ?? {}}
						hideHeader={!$sidebarIsDrawer}
						collapsed={sidebarCollapsed && !$sidebarIsDrawer}
						onToggleCollapse={() => {
							if ($sidebarIsDrawer) drawerOpen = false;
							else sidebarCollapsed = !sidebarCollapsed;
						}}
					/>
				{:else if appPanel}
					<div class="h-full flex flex-col bg-sidebar">
						{#if $sidebarIsDrawer}
							<div class="px-4 py-3"><span class="font-wordmark text-lg font-bold text-text tracking-tight leading-none">zajel.</span></div>
						{/if}
						{@render appPanel()}
					</div>
				{/if}
			</div>
		</div>
	{/if}

	<!-- Row 2, Col 4: App rail (row 3 — the bottom tab bar — on phones) -->
	<AppRail
		{assistantOpen}
		onToggleAssistant={() => { if (assistantOpen) assistantOpen = false; else openAssistant(); }}
	/>
</div>

<!-- + (new message, event or contact) and Zajel, the AI mail agent: bottom-right,
     above the tab bar on phones; tablets keep only +, and desktops neither
     (the left column has Create, the rail has Ask Zajel). The agent opens as
     a card in that corner. -->
<CornerActions
	{assistantOpen}
	onToggleAssistant={() => { if (assistantOpen) assistantOpen = false; else openAssistant(); }}
	readingOnPhone={inMail && !onMailRoute}
/>
<AIAssistantRail
	open={assistantOpen}
	aiEnabled={data.aiEnabled}
	{currentEmailId}
	onClose={() => { assistantOpen = false; }}
/>

{#if profileOpen}
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<!-- svelte-ignore a11y_click_events_have_key_events -->
	<div bind:this={profileCardEl} class="fixed z-50 top-[calc(3.5rem+env(safe-area-inset-top))] right-2 md:right-16" onclick={(e) => e.stopPropagation()}>
		<ProfileCard
			displayName={data.displayName}
			email={data.userEmail}
			accounts={data.accounts ?? []}
			activeAccountId={data.activeAccountId ?? null}
			accountUnread={data.accountUnread ?? {}}
			onClose={() => { profileOpen = false; }}
		/>
	</div>
{/if}

<ComposerShell />
<ToastContainer />
<StepUpDialog />
<ShortcutHelp />
