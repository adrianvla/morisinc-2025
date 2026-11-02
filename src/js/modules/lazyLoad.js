import $ from "jquery";
export default function initLazyLoad() {
    // Inject styles (idempotent) for canvas overlay
    if (!document.getElementById('pixelate-style')) {
        const style = document.createElement('style');
        style.id = 'pixelate-style';
        style.textContent = `
            .pixelation-wrapper{position:relative;display:inline-block;}
            .pixelation-wrapper canvas.pixelation-canvas{position:absolute;inset:0;width:100%;height:100%;image-rendering:pixelated;pointer-events:none;}
            .pixelation-wrapper img{display:block;width:100%;height:auto;}
        `;
        document.head.appendChild(style);
    }

    // Config
    const MAX_BLOCK_SIZE = 32; // starting pixel block dimension in CSS pixels (bigger -> chunkier)
        const DURATION = 900; // ms for depixelation
        const FPS = 10; // throttle animation to ~3 fps
        const FRAME_MS = Math.round(1000 / FPS);
        const INTERSECT_DELAY_MS = 750; // must be in view this long before loading

    const images = document.querySelectorAll('img[data-src]:not([data-lazy-loaded])');
    images.forEach(img => {
        if (img.hasAttribute('data-lazy-loaded')) return;
        img.setAttribute('data-lazy-loaded', '');
        img.setAttribute('loading', 'lazy');

        // Wrap image (idempotent)
        let wrapper = img.closest('.pixelation-wrapper');
        if (!wrapper) {
            wrapper = document.createElement('span');
            wrapper.className = 'pixelation-wrapper';
            img.parentNode && img.parentNode.insertBefore(wrapper, img);
            wrapper.appendChild(img);
        }
        let isInCarousel = $(img).is(".carousel .pixelation-wrapper img");

        // Prepare canvas overlay immediately for initial pixelated low-res
        let canvas = wrapper.querySelector('canvas.pixelation-canvas');
        if (!canvas) {
            canvas = document.createElement('canvas');
            canvas.className = 'pixelation-canvas';
            wrapper.appendChild(canvas);
        }
        // Hero images have zero margin; do not inherit the generic section canvas inset.
        if (img.closest('.project-hero-mosaic')) canvas.style.margin = '0';
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = false;

        // Offscreen helper reused
        const off = document.createElement('canvas');
        const offCtx = off.getContext('2d');
        offCtx.imageSmoothingEnabled = false;

        let lastW = 0, lastH = 0, dpr = window.devicePixelRatio || 1;

        function sizeCanvases(){
            const rect = img.getBoundingClientRect();
            if (!rect.width || !rect.height) return null;
            const cssW = Math.round(rect.width);
            const cssH = Math.round(rect.height); // Use the rendered box, including object-fit: cover.
            if (cssW !== lastW || cssH !== lastH) {
                lastW = cssW; lastH = cssH;
                canvas.width = cssW * dpr;
                canvas.height = cssH * dpr;
                canvas.style.width = cssW + 'px';
                canvas.style.height = cssH + 'px';
                ctx.setTransform(1,0,0,1,0,0); // reset
                ctx.scale(dpr, dpr); // draw in CSS pixel coords
                ctx.imageSmoothingEnabled = false;
            }
            return { cssW, cssH };
        }

        function drawPixelated(source, block){
            const dims = sizeCanvases();
            if (!dims) return;
            const { cssW, cssH } = dims;
            if (!cssW || !cssH) return;
            const sampleW = Math.max(1, Math.round(cssW / block));
            const sampleH = Math.max(1, Math.round(cssH / block));
            if (off.width !== sampleW || off.height !== sampleH) {
                off.width = sampleW;
                off.height = sampleH;
            }
            offCtx.setTransform(1,0,0,1,0,0);
            offCtx.imageSmoothingEnabled = false;
            offCtx.clearRect(0,0,sampleW,sampleH);
            try {
                const fit = getComputedStyle(img).objectFit;
                const sourceW = source.naturalWidth || source.videoWidth || source.width;
                const sourceH = source.naturalHeight || source.videoHeight || source.height;
                if (fit === 'cover' && sourceW > 0 && sourceH > 0) {
                    // Match CSS object-fit:cover rather than stretching the full source.
                    // Otherwise the image appears to jump when this canvas disappears.
                    const targetRatio = cssW / cssH;
                    const sourceRatio = sourceW / sourceH;
                    const sw = sourceRatio > targetRatio ? sourceH * targetRatio : sourceW;
                    const sh = sourceRatio > targetRatio ? sourceH : sourceW / targetRatio;
                    offCtx.drawImage(source, (sourceW - sw) / 2, (sourceH - sh) / 2,
                        sw, sh, 0, 0, sampleW, sampleH);
                } else {
                    offCtx.drawImage(source, 0, 0, sampleW, sampleH);
                }
            } catch(e) { /* drawImage failed on incomplete image; safe to ignore */ }
            ctx.clearRect(0,0,cssW,cssH);
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(off, 0,0,sampleW,sampleH, 0,0,cssW,cssH);
        }

        // Initial pixelated low-res (if image already loaded we can draw; else wait)
        const initialDraw = () => drawPixelated(img, MAX_BLOCK_SIZE);
        if (img.complete) initialDraw(); else img.addEventListener('load', initialDraw, { once:true });

        // Depixelation animation using high-res source
        function animateDepixelation(){
            const source = img; // high-res swapped already
            // Draw initial state at max block size to match overlay
            drawPixelated(source, MAX_BLOCK_SIZE);
            let elapsed = 0;
            const depixFN = () => {
                elapsed += FRAME_MS;
                const t = Math.min(1, elapsed / DURATION);
                const eased = 1 - Math.pow(1 - t, 3);
                const block = Math.max(1, Math.round(MAX_BLOCK_SIZE - (MAX_BLOCK_SIZE - 1) * eased));
                drawPixelated(source, block);
                if (t >= 0.5) {
                    clearInterval(interval);
                    drawPixelated(source, 1);
                    canvas.remove();
                }
            };
            const interval = setInterval(depixFN, FRAME_MS);
            depixFN();
        }
			let failures = 0;
        function loadHighRes(){
            const highResSrc = img.dataset.src;
            if (!highResSrc) return;
            const hi = new Image();
            hi.onload = () => {
                animateDepixelation();
                img.src = highResSrc; // swap
                img.removeAttribute('data-src');
                if(isInCarousel){
                    setTimeout(()=>{
                        wrapper.style.width = img.getBoundingClientRect().width + 'px';

                    },100);
                }
            };
            hi.onerror = () => {
                console.warn('[lazyLoad] High-res request failed:', highResSrc);

                if (!img.isConnected) return;

                if (failures++ < 4) {
                    setTimeout(loadHighRes, Math.min(500 * 2 ** failures, 5000));
                } else {
                    canvas.remove();
                    img.removeAttribute('data-lazy-loaded');
                    // Preserve data-src for a future initialization attempt.
                }
            };
            hi.src = highResSrc;
        }

        if ('IntersectionObserver' in window) {
            let dwellTimer = null;
            const observer = new IntersectionObserver((entries, obs) => {
                entries.forEach(entry => {
                    if (entry.isIntersecting) {
                        if (!dwellTimer) {
                            dwellTimer = setTimeout(() => {
                                loadHighRes();
                                obs.unobserve(img);
                                dwellTimer = null;
                            }, INTERSECT_DELAY_MS);
                        }
                    } else {
                        if (dwellTimer) { clearTimeout(dwellTimer); dwellTimer = null; }
                    }
                });
            });
            observer.observe(img);
        } else {
            loadHighRes();
        }
    });
}
