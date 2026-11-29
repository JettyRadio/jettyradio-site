// Imported for its side effects by root-layout.astro.
//
// Browsers slide the on-screen keyboard over the page instead of resizing it
// (Chromium's `resizes-visual`, and every WebKit browser), so focusing a field inside a
// cross-origin iframe -- the Cbox chat box, the embedded calendar -- does not scroll
// anything and the input ends up behind the keyboard. Safari rescues itself with an
// app-level "pan the page until the caret is visible" behaviour, but third-party WebKit
// browsers (Brave, Chrome on iOS) have no such thing.
//
// `interactive-widget=resizes-content` in the viewport meta asks Chromium to shrink the
// layout viewport, which frees up the scroll room needed to lift the frame above the
// keyboard. WebKit ignores that hint, and in overlay mode the page is rarely tall enough
// to scroll the frame clear of the keyboard anyway, so a temporary bottom padding
// supplies the missing room and is dropped again once the keyboard closes.
//
// Focus inside a cross-origin iframe leaves the iframe element itself as the page's
// activeElement: we cannot look inside it, but we do know where its bottom edge is, and
// chat inputs live at the bottom of the frame.

const initKeyboardReveal = (vv: VisualViewport) => {
    // Visual viewport height with no keyboard on screen. It never includes the
    // keyboard, so comparing against it says whether the keyboard is up.
    let baseline = vv.height
    let spacer: HTMLDivElement | null = null
    let spacerHeight = 0
    let frameRequest = 0
    let settle = 0

    const setSpacer = (height: number) => {
        height = Math.max(0, Math.ceil(height))
        if (height === spacerHeight) return
        spacerHeight = height

        if (!spacer || !spacer.isConnected) {
            if (!document.body) return
            spacer = document.createElement('div')
            spacer.setAttribute('aria-hidden', 'true')
            spacer.style.cssText =
                'height:0;margin:0;padding:0;border:0;pointer-events:none'
            document.body.appendChild(spacer)
        }
        spacer.style.height = height + 'px'
    }

    const keyboardUp = () => vv.height < baseline - 4

    // Cross-origin focus leaves the frame element itself as activeElement.
    const focusedFrame = () => {
        const active = document.activeElement
        return active && active.tagName === 'IFRAME'
            ? (active as HTMLIFrameElement)
            : null
    }

    // Distance from the frame's bottom edge to the top of the keyboard, both measured
    // in layout-viewport space: positive means hidden behind the keyboard, negative
    // means pushed above it.
    const frameGap = (frame: Element) =>
        frame.getBoundingClientRect().bottom - (vv.offsetTop + vv.height)

    const revealFocusedFrame = () => {
        frameRequest = 0

        if (!keyboardUp()) {
            setSpacer(0)
            return
        }

        const frame = focusedFrame()
        if (!frame) return

        const hidden = frameGap(frame)
        if (hidden <= 4) return

        const needed = hidden + 12
        const scrolled = window.scrollY + needed
        const room = Math.max(
            document.documentElement.scrollHeight,
            document.body ? document.body.scrollHeight : 0,
        )
        const maxScroll = room - window.innerHeight
        if (scrolled > maxScroll) {
            // Cap the padding to roughly a tall keyboard so a scroll that the browser
            // silently ignores cannot keep inflating the page.
            const cap = Math.round(window.innerHeight * 0.75)
            setSpacer(Math.min(spacerHeight + (scrolled - maxScroll), cap))
        }
        window.scrollBy(0, needed)
    }

    const schedule = () => {
        // The keyboard animates open over a few hundred ms and fires an event per
        // frame, so coalesce to one run per frame.
        if (!frameRequest) frameRequest = requestAnimationFrame(revealFocusedFrame)
        // WebKit finishes its own keyboard scrolling after the last resize event,
        // which can undo ours: re-check once things settle.
        clearTimeout(settle)
        settle = setTimeout(revealFocusedFrame, 350)
    }

    vv.addEventListener('resize', () => {
        if (vv.height > baseline) baseline = vv.height
        schedule()
    })

    // Tapping into the frame while the keyboard is already open fires no viewport
    // resize at all, and on WebKit the keyboard can open without one too, so also poll
    // briefly after any focus change.
    document.addEventListener('focusin', () => {
        for (const delay of [60, 180, 400, 700]) {
            setTimeout(revealFocusedFrame, delay)
        }
    })

    // Rotation changes the layout viewport without a keyboard being involved.
    window.addEventListener('orientationchange', () => {
        baseline = Math.max(vv.height, window.innerHeight)
        schedule()
    })

    // ClientRouter swaps the page body, taking the spacer with it.
    document.addEventListener('astro:after-swap', () => {
        spacer = null
        spacerHeight = 0
        schedule()
    })
}

const viewport = window.visualViewport

if (viewport) initKeyboardReveal(viewport)

// Side-effect module: keeps this file out of the global script scope.
export {}
