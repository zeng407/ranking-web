const events = ['slotRequested', 'slotResponseReceived', 'slotRenderEnded', 'slotOnload', 'impressionViewable'];
const refreshDelay = 30000;

// Define this slot only when eligible. Earlier SRA requests (e.g. Togawa)
// must not pick up the rail, and global initial loading must stay enabled.
export default function mountHomeRail(rail, gpt) {
  if (!rail) return null;

  let disposed = false;
  let slot = null;
  let service;
  let viewable = false;
  let timer = null;
  let ready = false;
  let observer;
  let intersects = !window.IntersectionObserver;
  const listeners = events.map(name => [name, event => track(name, event)]);

  function eligible() {
    if (!intersects || disposed || document.hidden || !rail.isConnected || window.innerWidth < 1200) return false;
    const rect = rail.getBoundingClientRect();
    if (rect.width < 160 || rect.height < 600) return false;
    const width = Math.max(0, Math.min(rect.right, window.innerWidth) - Math.max(0, rect.left));
    const height = Math.max(0, Math.min(rect.bottom, window.innerHeight) - Math.max(0, rect.top));
    return width * height >= rect.width * rect.height / 2;
  }

  function cancelRefresh() {
    clearTimeout(timer);
    timer = null;
  }

  function update() {
    if (!ready || !eligible()) {
      cancelRefresh();
      return;
    }
    if (!slot) {
      const mapping = gpt.sizeMapping().addSize([1200, 0], [[160, 600]]).addSize([0, 0], []).build();
      slot = gpt.defineSlot('/23307026516/home_ad_r1/home_ad_2', [160, 600], rail.id);
      if (!slot) return;
      service = gpt.pubads();
      slot.defineSizeMapping(mapping).addService(service);
      listeners.forEach(([name, listener]) => service.addEventListener(name, listener));
      gpt.display(rail.id);
    } else if (viewable && timer === null) {
      timer = setTimeout(() => {
        timer = null;
        if (!viewable || !eligible()) return;
        viewable = false;
        service.refresh([slot]);
      }, refreshDelay);
    }
  }

  function track(name, event) {
    if (disposed || event.slot !== slot) return;
    if (name === 'slotRequested' || name === 'slotRenderEnded') {
      cancelRefresh();
      viewable = false;
    }
    if (name === 'impressionViewable') {
      viewable = true;
      update();
    }

    // Page-local diagnostics only. Keep counters, never retain GPT event objects.
    const empty = name === 'slotRenderEnded' ? event.isEmpty : undefined;
    const count = Number(rail.dataset[name] || 0) + 1;
    rail.dataset[name] = String(count);
    if (empty) rail.dataset.unfilled = String(Number(rail.dataset.unfilled || 0) + 1);
    rail.dispatchEvent(new CustomEvent('ranking:home-gam', {
      bubbles: true, detail: { unit: 'home_ad_2', name, count, empty },
    }));
  }

  gpt.cmd.push(() => {
    if (disposed || !rail.isConnected) return;
    ready = true;
    document.addEventListener('visibilitychange', update);
    window.addEventListener('resize', update);
    if (window.IntersectionObserver) {
      observer = new window.IntersectionObserver(entries => {
        intersects = entries[entries.length - 1].intersectionRatio >= 0.5;
        update();
      }, { threshold: 0.5 });
      observer.observe(rail);
    } else {
      window.addEventListener('scroll', update, { passive: true });
    }
    update();
  });

  return () => {
    if (disposed) return;
    disposed = true;
    cancelRefresh();
    if (observer) observer.disconnect();
    window.removeEventListener('resize', update);
    window.removeEventListener('scroll', update);
    document.removeEventListener('visibilitychange', update);
    if (slot) {
      listeners.forEach(([name, listener]) => service.removeEventListener(name, listener));
      gpt.destroySlots([slot]);
    }
  };
}
