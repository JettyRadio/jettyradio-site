// Inlined verbatim into <head> by root-layout.astro (`?raw` import + is:inline), so
// it must stay plain JavaScript with no imports, and it has to run before the browser
// can focus anything. That is why it is not a bundled module: Astro defers module
// scripts until after the HTML is parsed.
//
// iOS Safari auto-zooms the page whenever a focused input's font size is under 16px,
// and that includes inputs inside cross-origin iframes such as the Cbox chat (its
// message box inherits a 12px font size). The zoom never resets, so the caret ends up
// hidden behind the keyboard.
//
// WebKit clamps that auto-zoom to the viewport's `maximum-scale`, so pinning it to 1
// stops the zoom for the whole page, iframes included. It is applied on iOS only: iOS
// still allows manual pinch zoom (Safari ignores maximum-scale for user gestures),
// while Android Chrome honours it strictly and would lose pinch zoom, so there it is
// left alone.
;(() => {
    const isIOS =
        /iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    if (!isIOS) return

    const preventFocusZoom = () => {
        const meta = document.querySelector('meta[name="viewport"]')
        if (!meta) return
        meta.setAttribute(
            'content',
            'width=device-width, initial-scale=1.0, maximum-scale=1, interactive-widget=resizes-content',
        )
    }

    preventFocusZoom()
    // ClientRouter re-renders <head> on every client-side navigation, which restores
    // the original meta tag, so re-apply it after each swap.
    document.addEventListener('astro:after-swap', preventFocusZoom)
})()
