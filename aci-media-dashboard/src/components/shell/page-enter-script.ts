// The page appear (globals.css, `page-enter`) runs once per page. A page that shows a loading fallback first gets its
// real content a moment later at the same address; without this the header would fade in a second time and the body
// blocks would wait for the stagger again. This watcher tells the two apart by the address and adjusts only the CSS
// animations of the new nodes:
// - new nodes on the container at a new address: a new page, the full appear runs;
// - at the same address: content replacing its fallback. A header replacing a header shows at once (it was on screen);
//   every other block fades in, opacity only, with no delay;
// - new blocks inside the page body (a part that streamed in later): fade in, opacity only, no delay.
// Reduced motion has no animations to adjust, and a hidden page shown again gets new CSS animations, so both are left
// as they are. An inline script right after the container, so it runs before content streamed in on the first load.
// Plain ES2017, self-contained, no interpolated values.
export const PAGE_ENTER_SCRIPT = `(function () {
  try {
    var box = document.querySelector("[data-page-enter]");
    if (!box || typeof MutationObserver === "undefined") return;
    var here = function () { return location.pathname + location.search; };
    var page = here();
    var each = function (el, fn) {
      if (!el.getAnimations) return;
      el.getAnimations().forEach(function (a) { if (a.animationName === "page-enter") fn(a); });
    };
    var fade = function (el) {
      each(el, function (a) { a.effect.setKeyframes([{ opacity: 0 }, { opacity: 1 }]); a.effect.updateTiming({ delay: 0 }); });
    };
    var show = function (el) { each(el, function (a) { a.finish(); }); };
    new MutationObserver(function (records) {
      try {
        var top = [], inner = [], headerGone = false;
        records.forEach(function (r) {
          if (r.type !== "childList") return;
          if (r.target === box) {
            r.addedNodes.forEach(function (n) { if (n.nodeType === 1) top.push(n); });
            r.removedNodes.forEach(function (n) { if (n.nodeType === 1 && n.tagName === "HEADER") headerGone = true; });
          } else if (r.target.parentNode === box && r.target.tagName === "DIV") {
            r.addedNodes.forEach(function (n) { if (n.nodeType === 1) inner.push(n); });
          }
        });
        if (top.length && here() !== page) { page = here(); top = []; }
        top.forEach(function (el) {
          if (el.tagName === "DIV") Array.prototype.forEach.call(el.children, fade);
          else if (el.tagName === "HEADER" && headerGone) show(el);
          else fade(el);
        });
        inner.forEach(fade);
      } catch (e) {}
    }).observe(box, { childList: true, subtree: true });
  } catch (e) {}
})();`;
